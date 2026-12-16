import { SOCKET_EVENTS } from '@netwatch/shared';
import {
  pushSessionNetworkEvent,
  serverSession,
  type SessionMetricRow,
} from '../session/sessionStore.js';
import { getSocketServer } from '../sockets/index.js';

export interface MetricInput {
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

export async function processMetricsBatch(metrics: MetricInput[]) {
  if (metrics.length === 0) return { inserted: 0 };

  const previousExternal = serverSession.networkMetrics
    .filter((m) => m.targetType === 'external_dns')
    .slice(-5);

  const wasInternetConnected =
    previousExternal.length === 0 ? true : previousExternal.some((m) => m.isReachable);

  const activeRouter = serverSession.activeRouter;
  const wasRouterReachable = activeRouter ? activeRouter.isReachable : true;

  const gatewayMetrics = metrics.filter((m) => m.targetType === 'gateway');
  const externalMetrics = metrics.filter(
    (m) => m.targetType === 'external_dns' || m.targetType === 'external_http'
  );

  const isGatewayNowReachable =
    gatewayMetrics.length > 0 ? gatewayMetrics.some((m) => m.isReachable) : wasRouterReachable;
  const isInternetNowConnected =
    externalMetrics.length > 0 ? externalMetrics.some((m) => m.isReachable) : wasInternetConnected;

  let internetEvent: 'disconnected' | 'restored' | null = null;
  let routerEvent: 'unavailable' | 'restored' | null = null;

  for (const m of metrics) {
    const row: SessionMetricRow = {
      id: serverSession.nextIds.metric++,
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
    serverSession.networkMetrics.push(row);
  }

  if (serverSession.networkMetrics.length > 5000) {
    serverSession.networkMetrics = serverSession.networkMetrics.slice(-5000);
  }

  const now = new Date().toISOString();
  if (activeRouter && gatewayMetrics.length > 0) {
    const latestGw = gatewayMetrics[gatewayMetrics.length - 1];
    activeRouter.isReachable = isGatewayNowReachable;
    activeRouter.lastLatencyMs =
      latestGw.latencyMs !== null ? Math.round(latestGw.latencyMs) : null;
    activeRouter.lastCheckedAt = latestGw.measuredAt;
    activeRouter.updatedAt = now;

    if (wasRouterReachable && !isGatewayNowReachable) {
      pushSessionNetworkEvent({
        eventType: 'router_unavailable',
        severity: 'critical',
        title: `Gateway router unreachable (${latestGw.target})`,
        description: `Local gateway failed ICMP probe (${latestGw.packetLossPercent}% packet loss).`,
      });
      routerEvent = 'unavailable';
    } else if (!wasRouterReachable && isGatewayNowReachable) {
      pushSessionNetworkEvent({
        eventType: 'router_restored',
        severity: 'info',
        title: `Gateway router reachable (${latestGw.target})`,
        description: `Local gateway responded (${latestGw.latencyMs ?? '—'} ms).`,
      });
      routerEvent = 'restored';
    }
  }

  if (externalMetrics.length > 0) {
    if (wasInternetConnected && !isInternetNowConnected) {
      pushSessionNetworkEvent({
        eventType: 'internet_disconnected',
        severity: 'critical',
        title: 'Internet connectivity lost',
        description: `All ${externalMetrics.length} external monitoring targets became unreachable.`,
        metadata: { targets: externalMetrics.map((m) => m.target) },
      });
      internetEvent = 'disconnected';
    } else if (!wasInternetConnected && isInternetNowConnected) {
      pushSessionNetworkEvent({
        eventType: 'internet_restored',
        severity: 'info',
        title: 'Internet connectivity restored',
        description: 'External monitoring targets are reachable again.',
      });
      internetEvent = 'restored';
    }
  }

  const io = getSocketServer();
  if (io) {
    io.emit(SOCKET_EVENTS.NETWORK_METRICS, metrics);
    if (internetEvent === 'disconnected') {
      io.emit(SOCKET_EVENTS.NETWORK_DISCONNECTED, { measuredAt: metrics[0].measuredAt });
    } else if (internetEvent === 'restored') {
      io.emit(SOCKET_EVENTS.NETWORK_RESTORED, { measuredAt: metrics[0].measuredAt });
    }
    if (routerEvent && activeRouter) {
      io.emit(SOCKET_EVENTS.ROUTER_STATUS, {
        ipAddress: activeRouter.ipAddress,
        isReachable: isGatewayNowReachable,
        latencyMs: gatewayMetrics[gatewayMetrics.length - 1].latencyMs,
      });
    }
  }

  return { inserted: metrics.length, internetEvent, routerEvent };
}

function summarizeGroup(rows: SessionMetricRow[]) {
  if (rows.length === 0) {
    return {
      avgLatencyMs: null as number | null,
      packetLossPercent: null as number | null,
      uptimePercent: null as number | null,
      sampleCount: 0,
    };
  }

  const reachableLatency = rows.filter((r) => r.isReachable && r.latencyMs !== null);
  const avgLatencyMs =
    reachableLatency.length > 0
      ? Number(
          (
            reachableLatency.reduce((sum, r) => sum + (r.latencyMs ?? 0), 0) /
            reachableLatency.length
          ).toFixed(2)
        )
      : null;

  const packetLossPercent = Number(
    (rows.reduce((sum, r) => sum + r.packetLossPercent, 0) / rows.length).toFixed(2)
  );
  const uptimePercent = Number(
    ((rows.filter((r) => r.isReachable).length / rows.length) * 100).toFixed(2)
  );

  return { avgLatencyMs, packetLossPercent, uptimePercent, sampleCount: rows.length };
}

export async function getMonitoringHistory(rangeMinutes = 60) {
  const sinceIso = new Date(Date.now() - rangeMinutes * 60 * 1000).toISOString();
  const rows = serverSession.networkMetrics
    .filter((m) => m.measuredAt >= sinceIso)
    .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));

  const gatewayRows = rows.filter((r) => r.targetType === 'gateway');
  const externalRows = rows.filter(
    (r) => r.targetType === 'external_dns' || r.targetType === 'external_http'
  );

  return {
    rangeMinutes,
    gateway: summarizeGroup(gatewayRows),
    external: summarizeGroup(externalRows),
    series: [...gatewayRows, ...externalRows].map((r) => ({
      target: r.target,
      targetType: r.targetType,
      latencyMs: r.latencyMs,
      packetLossPercent: r.packetLossPercent,
      isReachable: r.isReachable,
      measuredAt: r.measuredAt,
    })),
  };
}
