import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, ShieldCheck, ShieldOff } from 'lucide-react';
import type {
  ApiResponse,
  AuditLogRecord,
  ManagementResult,
  NetworkDevice,
  RouterStatus,
} from '@netwatch/shared';
import { api } from '../../lib/api';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { RouterStatusCard } from './components/RouterStatusCard';
import { AuditHistoryTable } from './components/AuditHistoryTable';

type AccessTab = 'unknown' | 'trusted' | 'blocked';

export function AccessControlPage() {
  const [routerStatus, setRouterStatus] = useState<RouterStatus | null>(null);
  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [tab, setTab] = useState<AccessTab>('unknown');
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [routerRes, devicesRes, logsRes] = await Promise.all([
        api.get<ApiResponse<RouterStatus>>('/router/status'),
        api.get<ApiResponse<NetworkDevice[]>>('/devices'),
        api.get<ApiResponse<AuditLogRecord[]>>('/router/audit-logs'),
      ]);
      setRouterStatus(routerRes.data.data);
      setDevices(devicesRes.data.data);
      setAuditLogs(logsRes.data.data);
    } catch {
      setError('Unable to load access control and router capability data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleProbe = async () => {
    setProbing(true);
    setActionMessage(null);
    try {
      const res = await api.post<ApiResponse<RouterStatus>>('/router/probe');
      setRouterStatus(res.data.data);
      const logsRes = await api.get<ApiResponse<AuditLogRecord[]>>('/router/audit-logs');
      setAuditLogs(logsRes.data.data);
      setActionMessage(
        res.data.data.isReachable
          ? `Router probe completed (${res.data.data.latencyMs ?? '—'} ms).`
          : 'Router probe completed: gateway admin ports did not respond.'
      );
    } catch {
      setError('Router probe failed.');
    } finally {
      setProbing(false);
    }
  };

  const handleToggleTrust = async (device: NetworkDevice) => {
    setActionMessage(null);
    try {
      const res = device.isTrusted
        ? await api.delete<ApiResponse<NetworkDevice>>(`/devices/${device.id}/trust`)
        : await api.post<ApiResponse<NetworkDevice>>(`/devices/${device.id}/trust`);
      setDevices((prev) => prev.map((d) => (d.id === device.id ? res.data.data : d)));
    } catch {
      setError('Failed to update device trust state.');
    }
  };

  const handleBlockToggle = async (device: NetworkDevice) => {
    setActionMessage(null);
    try {
      const endpoint = device.isBlocked
        ? `/router/devices/${device.id}/unblock`
        : `/router/devices/${device.id}/block`;
      const res = await api.post<ApiResponse<ManagementResult>>(endpoint);
      setActionMessage(res.data.data.message);
      await loadData();
    } catch {
      setError('Router management request failed or is unsupported by active adapter.');
    }
  };

  const visibleDevices = useMemo(() => {
    if (tab === 'trusted') return devices.filter((d) => d.isTrusted && !d.isBlocked);
    if (tab === 'blocked') return devices.filter((d) => d.isBlocked);
    return devices.filter((d) => !d.isTrusted && !d.isBlocked);
  }, [devices, tab]);

  const canBlock = Boolean(routerStatus?.capabilities.deviceBlocking);
  const canUnblock = Boolean(routerStatus?.capabilities.deviceUnblocking);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Control"
        description="Manage trusted allowlists, unknown devices, and verified router blocking operations."
      />

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {actionMessage ? (
        <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
          {actionMessage}
        </div>
      ) : null}

      {loading ? (
        <div className="h-44 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      ) : (
        <>
          <RouterStatusCard
            router={routerStatus}
            probing={probing}
            onProbe={() => void handleProbe()}
          />

          <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'unknown', label: 'Unknown Devices' },
                    { id: 'trusted', label: 'Trusted Allowlist' },
                    { id: 'blocked', label: 'Router Blocklist' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      tab === item.id
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {!canBlock ? (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Router blocking disabled (unverified adapter)
                </span>
              ) : null}
            </div>

            {visibleDevices.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  No devices in this category
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {tab === 'blocked' && !canBlock
                    ? 'Router-enforced device blocking is unavailable until a verified router adapter is configured.'
                    : 'Devices will appear here based on their trust and router management state.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleDevices.map((dev) => {
                  const blockDisabled = dev.isBlocked ? !canUnblock : !canBlock;
                  return (
                    <div
                      key={dev.id}
                      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {dev.customName || dev.hostname || dev.currentIp || 'Unknown Device'}
                          </span>
                          <StatusBadge variant={dev.status === 'online' ? 'online' : 'neutral'}>
                            {dev.status}
                          </StatusBadge>
                        </div>
                        <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                          IP: {dev.currentIp ?? '—'} · MAC: {dev.macAddress ?? 'Unavailable'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleTrust(dev)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {dev.isTrusted ? (
                            <>
                              <ShieldOff className="h-3.5 w-3.5" /> Untrust
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5" /> Trust
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={blockDisabled || !dev.macAddress}
                          title={
                            blockDisabled
                              ? 'Unavailable: active router adapter does not support verified device blocking'
                              : !dev.macAddress
                                ? 'Unavailable: MAC address required for router rule'
                                : dev.isBlocked
                                  ? 'Unblock on router'
                                  : 'Block on router'
                          }
                          onClick={() => void handleBlockToggle(dev)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {dev.isBlocked ? 'Unblock' : 'Block'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <AuditHistoryTable logs={auditLogs} />
        </>
      )}
    </div>
  );
}
