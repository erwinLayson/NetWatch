import type { DeviceType, NetworkDevice } from '@netwatch/shared';
import { AppError } from '../middlewares/errorHandler.js';
import { serverSession, type SessionDeviceRow } from '../session/sessionStore.js';

function mapDeviceRow(row: SessionDeviceRow): NetworkDevice {
  return {
    id: row.id,
    macAddress: row.macAddress,
    tempIdentifier: row.tempIdentifier,
    currentIp: row.currentIp,
    hostname: row.hostname,
    customName: row.customName,
    manufacturer: row.manufacturer,
    model: row.model,
    deviceType: row.deviceType,
    status: row.status,
    isTrusted: row.isTrusted,
    isBlocked: row.isBlocked,
    discoveryMethod: row.discoveryMethod,
    notes: row.notes,
    firstSeenAt: row.firstSeenAt,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listDevices(filter?: string): Promise<NetworkDevice[]> {
  const mapped = [...serverSession.devices]
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .map(mapDeviceRow);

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
  const row = serverSession.devices.find((d) => d.id === id);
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
  const existing = serverSession.devices.find((d) => d.id === id);
  if (!existing) {
    throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }

  const now = new Date().toISOString();
  if (updates.customName !== undefined) existing.customName = updates.customName;
  if (updates.deviceType !== undefined) existing.deviceType = updates.deviceType;
  if (updates.notes !== undefined) existing.notes = updates.notes;
  if (updates.isTrusted !== undefined) existing.isTrusted = updates.isTrusted;
  existing.updatedAt = now;

  return mapDeviceRow(existing);
}

export async function setDeviceTrust(id: number, isTrusted: boolean): Promise<NetworkDevice> {
  return updateDevice(id, { isTrusted });
}

export async function getDeviceHistory(id: number) {
  await getDeviceById(id);
  return serverSession.deviceConnections
    .filter((c) => c.deviceId === id)
    .sort((a, b) => b.connectedAt.localeCompare(a.connectedAt))
    .slice(0, 100);
}

export async function getDeviceMetrics(id: number) {
  await getDeviceById(id);
  return serverSession.deviceMetrics
    .filter((m) => m.deviceId === id)
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))
    .slice(0, 200);
}
