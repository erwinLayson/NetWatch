import {
  DEFAULT_MONITORING_INTERVALS,
  SOCKET_EVENTS,
  classifyNetworkDevice,
  normalizeMacAddress,
  type DeviceStatus,
  type DeviceType,
  type DiscoveryMethod,
  type NetworkDevice,
} from '@netwatch/shared';
import {
  pushSessionNetworkEvent,
  serverSession,
  type SessionDeviceRow,
} from '../session/sessionStore.js';
import { getSocketServer } from '../sockets/index.js';
import { getMonitoringSettings } from './settings.service.js';

export interface DiscoveryBatchInput {
  agentId: string;
  subnetCidr?: string;
  gatewayIp?: string | null;
  replaceAll?: boolean;
  devices: Array<{
    macAddress?: string | null;
    tempIdentifier?: string | null;
    ipAddress?: string | null;
    hostname?: string | null;
    manufacturer?: string | null;
    model?: string | null;
    deviceType?: string;
    status: 'online' | 'unreachable' | 'offline' | 'unknown';
    discoveryMethod: string;
    seenAt: string;
  }>;
}

function toPublicDevice(row: SessionDeviceRow): NetworkDevice {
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

export async function processDiscoveryBatch(payload: DiscoveryBatchInput) {
  const settings = await getMonitoringSettings();
  const offlineThreshold: number =
    settings.consecutiveFailuresForOffline ??
    DEFAULT_MONITORING_INTERVALS.consecutiveFailuresForOffline;

  let createdCount = 0;
  let updatedCount = 0;
  const newlyDiscovered: NetworkDevice[] = [];
  const cameOnline: NetworkDevice[] = [];
  const wentOffline: NetworkDevice[] = [];
  const seenDeviceIds = new Set<number>();
  const now = new Date().toISOString();

  if (payload.replaceAll) {
    const previousByMac = new Map<string, SessionDeviceRow>();
    const previousByTemp = new Map<string, SessionDeviceRow>();
    for (const dev of serverSession.devices) {
      if (dev.macAddress) previousByMac.set(dev.macAddress, dev);
      if (dev.tempIdentifier) previousByTemp.set(dev.tempIdentifier, dev);
    }

    const nextDevices: SessionDeviceRow[] = [];
    for (const item of payload.devices) {
      const normalizedMac = normalizeMacAddress(item.macAddress);
      const fallbackTempId =
        item.tempIdentifier ?? (item.ipAddress ? `ip:${item.ipAddress}` : null);

      let existingInBatch = normalizedMac
        ? nextDevices.find((d) => d.macAddress === normalizedMac)
        : undefined;
      if (!existingInBatch && fallbackTempId) {
        existingInBatch = nextDevices.find((d) => d.tempIdentifier === fallbackTempId);
      }
      if (!existingInBatch && normalizedMac && item.ipAddress) {
        existingInBatch = nextDevices.find((d) => d.tempIdentifier === `ip:${item.ipAddress}`);
      }

      if (existingInBatch) {
        const upgradedMac = normalizedMac ?? existingInBatch.macAddress;
        existingInBatch.macAddress = upgradedMac;
        existingInBatch.tempIdentifier = upgradedMac
          ? null
          : existingInBatch.tempIdentifier ?? fallbackTempId;
        existingInBatch.currentIp = item.ipAddress ?? existingInBatch.currentIp;
        existingInBatch.hostname = item.hostname ?? existingInBatch.hostname;
        const enrichedBatch = classifyNetworkDevice({
          ipAddress: existingInBatch.currentIp,
          macAddress: upgradedMac,
          hostname: existingInBatch.hostname,
          manufacturer: item.manufacturer ?? existingInBatch.manufacturer,
          model: item.model ?? existingInBatch.model,
          deviceType: (item.deviceType as DeviceType) ?? existingInBatch.deviceType,
          isGateway: Boolean(payload.gatewayIp && existingInBatch.currentIp === payload.gatewayIp),
        });
        existingInBatch.manufacturer = enrichedBatch.manufacturer;
        existingInBatch.model = enrichedBatch.model;
        if (existingInBatch.deviceType === 'unknown') {
          existingInBatch.deviceType = enrichedBatch.deviceType;
        }
        if (item.status === 'online') {
          existingInBatch.status = 'online';
          existingInBatch.consecutiveFailures = 0;
          existingInBatch.lastSeenAt = item.seenAt;
        }
        existingInBatch.updatedAt = now;
        continue;
      }

      const prev =
        (normalizedMac ? previousByMac.get(normalizedMac) : undefined) ??
        (fallbackTempId ? previousByTemp.get(fallbackTempId) : undefined);

      const resolvedHostname = item.hostname ?? prev?.hostname ?? null;
      const resolvedIp = item.ipAddress ?? null;
      const classified = classifyNetworkDevice({
        ipAddress: resolvedIp,
        macAddress: normalizedMac,
        hostname: resolvedHostname,
        manufacturer: item.manufacturer ?? prev?.manufacturer,
        model: item.model ?? prev?.model,
        deviceType:
          ((item.deviceType && item.deviceType !== 'unknown'
            ? item.deviceType
            : prev?.deviceType ?? 'unknown') as DeviceType),
        isGateway: Boolean(payload.gatewayIp && resolvedIp === payload.gatewayIp),
      });

      const id = prev?.id ?? serverSession.nextIds.device++;
      const row: SessionDeviceRow = {
        id,
        macAddress: normalizedMac,
        tempIdentifier: normalizedMac ? null : fallbackTempId,
        currentIp: resolvedIp,
        hostname: resolvedHostname,
        customName: prev?.customName ?? null,
        manufacturer: classified.manufacturer,
        model: classified.model,
        deviceType: classified.deviceType,
        status: item.status as DeviceStatus,
        consecutiveFailures: item.status === 'online' ? 0 : 1,
        isTrusted: prev?.isTrusted ?? false,
        isBlocked: prev?.isBlocked ?? false,
        discoveryMethod: item.discoveryMethod as DiscoveryMethod,
        notes: prev?.notes ?? null,
        firstSeenAt: prev?.firstSeenAt ?? item.seenAt,
        lastSeenAt: item.seenAt,
        createdAt: prev?.createdAt ?? item.seenAt,
        updatedAt: now,
      };
      nextDevices.push(row);

      if (prev) {
        updatedCount += 1;
      } else {
        createdCount += 1;
        serverSession.deviceConnections.unshift({
          id: serverSession.nextIds.connection++,
          deviceId: id,
          ipAddress: row.currentIp,
          status: row.status === 'online' ? 'online' : 'offline',
          discoveryMethod: row.discoveryMethod,
          connectedAt: item.seenAt,
          disconnectedAt: null,
        });
        pushSessionNetworkEvent({
          eventType: 'device_discovered',
          severity: 'info',
          title: `New device discovered: ${row.hostname || row.currentIp || row.macAddress || 'Unknown'}`,
          description: `Discovered via ${row.discoveryMethod}${row.macAddress ? ` (${row.macAddress})` : ''}.`,
          deviceId: id,
          metadata: {
            ipAddress: row.currentIp,
            macAddress: row.macAddress,
            manufacturer: row.manufacturer,
          },
        });
        newlyDiscovered.push(toPublicDevice(row));
      }
    }

    const activeIds = new Set(nextDevices.map((d) => d.id));
    serverSession.devices = nextDevices;
    serverSession.deviceConnections = serverSession.deviceConnections.filter((c) =>
      activeIds.has(c.deviceId)
    );
  } else {
    for (const item of payload.devices) {
      const normalizedMac = normalizeMacAddress(item.macAddress);
      const fallbackTempId =
        item.tempIdentifier ?? (item.ipAddress ? `ip:${item.ipAddress}` : null);

      let existing = normalizedMac
        ? serverSession.devices.find((d) => d.macAddress === normalizedMac)
        : undefined;

      if (!existing && fallbackTempId) {
        existing = serverSession.devices.find((d) => d.tempIdentifier === fallbackTempId);
      }

      if (!existing && normalizedMac && item.ipAddress) {
        existing = serverSession.devices.find((d) => d.tempIdentifier === `ip:${item.ipAddress}`);
      }

      if (existing) {
        seenDeviceIds.add(existing.id);

        const prevStatus = existing.status;
        const isOnlineReport = item.status === 'online';
        const nextFailures = isOnlineReport ? 0 : existing.consecutiveFailures + 1;
        const nextStatus: DeviceStatus = isOnlineReport
          ? 'online'
          : nextFailures >= offlineThreshold
            ? 'offline'
            : 'unreachable';

        const upgradedMac = normalizedMac ?? existing.macAddress;
        existing.macAddress = upgradedMac;
        existing.tempIdentifier = upgradedMac ? null : existing.tempIdentifier ?? fallbackTempId;
        existing.currentIp = item.ipAddress ?? existing.currentIp;
        existing.hostname = item.hostname ?? existing.hostname;
        const enriched = classifyNetworkDevice({
          ipAddress: existing.currentIp,
          macAddress: upgradedMac,
          hostname: existing.hostname,
          manufacturer: item.manufacturer ?? existing.manufacturer,
          model: item.model ?? existing.model,
          deviceType: existing.deviceType !== 'unknown' ? existing.deviceType : (item.deviceType as DeviceType),
          isGateway: Boolean(payload.gatewayIp && existing.currentIp === payload.gatewayIp),
        });
        existing.manufacturer = enriched.manufacturer;
        existing.model = enriched.model;
        if (existing.deviceType === 'unknown') {
          existing.deviceType = enriched.deviceType;
        }
        existing.status = nextStatus;
        existing.consecutiveFailures = nextFailures;
        if (isOnlineReport) {
          existing.lastSeenAt = item.seenAt;
        }
        existing.updatedAt = now;

        const mapped = toPublicDevice(existing);
        if (prevStatus !== 'online' && nextStatus === 'online') {
          serverSession.deviceConnections.unshift({
            id: serverSession.nextIds.connection++,
            deviceId: existing.id,
            ipAddress: existing.currentIp,
            status: 'online',
            discoveryMethod: item.discoveryMethod,
            connectedAt: item.seenAt,
            disconnectedAt: null,
          });
          pushSessionNetworkEvent({
            eventType: 'device_online',
            severity: 'info',
            title: `Device online: ${existing.customName || existing.hostname || existing.currentIp || existing.macAddress}`,
            deviceId: existing.id,
            metadata: { ipAddress: existing.currentIp, macAddress: existing.macAddress },
          });
          cameOnline.push(mapped);
        } else if (prevStatus !== 'offline' && nextStatus === 'offline') {
          for (const conn of serverSession.deviceConnections) {
            if (conn.deviceId === existing.id && !conn.disconnectedAt) {
              conn.disconnectedAt = now;
              conn.status = 'offline';
            }
          }
          pushSessionNetworkEvent({
            eventType: 'device_offline',
            severity: 'warning',
            title: `Device offline: ${existing.customName || existing.hostname || existing.currentIp || existing.macAddress}`,
            deviceId: existing.id,
            metadata: { ipAddress: existing.currentIp, macAddress: existing.macAddress },
          });
          wentOffline.push(mapped);
        }

        updatedCount += 1;
      } else {
        const id = serverSession.nextIds.device++;
        const resolvedIp = item.ipAddress ?? null;
        const resolvedHostname = item.hostname ?? null;
        const classified = classifyNetworkDevice({
          ipAddress: resolvedIp,
          macAddress: normalizedMac,
          hostname: resolvedHostname,
          manufacturer: item.manufacturer,
          model: item.model,
          deviceType: (item.deviceType ?? 'unknown') as DeviceType,
          isGateway: Boolean(payload.gatewayIp && resolvedIp === payload.gatewayIp),
        });
        const inserted: SessionDeviceRow = {
          id,
          macAddress: normalizedMac,
          tempIdentifier: normalizedMac ? null : fallbackTempId,
          currentIp: resolvedIp,
          hostname: resolvedHostname,
          customName: null,
          manufacturer: classified.manufacturer,
          model: classified.model,
          deviceType: classified.deviceType,
          status: item.status as DeviceStatus,
          consecutiveFailures: item.status === 'online' ? 0 : 1,
          isTrusted: false,
          isBlocked: false,
          discoveryMethod: item.discoveryMethod as DiscoveryMethod,
          notes: null,
          firstSeenAt: item.seenAt,
          lastSeenAt: item.seenAt,
          createdAt: item.seenAt,
          updatedAt: now,
        };
        serverSession.devices.unshift(inserted);
        seenDeviceIds.add(id);

        serverSession.deviceConnections.unshift({
          id: serverSession.nextIds.connection++,
          deviceId: id,
          ipAddress: inserted.currentIp,
          status: inserted.status === 'online' ? 'online' : 'offline',
          discoveryMethod: inserted.discoveryMethod,
          connectedAt: item.seenAt,
          disconnectedAt: null,
        });

        pushSessionNetworkEvent({
          eventType: 'device_discovered',
          severity: 'info',
          title: `New device discovered: ${inserted.hostname || inserted.currentIp || inserted.macAddress || 'Unknown'}`,
          description: `Discovered via ${inserted.discoveryMethod}${inserted.macAddress ? ` (${inserted.macAddress})` : ''}.`,
          deviceId: id,
          metadata: {
            ipAddress: inserted.currentIp,
            macAddress: inserted.macAddress,
            manufacturer: inserted.manufacturer,
          },
        });

        if (!inserted.isTrusted) {
          pushSessionNetworkEvent({
            eventType: 'unknown_device_detected',
            severity: 'warning',
            title: `Unknown device detected: ${inserted.hostname || inserted.currentIp || inserted.macAddress || 'Unidentified'}`,
            deviceId: id,
          });
        }

        newlyDiscovered.push(toPublicDevice(inserted));
        createdCount += 1;
      }
    }

    for (const dev of serverSession.devices) {
      if (seenDeviceIds.has(dev.id) || dev.status === 'offline') continue;
      const nextFailures = dev.consecutiveFailures + 1;
      const nextStatus: DeviceStatus =
        nextFailures >= offlineThreshold ? 'offline' : 'unreachable';
      dev.consecutiveFailures = nextFailures;
      dev.status = nextStatus;
      dev.updatedAt = now;

      if (nextStatus === 'offline') {
        for (const conn of serverSession.deviceConnections) {
          if (conn.deviceId === dev.id && !conn.disconnectedAt) {
            conn.disconnectedAt = now;
            conn.status = 'offline';
          }
        }
        pushSessionNetworkEvent({
          eventType: 'device_offline',
          severity: 'warning',
          title: `Device offline: ${dev.customName || dev.hostname || dev.currentIp || dev.macAddress}`,
          deviceId: dev.id,
        });
        wentOffline.push(toPublicDevice(dev));
      }
    }
  }

  if (serverSession.deviceConnections.length > 1000) {
    serverSession.deviceConnections.length = 1000;
  }

  const io = getSocketServer();
  if (io) {
    for (const dev of newlyDiscovered) io.emit(SOCKET_EVENTS.DEVICE_DISCOVERED, dev);
    for (const dev of cameOnline) io.emit(SOCKET_EVENTS.DEVICE_ONLINE, dev);
    for (const dev of wentOffline) io.emit(SOCKET_EVENTS.DEVICE_OFFLINE, dev);
  }

  return { createdCount, updatedCount };
}
