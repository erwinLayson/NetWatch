import { asc, desc, eq, gte } from 'drizzle-orm';
import { SOCKET_EVENTS } from '@netwatch/shared';
import { db } from '../db/index.js';
import { networkEvents, networkMetrics, routers } from '../db/schema/index.js';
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

  const previousExternal = await db
    .select({ isReachable: networkMetrics.isReachable })
    .from(networkMetrics)
    .where(eq(networkMetrics.targetType, 'external_dns'))
    .orderBy(desc(networkMetrics.measuredAt))
    .limit(5)
    .all();

  const wasInternetConnected =
    previousExternal.length === 0 ? true : previousExternal.some((m) => m.isReachable);

  const routerRow = await db.select().from(routers).get();
  const wasRouterReachable = routerRow ? routerRow.isReachable : true;

  const gatewayMetrics = metrics.filter((m) => m.targetType === 'gateway');
  const externalMetrics = metrics.filter(
    (m) => m.targetType === 'external_dns' || m.targetType === 'external_http'
  );

  const isGatewayNowReachable =
    gatewayMetrics.length > 0 ? gatewayMetrics.some((m) => m.isReachable) : wasRouterReachable;
  // Require ALL external targets in the batch to fail before declaring an internet outage
  const isInternetNowConnected =
    externalMetrics.length > 0 ? externalMetrics.some((m) => m.isReachable) : wasInternetConnected;

  let internetEvent: 'disconnected' | 'restored' | null = null;
  let routerEvent: 'unavailable' | 'restored' | null = null;

  db.transaction((tx) => {
    tx.insert(networkMetrics)
      .values(
        metrics.map((m) => ({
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
        }))
      )
      .run();

    if (routerRow && gatewayMetrics.length > 0) {
      const latestGw = gatewayMetrics[gatewayMetrics.length - 1];
      tx.update(routers)
        .set({
          isReachable: isGatewayNowReachable,
          lastLatencyMs: latestGw.latencyMs !== null ? Math.round(latestGw.latencyMs) : null,
          lastCheckedAt: latestGw.measuredAt,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(routers.id, routerRow.id))
        .run();

      if (wasRouterReachable && !isGatewayNowReachable) {
        tx.insert(networkEvents)
          .values({
            eventType: 'router_unavailable',
            severity: 'critical',
            title: `Gateway router unreachable (${latestGw.target})`,
            description: `Local gateway failed ICMP probe (${latestGw.packetLossPercent}% packet loss).`,
          })
          .run();
        routerEvent = 'unavailable';
      } else if (!wasRouterReachable && isGatewayNowReachable) {
        tx.insert(networkEvents)
          .values({
            eventType: 'router_restored',
            severity: 'info',
            title: `Gateway router reachable (${latestGw.target})`,
            description: `Local gateway responded (${latestGw.latencyMs ?? '—'} ms).`,
          })
          .run();
        routerEvent = 'restored';
      }
    }

    if (externalMetrics.length > 0) {
      if (wasInternetConnected && !isInternetNowConnected) {
        tx.insert(networkEvents)
          .values({
            eventType: 'internet_disconnected',
            severity: 'critical',
            title: 'Internet connectivity lost',
            description: `All ${externalMetrics.length} external monitoring targets became unreachable.`,
            metadataJson: JSON.stringify({ targets: externalMetrics.map((m) => m.target) }),
          })
          .run();
        internetEvent = 'disconnected';
      } else if (!wasInternetConnected && isInternetNowConnected) {
        tx.insert(networkEvents)
          .values({
            eventType: 'internet_restored',
            severity: 'info',
            title: 'Internet connectivity restored',
            description: 'External monitoring targets are reachable again.',
          })
          .run();
        internetEvent = 'restored';
      }
    }
  });

  const io = getSocketServer();
  if (io) {
    io.emit(SOCKET_EVENTS.NETWORK_METRICS, metrics);
    if (internetEvent === 'disconnected') {
      io.emit(SOCKET_EVENTS.NETWORK_DISCONNECTED, { measuredAt: metrics[0].measuredAt });
    } else if (internetEvent === 'restored') {
      io.emit(SOCKET_EVENTS.NETWORK_RESTORED, { measuredAt: metrics[0].measuredAt });
    }
    if (routerEvent && routerRow) {
      io.emit(SOCKET_EVENTS.ROUTER_STATUS, {
        id: routerRow.id,
        ipAddress: routerRow.ipAddress,
        isReachable: isGatewayNowReachable,
      });
    }
  }

  return { inserted: metrics.length, internetEvent, routerEvent };
}

export async function getMonitoringHistory(rangeMinutes: number) {
  const since = new Date(Date.now() - rangeMinutes * 60 * 1000).toISOString();

  const rows = await db
    .select()
    .from(networkMetrics)
    .where(gte(networkMetrics.measuredAt, since))
    .orderBy(asc(networkMetrics.measuredAt))
    .limit(2000)
    .all();

  const connectivityRows = rows.filter(
    (r) =>
      r.targetType === 'gateway' ||
      r.targetType === 'external_dns' ||
      r.targetType === 'external_http'
  );
  const gatewayRows = connectivityRows.filter((r) => r.targetType === 'gateway');
  const externalRows = connectivityRows.filter((r) => r.targetType !== 'gateway');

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
    series: connectivityRows,
  };
}
