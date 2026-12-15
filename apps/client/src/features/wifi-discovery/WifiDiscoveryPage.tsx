import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Moon, Smartphone, Server, Sun, Wifi } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useDesktopMenu } from '../../hooks/useDesktopMenu';
import {
  getConnectionModeConfig,
  setConnectionModeConfig,
  type NetwatchConnectionMode,
} from '../../lib/connectionMode';
import {
  detectLocalNetworkInterfaces,
  selectPrimaryNetworkInterface,
} from '../../services/network-interface';
import {
  connectToRouterEndpoint,
  extractRouterConnectionError,
  forgetSavedRouterCredentials,
  loadSavedWorkspaceConnection,
  saveWorkspaceConnection,
} from '../../services/router-connection';
import { discoverRouterAtGateway } from '../../services/router-discovery';
import { scanWifiNetworks } from '../../services/wifi.service';
import {
  rankAndFilterWifiNetworks,
  summarizeSelectedWifiNetwork,
} from '../../services/wifi-discovery';
import type { RouterDiscoveryCandidate } from '../../types/router.types';
import type {
  LocalNetworkInterface,
  WifiNetwork,
  WifiScanResult,
} from '../../types/wifi.types';
import { RouterAuthForm } from './components/RouterAuthForm';
import { RouterDiscoveryPanel } from './components/RouterDiscoveryPanel';
import { WifiNetworkList } from './components/WifiNetworkList';

export function WifiDiscoveryPage() {
  useDesktopMenu();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const [scanResult, setScanResult] = useState<WifiScanResult | null>(null);
  const [interfaces, setInterfaces] = useState<LocalNetworkInterface[]>([]);
  const [selectedNetwork, setSelectedNetwork] = useState<WifiNetwork | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [scanning, setScanning] = useState(true);

  const [routerIpInput, setRouterIpInput] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<RouterDiscoveryCandidate | null>(null);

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
        ssid: selectedNetwork?.ssid ?? savedConnection?.ssid ?? null,
        subnetCidr: primaryInterface?.subnetCidr ?? savedConnection?.subnetCidr ?? null,
        interfaceName: primaryInterface?.name ?? null,
        isConnectedWifiGateway: Boolean(selectedNetwork?.isConnected ?? true),
      });
    }
  };

  const savedConnection = useMemo(() => loadSavedWorkspaceConnection(), []);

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

  const runRouterDiscovery = useCallback(
    async (params: {
      ipAddress?: string;
      ssid?: string | null;
      subnetCidr?: string | null;
      interfaceName?: string | null;
      isConnectedWifiGateway?: boolean;
    }) => {
      setDiscovering(true);
      setDiscoveryError(null);
      setConnectError(null);
      try {
        const result = await discoverRouterAtGateway(params);
        setCandidate(result);
        setRouterIpInput(result.ipAddress);
      } catch (err) {
        setDiscoveryError(extractRouterConnectionError(err).message);
      } finally {
        setDiscovering(false);
      }
    },
    []
  );

  const performScan = useCallback(
    async (refresh: boolean) => {
      setScanning(true);
      try {
        const [wifiRes, ifaceList] = await Promise.all([
          scanWifiNetworks(refresh),
          detectLocalNetworkInterfaces(),
        ]);
        setScanResult(wifiRes);
        setInterfaces(ifaceList);

        const preferredWifi =
          wifiRes.connectedNetwork ?? wifiRes.networks[0] ?? null;
        if (preferredWifi) {
          setSelectedNetwork(preferredWifi);
        }

        const primaryIface = selectPrimaryNetworkInterface(ifaceList, preferredWifi);
        const initialIp =
          primaryIface?.gatewayIp ?? savedConnection?.ipAddress ?? undefined;

        if (initialIp) {
          setRouterIpInput(initialIp);
          void runRouterDiscovery({
            ipAddress: initialIp,
            ssid: preferredWifi?.ssid ?? savedConnection?.ssid ?? null,
            subnetCidr: primaryIface?.subnetCidr ?? savedConnection?.subnetCidr ?? null,
            interfaceName: primaryIface?.name ?? null,
            isConnectedWifiGateway: Boolean(preferredWifi?.isConnected ?? true),
          });
        }
      } finally {
        setScanning(false);
      }
    },
    [runRouterDiscovery, savedConnection]
  );

  useEffect(() => {
    void performScan(false);
  }, [performScan]);

  const handleSelectNetwork = (network: WifiNetwork) => {
    setSelectedNetwork(network);
    setConnectError(null);

    if (network.isConnected) {
      const matched = selectPrimaryNetworkInterface(interfaces, network);
      if (matched?.gatewayIp) {
        setRouterIpInput(matched.gatewayIp);
        void runRouterDiscovery({
          ipAddress: matched.gatewayIp,
          ssid: network.ssid,
          subnetCidr: matched.subnetCidr,
          interfaceName: matched.name,
          isConnectedWifiGateway: true,
        });
      }
    }
  };

  const handleManualDiscover = () => {
    const trimmed = routerIpInput.trim();
    void runRouterDiscovery({
      ipAddress: trimmed || undefined,
      ssid: selectedNetwork?.ssid ?? savedConnection?.ssid ?? null,
      subnetCidr: primaryInterface?.subnetCidr ?? savedConnection?.subnetCidr ?? null,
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
        ssid: selectedNetwork?.ssid ?? candidate.ssid ?? savedConnection?.ssid ?? null,
        subnetCidr: primaryInterface?.subnetCidr ?? candidate.subnetCidr ?? null,
        macAddress: candidate.macAddress,
        adapterType: candidate.recommendedAdapter,
        username: options.username,
        password: options.password,
        saveCredentials: options.saveCredentials,
        useSavedCredentials: options.useSavedCredentials,
      });

      saveWorkspaceConnection({
        ssid: selectedNetwork?.ssid ?? candidate.ssid ?? savedConnection?.ssid ?? null,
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
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              <Wifi className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight">NetWatch</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Local WiFi Discovery &amp; Router Setup
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleStandaloneMode}
              title="Toggle between Standalone On-Device mode and Remote/Desktop Server mode"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {connectionMode === 'standalone' ? (
                <>
                  <Smartphone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Standalone</span>
                </>
              ) : (
                <>
                  <Server className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span>Server Mode</span>
                </>
              )}
            </button>
            {savedConnection ? (
              <button
                type="button"
                onClick={() => navigate('/overview')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Open Dashboard ({savedConnection.ssid || savedConnection.ipAddress})
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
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

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="mb-6">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Select Your WiFi Network &amp; Connect Router
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            NetWatch runs locally with no user account required. Discover available WiFi networks,
            verify your gateway router, and open the live network management dashboard.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <WifiNetworkList
              scanResult={scanResult}
              scanning={scanning}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filteredNetworks={filteredNetworks}
              selectedNetwork={selectedNetwork}
              onSelectNetwork={handleSelectNetwork}
              onRefreshScan={() => void performScan(true)}
            />
          </div>

          <div className="space-y-6 lg:col-span-6">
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
