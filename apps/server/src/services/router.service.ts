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
import { auditLogs, routers } from '../db/schema/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import { pushSessionNetworkEvent, serverSession } from '../session/sessionStore.js';
import { getSocketServer } from '../sockets/index.js';
import {
  encryptRouterCredentials,
  hasEffectiveCredentials,
  resolveEffectiveCredentials,
  setEphemeralCredentials,
} from './router-credentials.service.js';

async function getPrimaryRouterTarget() {
  const row = await db.select().from(routers).get();
  const active = serverSession.activeRouter;
  if (!active && !row) {
    throw new AppError(404, 'ROUTER_NOT_CONFIGURED', 'No router is configured');
  }

  const id = active?.id ?? row!.id;
  const encryptedCredentials =
    row && row.id === id ? row.encryptedCredentials : row?.encryptedCredentials ?? null;

  return {
    id,
    name: active?.name ?? row!.name,
    brand: active?.brand ?? row!.brand,
    model: active?.model ?? row!.model,
    firmwareVersion: active?.firmwareVersion ?? row!.firmwareVersion,
    ipAddress: active?.ipAddress ?? row!.ipAddress,
    macAddress: active?.macAddress ?? row!.macAddress,
    adapterType: active?.adapterType ?? row!.adapterType,
    httpPort: active?.httpPort ?? row!.httpPort,
    httpsPort: active?.httpsPort ?? row!.httpsPort,
    encryptedCredentials,
    dbRowId: row?.id ?? null,
  };
}

export async function getRouterStatus(overrideAdapter?: RouterAdapter): Promise<RouterStatus> {
  const target = await getPrimaryRouterTarget();
  const adapter =
    overrideAdapter ??
    createRouterAdapter(target, resolveEffectiveCredentials(target.id, target.encryptedCredentials));
  const status = await adapter.getStatus();
  const now = new Date().toISOString();

  serverSession.activeRouter = {
    id: target.id,
    name: status.name || target.name,
    brand: status.brand ?? target.brand,
    model: status.model ?? target.model,
    firmwareVersion: status.firmwareVersion ?? target.firmwareVersion,
    detectedBanner: status.detectedBanner ?? serverSession.activeRouter?.detectedBanner ?? null,
    ipAddress: target.ipAddress,
    macAddress: target.macAddress,
    adapterType: target.adapterType,
    httpPort: target.httpPort,
    httpsPort: target.httpsPort,
    isReachable: status.isReachable,
    httpAdminReachable: status.httpAdminReachable,
    httpsAdminReachable: status.httpsAdminReachable,
    lastLatencyMs: status.latencyMs,
    lastCheckedAt: status.lastCheckedAt,
    capabilities: status.capabilities,
    limitationReason: status.limitationReason ?? null,
    authenticated: serverSession.activeRouter?.authenticated ?? false,
    updatedAt: now,
  };

  const enriched: RouterStatus = {
    ...status,
    id: target.id,
    httpPort: target.httpPort,
    httpsPort: target.httpsPort,
    hasCredentials: hasEffectiveCredentials(target.id, target.encryptedCredentials),
  };

  getSocketServer()?.emit(SOCKET_EVENTS.ROUTER_STATUS, enriched);
  return enriched;
}

export async function probeRouter(
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<RouterStatus> {
  const status = await getRouterStatus(overrideAdapter);

  await db.insert(auditLogs).values({
    userId: null,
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
  const row = await db.select().from(routers).get();
  if (!row) {
    throw new AppError(404, 'ROUTER_NOT_CONFIGURED', 'No router is configured');
  }
  const now = new Date().toISOString();

  const normalizedMac =
    updates.macAddress !== undefined ? normalizeMacAddress(updates.macAddress) : row.macAddress;

  let encryptedCredentials = row.encryptedCredentials;
  if (updates.username !== undefined || updates.password !== undefined) {
    setEphemeralCredentials(row.id, null);
    encryptedCredentials = encryptRouterCredentials({
      username: updates.username ?? '',
      password: updates.password ?? '',
    });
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

  if (serverSession.activeRouter) {
    serverSession.activeRouter = {
      ...serverSession.activeRouter,
      name: updatedRow.name,
      brand: updatedRow.brand,
      model: updatedRow.model,
      firmwareVersion: updatedRow.firmwareVersion,
      ipAddress: updatedRow.ipAddress,
      macAddress: updatedRow.macAddress,
      adapterType: updatedRow.adapterType,
      httpPort: updatedRow.httpPort,
      httpsPort: updatedRow.httpsPort,
      updatedAt: now,
    };
  }

  await db.insert(auditLogs).values({
    userId: null,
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
  const target = await getPrimaryRouterTarget();
  const adapter =
    overrideAdapter ??
    createRouterAdapter(target, resolveEffectiveCredentials(target.id, target.encryptedCredentials));
  return adapter.getCapabilities();
}

export async function getRouterDevices(overrideAdapter?: RouterAdapter) {
  const target = await getPrimaryRouterTarget();
  const adapter =
    overrideAdapter ??
    createRouterAdapter(target, resolveEffectiveCredentials(target.id, target.encryptedCredentials));
  return adapter.getConnectedDevices();
}

async function executeDeviceManagement(
  action: 'block' | 'unblock',
  deviceId: number,
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<ManagementResult> {
  const device = serverSession.devices.find((d) => d.id === deviceId);
  if (!device) {
    throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }
  const normalizedMac = normalizeMacAddress(device.macAddress);
  if (!normalizedMac) {
    throw new AppError(400, 'MAC_REQUIRED', 'Device does not have a valid verified MAC address');
  }

  const target = await getPrimaryRouterTarget();
  const adapter =
    overrideAdapter ??
    createRouterAdapter(target, resolveEffectiveCredentials(target.id, target.encryptedCredentials));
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

  await db.insert(auditLogs).values({
    userId: null,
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
  });

  serverSession.deviceRules.unshift({
    id: serverSession.nextIds.rule++,
    deviceId,
    ruleType: action === 'block' ? 'block' : 'allow',
    status: ruleStatus,
    reason: result.message,
    routerVerified: result.routerVerified,
    createdByUserId: null,
    createdAt: now,
    updatedAt: now,
  });

  pushSessionNetworkEvent({
    eventType: 'management_operation',
    severity: result.success ? 'info' : 'warning',
    title: `${action === 'block' ? 'Block' : 'Unblock'} device ${result.success && result.routerVerified ? 'verified' : outcome}: ${device.customName || device.hostname || device.macAddress}`,
    description: result.message,
    deviceId,
  });

  // Only update device.isBlocked when router genuinely verified the state change
  if (result.success && result.routerVerified) {
    device.isBlocked = action === 'block';
    device.updatedAt = now;
  }

  if (result.success && result.routerVerified) {
    getSocketServer()?.emit(SOCKET_EVENTS.MANAGEMENT_COMPLETED, { deviceId, action, result });
  } else {
    getSocketServer()?.emit(SOCKET_EVENTS.MANAGEMENT_FAILED, { deviceId, action, result });
  }

  return result;
}

export async function blockDeviceOnRouter(
  deviceId: number,
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<ManagementResult> {
  return executeDeviceManagement('block', deviceId, ipAddress, overrideAdapter);
}

export async function unblockDeviceOnRouter(
  deviceId: number,
  ipAddress?: string,
  overrideAdapter?: RouterAdapter
): Promise<ManagementResult> {
  return executeDeviceManagement('unblock', deviceId, ipAddress, overrideAdapter);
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
  return serverSession.deviceRules.slice(0, Math.min(limit, 500));
}
