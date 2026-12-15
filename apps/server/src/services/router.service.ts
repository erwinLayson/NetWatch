import { desc, eq } from 'drizzle-orm';
import {
  SOCKET_EVENTS,
  normalizeMacAddress,
  type AuditLogRecord,
  type DeviceRuleRecord,
  type ManagementResult,
  type RouterCapabilities,
  type RouterStatus,
} from '@netwatch/shared';
import { createRouterAdapter } from '../adapters/adapterFactory.js';
import type { RouterAdapter } from '../adapters/routerAdapter.interface.js';
import { db } from '../db/index.js';
import { auditLogs, deviceRules, devices, networkEvents, routers } from '../db/schema/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import { getSocketServer } from '../sockets/index.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import type { Mw301rCredentials } from '../adapters/mercusys-mw301r/mw301r.types.js';

function resolveRouterCredentials(encrypted: string | null): Mw301rCredentials | null {
  if (!encrypted) return null;
  try {
    const parsed = JSON.parse(decryptSecret(encrypted)) as Partial<Mw301rCredentials>;
    if (!parsed.password) return null;
    return { username: parsed.username ?? '', password: parsed.password };
  } catch {
    return null;
  }
}

async function getPrimaryRouterRow() {
  const row = await db.select().from(routers).get();
  if (!row) {
    throw new AppError(404, 'ROUTER_NOT_CONFIGURED', 'No router is configured');
  }
  return row;
}

export async function getRouterStatus(overrideAdapter?: RouterAdapter): Promise<RouterStatus> {
  const row = await getPrimaryRouterRow();
  const adapter =
    overrideAdapter ?? createRouterAdapter(row, resolveRouterCredentials(row.encryptedCredentials));
  const status = await adapter.getStatus();

  await db
    .update(routers)
    .set({
      model: status.model ?? row.model,
      firmwareVersion: status.firmwareVersion ?? row.firmwareVersion,
      isReachable: status.isReachable,
      httpAdminReachable: status.httpAdminReachable,
      httpsAdminReachable: status.httpsAdminReachable,
      lastLatencyMs: status.latencyMs,
      lastCheckedAt: status.lastCheckedAt,
      capabilitiesJson: JSON.stringify(status.capabilities),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(routers.id, row.id));

  const enriched: RouterStatus = {
    ...status,
    id: row.id,
    httpPort: row.httpPort,
    httpsPort: row.httpsPort,
    hasCredentials: Boolean(row.encryptedCredentials),
  };

  getSocketServer()?.emit(SOCKET_EVENTS.ROUTER_STATUS, enriched);
  return enriched;
}

export async function probeRouter(
  userId: number,
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<RouterStatus> {
  const status = await getRouterStatus(overrideAdapter);

  await db.insert(auditLogs).values({
    userId,
    action: 'router.probe',
    resourceType: 'router',
    resourceId: String(status.id ?? 'primary'),
    outcome: status.isReachable ? 'success' : 'failure',
    detailsJson: JSON.stringify({
      ipAddress: status.ipAddress,
      httpAdminReachable: status.httpAdminReachable,
      httpsAdminReachable: status.httpsAdminReachable,
      detectedBanner: status.detectedBanner ?? null,
    }),
    ipAddress: ipAddress ?? null,
  });

  return status;
}

export async function updateRouterConfiguration(
  userId: number,
  updates: {
    name?: string;
    brand?: string | null;
    model?: string | null;
    firmwareVersion?: string | null;
    ipAddress?: string;
    macAddress?: string | null;
    adapterType?: string;
    httpPort?: number | null;
    httpsPort?: number | null;
    username?: string;
    password?: string;
  },
  requestIp?: string
): Promise<RouterStatus> {
  const row = await getPrimaryRouterRow();
  const now = new Date().toISOString();

  const normalizedMac =
    updates.macAddress !== undefined ? normalizeMacAddress(updates.macAddress) : row.macAddress;

  let encryptedCredentials = row.encryptedCredentials;
  if (updates.username !== undefined || updates.password !== undefined) {
    encryptedCredentials = encryptSecret(
      JSON.stringify({
        username: updates.username ?? '',
        password: updates.password ?? '',
      })
    );
  }

  const updatedRow = db
    .update(routers)
    .set({
      ...(updates.name !== undefined ? { name: updates.name } : {}),
      ...(updates.brand !== undefined ? { brand: updates.brand } : {}),
      ...(updates.model !== undefined ? { model: updates.model } : {}),
      ...(updates.firmwareVersion !== undefined
        ? { firmwareVersion: updates.firmwareVersion }
        : {}),
      ...(updates.ipAddress !== undefined ? { ipAddress: updates.ipAddress } : {}),
      macAddress: normalizedMac,
      ...(updates.adapterType !== undefined ? { adapterType: updates.adapterType } : {}),
      ...(updates.httpPort !== undefined ? { httpPort: updates.httpPort } : {}),
      ...(updates.httpsPort !== undefined ? { httpsPort: updates.httpsPort } : {}),
      encryptedCredentials,
      updatedAt: now,
    })
    .where(eq(routers.id, row.id))
    .returning()
    .get();

  await db.insert(auditLogs).values({
    userId,
    action: 'router.update_config',
    resourceType: 'router',
    resourceId: String(row.id),
    outcome: 'success',
    // Never log plaintext credentials
    detailsJson: JSON.stringify({
      name: updatedRow.name,
      ipAddress: updatedRow.ipAddress,
      adapterType: updatedRow.adapterType,
      credentialsUpdated: updates.username !== undefined || updates.password !== undefined,
    }),
    ipAddress: requestIp ?? null,
  });

  return getRouterStatus();
}

export async function getRouterCapabilities(
  overrideAdapter?: RouterAdapter
): Promise<RouterCapabilities> {
  const row = await getPrimaryRouterRow();
  const adapter =
    overrideAdapter ?? createRouterAdapter(row, resolveRouterCredentials(row.encryptedCredentials));
  return adapter.getCapabilities();
}

export async function getRouterDevices(overrideAdapter?: RouterAdapter) {
  const row = await getPrimaryRouterRow();
  const adapter =
    overrideAdapter ?? createRouterAdapter(row, resolveRouterCredentials(row.encryptedCredentials));
  return adapter.getConnectedDevices();
}

async function executeDeviceManagement(
  action: 'block' | 'unblock',
  deviceId: number,
  userId: number,
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<ManagementResult> {
  const device = await db.select().from(devices).where(eq(devices.id, deviceId)).get();
  if (!device) {
    throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }
  const normalizedMac = normalizeMacAddress(device.macAddress);
  if (!normalizedMac) {
    throw new AppError(400, 'MAC_REQUIRED', 'Device does not have a valid verified MAC address');
  }

  const row = await getPrimaryRouterRow();
  const adapter =
    overrideAdapter ?? createRouterAdapter(row, resolveRouterCredentials(row.encryptedCredentials));
  const result =
    action === 'block'
      ? await adapter.blockDevice(normalizedMac)
      : await adapter.unblockDevice(normalizedMac);

  const outcome = result.supported ? (result.success ? 'success' : 'failure') : 'unsupported';
  const ruleStatus = !result.supported
    ? 'unsupported'
    : result.success && result.routerVerified
      ? action === 'block'
        ? 'active'
        : 'revoked'
      : 'failed';

  const now = new Date().toISOString();

  db.transaction((tx) => {
    tx.insert(auditLogs)
      .values({
        userId,
        action: action === 'block' ? 'router.block_device' : 'router.unblock_device',
        resourceType: 'device',
        resourceId: String(deviceId),
        outcome,
        detailsJson: JSON.stringify({
          macAddress: device.macAddress,
          supported: result.supported,
          routerVerified: result.routerVerified,
          message: result.message,
        }),
        ipAddress: ipAddress ?? null,
      })
      .run();

    tx.insert(deviceRules)
      .values({
        deviceId,
        ruleType: action === 'block' ? 'block' : 'allow',
        status: ruleStatus,
        reason: result.message,
        routerVerified: result.routerVerified,
        createdByUserId: userId,
        updatedAt: now,
      })
      .run();

    tx.insert(networkEvents)
      .values({
        eventType: 'management_operation',
        severity: result.success ? 'info' : 'warning',
        title: `${action === 'block' ? 'Block' : 'Unblock'} device ${result.success && result.routerVerified ? 'verified' : outcome}: ${device.customName || device.hostname || device.macAddress}`,
        description: result.message,
        deviceId,
      })
      .run();

    // Only update device.isBlocked when router genuinely verified the state change
    if (result.success && result.routerVerified) {
      tx.update(devices)
        .set({ isBlocked: action === 'block', updatedAt: now })
        .where(eq(devices.id, deviceId))
        .run();
    }
  });

  if (result.success && result.routerVerified) {
    getSocketServer()?.emit(SOCKET_EVENTS.MANAGEMENT_COMPLETED, { deviceId, action, result });
  } else {
    getSocketServer()?.emit(SOCKET_EVENTS.MANAGEMENT_FAILED, { deviceId, action, result });
  }

  return result;
}

export async function blockDeviceOnRouter(
  deviceId: number,
  userId: number,
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<ManagementResult> {
  return executeDeviceManagement('block', deviceId, userId, ipAddress, overrideAdapter);
}

export async function unblockDeviceOnRouter(
  deviceId: number,
  userId: number,
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<ManagementResult> {
  return executeDeviceManagement('unblock', deviceId, userId, ipAddress, overrideAdapter);
}

export async function listRouterAuditLogs(limit = 100): Promise<AuditLogRecord[]> {
  const rows = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(Math.min(limit, 500))
    .all();

  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    outcome: row.outcome,
    details: row.detailsJson ? (JSON.parse(row.detailsJson) as Record<string, unknown>) : null,
    ipAddress: row.ipAddress,
    createdAt: row.createdAt,
  }));
}

export async function listDeviceRules(limit = 100): Promise<DeviceRuleRecord[]> {
  const rows = await db
    .select()
    .from(deviceRules)
    .orderBy(desc(deviceRules.createdAt))
    .limit(Math.min(limit, 500))
    .all();

  return rows.map((row) => ({
    id: row.id,
    deviceId: row.deviceId,
    ruleType: row.ruleType,
    status: row.status,
    reason: row.reason,
    routerVerified: row.routerVerified,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}
