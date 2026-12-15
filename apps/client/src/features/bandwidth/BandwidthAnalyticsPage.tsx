import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Info, RefreshCw } from 'lucide-react';
import { SOCKET_EVENTS, type ApiResponse } from '@netwatch/shared';
import { api } from '../../lib/api';
import { formatBitrate, formatBytes } from '../../lib/formatters';
import { useSocket } from '../../contexts/SocketContext';
import { PageHeader } from '../../components/PageHeader';
import { BandwidthChart, type BandwidthPoint } from './components/BandwidthChart';

interface BandwidthAnalyticsResponse {
  rangeMinutes: number;
  coverage: 'router_wan' | 'host_interface' | 'unavailable';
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
  series: BandwidthPoint[];
}

export function BandwidthAnalyticsPage() {
  const { socket } = useSocket();
  const [data, setData] = useState<BandwidthAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBandwidth = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<ApiResponse<BandwidthAnalyticsResponse>>('/network/bandwidth');
      setData(res.data.data);
    } catch {
      if (!silent) setError('Unable to load bandwidth analytics from backend.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBandwidth(false);
  }, [fetchBandwidth]);

  useEffect(() => {
    if (!socket) return;
    const onMetrics = () => void fetchBandwidth(true);
    socket.on(SOCKET_EVENTS.NETWORK_METRICS, onMetrics);
    return () => {
      socket.off(SOCKET_EVENTS.NETWORK_METRICS, onMetrics);
    };
  }, [socket, fetchBandwidth]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bandwidth Analytics"
        description="Monitor network transfer rates and historical traffic with transparent telemetry coverage."
        actions={
          <button
            type="button"
            onClick={() => void fetchBandwidth(false)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      ) : data ? (
        <>
          <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 p-3.5 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <span className="font-semibold">
                Telemetry Coverage:{' '}
                {data.coverage === 'router_wan'
                  ? 'Whole-Network Router WAN'
                  : data.coverage === 'host_interface'
                    ? 'Windows Monitoring Host Interface Only'
                    : 'Unavailable'}
              </span>
              <p className="mt-0.5 opacity-85">
                {data.coverage === 'host_interface'
                  ? `Source: ${data.measurementSource}. Windows interface counters measure traffic passing through this monitoring PC only, not total traffic across all router clients.`
                  : data.coverage === 'router_wan'
                    ? `Source: ${data.measurementSource}.`
                    : 'No bandwidth counter samples recorded yet. Start the monitoring agent or configure a supported router telemetry adapter.'}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Current Download</span>
                <ArrowDown className="h-4 w-4 text-sky-500" />
              </div>
              <p className="mt-2 text-xl font-semibold">
                {formatBitrate(data.currentRxRateBps)}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Current Upload</span>
                <ArrowUp className="h-4 w-4 text-violet-500" />
              </div>
              <p className="mt-2 text-xl font-semibold">
                {formatBitrate(data.currentTxRateBps)}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Daily Traffic (24h)
              </span>
              <p className="mt-2 text-sm font-semibold">
                ↓ {formatBytes(data.dailyRxBytes)}
              </p>
              <p className="mt-0.5 text-sm font-semibold">
                ↑ {formatBytes(data.dailyTxBytes)}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Monthly Traffic (30d)
              </span>
              <p className="mt-2 text-sm font-semibold">
                ↓ {formatBytes(data.monthlyRxBytes)}
              </p>
              <p className="mt-0.5 text-sm font-semibold">
                ↑ {formatBytes(data.monthlyTxBytes)}
              </p>
            </div>
          </div>

          {data.series.length > 0 ? (
            <BandwidthChart series={data.series} />
          ) : null}

          <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Top Bandwidth-Consuming Devices
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {data.perDeviceSupported
                ? 'Per-device counters collected from router telemetry.'
                : 'Per-device bandwidth breakdown is unavailable because the active router adapter does not provide per-client traffic counters. NetWatch will never fabricate per-device traffic figures.'}
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}
