import {
  DEFAULT_MONITORING_INTERVALS,
  SOCKET_EVENTS,
  classifyNetworkDevice,
  normalizeMacAddress,
  type DeviceStatus,
  type DeviceType,
  type DiscoveryMethod,
  type NetworkDevice,
  type NetworkEventRecord,
  type NetworkOverview,
  type RouterStatus,
} from '@netwatch/shared';

type BandwidthCoverage = 'router_wan' | 'host_interface' | 'unavailable';
import {
  getMobileTrafficCounters,
  isTauriRuntime,
  probeConnectivityTargetsNative,
  scanLanSubnetNative,
} from '../lib/desktop';
import { detectLocalNetworkInterfaces, selectPrimaryNetworkInterface } from '../services/network-interface';
import { standaloneEventBus } from './eventBus';
import {
  getStandaloneSessionEpoch,
  getStandaloneState,
  hasStandaloneCredentials,
  mutateStandaloneState,
  type StandaloneDeviceRow,
  type StandaloneMetricRow,
} from './storage';

export interface StandaloneDiscoveredDeviceInput {
  macAddress?: string | null;
  tempIdentifier?: string | null;
  ipAddress?: string | null;
  hostname?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  deviceType?: DeviceType;
  status: DeviceStatus;
  discoveryMethod: DiscoveryMethod;
  seenAt: string;
}

export interface StandaloneMetricInput {
  target: string;
  targetType: 'gateway' | 'external_dns' | 'external_http' | 'host_interface' | 'router_wan';
  latencyMs: number | null;
  packetLossPercent: number;
  isReachable: boolean;
  rxBytes?: number | null;
  txBytes?: number | null;
  rxRateBps?: number | null;
  txRateBps?: number | null;
  measurementSource: string;
  measuredAt: string;
}

export class StandaloneApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'StandaloneApiError';
  }
}

function sumCounterDeltas(
  samples: Array<{ rxBytes: number | null; txBytes: number | null }>
): { rxTotal: number; txTotal: number } {
  let rxTotal = 0;
  let txTotal = 0;
  let prevRx: number | null = null;
  let prevTx: number | null = null;

  for (const s of samples) {
    if (s.rxBytes !== null) {
      if (prevRx !== null && s.rxBytes >= prevRx) {
        rxTotal += s.rxBytes - prevRx;
      }
      prevRx = s.rxBytes;
    }
    if (s.txBytes !== null) {
      if (prevTx !== null && s.txBytes >= prevTx) {
        txTotal += s.txBytes - prevTx;
      }
      prevTx = s.txBytes;
    }
  }

  return { rxTotal, txTotal };
}

function toPublicDevice(row: NetworkDevice): NetworkDevice {
  return {
    id: row.id,
    macAddress: row.macAddress,
    tempIdentifier: row.tempIdentifier,
    currentIp: row.currentIp,
    hostname: row.hostname,
    customName: row.customName,
    manufacturer: row.manufacturer,
    model: row.model ?? null,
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

export function buildStandaloneRouterStatus(
  router: NonNullable<Awaited<ReturnType<typeof getStandaloneState>>['router']>
): RouterStatus {
  return {
    id: router.id,
    name: router.name,
    brand: router.brand,
    model: router.model,
    firmwareVersion: router.firmwareVersion,
    detectedBanner: router.detectedBanner,
    ipAddress: router.ipAddress,
    macAddress: router.macAddress,
    adapterType: router.adapterType,
    httpPort: router.httpPort,
    httpsPort: router.httpsPort,
    hasCredentials: hasStandaloneCredentials(router),
    isReachable: router.isReachable,
    httpAdminReachable: router.httpAdminReachable,
    httpsAdminReachable: router.httpsAdminReachable,
    latencyMs: router.lastLatencyMs,
    lastCheckedAt: router.lastCheckedAt,
    capabilities: router.capabilities,
    limitationReason: router.limitationReason,
  };
}

export async function standaloneProcessDiscoveryBatch(
  incomingDevices: StandaloneDiscoveredDeviceInput[],
  options: { markAbsentAsOffline?: boolean; replaceAll?: boolean } = {}
): Promise<{ createdCount: number; updatedCount: number }> {
  const eventsToEmit: Array<{ event: string; payload: unknown }> = [];

  const counts = await mutateStandaloneState((state) => {
    const offlineThreshold =
      state.monitoringSettings.consecutiveFailuresForOffline ||
      DEFAULT_MONITORING_INTERVALS.consecutiveFailuresForOffline;
    const now = new Date().toISOString();

    let createdCount = 0;
    let updatedCount = 0;
    const seenIds = new Set<number>();

    const pushEvent = (
      eventType: NetworkEventRecord['eventType'],
      severity: NetworkEventRecord['severity'],
      title: string,
      description: string | null,
      deviceId: number | null,
      metadata: Record<string, unknown> | null = null
    ) => {
      const ev: NetworkEventRecord = {
        id: state.nextIds.event++,
        eventType,
        severity,
        title,
        description,
        deviceId,
        metadata,
        createdAt: now,
      };
      state.networkEvents.unshift(ev);
      if (state.networkEvents.length > 500) {
        state.networkEvents.length = 500;
      }
    };

    if (options.replaceAll) {
      const previousByMac = new Map<string, StandaloneDeviceRow>();
      const previousByTemp = new Map<string, StandaloneDeviceRow>();
      for (const dev of state.devices) {
        if (dev.macAddress) previousByMac.set(dev.macAddress, dev);
        if (dev.tempIdentifier) previousByTemp.set(dev.tempIdentifier, dev);
      }

      const nextDevices: StandaloneDeviceRow[] = [];
      const findInBatch = (mac: string | null, tempId: string | null, ip: string | null) => {
        let match = mac ? nextDevices.find((d) => d.macAddress === mac) : undefined;
        if (!match && tempId) {
          match = nextDevices.find((d) => d.tempIdentifier === tempId);
        }
        if (!match && mac && ip) {
          match = nextDevices.find((d) => d.tempIdentifier === `ip:${ip}`);
        }
        return match;
      };

      for (const item of incomingDevices) {
        const normalizedMac = normalizeMacAddress(item.macAddress);
        const fallbackTempId =
          item.tempIdentifier ?? (item.ipAddress ? `ip:${item.ipAddress}` : null);
        const existingInBatch = findInBatch(normalizedMac, fallbackTempId, item.ipAddress ?? null);
        if (existingInBatch) {
          const upgradedMac = normalizedMac ?? existingInBatch.macAddress;
          existingInBatch.macAddress = upgradedMac;
          existingInBatch.tempIdentifier = upgradedMac
            ? null
            : existingInBatch.tempIdentifier ?? fallbackTempId;
          existingInBatch.currentIp = item.ipAddress ?? existingInBatch.currentIp;
          existingInBatch.hostname = item.hostname ?? existingInBatch.hostname;
          const classifiedBatch = classifyNetworkDevice({
            ipAddress: existingInBatch.currentIp,
            macAddress: upgradedMac,
            hostname: existingInBatch.hostname,
            manufacturer: item.manufacturer ?? existingInBatch.manufacturer,
            model: item.model ?? existingInBatch.model,
            deviceType:
              item.deviceType && item.deviceType !== 'unknown'
                ? item.deviceType
                : existingInBatch.deviceType,
          });
          existingInBatch.manufacturer = classifiedBatch.manufacturer;
          existingInBatch.model = classifiedBatch.model;
          if (existingInBatch.deviceType === 'unknown') {
            existingInBatch.deviceType = classifiedBatch.deviceType;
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
            item.deviceType && item.deviceType !== 'unknown'
              ? item.deviceType
              : prev?.deviceType ?? 'unknown',
        });

        const id = prev?.id ?? state.nextIds.device++;
        const inserted: StandaloneDeviceRow = {
          id,
          macAddress: normalizedMac,
          tempIdentifier: normalizedMac ? null : fallbackTempId,
          currentIp: resolvedIp,
          hostname: resolvedHostname,
          customName: prev?.customName ?? null,
          manufacturer: classified.manufacturer,
          model: classified.model,
          deviceType: classified.deviceType,
          status: item.status,
          consecutiveFailures: item.status === 'online' ? 0 : 1,
          isTrusted: prev?.isTrusted ?? false,
          isBlocked: prev?.isBlocked ?? false,
          discoveryMethod: item.discoveryMethod,
          notes: prev?.notes ?? null,
          firstSeenAt: prev?.firstSeenAt ?? item.seenAt,
          lastSeenAt: item.seenAt,
          createdAt: prev?.createdAt ?? item.seenAt,
          updatedAt: now,
        };
        nextDevices.push(inserted);

        if (prev) {
          updatedCount += 1;
        } else {
          createdCount += 1;
          pushEvent(
            'device_discovered',
            'info',
            `New device discovered: ${inserted.hostname || inserted.currentIp || inserted.macAddress || 'Unknown'}`,
            `Discovered via ${inserted.discoveryMethod}${inserted.macAddress ? ` (${inserted.macAddress})` : ''}.`,
            id,
            {
              ipAddress: inserted.currentIp,
              macAddress: inserted.macAddress,
              manufacturer: inserted.manufacturer,
            }
          );
          eventsToEmit.push({
            event: SOCKET_EVENTS.DEVICE_DISCOVERED,
            payload: toPublicDevice(inserted),
          });
        }
      }

      const nextDeviceIds = new Set(nextDevices.map((d) => d.id));
      state.devices = nextDevices;
      state.deviceConnections = state.deviceConnections.filter((c) => nextDeviceIds.has(c.deviceId));
      return { createdCount, updatedCount };
    }

    for (const item of incomingDevices) {
      const normalizedMac = normalizeMacAddress(item.macAddress);
      const fallbackTempId =
        item.tempIdentifier ?? (item.ipAddress ? `ip:${item.ipAddress}` : null);

      let existing = normalizedMac
        ? state.devices.find((d) => d.macAddress === normalizedMac)
        : undefined;

      if (!existing && fallbackTempId) {
        existing = state.devices.find((d) => d.tempIdentifier === fallbackTempId);
      }

      if (!existing && normalizedMac && item.ipAddress) {
        existing = state.devices.find((d) => d.tempIdentifier === `ip:${item.ipAddress}`);
      }

      if (existing) {
        seenIds.add(existing.id);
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
        const classifiedExisting = classifyNetworkDevice({
          ipAddress: existing.currentIp,
          macAddress: upgradedMac,
          hostname: existing.hostname,
          manufacturer: item.manufacturer ?? existing.manufacturer,
          model: item.model ?? existing.model,
          deviceType:
            existing.deviceType !== 'unknown' ? existing.deviceType : item.deviceType,
        });
        existing.manufacturer = classifiedExisting.manufacturer;
        existing.model = classifiedExisting.model;
        if (existing.deviceType === 'unknown') {
          existing.deviceType = classifiedExisting.deviceType;
        }
        existing.status = nextStatus;
        existing.consecutiveFailures = nextFailures;
        if (isOnlineReport) {
          existing.lastSeenAt = item.seenAt;
        }
        existing.updatedAt = now;

        if (prevStatus !== 'online' && nextStatus === 'online') {
          state.deviceConnections.unshift({
            id: state.nextIds.connection++,
            deviceId: existing.id,
            ipAddress: existing.currentIp,
            status: 'online',
            discoveryMethod: item.discoveryMethod,
            connectedAt: item.seenAt,
            disconnectedAt: null,
          });
          pushEvent(
            'device_online',
            'info',
            `Device online: ${existing.customName || existing.hostname || existing.currentIp || existing.macAddress}`,
            null,
            existing.id,
            { ipAddress: existing.currentIp, macAddress: existing.macAddress }
          );
          eventsToEmit.push({ event: SOCKET_EVENTS.DEVICE_ONLINE, payload: toPublicDevice(existing) });
        } else if (prevStatus !== 'offline' && nextStatus === 'offline') {
          for (const conn of state.deviceConnections) {
            if (conn.deviceId === existing.id && !conn.disconnectedAt) {
              conn.disconnectedAt = now;
              conn.status = 'offline';
            }
          }
          pushEvent(
            'device_offline',
            'warning',
            `Device offline: ${existing.customName || existing.hostname || existing.currentIp || existing.macAddress}`,
            null,
            existing.id,
            { ipAddress: existing.currentIp, macAddress: existing.macAddress }
          );
          eventsToEmit.push({ event: SOCKET_EVENTS.DEVICE_OFFLINE, payload: toPublicDevice(existing) });
        }

        updatedCount += 1;
      } else {
        const id = state.nextIds.device++;
        const resolvedHostname = item.hostname ?? null;
        const classifiedNew = classifyNetworkDevice({
          ipAddress: item.ipAddress ?? null,
          macAddress: normalizedMac,
          hostname: resolvedHostname,
          manufacturer: item.manufacturer,
          model: item.model,
          deviceType: item.deviceType ?? 'unknown',
        });
        const inserted: StandaloneDeviceRow = {
          id,
          macAddress: normalizedMac,
          tempIdentifier: normalizedMac ? null : fallbackTempId,
          currentIp: item.ipAddress ?? null,
          hostname: resolvedHostname,
          customName: null,
          manufacturer: classifiedNew.manufacturer,
          model: classifiedNew.model,
          deviceType: classifiedNew.deviceType,
          status: item.status,
          consecutiveFailures: item.status === 'online' ? 0 : 1,
          isTrusted: false,
          isBlocked: false,
          discoveryMethod: item.discoveryMethod,
          notes: null,
          firstSeenAt: item.seenAt,
          lastSeenAt: item.seenAt,
          createdAt: item.seenAt,
          updatedAt: now,
        };
        state.devices.unshift(inserted);
        seenIds.add(id);

        state.deviceConnections.unshift({
          id: state.nextIds.connection++,
          deviceId: id,
          ipAddress: inserted.currentIp,
          status: inserted.status,
          discoveryMethod: inserted.discoveryMethod,
          connectedAt: item.seenAt,
          disconnectedAt: null,
        });

        pushEvent(
          'device_discovered',
          'info',
          `New device discovered: ${inserted.hostname || inserted.currentIp || inserted.macAddress || 'Unknown'}`,
          `Discovered via ${inserted.discoveryMethod}${inserted.macAddress ? ` (${inserted.macAddress})` : ''}.`,
          id,
          {
            ipAddress: inserted.currentIp,
            macAddress: inserted.macAddress,
            manufacturer: inserted.manufacturer,
          }
        );
        if (!inserted.isTrusted) {
          pushEvent(
            'unknown_device_detected',
            'warning',
            `Unknown device detected: ${inserted.hostname || inserted.currentIp || inserted.macAddress || 'Unidentified'}`,
            null,
            id
          );
        }

        eventsToEmit.push({
          event: SOCKET_EVENTS.DEVICE_DISCOVERED,
          payload: toPublicDevice(inserted),
        });
        createdCount += 1;
      }
    }

    if (options.markAbsentAsOffline !== false) {
      for (const dev of state.devices) {
        if (seenIds.has(dev.id) || dev.status === 'offline') continue;
        const nextFailures = dev.consecutiveFailures + 1;
        const nextStatus: DeviceStatus =
          nextFailures >= offlineThreshold ? 'offline' : 'unreachable';
        dev.consecutiveFailures = nextFailures;
        dev.status = nextStatus;
        dev.updatedAt = now;

        if (nextStatus === 'offline') {
          for (const conn of state.deviceConnections) {
            if (conn.deviceId === dev.id && !conn.disconnectedAt) {
              conn.disconnectedAt = now;
              conn.status = 'offline';
            }
          }
          pushEvent(
            'device_offline',
            'warning',
            `Device offline: ${dev.customName || dev.hostname || dev.currentIp || dev.macAddress}`,
            null,
            dev.id
          );
          eventsToEmit.push({ event: SOCKET_EVENTS.DEVICE_OFFLINE, payload: toPublicDevice(dev) });
        }
      }
    }

    if (state.deviceConnections.length > 1000) {
      state.deviceConnections.length = 1000;
    }

    return { createdCount, updatedCount };
  });

  for (const item of eventsToEmit) {
    standaloneEventBus.emit(item.event, item.payload);
  }
  return counts;
}

export async function standaloneProcessMetricsBatch(
  metrics: StandaloneMetricInput[]
): Promise<{ inserted: number }> {
  if (metrics.length === 0) return { inserted: 0 };

  const eventsToEmit: Array<{ event: string; payload: unknown }> = [];

  const result = await mutateStandaloneState((state) => {
    const previousExternal = state.networkMetrics
      .filter((m) => m.targetType === 'external_dns' || m.targetType === 'external_http')
      .slice(-5);

    const wasInternetConnected =
      previousExternal.length === 0 ? true : previousExternal.some((m) => m.isReachable);
    const wasRouterReachable = state.router ? state.router.isReachable : true;

    const gatewayMetrics = metrics.filter((m) => m.targetType === 'gateway');
    const externalMetrics = metrics.filter(
      (m) => m.targetType === 'external_dns' || m.targetType === 'external_http'
    );

    const isGatewayNowReachable =
      gatewayMetrics.length > 0 ? gatewayMetrics.some((m) => m.isReachable) : wasRouterReachable;
    const isInternetNowConnected =
      externalMetrics.length > 0 ? externalMetrics.some((m) => m.isReachable) : wasInternetConnected;

    for (const m of metrics) {
      const row: StandaloneMetricRow = {
        id: state.nextIds.metric++,
        target: m.target,
        targetType: m.targetType,
        latencyMs: m.latencyMs,
        packetLossPercent: m.packetLossPercent,
        isReachable: m.isReachable,
        rxBytes: m.rxBytes ?? null,
        txBytes: m.txBytes ?? null,
        rxRateBps: m.rxRateBps ?? null,
        txRateBps: m.txRateBps ?? null,
        measurementSource: m.measurementSource,
        measuredAt: m.measuredAt,
      };
      state.networkMetrics.push(row);
    }

    const retentionMs = (state.monitoringSettings.retentionDays || 30) * 24 * 60 * 60 * 1000;
    const cutoffIso = new Date(Date.now() - retentionMs).toISOString();
    if (state.networkMetrics.length > 2500) {
      state.networkMetrics = state.networkMetrics
        .filter((m) => m.measuredAt >= cutoffIso)
        .slice(-2500);
    }

    const now = new Date().toISOString();
    if (state.router && gatewayMetrics.length > 0) {
      const latestGw = gatewayMetrics[gatewayMetrics.length - 1];
      state.router.isReachable = isGatewayNowReachable;
      state.router.lastLatencyMs =
        latestGw.latencyMs !== null ? Math.round(latestGw.latencyMs) : null;
      state.router.lastCheckedAt = latestGw.measuredAt;
      state.router.updatedAt = now;

      if (wasRouterReachable && !isGatewayNowReachable) {
        state.networkEvents.unshift({
          id: state.nextIds.event++,
          eventType: 'router_unavailable',
          severity: 'critical',
          title: `Gateway router unreachable (${latestGw.target})`,
          description: `Local gateway failed probe (${latestGw.packetLossPercent}% packet loss).`,
          deviceId: null,
          metadata: null,
          createdAt: now,
        });
        eventsToEmit.push({
          event: SOCKET_EVENTS.ROUTER_STATUS,
          payload: buildStandaloneRouterStatus(state.router),
        });
      } else if (!wasRouterReachable && isGatewayNowReachable) {
        state.networkEvents.unshift({
          id: state.nextIds.event++,
          eventType: 'router_restored',
          severity: 'info',
          title: `Gateway router reachable (${latestGw.target})`,
          description: `Local gateway responded (${latestGw.latencyMs ?? '—'} ms).`,
          deviceId: null,
          metadata: null,
          createdAt: now,
        });
        eventsToEmit.push({
          event: SOCKET_EVENTS.ROUTER_STATUS,
          payload: buildStandaloneRouterStatus(state.router),
        });
      }
    }

    if (externalMetrics.length > 0) {
      if (wasInternetConnected && !isInternetNowConnected) {
        state.networkEvents.unshift({
          id: state.nextIds.event++,
          eventType: 'internet_disconnected',
          severity: 'critical',
          title: 'Internet connectivity lost',
          description: `All ${externalMetrics.length} external monitoring targets became unreachable.`,
          deviceId: null,
          metadata: { targets: externalMetrics.map((m) => m.target) },
          createdAt: now,
        });
        eventsToEmit.push({
          event: SOCKET_EVENTS.NETWORK_DISCONNECTED,
          payload: { measuredAt: metrics[0].measuredAt },
        });
      } else if (!wasInternetConnected && isInternetNowConnected) {
        state.networkEvents.unshift({
          id: state.nextIds.event++,
          eventType: 'internet_restored',
          severity: 'info',
          title: 'Internet connectivity restored',
          description: 'External monitoring targets are reachable again.',
          deviceId: null,
          metadata: null,
          createdAt: now,
        });
        eventsToEmit.push({
          event: SOCKET_EVENTS.NETWORK_RESTORED,
          payload: { measuredAt: metrics[0].measuredAt },
        });
      }
    }

    return { inserted: metrics.length };
  });

  standaloneEventBus.emit(SOCKET_EVENTS.NETWORK_METRICS, metrics);
  for (const item of eventsToEmit) {
    standaloneEventBus.emit(item.event, item.payload);
  }
  return result;
}

let prevTrafficSample: { rxBytes: number; txBytes: number; timestampMs: number } | null = null;
let discoveryActive = false;
let monitoringActive = false;
let discoveryCycleSeq = 0;
let monitoringCycleSeq = 0;

export function resetStandaloneLanEngineState(): void {
  prevTrafficSample = null;
  discoveryActive = false;
  monitoringActive = false;
  discoveryCycleSeq += 1;
  monitoringCycleSeq += 1;
}

export async function runStandaloneDiscoveryCycle(options?: {
  extraRouterDevices?: StandaloneDiscoveredDeviceInput[];
}): Promise<{ createdCount: number; updatedCount: number; scannedCount: number }> {
  if (discoveryActive) return { createdCount: 0, updatedCount: 0, scannedCount: 0 };
  discoveryActive = true;
  const epochAtStart = getStandaloneSessionEpoch();
  const cycleSeq = ++discoveryCycleSeq;

  try {
    const state = await getStandaloneState();
    const interfaces = await detectLocalNetworkInterfaces().catch(() => []);
    const primary = selectPrimaryNetworkInterface(interfaces, null);

    const subnetCidr = primary?.subnetCidr ?? state.networkConfig?.subnetCidr ?? null;
    const localIp = primary?.ipv4Address ?? null;
    const gatewayIp = primary?.gatewayIp ?? state.router?.ipAddress ?? state.networkConfig?.gatewayIp ?? null;

    const batch: StandaloneDiscoveredDeviceInput[] = [];
    const seenIps = new Set<string>();
    const now = new Date().toISOString();

    if (options?.extraRouterDevices) {
      for (const dev of options.extraRouterDevices) {
        batch.push(dev);
        if (dev.ipAddress) seenIps.add(dev.ipAddress);
      }
    }

    if (isTauriRuntime() && subnetCidr) {
      const nativeHosts = await scanLanSubnetNative({
        subnetCidr,
        localIp,
        gatewayIp,
        maxHosts: 254,
      });

      for (const host of nativeHosts) {
        if (seenIps.has(host.ipAddress)) continue;
        seenIps.add(host.ipAddress);

        const isSelf = localIp === host.ipAddress;
        const isGateway = gatewayIp === host.ipAddress;
        const mac = normalizeMacAddress(host.macAddress ?? (isSelf ? primary?.macAddress ?? null : null));
        const method: DiscoveryMethod =
          host.discoveryMethod === 'arp' ? 'arp' : host.discoveryMethod === 'tcp' ? 'tcp' : 'icmp';

        const hostname =
          host.hostname ??
          (isSelf ? 'This Mobile Device' : isGateway ? state.router?.name ?? 'Gateway Router' : null);

        const classified = classifyNetworkDevice({
          ipAddress: host.ipAddress,
          macAddress: mac,
          hostname,
          manufacturer: host.manufacturer,
          model: host.model,
          openPorts: host.openPorts,
          ssdpManufacturer: host.manufacturer,
          ssdpModelName: host.model,
          ssdpDeviceType: host.ssdpDeviceType,
          isGateway,
          isMobileSelf: isSelf,
        });

        batch.push({
          macAddress: mac,
          tempIdentifier: mac ? null : `ip:${host.ipAddress}`,
          ipAddress: host.ipAddress,
          hostname,
          manufacturer: classified.manufacturer,
          model: classified.model,
          deviceType: classified.deviceType,
          status: host.reachable ? 'online' : 'unreachable',
          discoveryMethod: method,
          seenAt: now,
        });
      }
    }

    // Discard stale async responses if session was cleared or superseded mid-scan
    if (getStandaloneSessionEpoch() !== epochAtStart || cycleSeq !== discoveryCycleSeq) {
      return { createdCount: 0, updatedCount: 0, scannedCount: 0 };
    }

    if (batch.length === 0) {
      return { createdCount: 0, updatedCount: 0, scannedCount: 0 };
    }

    const res = await standaloneProcessDiscoveryBatch(batch, {
      replaceAll: true,
    });
    return { ...res, scannedCount: batch.length };
  } finally {
    discoveryActive = false;
  }
}

export async function runStandaloneMonitoringCycle(): Promise<{ inserted: number }> {
  if (monitoringActive) return { inserted: 0 };
  monitoringActive = true;
  const epochAtStart = getStandaloneSessionEpoch();
  const cycleSeq = ++monitoringCycleSeq;

  try {
    const state = await getStandaloneState();
    const interfaces = await detectLocalNetworkInterfaces().catch(() => []);
    const primary = selectPrimaryNetworkInterface(interfaces, null);

    const gatewayIp = primary?.gatewayIp ?? state.router?.ipAddress ?? state.networkConfig?.gatewayIp ?? null;
    const externalTargets = state.monitoringSettings.externalTargets;
    const measuredAt = new Date().toISOString();
    const metrics: StandaloneMetricInput[] = [];

    if (isTauriRuntime()) {
      const probes = await probeConnectivityTargetsNative({
        gatewayIp,
        externalTargets,
      });
      for (const probe of probes) {
        metrics.push({
          target: probe.target,
          targetType: probe.targetType,
          latencyMs: probe.latencyMs,
          packetLossPercent: probe.packetLossPercent,
          isReachable: probe.isReachable,
          measurementSource: probe.measurementSource,
          measuredAt,
        });
      }

      const counters = await getMobileTrafficCounters();
      if (counters) {
        const nowMs = Date.now();
        let rxRateBps: number | null = null;
        let txRateBps: number | null = null;

        if (prevTrafficSample) {
          const dtSec = (nowMs - prevTrafficSample.timestampMs) / 1000;
          if (dtSec > 0.5 && counters.rxBytes >= prevTrafficSample.rxBytes && counters.txBytes >= prevTrafficSample.txBytes) {
            rxRateBps = Math.round(((counters.rxBytes - prevTrafficSample.rxBytes) * 8) / dtSec);
            txRateBps = Math.round(((counters.txBytes - prevTrafficSample.txBytes) * 8) / dtSec);
          }
        }
        prevTrafficSample = {
          rxBytes: counters.rxBytes,
          txBytes: counters.txBytes,
          timestampMs: nowMs,
        };

        metrics.push({
          target: counters.interfaceName,
          targetType: 'host_interface',
          latencyMs: null,
          packetLossPercent: 0,
          isReachable: true,
          rxBytes: counters.rxBytes,
          txBytes: counters.txBytes,
          rxRateBps,
          txRateBps,
          measurementSource: counters.measurementSource,
          measuredAt: counters.measuredAt,
        });
      }
    }

    if (getStandaloneSessionEpoch() !== epochAtStart || cycleSeq !== monitoringCycleSeq) {
      return { inserted: 0 };
    }

    if (metrics.length === 0) {
      return { inserted: 0 };
    }

    return standaloneProcessMetricsBatch(metrics);
  } finally {
    monitoringActive = false;
  }
}

export async function standaloneGetOverview(): Promise<NetworkOverview> {
  const state = await getStandaloneState();
  const onlineDevices = state.devices.filter((d) => d.status === 'online').length;
  const offlineDevices = state.devices.filter((d) => d.status === 'offline').length;
  const unknownDevices = state.devices.filter((d) => !d.isTrusted).length;

  const latestExternal = state.networkMetrics
    .filter((m) => m.targetType === 'external_dns' || m.targetType === 'external_http')
    .slice(-5);

  const internetConnected =
    latestExternal.length > 0 ? latestExternal.some((m) => m.isReachable) : false;

  const reachableExternal = latestExternal.filter((m) => m.isReachable && m.latencyMs !== null);
  const averageLatencyMs =
    reachableExternal.length > 0
      ? Number(
          (
            reachableExternal.reduce((acc, m) => acc + (m.latencyMs ?? 0), 0) /
            reachableExternal.length
          ).toFixed(2)
        )
      : null;

  const packetLossPercent =
    latestExternal.length > 0
      ? Number(
          (
            latestExternal.reduce((acc, m) => acc + m.packetLossPercent, 0) /
            latestExternal.length
          ).toFixed(2)
        )
      : null;

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const metrics24h = state.networkMetrics.filter(
    (m) => m.measuredAt >= since24h && (m.targetType === 'gateway' || m.targetType === 'external_dns')
  );
  const uptimePercent24h =
    metrics24h.length > 0
      ? Number(
          (
            (metrics24h.filter((m) => m.isReachable).length / metrics24h.length) *
            100
          ).toFixed(2)
        )
      : null;

  const bandwidthRows = state.networkMetrics.filter(
    (m) => m.targetType === 'router_wan' || m.targetType === 'host_interface'
  );
  const latestBandwidth = bandwidthRows.length > 0 ? bandwidthRows[bandwidthRows.length - 1] : null;

  return {
    internetConnected,
    routerStatus: state.router ? buildStandaloneRouterStatus(state.router) : null,
    agentConnected: true,
    activeAgentCount: 1,
    totalDevices: state.devices.length,
    onlineDevices,
    offlineDevices,
    unknownDevices,
    downloadRateBps: latestBandwidth?.rxRateBps ?? null,
    uploadRateBps: latestBandwidth?.txRateBps ?? null,
    bandwidthSource: latestBandwidth?.rxRateBps != null ? latestBandwidth.measurementSource : null,
    averageLatencyMs,
    packetLossPercent,
    uptimePercent24h,
    recentEvents: state.networkEvents.slice(0, 10),
  };
}

export async function standaloneGetMonitoringHistory(rangeMinutes = 60) {
  const state = await getStandaloneState();
  const since = new Date(Date.now() - rangeMinutes * 60 * 1000).toISOString();
  const rows = state.networkMetrics
    .filter(
      (r) =>
        r.measuredAt >= since &&
        (r.targetType === 'gateway' ||
          r.targetType === 'external_dns' ||
          r.targetType === 'external_http')
    )
    .slice(-1500);

  const gatewayRows = rows.filter((r) => r.targetType === 'gateway');
  const externalRows = rows.filter((r) => r.targetType !== 'gateway');

  const calcStats = (list: typeof rows) => {
    if (list.length === 0) {
      return { avgLatencyMs: null, avgPacketLossPercent: null, uptimePercent: null, samples: 0 };
    }
    const reachable = list.filter((r) => r.isReachable);
    const withLatency = reachable.filter((r) => r.latencyMs !== null);
    const avgLatencyMs =
      withLatency.length > 0
        ? Number(
            (
              withLatency.reduce((acc, r) => acc + (r.latencyMs ?? 0), 0) / withLatency.length
            ).toFixed(2)
          )
        : null;
    const avgPacketLossPercent = Number(
      (list.reduce((acc, r) => acc + r.packetLossPercent, 0) / list.length).toFixed(2)
    );
    const uptimePercent = Number(((reachable.length / list.length) * 100).toFixed(2));
    return { avgLatencyMs, avgPacketLossPercent, uptimePercent, samples: list.length };
  };

  return {
    rangeMinutes,
    gateway: calcStats(gatewayRows),
    external: calcStats(externalRows),
    series: rows.map((r) => ({
      id: r.id,
      target: r.target,
      targetType: r.targetType,
      latencyMs: r.latencyMs,
      packetLossPercent: r.packetLossPercent,
      isReachable: r.isReachable,
      measurementSource: r.measurementSource,
      measuredAt: r.measuredAt,
    })),
  };
}

export async function standaloneGetBandwidthAnalytics(rangeMinutes = 1440): Promise<{
  rangeMinutes: number;
  coverage: BandwidthCoverage;
  measurementSource: string | null;
  perDeviceSupported: boolean;
  currentRxRateBps: number | null;
  currentTxRateBps: number | null;
  windowRxBytes: number;
  windowTxBytes: number;
  dailyRxBytes: number;
  dailyTxBytes: number;
  monthlyRxBytes: number;
  monthlyTxBytes: number;
  series: Array<{ measuredAt: string; rxRateBps: number | null; txRateBps: number | null }>;
}> {
  const state = await getStandaloneState();
  const sinceWindow = new Date(Date.now() - rangeMinutes * 60 * 1000).toISOString();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const bwRows = state.networkMetrics.filter(
    (r) => r.targetType === 'router_wan' || r.targetType === 'host_interface'
  );
  const filteredWindow = bwRows.filter((r) => r.measuredAt >= sinceWindow);
  const hasRouterWan = filteredWindow.some((r) => r.targetType === 'router_wan');
  const activeType = hasRouterWan ? 'router_wan' : 'host_interface';
  const activeSeries = filteredWindow.filter((r) => r.targetType === activeType);
  const latest = activeSeries.length > 0 ? activeSeries[activeSeries.length - 1] : null;

  const traffic30d = bwRows.filter(
    (r) => r.targetType === activeType && r.measuredAt >= since30d
  );
  const windowTotals = sumCounterDeltas(activeSeries);
  const monthlyTotals = sumCounterDeltas(traffic30d);
  const dailyTotals = sumCounterDeltas(traffic30d.filter((r) => r.measuredAt >= since24h));

  const coverage: BandwidthCoverage =
    activeSeries.length === 0 ? 'unavailable' : hasRouterWan ? 'router_wan' : 'host_interface';

  return {
    rangeMinutes,
    coverage,
    measurementSource: latest?.measurementSource ?? null,
    perDeviceSupported: Boolean(state.router?.capabilities.perDeviceBandwidth),
    currentRxRateBps: latest?.rxRateBps ?? null,
    currentTxRateBps: latest?.txRateBps ?? null,
    windowRxBytes: windowTotals.rxTotal,
    windowTxBytes: windowTotals.txTotal,
    dailyRxBytes: dailyTotals.rxTotal,
    dailyTxBytes: dailyTotals.txTotal,
    monthlyRxBytes: monthlyTotals.rxTotal,
    monthlyTxBytes: monthlyTotals.txTotal,
    series: activeSeries.map((r) => ({
      measuredAt: r.measuredAt,
      rxRateBps: r.rxRateBps,
      txRateBps: r.txRateBps,
    })),
  };
}

export async function standaloneListDevices(filter?: string): Promise<NetworkDevice[]> {
  const state = await getStandaloneState();
  const mapped = [...state.devices]
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .map(toPublicDevice);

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

export async function standaloneGetDeviceById(id: number): Promise<NetworkDevice> {
  const state = await getStandaloneState();
  const found = state.devices.find((d) => d.id === id);
  if (!found) {
    throw new StandaloneApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }
  return toPublicDevice(found);
}

export async function standaloneUpdateDevice(
  id: number,
  updates: {
    customName?: string | null;
    deviceType?: DeviceType;
    notes?: string | null;
    isTrusted?: boolean;
  }
): Promise<NetworkDevice> {
  return mutateStandaloneState((state) => {
    const dev = state.devices.find((d) => d.id === id);
    if (!dev) {
      throw new StandaloneApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
    }
    if (updates.customName !== undefined) dev.customName = updates.customName;
    if (updates.deviceType !== undefined) dev.deviceType = updates.deviceType;
    if (updates.notes !== undefined) dev.notes = updates.notes;
    if (updates.isTrusted !== undefined) dev.isTrusted = updates.isTrusted;
    dev.updatedAt = new Date().toISOString();
    return toPublicDevice(dev);
  });
}

export async function standaloneGetDeviceHistory(id: number) {
  const state = await getStandaloneState();
  const exists = state.devices.some((d) => d.id === id);
  if (!exists) {
    throw new StandaloneApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }
  return state.deviceConnections.filter((c) => c.deviceId === id).slice(0, 100);
}

export async function standaloneListEvents(options?: {
  eventType?: string;
  from?: string;
  limit?: number;
}): Promise<NetworkEventRecord[]> {
  const state = await getStandaloneState();
  return state.networkEvents
    .filter((ev) => {
      if (options?.eventType && ev.eventType !== options.eventType) return false;
      if (options?.from && ev.createdAt < options.from) return false;
      return true;
    })
    .slice(0, options?.limit ?? 200);
}
