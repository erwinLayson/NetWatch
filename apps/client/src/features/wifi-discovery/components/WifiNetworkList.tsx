import { Lock, LockOpen, RefreshCw, Search, ShieldCheck, Settings2, Trash2, Wifi, WifiOff } from 'lucide-react';
import { StatusBadge } from '../../../components/StatusBadge';
import {
  isTauriMobile,
  openMobileWifiSettings,
  requestMobileWifiPermissions,
} from '../../../lib/desktop';
import {
  classifySignalQuality,
  formatWifiBandAndChannel,
} from '../../../services/wifi-discovery';
import type { WifiNetwork, WifiScanResult } from '../../../types/wifi.types';

interface WifiNetworkListProps {
  scanResult: WifiScanResult | null;
  scanning: boolean;
  scanError?: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  filteredNetworks: WifiNetwork[];
  selectedNetwork: WifiNetwork | null;
  onSelectNetwork: (network: WifiNetwork) => void;
  onRefreshScan: () => void;
  onClearScan?: () => void;
}

export function WifiNetworkList({
  scanResult,
  scanning,
  scanError,
  searchQuery,
  onSearchChange,
  filteredNetworks,
  selectedNetwork,
  onSelectNetwork,
  onRefreshScan,
  onClearScan,
}: WifiNetworkListProps) {
  const mobileMode = isTauriMobile();

  const statusBanner = (() => {
    if (!scanResult || (scanResult.status === 'ok' && !scanResult.errorMessage)) return null;

    const isWarning =
      scanResult.status === 'permission_denied' || scanResult.status === 'radio_off';

    return (
      <div
        role="status"
        className={`mb-4 rounded-md border px-3.5 py-2.5 text-xs ${
          isWarning
            ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
        }`}
      >
        <p>{scanResult.errorMessage}</p>
        {mobileMode && isWarning ? (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {scanResult.status === 'permission_denied' ? (
              <button
                type="button"
                onClick={() => {
                  void requestMobileWifiPermissions().then(() => onRefreshScan());
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Grant Wi-Fi &amp; Location Access
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void openMobileWifiSettings()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              Open Wi-Fi Settings
            </button>
          </div>
        ) : null}
      </div>
    );
  })();

  const isSelectedDisconnected = selectedNetwork !== null && !selectedNetwork.isConnected;

  return (
    <section className="flex flex-col rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            1. Available WiFi Networks
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Select your currently connected WiFi or inspect a nearby wireless access point.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onClearScan && (scanResult || selectedNetwork) ? (
            <button
              type="button"
              onClick={onClearScan}
              aria-label="Clear WiFi scan results"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRefreshScan}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning...' : 'Refresh Scan'}
          </button>
        </div>
      </div>

      <div className="p-5">
        {scanError ? (
          <div
            role="alert"
            className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
          >
            {scanError}
          </div>
        ) : null}
        {statusBanner}

        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by SSID, BSSID, security, or band..."
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
          />
        </div>

        {isSelectedDisconnected ? (
          <div className="mb-3 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
            Nearby network selected (<span className="font-medium">{selectedNetwork.ssid}</span>). This{' '}
            {mobileMode
              ? 'device is not currently associated with it; NetWatch does not automatically switch your mobile WiFi connection.'
              : 'computer is not currently associated with it; NetWatch does not automatically switch your Windows WiFi connection.'}
            {mobileMode ? (
              <button
                type="button"
                onClick={() => void openMobileWifiSettings()}
                className="ml-2 font-medium underline hover:no-underline"
              >
                Open Wi-Fi Settings
              </button>
            ) : null}
          </div>
        ) : null}

        {scanning && !scanResult ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse rounded-md border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60"
              />
            ))}
          </div>
        ) : filteredNetworks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-200 px-4 py-10 text-center dark:border-slate-800">
            <WifiOff className="mb-2 h-6 w-6 text-slate-400" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No wireless networks listed
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Use Refresh Scan if a WiFi adapter is active, or proceed directly with manual router gateway
              discovery on the right.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredNetworks.map((net) => {
              const isSelected =
                selectedNetwork?.ssid === net.ssid &&
                selectedNetwork?.interfaceName === net.interfaceName &&
                selectedNetwork?.bssid === net.bssid;
              const signalLabel = classifySignalQuality(net.signalPercent);
              const isOpen = net.security.toLowerCase().includes('open');

              return (
                <button
                  key={`${net.interfaceName}-${net.ssid}-${net.bssid ?? 'nobss'}`}
                  type="button"
                  onClick={() => onSelectNetwork(net)}
                  className={`w-full rounded-md border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-slate-900 bg-slate-50 dark:border-slate-300 dark:bg-slate-800/70'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wifi
                        className={`h-4 w-4 shrink-0 ${
                          net.isConnected
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {net.ssid}
                      </span>
                      {net.isConnected ? (
                        <StatusBadge variant="online">Connected</StatusBadge>
                      ) : (
                        <StatusBadge variant="neutral">Nearby</StatusBadge>
                      )}
                      {net.isHiddenSsid ? (
                        <StatusBadge variant="warning">Hidden SSID</StatusBadge>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-medium">
                        {net.signalPercent !== null ? `${net.signalPercent}%` : '—'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span>{signalLabel}</span>
                      {net.rssiDbm !== null ? (
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          ({net.rssiDbm} dBm)
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      {isOpen ? (
                        <LockOpen className="h-3 w-3 text-amber-500" />
                      ) : (
                        <Lock className="h-3 w-3 text-slate-400" />
                      )}
                      {net.security}
                      {net.cipher ? ` · ${net.cipher}` : ''}
                    </span>
                    <span>{formatWifiBandAndChannel(net)}</span>
                    {net.radioType ? <span>{net.radioType}</span> : null}
                    {net.vendorName || net.wpsModelName ? (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {[net.vendorName, net.wpsModelName].filter(Boolean).join(' · ')}
                      </span>
                    ) : null}
                    <span className="font-mono">BSSID: {net.bssid || 'Unavailable'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
