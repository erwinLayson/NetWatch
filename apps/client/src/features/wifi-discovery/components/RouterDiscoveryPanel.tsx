import { CheckCircle2, Globe, Network, Radar, Router, XCircle } from 'lucide-react';
import type { RouterCapabilities } from '@netwatch/shared';
import { StatusBadge } from '../../../components/StatusBadge';
import type { RouterDiscoveryCandidate } from '../../../types/router.types';
import type { ActiveWifiSelectionSummary, LocalNetworkInterface } from '../../../types/wifi.types';

interface RouterDiscoveryPanelProps {
  selectionSummary: ActiveWifiSelectionSummary | null;
  primaryInterface: LocalNetworkInterface | null;
  routerIpInput: string;
  onRouterIpChange: (ip: string) => void;
  discovering: boolean;
  onDiscoverRouter: () => void;
  discoveryError: string | null;
  candidate: RouterDiscoveryCandidate | null;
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

export function RouterDiscoveryPanel({
  selectionSummary,
  primaryInterface,
  routerIpInput,
  onRouterIpChange,
  discovering,
  onDiscoverRouter,
  discoveryError,
  candidate,
}: RouterDiscoveryPanelProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Network Interface &amp; Router Discovery
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Verify the local subnet and gateway IP, or enter your router IP manually to inspect supported
          management interfaces.
        </p>
      </div>

      <div className="space-y-4 p-5">
        <div className="grid gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Network className="h-3.5 w-3.5" />
              Local Network Interface
            </span>
            <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
              {selectionSummary?.interfaceName || primaryInterface?.name || 'Detecting interface...'}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              IP: {selectionSummary?.localIp || primaryInterface?.ipv4Address || '—'} · Subnet:{' '}
              {selectionSummary?.subnetCidr || primaryInterface?.subnetCidr || '—'}
            </p>
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Globe className="h-3.5 w-3.5" />
              Detected Default Gateway
            </span>
            <p className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
              {primaryInterface?.gatewayIp || 'Not detected automatically'}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              DNS:{' '}
              {primaryInterface?.dnsServers.length
                ? primaryInterface.dnsServers.join(', ')
                : '—'}
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onDiscoverRouter();
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <div className="flex-1">
            <label htmlFor="router-gateway-ip" className="sr-only">
              Router Gateway IPv4 Address
            </label>
            <input
              id="router-gateway-ip"
              type="text"
              value={routerIpInput}
              onChange={(e) => onRouterIpChange(e.target.value)}
              placeholder="Router gateway IP (e.g. 192.168.0.1)"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={discovering}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <Radar className={`h-3.5 w-3.5 ${discovering ? 'animate-spin' : ''}`} />
            {discovering ? 'Discovering...' : 'Discover Router'}
          </button>
        </form>

        {discoveryError ? (
          <div
            role="alert"
            className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
          >
            {discoveryError}
          </div>
        ) : null}

        {candidate ? (
          <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="rounded-md bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Router className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {candidate.detectedBrand || 'Router'}{' '}
                      {candidate.detectedModel ? candidate.detectedModel : `(${candidate.ipAddress})`}
                    </h3>
                    <StatusBadge variant={candidate.isReachable ? 'online' : 'offline'}>
                      {candidate.isReachable ? 'Reachable' : 'Unreachable'}
                    </StatusBadge>
                    {candidate.supportsManagement ? (
                      <StatusBadge variant="neutral">Management Supported</StatusBadge>
                    ) : candidate.isReachable ? (
                      <StatusBadge variant="warning">Read-Only / Unverified API</StatusBadge>
                    ) : null}
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    IP: {candidate.ipAddress} · Adapter: {candidate.recommendedAdapter} · HTTP:{' '}
                    {candidate.httpAdminReachable ? 'Open' : 'Closed'} · HTTPS:{' '}
                    {candidate.httpsAdminReachable ? 'Open' : 'Closed'}
                    {candidate.latencyMs !== null ? ` · ${candidate.latencyMs} ms` : ''}
                  </p>
                  {candidate.detectedFirmware || candidate.macAddress ? (
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {candidate.macAddress ? `MAC: ${candidate.macAddress} · ` : ''}
                      {candidate.detectedFirmware ? `Firmware: ${candidate.detectedFirmware}` : ''}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-3 dark:border-slate-800">
              {CAPABILITY_LABELS.map(({ key, label }) => {
                const supported = candidate.capabilities[key];
                return (
                  <div key={key} className="flex items-center gap-1.5 text-[11px]">
                    {supported ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                    <span
                      className={
                        supported
                          ? 'font-medium text-slate-900 dark:text-slate-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>

            {candidate.limitationReason ? (
              <p className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                {candidate.limitationReason}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
