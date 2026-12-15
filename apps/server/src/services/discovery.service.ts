import { eq, isNull, and } from 'drizzle-orm';
import {
  DEFAULT_MONITORING_INTERVALS,
  SOCKET_EVENTS,
  normalizeMacAddress,
} from '@netwatch/shared';
import { db } from '../db/index.js';
import { deviceConnections, devices, networkEvents } from '../db/schema/index.js';
import { getSocketServer } from '../sockets/index.js';
import { getMonitoringSettings } from './settings.service.js';

export interface DiscoveryBatchInput {
  agentId: string;
  subnetCidr?: string;
  gatewayIp?: string | null;
  devices: Array<{
    macAddress?: string | null;
    tempIdentifier?: string | null;
    ipAddress?: string | null;
    hostname?: string | null;
    manufacturer?: string | null;
    deviceType?: string;
    status: 'online' | 'unreachable' | 'offline' | 'unknown';
    discoveryMethod: string;
    seenAt: string;
  }>;
}

export async function processDiscoveryBatch(payload: DiscoveryBatchInput) {
  const settings = await getMonitoringSettings();
  const offlineThreshold: number =
    settings.consecutiveFailuresForOffline ??
    DEFAULT_MONITORING_INTERVALS.consecutiveFailuresForOffline;

  let createdCount = 0;
  let updatedCount = 0;
  const newlyDiscovered: Array<typeof devices.$inferSelect> = [];
  const cameOnline: Array<typeof devices.$inferSelect> = [];
  const wentOffline: Array<typeof devices.$inferSelect> = [];

  const seenDeviceIds = new Set<number>();

  db.transaction((tx) => {
    const now = new Date().toISOString();

    for (const item of payload.devices) {
      const normalizedMac = normalizeMacAddress(item.macAddress);
      const fallbackTempId = item.tempIdentifier ?? (item.ipAddress ? `ip:${item.ipAddress}` : null);

      // 1. Primary lookup by normalized MAC address
      let existing = normalizedMac
        ? tx.select().from(devices).where(eq(devices.macAddress, normalizedMac)).get()
        : undefined;

      // 2. Fallback lookup by temporary identifier (e.g. ip:192.168.0.x) to upgrade without duplicating
      if (!existing && fallbackTempId) {
        existing = tx
          .select()
          .from(devices)
          .where(eq(devices.tempIdentifier, fallbackTempId))
          .get();
      }

      // 3. Also check if an un-MAC'd temp record exists for this IP when a MAC is now discovered
      if (!existing && normalizedMac && item.ipAddress) {
        existing = tx
          .select()
          .from(devices)
          .where(eq(devices.tempIdentifier, `ip:${item.ipAddress}`))
          .get();
      }

      if (existing) {
        seenDeviceIds.add(existing.id);

        const isOnlineReport = item.status === 'online';
        const nextFailures = isOnlineReport ? 0 : existing.consecutiveFailures + 1;
        const nextStatus: 'online' | 'unreachable' | 'offline' | 'unknown' = isOnlineReport
          ? 'online'
          : nextFailures >= offlineThreshold
            ? 'offline'
            : 'unreachable';

        const upgradedMac = normalizedMac ?? existing.macAddress;
        const updated = tx
          .update(devices)
          .set({
            macAddress: upgradedMac,
            tempIdentifier: upgradedMac ? null : existing.tempIdentifier ?? fallbackTempId,
            currentIp: item.ipAddress ?? existing.currentIp,
            hostname: item.hostname ?? existing.hostname,
            manufacturer: item.manufacturer ?? existing.manufacturer,
            deviceType:
              existing.deviceType === 'unknown' && item.deviceType
                ? item.deviceType
                : existing.deviceType,
            status: nextStatus,
            consecutiveFailures: nextFailures,
            lastSeenAt: isOnlineReport ? item.seenAt : existing.lastSeenAt,
            updatedAt: now,
          })
          .where(eq(devices.id, existing.id))
          .returning()
          .get();

        if (existing.status !== 'online' && nextStatus === 'online') {
          tx.insert(deviceConnections)
            .values({
              deviceId: existing.id,
              ipAddress: updated.currentIp,
              status: 'online',
              discoveryMethod: item.discoveryMethod,
              connectedAt: item.seenAt,
            })
            .run();

          tx.insert(networkEvents)
            .values({
              eventType: 'device_online',
              severity: 'info',
              title: `Device online: ${updated.customName || updated.hostname || updated.currentIp || updated.macAddress}`,
              deviceId: updated.id,
              metadataJson: JSON.stringify({
                ipAddress: updated.currentIp,
                macAddress: updated.macAddress,
              }),
            })
            .run();

          cameOnline.push(updated);
        } else if (existing.status !== 'offline' && nextStatus === 'offline') {
          tx.update(deviceConnections)
            .set({ disconnectedAt: now, status: 'offline' })
            .where(
              and(
                eq(deviceConnections.deviceId, existing.id),
                isNull(deviceConnections.disconnectedAt)
              )
            )
            .run();

          tx.insert(networkEvents)
            .values({
              eventType: 'device_offline',
              severity: 'warning',
              title: `Device offline: ${updated.customName || updated.hostname || updated.currentIp || updated.macAddress}`,
              deviceId: updated.id,
              metadataJson: JSON.stringify({
                ipAddress: updated.currentIp,
                macAddress: updated.macAddress,
              }),
            })
            .run();

          wentOffline.push(updated);
        }

        updatedCount += 1;
      } else {
        const inserted = tx
          .insert(devices)
          .values({
            macAddress: normalizedMac,
            tempIdentifier: normalizedMac ? null : fallbackTempId,
            currentIp: item.ipAddress ?? null,
            hostname: item.hostname ?? null,
            manufacturer: item.manufacturer ?? null,
            deviceType: item.deviceType ?? 'unknown',
            status: item.status,
            consecutiveFailures: item.status === 'online' ? 0 : 1,
            discoveryMethod: item.discoveryMethod,
            firstSeenAt: item.seenAt,
            lastSeenAt: item.seenAt,
          })
          .returning()
          .get();

        seenDeviceIds.add(inserted.id);

        tx.insert(deviceConnections)
          .values({
            deviceId: inserted.id,
            ipAddress: inserted.currentIp,
            status: inserted.status,
            discoveryMethod: inserted.discoveryMethod,
            connectedAt: item.seenAt,
          })
          .run();

        tx.insert(networkEvents)
          .values({
            eventType: 'device_discovered',
            severity: 'info',
            title: `New device discovered: ${inserted.hostname || inserted.currentIp || inserted.macAddress || 'Unknown'}`,
            description: `Discovered via ${inserted.discoveryMethod}${inserted.macAddress ? ` (${inserted.macAddress})` : ''}.`,
            deviceId: inserted.id,
            metadataJson: JSON.stringify({
              ipAddress: inserted.currentIp,
              macAddress: inserted.macAddress,
              manufacturer: inserted.manufacturer,
            }),
          })
          .run();

        if (!inserted.isTrusted) {
          tx.insert(networkEvents)
            .values({
              eventType: 'unknown_device_detected',
              severity: 'warning',
              title: `Unknown device detected: ${inserted.hostname || inserted.currentIp || inserted.macAddress || 'Unidentified'}`,
              deviceId: inserted.id,
            })
            .run();
        }

        newlyDiscovered.push(inserted);
        createdCount += 1;
      }
    }

    // Mark previously active devices absent from this full scan as unreachable/offline
    const allKnown = tx.select().from(devices).all();
    for (const dev of allKnown) {
      if (seenDeviceIds.has(dev.id)) continue;
      if (dev.status === 'offline') continue;

      const nextFailures = dev.consecutiveFailures + 1;
      const nextStatus = nextFailures >= offlineThreshold ? 'offline' : 'unreachable';

      const updated = tx
        .update(devices)
        .set({
          consecutiveFailures: nextFailures,
          status: nextStatus,
          updatedAt: now,
        })
        .where(eq(devices.id, dev.id))
        .returning()
        .get();

      if (nextStatus === 'offline') {
        tx.update(deviceConnections)
          .set({ disconnectedAt: now, status: 'offline' })
          .where(
            and(eq(deviceConnections.deviceId, dev.id), isNull(deviceConnections.disconnectedAt))
          )
          .run();

        tx.insert(networkEvents)
          .values({
            eventType: 'device_offline',
            severity: 'warning',
            title: `Device offline: ${updated.customName || updated.hostname || updated.currentIp || updated.macAddress}`,
            deviceId: updated.id,
          })
          .run();

        wentOffline.push(updated);
      }
    }
  });

  const io = getSocketServer();
  if (io) {
    for (const dev of newlyDiscovered) io.emit(SOCKET_EVENTS.DEVICE_DISCOVERED, dev);
    for (const dev of cameOnline) io.emit(SOCKET_EVENTS.DEVICE_ONLINE, dev);
    for (const dev of wentOffline) io.emit(SOCKET_EVENTS.DEVICE_OFFLINE, dev);
  }

  return { createdCount, updatedCount };
}
