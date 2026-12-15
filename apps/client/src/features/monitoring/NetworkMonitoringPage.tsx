import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { SOCKET_EVENTS, type ApiResponse } from '@netwatch/shared';
import { api } from '../../lib/api';
import { getConnectionMode } from '../../lib/connectionMode';
import { useSocket } from '../../contexts/SocketContext';
import { runStandaloneMonitoringCycle } from '../../standalone/lanEngine';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import {
  LatencyHistoryChart,
  type MetricSampleRow,
} from './components/LatencyHistoryChart';
import {
  MonitoringSummaryCards,
  type MonitoringGroupStats,
} from './components/MonitoringSummaryCards';

interface MonitoringHistoryResponse {
  rangeMinutes: number;
  gateway: MonitoringGroupStats;
  external: MonitoringGroupStats;
  series: MetricSampleRow[];
}

const TIME_RANGES = [
  { label: 'Last 15m', minutes: 15 },
  { label: 'Last 1h', minutes: 60 },
  { label: 'Last 24h', minutes: 1440 },
  { label: 'Last 7d', minutes: 10080 },
  { label: 'Last 30d', minutes: 43200 },
];

export function NetworkMonitoringPage() {
  const { socket } = useSocket();
  const [rangeMinutes, setRangeMinutes] = useState(60);
  const [data, setData] = useState<MonitoringHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [probingNow, setProbingNow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isStandalone = getConnectionMode() === 'standalone';

  const fetchMetrics = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await api.get<ApiResponse<MonitoringHistoryResponse>>(
          `/network/metrics?minutes=${rangeMinutes}`
        );
        setData(res.data.data);
      } catch {
        if (!silent) setError('Unable to load network monitoring metrics.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [rangeMinutes]
  );

  useEffect(() => {
    void fetchMetrics(false);
  }, [fetchMetrics]);

  useEffect(() => {
    if (!socket) return;
    const onMetrics = () => void fetchMetrics(true);
    socket.on(SOCKET_EVENTS.NETWORK_METRICS, onMetrics);
    return () => {
      socket.off(SOCKET_EVENTS.NETWORK_METRICS, onMetrics);
    };
  }, [socket, fetchMetrics]);

  const latestByTarget = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, MetricSampleRow>();
    for (const row of data.series) {
      map.set(`${row.targetType}:${row.target}`, row);
    }
    return Array.from(map.values());
  }, [data]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Monitoring"
        description="Track local gateway latency, multi-target external reachability, packet loss, and historical uptime."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
              {TIME_RANGES.map((r) => (
                <button
                  key={r.minutes}
                  type="button"
                  onClick={() => setRangeMinutes(r.minutes)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    rangeMinutes === r.minutes
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {isStandalone ? (
              <button
                type="button"
                disabled={probingNow}
                onClick={() => {
                  setProbingNow(true);
                  void runStandaloneMonitoringCycle()
                    .then(() => fetchMetrics(false))
                    .finally(() => setProbingNow(false));
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
              >
                <Activity className={`h-3.5 w-3.5 ${probingNow ? 'animate-pulse' : ''}`} aria-hidden="true" />
                {probingNow ? 'Probing...' : 'Probe Targets'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void fetchMetrics()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>
        }
      />

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="h-36 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-36 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          </div>
          <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      ) : data && data.series.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No connectivity metrics recorded in this time window
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isStandalone
              ? 'Tap Probe Targets to measure local gateway and internet latency directly from this device.'
              : 'Start the Windows monitoring agent to begin measuring gateway and external latency.'}
          </p>
        </div>
      ) : data ? (
        <>
          <MonitoringSummaryCards gateway={data.gateway} external={data.external} />
          <LatencyHistoryChart series={data.series} />

          <section
            tabIndex={0}
            role="region"
            aria-label="Monitored targets latest probe"
            className="responsive-table-wrapper rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Monitored Targets (Latest Probe)
              </h2>
            </div>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                  <th className="px-4 py-2.5">Target</th>
                  <th className="px-4 py-2.5">Scope</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Latency</th>
                  <th className="px-4 py-2.5">Packet Loss</th>
                  <th className="px-4 py-2.5">Source</th>
                  <th className="px-4 py-2.5">Measured At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {latestByTarget.map((row) => (
                  <tr key={`${row.targetType}:${row.target}`}>
                    <th scope="row" className="px-4 py-2.5 font-mono text-xs font-medium">
                      {row.target}
                    </th>
                    <td
                      data-label="Scope"
                      className="px-4 py-2.5 text-xs capitalize text-slate-600 dark:text-slate-400"
                    >
                      {row.targetType.replace('_', ' ')}
                    </td>
                    <td data-label="Status" className="px-4 py-2.5">
                      <StatusBadge variant={row.isReachable ? 'online' : 'offline'}>
                        {row.isReachable ? 'Reachable' : 'Unreachable'}
                      </StatusBadge>
                    </td>
                    <td data-label="Latency" className="px-4 py-2.5 text-xs">
                      {row.latencyMs !== null ? `${row.latencyMs} ms` : '—'}
                    </td>
                    <td data-label="Packet Loss" className="px-4 py-2.5 text-xs">
                      {row.packetLossPercent}%
                    </td>
                    <td
                      data-label="Source"
                      className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400"
                    >
                      {row.measurementSource}
                    </td>
                    <td
                      data-label="Measured At"
                      className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400"
                    >
                      {new Date(row.measuredAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </div>
  );
}
