import { desc, eq } from 'drizzle-orm';
import type { DeviceStatus, DeviceType, DiscoveryMethod, NetworkDevice } from '@netwatch/shared';
import { db } from '../db/index.js';
import { deviceConnections, deviceMetrics, devices } from '../db/schema/index.js';
import { AppError } from '../middlewares/errorHandler.js';

function mapDeviceRow(row: typeof devices.$inferSelect): NetworkDevice {
  return {
    id: row.id,
    macAddress: row.macAddress,
    tempIdentifier: row.tempIdentifier,
    currentIp: row.currentIp,
    hostname: row.hostname,
    customName: row.customName,
    manufacturer: row.manufacturer,
    deviceType: row.deviceType as DeviceType,
    status: row.status as DeviceStatus,
    isTrusted: row.isTrusted,
    isBlocked: row.isBlocked,
    discoveryMethod: row.discoveryMethod as DiscoveryMethod,
    notes: row.notes,
    firstSeenAt: row.firstSeenAt,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listDevices(filter?: string): Promise<NetworkDevice[]> {
  const rows = await db.select().from(devices).orderBy(desc(devices.lastSeenAt)).all();
  const mapped = rows.map(mapDeviceRow);

  switch (filter) {
    case 'online':
      return mapped.filter((d) => d.status === 'online');
    case 'offline':
      return mapped.filter((d) => d.status === 'offline' || d.status === 'unreachable');
    case 'unknown':
      return mapped.filter((d) => !d.isTrusted);
    case 'trusted':
      return mapped.filter((d) => d.isTrusted);
    default:
      return mapped;
  }
}

export async function getDeviceById(id: number): Promise<NetworkDevice> {
  const row = await db.select().from(devices).where(eq(devices.id, id)).get();
  if (!row) {
    throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }
  return mapDeviceRow(row);
}

export async function updateDevice(
  id: number,
  updates: {
    customName?: string | null;
    deviceType?: DeviceType;
    notes?: string | null;
    isTrusted?: boolean;
  }
): Promise<NetworkDevice> {
  const existing = await db.select().from(devices).where(eq(devices.id, id)).get();
  if (!existing) {
    throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }

  const now = new Date().toISOString();
  const updated = await db
    .update(devices)
    .set({
      ...(updates.customName !== undefined ? { customName: updates.customName } : {}),
      ...(updates.deviceType !== undefined ? { deviceType: updates.deviceType } : {}),
      ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
      ...(updates.isTrusted !== undefined ? { isTrusted: updates.isTrusted } : {}),
      updatedAt: now,
    })
    .where(eq(devices.id, id))
    .returning()
    .get();

  return mapDeviceRow(updated);
}

export async function setDeviceTrust(id: number, isTrusted: boolean): Promise<NetworkDevice> {
  return updateDevice(id, { isTrusted });
}

export async function getDeviceHistory(id: number) {
  await getDeviceById(id);
  return db
    .select()
    .from(deviceConnections)
    .where(eq(deviceConnections.deviceId, id))
    .orderBy(desc(deviceConnections.connectedAt))
    .limit(100)
    .all();
}

export async function getDeviceMetrics(id: number) {
  await getDeviceById(id);
  return db
    .select()
    .from(deviceMetrics)
    .where(eq(deviceMetrics.deviceId, id))
    .orderBy(desc(deviceMetrics.measuredAt))
    .limit(200)
    .all();
}
