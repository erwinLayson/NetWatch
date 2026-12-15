import { CheckCircle2, Radar, Router, XCircle } from 'lucide-react';
import type { RouterCapabilities, RouterStatus } from '@netwatch/shared';
import { StatusBadge } from '../../../components/StatusBadge';

interface RouterStatusCardProps {
  router: RouterStatus | null;
  probing: boolean;
  onProbe: () => void;
}

const CAPABILITY_LABELS: Array<{ key: keyof RouterCapabilities; label: string }> = [
  { key: 'deviceDiscovery', label: 'Router Discovery' },
  { key: 'dhcpClients', label: 'DHCP Clients' },
  { key: 'snmp', label: 'SNMP' },
  { key: 'bandwidthMonitoring', label: 'WAN Bandwidth' },
  { key: 'perDeviceBandwidth', label: 'Per-Device Traffic' },
  { key: 'deviceBlocking', label: 'Device Blocking' },
  { key: 'deviceUnblocking', label: 'Device Unblocking' },
];

export function RouterStatusCard({ router, probing, onProbe }: RouterStatusCardProps) {
  if (!router) return null;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Router className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {router.name}
              </h2>
              <StatusBadge variant={router.isReachable ? 'online' : 'warning'}>
                {router.isReachable ? 'Gateway Reachable' : 'Unreachable / Unverified'}
              </StatusBadge>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {router.brand || 'Unknown Brand'} · Model: {router.model || 'Unidentified'} · Adapter:{' '}
              <span className="font-mono">{router.adapterType}</span>
            </p>
            <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
              IP: {router.ipAddress} · MAC: {router.macAddress || '—'} · HTTP:{' '}
              {router.httpAdminReachable ? 'Open' : 'Closed'} · HTTPS:{' '}
              {router.httpsAdminReachable ? 'Open' : 'Closed'}
            </p>
            {router.detectedBanner ? (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Banner: <span className="font-mono">{router.detectedBanner}</span>
              </p>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={onProbe}
          disabled={probing}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Radar className="h-3.5 w-3.5" />
          {probing ? 'Probing...' : 'Probe Router'}
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-4 lg:grid-cols-7 dark:border-slate-800">
        {CAPABILITY_LABELS.map(({ key, label }) => {
          const supported = router.capabilities[key];
          return (
            <div
              key={key}
              className="flex items-center gap-1.5 rounded-md border border-slate-100 px-2.5 py-1.5 text-xs dark:border-slate-800"
            >
              {supported ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              ) : (
                <XCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              <span className={supported ? 'font-medium' : 'text-slate-500 dark:text-slate-400'}>
                {label}
              </span>
            </div>
          );
        })}
      </div>

      {router.limitationReason ? (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          {router.limitationReason}
        </p>
      ) : null}
    </section>
  );
}
