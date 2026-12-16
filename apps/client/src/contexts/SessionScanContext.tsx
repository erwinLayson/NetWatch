import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../lib/api';
import {
  detectLocalNetworkInterfaces,
  selectPrimaryNetworkInterface,
} from '../services/network-interface';
import {
  clearSavedWorkspaceConnection,
  extractRouterConnectionError,
  loadSavedWorkspaceConnection,
  saveWorkspaceConnection,
  subscribeWorkspaceConnection,
} from '../services/router-connection';
import { discoverRouterAtGateway } from '../services/router-discovery';
import { scanWifiNetworks } from '../services/wifi.service';
import type { RouterDiscoveryCandidate, SavedWorkspaceConnection } from '../types/router.types';
import type {
  LocalNetworkInterface,
  WifiNetwork,
  WifiScanResult,
} from '../types/wifi.types';

export interface SessionScanControllerValue {
  scanResult: WifiScanResult | null;
  scanning: boolean;
  scanError: string | null;
  interfaces: LocalNetworkInterface[];
  selectedNetwork: WifiNetwork | null;
  candidate: RouterDiscoveryCandidate | null;
  discovering: boolean;
  discoveryError: string | null;
  routerIpInput: string;
  activeConnection: SavedWorkspaceConnection | null;
  setRouterIpInput: (ip: string) => void;
  performWifiScan: (refresh: boolean) => Promise<void>;
  selectWifiNetwork: (network: WifiNetwork) => void;
  runRouterDiscovery: (params: {
    ipAddress?: string;
    ssid?: string | null;
    subnetCidr?: string | null;
    interfaceName?: string | null;
    isConnectedWifiGateway?: boolean;
  }) => Promise<void>;
  setActiveConnection: (connection: SavedWorkspaceConnection | null) => void;
  clearScanResults: () => Promise<void>;
}

const SessionScanContext = createContext<SessionScanControllerValue | null>(null);

export function useSessionScanController(): SessionScanControllerValue {
  const [scanResult, setScanResult] = useState<WifiScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [interfaces, setInterfaces] = useState<LocalNetworkInterface[]>([]);
  const [selectedNetwork, setSelectedNetwork] = useState<WifiNetwork | null>(null);
  const [candidate, setCandidate] = useState<RouterDiscoveryCandidate | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [routerIpInput, setRouterIpInput] = useState('');
  const [activeConnection, setActiveConnectionState] = useState<SavedWorkspaceConnection | null>(
    () => loadSavedWorkspaceConnection()
  );

  const mountedRef = useRef(true);
  const sessionEpochRef = useRef(1);
  const scanSeqRef = useRef(0);
  const discoverySeqRef = useRef(0);
  const scanResultRef = useRef<WifiScanResult | null>(null);

  useEffect(() => {
    scanResultRef.current = scanResult;
  }, [scanResult]);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = subscribeWorkspaceConnection(() => {
      if (mountedRef.current) {
        setActiveConnectionState(loadSavedWorkspaceConnection());
      }
    });

    const handleSessionExit = () => {
      sessionEpochRef.current += 1;
      scanSeqRef.current += 1;
      discoverySeqRef.current += 1;
      clearSavedWorkspaceConnection();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handleSessionExit);
      window.addEventListener('beforeunload', handleSessionExit);
    }

    return () => {
      mountedRef.current = false;
      sessionEpochRef.current += 1;
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handleSessionExit);
        window.removeEventListener('beforeunload', handleSessionExit);
      }
    };
  }, []);

  const runRouterDiscovery = useCallback(
    async (params: {
      ipAddress?: string;
      ssid?: string | null;
      subnetCidr?: string | null;
      interfaceName?: string | null;
      isConnectedWifiGateway?: boolean;
    }) => {
      const seq = ++discoverySeqRef.current;
      const epoch = sessionEpochRef.current;
      setDiscovering(true);
      setDiscoveryError(null);
      try {
        const result = await discoverRouterAtGateway(params);
        if (!mountedRef.current || epoch !== sessionEpochRef.current || seq !== discoverySeqRef.current) {
          return;
        }
        setCandidate(result);
        setRouterIpInput(result.ipAddress);
      } catch (err) {
        if (!mountedRef.current || epoch !== sessionEpochRef.current || seq !== discoverySeqRef.current) {
          return;
        }
        setDiscoveryError(extractRouterConnectionError(err).message);
      } finally {
        if (mountedRef.current && epoch === sessionEpochRef.current && seq === discoverySeqRef.current) {
          setDiscovering(false);
        }
      }
    },
    []
  );

  const performWifiScan = useCallback(
    async (refresh: boolean) => {
      const seq = ++scanSeqRef.current;
      const epoch = sessionEpochRef.current;
      setScanning(true);
      setScanError(null);

      try {
        const [wifiRes, ifaceList] = await Promise.all([
          scanWifiNetworks(refresh),
          detectLocalNetworkInterfaces(),
        ]);

        if (!mountedRef.current || epoch !== sessionEpochRef.current || seq !== scanSeqRef.current) {
          return;
        }

        const prev = scanResultRef.current;
        const hasPriorValidScan = Boolean(prev && prev.status === 'ok');
        const isFailureStatus =
          wifiRes.status === 'error' ||
          (hasPriorValidScan &&
            (wifiRes.status === 'permission_denied' || wifiRes.status === 'radio_off'));

        if (isFailureStatus) {
          setScanError(
            wifiRes.errorMessage ||
              'WiFi scan failed. Showing last captured results from this session.'
          );
          return;
        }

        setScanResult(wifiRes);
        setInterfaces(ifaceList);
        setScanError(null);

        const preferredWifi = wifiRes.connectedNetwork ?? wifiRes.networks[0] ?? null;
        setSelectedNetwork(preferredWifi);

        const primaryIface = selectPrimaryNetworkInterface(ifaceList, preferredWifi);
        const currentActive = loadSavedWorkspaceConnection();
        const initialIp = primaryIface?.gatewayIp ?? currentActive?.ipAddress ?? undefined;

        if (initialIp) {
          setRouterIpInput(initialIp);
          void runRouterDiscovery({
            ipAddress: initialIp,
            ssid: preferredWifi?.ssid ?? currentActive?.ssid ?? null,
            subnetCidr: primaryIface?.subnetCidr ?? currentActive?.subnetCidr ?? null,
            interfaceName: primaryIface?.name ?? null,
            isConnectedWifiGateway: Boolean(preferredWifi?.isConnected ?? true),
          });
        } else {
          setCandidate(null);
          setDiscoveryError(null);
        }
      } catch (err) {
        if (!mountedRef.current || epoch !== sessionEpochRef.current || seq !== scanSeqRef.current) {
          return;
        }
        setScanError(
          err instanceof Error
            ? err.message
            : 'WiFi scan failed. Showing last captured results from this session.'
        );
      } finally {
        if (mountedRef.current && epoch === sessionEpochRef.current && seq === scanSeqRef.current) {
          setScanning(false);
        }
      }
    },
    [runRouterDiscovery]
  );

  const selectWifiNetwork = useCallback(
    (network: WifiNetwork) => {
      setSelectedNetwork(network);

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
      } else {
        // Switching selection to a non-connected SSID must never keep showing the prior router
        discoverySeqRef.current += 1;
        setDiscovering(false);
        setCandidate(null);
        setDiscoveryError(null);
        setRouterIpInput('');
      }
    },
    [interfaces, runRouterDiscovery]
  );

  const setActiveConnection = useCallback((connection: SavedWorkspaceConnection | null) => {
    if (connection) {
      saveWorkspaceConnection(connection);
    } else {
      clearSavedWorkspaceConnection();
    }
    setActiveConnectionState(connection);
  }, []);

  const clearScanResults = useCallback(async () => {
    sessionEpochRef.current += 1;
    scanSeqRef.current += 1;
    discoverySeqRef.current += 1;

    setScanResult(null);
    setScanning(false);
    setScanError(null);
    setInterfaces([]);
    setSelectedNetwork(null);
    setCandidate(null);
    setDiscovering(false);
    setDiscoveryError(null);
    setRouterIpInput('');
    clearSavedWorkspaceConnection();
    setActiveConnectionState(null);

    try {
      await api.delete('/network/session');
    } catch {
      // Session state in memory is already cleared on the client even if remote server is offline
    }
  }, []);

  return {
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
  };
}

export function SessionScanProvider({ children }: { children: ReactNode }) {
  const controller = useSessionScanController();
  return (
    <SessionScanContext.Provider value={controller}>{children}</SessionScanContext.Provider>
  );
}

export function EnsureSessionScanProvider({ children }: { children: ReactNode }) {
  const existing = useContext(SessionScanContext);
  if (existing) {
    return <>{children}</>;
  }
  return <SessionScanProvider>{children}</SessionScanProvider>;
}

export function useSessionScan(): SessionScanControllerValue {
  const ctx = useContext(SessionScanContext);
  if (!ctx) {
    throw new Error('useSessionScan must be used inside SessionScanProvider');
  }
  return ctx;
}
