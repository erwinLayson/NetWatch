import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  NETWORK_EVENT_TYPES,
  SOCKET_EVENTS,
  type ApiResponse,
  type NetworkEventRecord,
} from '@netwatch/shared';
import { api } from '../../lib/api';
import { useSocket } from '../../contexts/SocketContext';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';

export function NetworkEventsPage() {
  const { socket } = useSocket();
  const [events, setEvents] = useState<NetworkEventRecord[]>([]);
  const [eventType, setEventType] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEvents = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (eventType) params.set('eventType', eventType);
        if (fromDate) params.set('from', new Date(fromDate).toISOString());
        const query = params.toString();
        const res = await api.get<ApiResponse<NetworkEventRecord[]>>(
          `/events${query ? `?${query}` : ''}`
        );
        setEvents(res.data.data);
      } catch {
        if (!silent) setError('Unable to load network events.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [eventType, fromDate]
  );

  useEffect(() => {
    void fetchEvents(false);
  }, [fetchEvents]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => void fetchEvents(true);
    const triggers = [
      SOCKET_EVENTS.DEVICE_DISCOVERED,
      SOCKET_EVENTS.DEVICE_ONLINE,
      SOCKET_EVENTS.DEVICE_OFFLINE,
      SOCKET_EVENTS.NETWORK_DISCONNECTED,
      SOCKET_EVENTS.NETWORK_RESTORED,
      SOCKET_EVENTS.AGENT_CONNECTED,
      SOCKET_EVENTS.AGENT_DISCONNECTED,
    ];
    for (const ev of triggers) socket.on(ev, refresh);
    return () => {
      for (const ev of triggers) socket.off(ev, refresh);
    };
  }, [socket, fetchEvents]);

  const mapSeverity = (severity: NetworkEventRecord['severity']) => {
    if (severity === 'critical') return 'offline' as const;
    if (severity === 'warning') return 'warning' as const;
    return 'online' as const;
  };

  return (
    <div>
      <PageHeader
        title="Network Events"
        description="Chronological log of device discovery, availability changes, outages, and agent status."
        actions={
          <button
            type="button"
            onClick={() => void fetchEvents(false)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by event type"
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <option value="">All event types</option>
          {NETWORK_EVENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {type.replace(/_/g, ' ')}
            </option>
          ))}
        </select>

        <input
          type="date"
          aria-label="Filter from date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        />
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      ) : events.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No matching network events
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Events will appear here automatically as devices and connectivity states change.
          </p>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Network events log"
          className="responsive-table-wrapper rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                <th className="px-4 py-2.5">Severity</th>
                <th className="px-4 py-2.5">Event</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {events.map((ev) => (
                <tr key={ev.id}>
                  <th scope="row" className="px-4 py-2.5 font-normal">
                    <StatusBadge variant={mapSeverity(ev.severity)}>{ev.severity}</StatusBadge>
                  </th>
                  <td data-label="Event" className="px-4 py-2.5">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {ev.title}
                    </p>
                    {ev.description ? (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {ev.description}
                      </p>
                    ) : null}
                  </td>
                  <td
                    data-label="Type"
                    className="px-4 py-2.5 text-xs capitalize text-slate-600 dark:text-slate-400"
                  >
                    {ev.eventType.replace(/_/g, ' ')}
                  </td>
                  <td
                    data-label="Timestamp"
                    className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400"
                  >
                    {new Date(ev.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
