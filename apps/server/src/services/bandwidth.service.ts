import { asc, gte, inArray } from 'drizzle-orm';
import type { RouterCapabilities } from '@netwatch/shared';
import { db } from '../db/index.js';
import { networkMetrics, routers } from '../db/schema/index.js';

export function sumCounterDeltas(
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

export async function getBandwidthAnalytics(rangeMinutes = 1440) {
  const sinceWindow = new Date(Date.now() - rangeMinutes * 60 * 1000).toISOString();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [windowRows, rows30d, routerRow] = await Promise.all([
    db
      .select()
      .from(networkMetrics)
      .where(inArray(networkMetrics.targetType, ['router_wan', 'host_interface']))
      .orderBy(asc(networkMetrics.measuredAt))
      .all(),
    db
      .select({
        targetType: networkMetrics.targetType,
        rxBytes: networkMetrics.rxBytes,
        txBytes: networkMetrics.txBytes,
        measuredAt: networkMetrics.measuredAt,
      })
      .from(networkMetrics)
      .where(gte(networkMetrics.measuredAt, since30d))
      .orderBy(asc(networkMetrics.measuredAt))
      .all(),
    db.select().from(routers).get(),
  ]);

  const filteredWindow = windowRows.filter((r) => r.measuredAt >= sinceWindow);
  const hasRouterWan = filteredWindow.some((r) => r.targetType === 'router_wan');
  const activeType = hasRouterWan ? 'router_wan' : 'host_interface';
  const activeSeries = filteredWindow.filter((r) => r.targetType === activeType);

  const latest = activeSeries.length > 0 ? activeSeries[activeSeries.length - 1] : null;
  const windowTotals = sumCounterDeltas(activeSeries);

  const traffic30d = rows30d.filter((r) => r.targetType === activeType);
  const monthlyTotals = sumCounterDeltas(traffic30d);
  const dailyTotals = sumCounterDeltas(traffic30d.filter((r) => r.measuredAt >= since24h));

  const routerCapabilities = routerRow
    ? (JSON.parse(routerRow.capabilitiesJson) as RouterCapabilities)
    : null;

  const coverage: 'router_wan' | 'host_interface' | 'unavailable' =
    activeSeries.length === 0 ? 'unavailable' : hasRouterWan ? 'router_wan' : 'host_interface';

  return {
    rangeMinutes,
    coverage,
    measurementSource: latest?.measurementSource ?? null,
    perDeviceSupported: Boolean(routerCapabilities?.perDeviceBandwidth),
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
