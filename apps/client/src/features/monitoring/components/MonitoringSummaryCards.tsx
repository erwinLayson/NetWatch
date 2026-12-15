import { Globe, Router } from 'lucide-react';
import { StatusBadge } from '../../../components/StatusBadge';

export interface MonitoringGroupStats {
  avgLatencyMs: number | null;
  avgPacketLossPercent: number | null;
  uptimePercent: number | null;
  samples: number;
}

interface MonitoringSummaryCardsProps {
  gateway: MonitoringGroupStats;
  external: MonitoringGroupStats;
}

export function MonitoringSummaryCards({ gateway, external }: MonitoringSummaryCardsProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Router className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Local Gateway (Router)
            </h2>
          </div>
          <StatusBadge
            variant={
              gateway.samples === 0
                ? 'neutral'
                : (gateway.uptimePercent ?? 0) >= 95
                  ? 'online'
                  : 'warning'
            }
          >
            {gateway.samples === 0 ? 'No Data' : `${gateway.uptimePercent}% Uptime`}
          </StatusBadge>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Avg Latency</span>
            <p className="mt-1 text-lg font-semibold">
              {gateway.avgLatencyMs !== null ? `${gateway.avgLatencyMs} ms` : '—'}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Packet Loss</span>
            <p className="mt-1 text-lg font-semibold">
              {gateway.avgPacketLossPercent !== null ? `${gateway.avgPacketLossPercent}%` : '—'}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Samples</span>
            <p className="mt-1 text-lg font-semibold">{gateway.samples}</p>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              External Internet (Multi-Target)
            </h2>
          </div>
          <StatusBadge
            variant={
              external.samples === 0
                ? 'neutral'
                : (external.uptimePercent ?? 0) >= 95
                  ? 'online'
                  : 'offline'
            }
          >
            {external.samples === 0 ? 'No Data' : `${external.uptimePercent}% Uptime`}
          </StatusBadge>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Avg Latency</span>
            <p className="mt-1 text-lg font-semibold">
              {external.avgLatencyMs !== null ? `${external.avgLatencyMs} ms` : '—'}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Packet Loss</span>
            <p className="mt-1 text-lg font-semibold">
              {external.avgPacketLossPercent !== null ? `${external.avgPacketLossPercent}%` : '—'}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Samples</span>
            <p className="mt-1 text-lg font-semibold">{external.samples}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
