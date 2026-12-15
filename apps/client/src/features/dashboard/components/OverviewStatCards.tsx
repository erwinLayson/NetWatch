import { Laptop, Router, Server, Wifi } from 'lucide-react';
import type { NetworkOverview } from '@netwatch/shared';
import { StatusBadge } from '../../../components/StatusBadge';

interface OverviewStatCardsProps {
  overview: NetworkOverview;
}

export function OverviewStatCards({ overview }: OverviewStatCardsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Internet Connectivity
          </span>
          <Wifi className="h-4 w-4 text-slate-400" />
        </div>
        <div className="mt-3">
          <StatusBadge variant={overview.internetConnected ? 'online' : 'neutral'}>
            {overview.internetConnected ? 'Connected' : 'Awaiting Telemetry'}
          </StatusBadge>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Latency: {overview.averageLatencyMs !== null ? `${overview.averageLatencyMs} ms` : '—'}
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Gateway Router
          </span>
          <Router className="h-4 w-4 text-slate-400" />
        </div>
        <div className="mt-3">
          <StatusBadge variant={overview.routerStatus?.isReachable ? 'online' : 'neutral'}>
            {overview.routerStatus?.isReachable ? 'Reachable' : 'Unchecked'}
          </StatusBadge>
        </div>
        <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
          {overview.routerStatus?.ipAddress ?? 'Not configured'}
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Monitoring Agent
          </span>
          <Server className="h-4 w-4 text-slate-400" />
        </div>
        <div className="mt-3">
          <StatusBadge variant={overview.agentConnected ? 'online' : 'warning'}>
            {overview.agentConnected ? `Online (${overview.activeAgentCount})` : 'Disconnected'}
          </StatusBadge>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Windows local LAN agent</p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Discovered Devices
          </span>
          <Laptop className="h-4 w-4 text-slate-400" />
        </div>
        <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
          {overview.totalDevices}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {overview.onlineDevices} online · {overview.offlineDevices} offline
        </p>
      </div>
    </div>
  );
}
