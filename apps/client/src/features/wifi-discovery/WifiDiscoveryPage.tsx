import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Moon, Smartphone, Server, Sun, Wifi } from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import {
  EnsureSessionScanProvider,
  useSessionScan,
} from '../../contexts/SessionScanContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useDesktopMenu } from '../../hooks/useDesktopMenu';
import {
  getConnectionModeConfig,
  setConnectionModeConfig,
  type NetwatchConnectionMode,
} from '../../lib/connectionMode';
import { selectPrimaryNetworkInterface } from '../../services/network-interface';
import {
  connectToRouterEndpoint,
  extractRouterConnectionError,
  forgetSavedRouterCredentials,
} from '../../services/router-connection';
import {
  rankAndFilterWifiNetworks,
  summarizeSelectedWifiNetwork,
} from '../../services/wifi-discovery';
import type { WifiNetwork } from '../../types/wifi.types';
import { RouterAuthForm } from './components/RouterAuthForm';
import { RouterDiscoveryPanel } from './components/RouterDiscoveryPanel';
import { WifiNetworkList } from './components/WifiNetworkList';

function WifiDiscoveryPageContent() {
  useDesktopMenu();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const {
    scanResult,
    scanning,
    scanError,
    interfaces,
    selectedNetwork,
    candidate,
    discovering,
    discoveryError,
    routerIpInput,
    activeConnection,
    setRouterIpInput,
    performWifiScan,
    selectWifiNetwork,
    runRouterDiscovery,
    setActiveConnection,
    clearScanResults,
  } = useSessionScan();

  const [searchQuery, setSearchQuery] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectionMode, setConnectionMode] = useState<NetwatchConnectionMode>(
    () => getConnectionModeConfig().mode
  );

  const handleToggleStandaloneMode = () => {
    const current = getConnectionModeConfig();
    const nextMode: NetwatchConnectionMode =
      current.mode === 'standalone' ? 'remote' : 'standalone';
    setConnectionModeConfig({ ...current, mode: nextMode });
    setConnectionMode(nextMode);
    if (routerIpInput.trim()) {
      void runRouterDiscovery({
        ipAddress: routerIpInput.trim(),
        ssid: selectedNetwork?.ssid ?? activeConnection?.ssid ?? null,
        subnetCidr: primaryInterface?.subnetCidr ?? activeConnection?.subnetCidr ?? null,
        interfaceName: primaryInterface?.name ?? null,
        isConnectedWifiGateway: Boolean(selectedNetwork?.isConnected ?? true),
      });
    }
  };

  const primaryInterface = useMemo(
    () => selectPrimaryNetworkInterface(interfaces, selectedNetwork),
    [interfaces, selectedNetwork]
  );

  const selectionSummary = useMemo(
    () => (selectedNetwork ? summarizeSelectedWifiNetwork(selectedNetwork, primaryInterface) : null),
    [selectedNetwork, primaryInterface]
  );

  const filteredNetworks = useMemo(
    () => rankAndFilterWifiNetworks(scanResult?.networks ?? [], searchQuery, true),
    [scanResult, searchQuery]
  );

  useEffect(() => {
    void performWifiScan(false);
  }, [performWifiScan]);

  const handleSelectNetwork = (network: WifiNetwork) => {
    setConnectError(null);
    selectWifiNetwork(network);
  };

  const handleManualDiscover = () => {
    const trimmed = routerIpInput.trim();
    void runRouterDiscovery({
      ipAddress: trimmed || undefined,
      ssid: selectedNetwork?.ssid ?? activeConnection?.ssid ?? null,
      subnetCidr: primaryInterface?.subnetCidr ?? activeConnection?.subnetCidr ?? null,
      interfaceName: primaryInterface?.name ?? null,
      isConnectedWifiGateway: Boolean(selectedNetwork?.isConnected ?? false),
    });
  };

  const handleConnectRouter = async (options: {
    username?: string;
    password?: string;
    saveCredentials: boolean;
    useSavedCredentials: boolean;
  }) => {
    if (!candidate) return;
    setConnecting(true);
    setConnectError(null);

    try {
      const res = await connectToRouterEndpoint({
        ipAddress: candidate.ipAddress,
        ssid: selectedNetwork?.ssid ?? candidate.ssid ?? activeConnection?.ssid ?? null,
        subnetCidr: primaryInterface?.subnetCidr ?? candidate.subnetCidr ?? null,
        macAddress: candidate.macAddress,
        adapterType: candidate.recommendedAdapter,
        username: options.username,
        password: options.password,
        saveCredentials: options.saveCredentials,
        useSavedCredentials: options.useSavedCredentials,
      });

      setActiveConnection({
        ssid: selectedNetwork?.ssid ?? candidate.ssid ?? activeConnection?.ssid ?? null,
        ipAddress: res.routerStatus.ipAddress,
        subnetCidr: primaryInterface?.subnetCidr ?? candidate.subnetCidr ?? null,
        adapterType: res.routerStatus.adapterType,
        authenticated: res.authenticated,
        lastConnectedAt: new Date().toISOString(),
      });

      navigate('/overview');
    } catch (err) {
      setConnectError(extractRouterConnectionError(err).message);
    } finally {
      setConnecting(false);
    }
  };

  const handleForgetCredentials = async () => {
    try {
      await forgetSavedRouterCredentials();
      if (candidate) {
        await runRouterDiscovery({
          ipAddress: candidate.ipAddress,
          ssid: candidate.ssid,
          subnetCidr: candidate.subnetCidr,
          interfaceName: candidate.interfaceName,
          isConnectedWifiGateway: candidate.isConnectedWifiGateway,
        });
      }
    } catch (err) {
      setConnectError(extractRouterConnectionError(err).message);
    }
  };

  return (
    <div className="min-h-screen supports-[min-height:100dvh]:min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="safe-top-bar border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 sm:h-14 sm:px-2 lg:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 sm:h-8 sm:w-8">
              <Wifi className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold tracking-tight">NetWatch</span>
              <span className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:block">
                Local WiFi Discovery &amp; Router Setup
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleToggleStandaloneMode}
              title="Toggle between Standalone On-Device mode and Remote/Desktop Server mode"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {connectionMode === 'standalone' ? (
                <>
                  <Smartphone className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Standalone</span>
                </>
              ) : (
                <>
                  <Server className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span>Server Mode</span>
                </>
              )}
            </button>
            {activeConnection ? (
              <button
                type="button"
                onClick={() => navigate('/overview')}
                className="inline-flex max-w-[145px] shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 sm:max-w-[230px]"
              >
                <span className="truncate">
                  Dashboard ({activeConnection.ssid || activeConnection.ipAddress})
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="safe-bottom-bar mx-auto max-w-7xl px-3.5 py-3.5 pb-6 sm:p-6 lg:p-8">
        <PageHeader
          title="Select Your WiFi Network & Connect Router"
          description="Discover nearby WiFi networks, verify your gateway router, and launch the live network dashboard."
        />

        <div className="grid gap-4 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-6">
            <WifiNetworkList
              scanResult={scanResult}
              scanning={scanning}
              scanError={scanError}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filteredNetworks={filteredNetworks}
              selectedNetwork={selectedNetwork}
              onSelectNetwork={handleSelectNetwork}
              onRefreshScan={() => void performWifiScan(true)}
              onClearScan={() => {
                setConnectError(null);
                setSearchQuery('');
                void clearScanResults();
              }}
            />
          </div>

          <div className="space-y-4 lg:col-span-6 lg:space-y-6">
            <RouterDiscoveryPanel
              selectionSummary={selectionSummary}
              primaryInterface={primaryInterface}
              routerIpInput={routerIpInput}
              onRouterIpChange={setRouterIpInput}
              discovering={discovering}
              onDiscoverRouter={handleManualDiscover}
              discoveryError={discoveryError}
              candidate={candidate}
            />

            <RouterAuthForm
              candidate={candidate}
              connecting={connecting}
              error={connectError}
              onConnect={(opts) => void handleConnectRouter(opts)}
              onForgetCredentials={handleForgetCredentials}
              onOpenDashboardReadOnly={() => navigate('/overview')}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export function WifiDiscoveryPage() {
  return (
    <EnsureSessionScanProvider>
      <WifiDiscoveryPageContent />
    </EnsureSessionScanProvider>
  );
}
