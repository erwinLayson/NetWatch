import { useCallback, useEffect, useState } from 'react';
import { Activity, Printer, RefreshCw } from 'lucide-react';
import { SOCKET_EVENTS, type ApiResponse, type NetworkOverview } from '@netwatch/shared';
import { api } from '../../lib/api';
import { readOfflineCache, writeOfflineCache } from '../../lib/offlineCache';
import { useSocket } from '../../contexts/SocketContext';
import { PageHeader } from '../../components/PageHeader';
import { OverviewStatCards } from './components/OverviewStatCards';
import { RecentEventsCard } from './components/RecentEventsCard';

export function OverviewPage() {
  const { socket } = useSocket();
  const [overview, setOverview] = useState<NetworkOverview | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<ApiResponse<NetworkOverview>>('/network/overview');
      setOverview(res.data.data);
      setCachedAt(null);
      writeOfflineCache('overview', res.data.data);
    } catch {
      const cached = readOfflineCache<NetworkOverview>('overview');
      if (cached) {
        setOverview(cached.data);
        setCachedAt(cached.savedAt);
      } else if (!silent) {
        setError('Unable to load network overview from backend.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview(false);
  }, [fetchOverview]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => void fetchOverview(true);

    const events = [
      SOCKET_EVENTS.DEVICE_DISCOVERED,
      SOCKET_EVENTS.DEVICE_ONLINE,
      SOCKET_EVENTS.DEVICE_OFFLINE,
      SOCKET_EVENTS.NETWORK_METRICS,
      SOCKET_EVENTS.NETWORK_DISCONNECTED,
      SOCKET_EVENTS.NETWORK_RESTORED,
      SOCKET_EVENTS.ROUTER_STATUS,
      SOCKET_EVENTS.AGENT_CONNECTED,
      SOCKET_EVENTS.AGENT_DISCONNECTED,
    ];

    for (const ev of events) socket.on(ev, refresh);
    return () => {
      for (const ev of events) socket.off(ev, refresh);
    };
  }, [socket, fetchOverview]);

  return (
    <div>
      <PageHeader
        title="Network Overview"
        description="Live status of your local WiFi network, router, monitoring agent, and discovered devices."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => void fetchOverview(false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      {cachedAt ? (
        <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Offline mode: backend unreachable. Showing cached snapshot from{' '}
          {new Date(cachedAt).toLocaleString()}.
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-6 rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : overview ? (
        <>
          <OverviewStatCards overview={overview} />

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Connection Performance
                </h2>
                <Activity className="h-4 w-4 text-slate-400" />
              </div>
              <div className="grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Avg Latency</span>
                  <p className="mt-1 text-lg font-semibold">
                    {overview.averageLatencyMs !== null ? `${overview.averageLatencyMs} ms` : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Packet Loss</span>
                  <p className="mt-1 text-lg font-semibold">
                    {overview.packetLossPercent !== null ? `${overview.packetLossPercent}%` : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">24h Uptime</span>
                  <p className="mt-1 text-lg font-semibold">
                    {overview.uptimePercent24h !== null ? `${overview.uptimePercent24h}%` : '—'}
                  </p>
                </div>
              </div>
            </section>

            <RecentEventsCard events={overview.recentEvents} />
          </div>
        </>
      ) : null}
    </div>
  );
}
