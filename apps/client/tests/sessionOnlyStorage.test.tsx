import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResponse, Mw301rTransport, NetworkDevice, WifiScanResult } from '@netwatch/shared';
import { ThemeProvider } from '../src/contexts/ThemeContext';
import {
  SessionScanProvider,
  useSessionScan,
} from '../src/contexts/SessionScanContext';
import { WifiDiscoveryPage } from '../src/features/wifi-discovery/WifiDiscoveryPage';
import { api } from '../src/lib/api';
import { getConnectionModeConfig, setConnectionModeConfig } from '../src/lib/connectionMode';
import { purgeLegacyScanPersistence } from '../src/lib/sessionCleanup';
import * as interfaceService from '../src/services/network-interface';
import {
  clearSavedWorkspaceConnection,
  loadSavedWorkspaceConnection,
  saveWorkspaceConnection,
} from '../src/services/router-connection';
import * as discoveryService from '../src/services/router-discovery';
import * as wifiService from '../src/services/wifi.service';
import {
  resetStandaloneLanEngineState,
  runStandaloneDiscoveryCycle,
  standaloneGetOverview,
  standaloneProcessDiscoveryBatch,
  standaloneProcessMetricsBatch,
} from '../src/standalone/lanEngine';
import {
  clearStandaloneSessionData,
  getStandaloneState,
  mutateStandaloneState,
  persistStandaloneConfigFromState,
  resetStandaloneMemoryOnlyForTest,
  resetStandaloneStateForTests,
} from '../src/standalone/storage';
import { standaloneConnectToRouter } from '../src/standalone/routerService';
import type { LocalNetworkInterface } from '../src/types/wifi.types';

function makeScanResult(ssids: string[]): WifiScanResult {
  const now = new Date().toISOString();
  return {
    status: 'ok',
    errorMessage: null,
    scannedAt: now,
    source: 'android_wifi_manager',
    interfaces: [],
    connectedNetwork: ssids[0]
      ? {
          ssid: ssids[0],
          bssid: '00:EB:D8:BA:3F:96',
          bssidList: ['00:EB:D8:BA:3F:96'],
          isHiddenSsid: false,
          signalPercent: 90,
          rssiDbm: -45,
          security: 'WPA2-Personal',
          cipher: 'CCMP',
          radioType: '802.11n',
          band: '2.4 GHz',
          channel: 6,
          frequencyMhz: 2437,
          interfaceName: 'wlan0',
          isConnected: true,
        }
      : null,
    networks: ssids.map((ssid, index) => ({
      ssid,
      bssid: `00:11:22:33:44:0${index + 1}`,
      bssidList: [`00:11:22:33:44:0${index + 1}`],
      isHiddenSsid: false,
      signalPercent: 90 - index * 10,
      rssiDbm: -45 - index * 5,
      security: 'WPA2-Personal',
      cipher: 'CCMP',
      radioType: '802.11ac',
      band: '5 GHz',
      channel: 36 + index * 4,
      frequencyMhz: 5180,
      interfaceName: 'wlan0',
      isConnected: index === 0,
    })),
  };
}

function SessionProbeHarness() {
  const ctx = useSessionScan();
  return (
    <div>
      <span data-testid="scanning">{String(ctx.scanning)}</span>
      <span data-testid="error">{ctx.scanError ?? ''}</span>
      <span data-testid="networks">{ctx.scanResult?.networks.map((n) => n.ssid).join(',') ?? 'EMPTY'}</span>
      <span data-testid="candidate">{ctx.candidate?.ipAddress ?? 'NONE'}</span>
      <button type="button" onClick={() => void ctx.performWifiScan(true)}>
        Trigger Scan
      </button>
      <button type="button" onClick={() => void ctx.clearScanResults()}>
        Clear All
      </button>
    </div>
  );
}

describe('Session-Only Temporary Scan & Discovery Lifecycle', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    clearSavedWorkspaceConnection();
    resetStandaloneLanEngineState();
    await resetStandaloneStateForTests();
    setConnectionModeConfig({ mode: 'standalone', remoteServerUrl: 'http://127.0.0.1:3001' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts empty, replaces results on new scan, preserves prior scan on failure, and clears immediately', async () => {
    const scanMock = vi
      .spyOn(wifiService, 'scanWifiNetworks')
      .mockResolvedValueOnce(makeScanResult(['Mercusys_A', 'Cafe_5G']))
      .mockResolvedValueOnce(makeScanResult(['Office_WiFi']))
      .mockRejectedValueOnce(new Error('Wi-Fi hardware busy'));

    vi.spyOn(interfaceService, 'detectLocalNetworkInterfaces').mockResolvedValue([
      {
        name: 'wlan0',
        description: 'Android Wi-Fi',
        interfaceType: 'wifi',
        macAddress: 'AA:AA:AA:AA:AA:AA',
        ipv4Address: '192.168.0.105',
        prefixLength: 24,
        subnetMask: '255.255.255.0',
        subnetCidr: '192.168.0.0/24',
        gatewayIp: '192.168.0.1',
        dnsServers: ['192.168.0.1'],
        isUp: true,
        isWireless: true,
        isVirtual: false,
      } satisfies LocalNetworkInterface,
    ]);
    vi.spyOn(discoveryService, 'discoverRouterAtGateway').mockResolvedValue({
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      subnetCidr: '192.168.0.0/24',
      interfaceName: 'wlan0',
      ssid: 'Mercusys_A',
      isConnectedWifiGateway: true,
      isReachable: true,
      httpAdminReachable: true,
      httpsAdminReachable: false,
      latencyMs: 3,
      detectedBrand: 'MERCUSYS',
      detectedModel: 'MW301R',
      detectedFirmware: null,
      detectedHardware: null,
      detectedBanner: null,
      recommendedAdapter: 'mercusys-mw301r',
      supportsManagement: true,
      requiresCredentials: true,
      hasSavedCredentials: false,
      capabilities: {
        deviceDiscovery: true,
        dhcpClients: true,
        snmp: false,
        bandwidthMonitoring: false,
        perDeviceBandwidth: false,
        deviceBlocking: true,
        deviceUnblocking: true,
      },
      limitationReason: null,
    });

    render(
      <SessionScanProvider>
        <SessionProbeHarness />
      </SessionScanProvider>
    );

    // 1. Starts empty
    expect(screen.getByTestId('networks')).toHaveTextContent('EMPTY');

    // 2. First successful scan
    fireEvent.click(screen.getByText('Trigger Scan'));
    await waitFor(() =>
      expect(screen.getByTestId('networks')).toHaveTextContent('Mercusys_A,Cafe_5G')
    );

    // 3. Second scan replaces previous results (never merges Mercusys_A / Cafe_5G)
    fireEvent.click(screen.getByText('Trigger Scan'));
    await waitFor(() => expect(screen.getByTestId('networks')).toHaveTextContent('Office_WiFi'));
    expect(screen.getByTestId('networks').textContent).not.toContain('Mercusys_A');

    // 4. Failed third scan preserves last successful session results and surfaces error
    fireEvent.click(screen.getByText('Trigger Scan'));
    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('Wi-Fi hardware busy'));
    expect(screen.getByTestId('networks')).toHaveTextContent('Office_WiFi');

    // 5. Clear removes all temporary scan results immediately
    fireEvent.click(screen.getByText('Clear All'));
    await waitFor(() => expect(screen.getByTestId('networks')).toHaveTextContent('EMPTY'));
    expect(screen.getByTestId('candidate')).toHaveTextContent('NONE');
    expect(scanMock).toHaveBeenCalledTimes(3);
  });

  it('ignores stale out-of-order async scan responses', async () => {
    let resolveFirst!: (value: WifiScanResult) => void;
    let resolveSecond!: (value: WifiScanResult) => void;

    vi.spyOn(wifiService, 'scanWifiNetworks')
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
      .mockImplementationOnce(() => new Promise((r) => { resolveSecond = r; }));
    vi.spyOn(interfaceService, 'detectLocalNetworkInterfaces').mockResolvedValue([]);

    render(
      <SessionScanProvider>
        <SessionProbeHarness />
      </SessionScanProvider>
    );

    fireEvent.click(screen.getByText('Trigger Scan'));
    fireEvent.click(screen.getByText('Trigger Scan'));

    await act(async () => {
      resolveSecond(makeScanResult(['NewestNetwork']));
    });
    await waitFor(() =>
      expect(screen.getByTestId('networks')).toHaveTextContent('NewestNetwork')
    );

    // Delayed first scan resolves later -> MUST NOT overwrite NewestNetwork
    await act(async () => {
      resolveFirst(makeScanResult(['StaleOldNetwork']));
    });
    expect(screen.getByTestId('networks')).toHaveTextContent('NewestNetwork');
  });

  it('clears stale router candidate when user selects another non-connected WiFi network', async () => {
    vi.spyOn(wifiService, 'scanWifiNetworks').mockResolvedValue(
      makeScanResult(['Mercusys_MW301R', 'OtherNeighborWifi'])
    );
    vi.spyOn(interfaceService, 'detectLocalNetworkInterfaces').mockResolvedValue([
      {
        name: 'wlan0',
        description: 'Wi-Fi',
        interfaceType: 'wifi',
        macAddress: 'AA:AA:AA:AA:AA:AA',
        ipv4Address: '192.168.0.105',
        prefixLength: 24,
        subnetMask: '255.255.255.0',
        subnetCidr: '192.168.0.0/24',
        gatewayIp: '192.168.0.1',
        dnsServers: [],
        isUp: true,
        isWireless: true,
        isVirtual: false,
      },
    ]);
    vi.spyOn(discoveryService, 'discoverRouterAtGateway').mockResolvedValue({
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      subnetCidr: '192.168.0.0/24',
      interfaceName: 'wlan0',
      ssid: 'Mercusys_MW301R',
      isConnectedWifiGateway: true,
      isReachable: true,
      httpAdminReachable: true,
      httpsAdminReachable: false,
      latencyMs: 2,
      detectedBrand: 'MERCUSYS',
      detectedModel: 'MW301R',
      detectedFirmware: null,
      detectedHardware: null,
      detectedBanner: null,
      recommendedAdapter: 'mercusys-mw301r',
      supportsManagement: true,
      requiresCredentials: true,
      hasSavedCredentials: false,
      capabilities: {
        deviceDiscovery: true,
        dhcpClients: true,
        snmp: false,
        bandwidthMonitoring: false,
        perDeviceBandwidth: false,
        deviceBlocking: true,
        deviceUnblocking: true,
      },
      limitationReason: null,
    });

    render(
      <ThemeProvider>
        <MemoryRouter>
          <WifiDiscoveryPage />
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(await screen.findByRole('heading', { name: 'MERCUSYS MW301R' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /OtherNeighborWifi/i }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'MERCUSYS MW301R' })).not.toBeInTheDocument()
    );
  });

  it('never writes temporary scan/device/metric data to localStorage/sessionStorage and starts empty after simulated restart while keeping persistent settings', async () => {
    // 1. Configure persistent settings & intentionally saved router creds + legacy garbage
    localStorage.setItem('netwatch_offline_cache_devices', '{"old":true}');
    localStorage.setItem('netwatch_active_connection_v1', '{"ipAddress":"192.168.0.1"}');
    localStorage.setItem('netwatch_standalone_snapshot_v1', '{"devices":[{"id":99}]}');
    purgeLegacyScanPersistence();

    expect(localStorage.getItem('netwatch_offline_cache_devices')).toBeNull();
    expect(localStorage.getItem('netwatch_active_connection_v1')).toBeNull();
    expect(localStorage.getItem('netwatch_standalone_snapshot_v1')).toBeNull();

    setConnectionModeConfig({ mode: 'standalone', remoteServerUrl: 'http://192.168.1.50:3001' });
    await mutateStandaloneState((st) => {
      st.monitoringSettings.availabilityIntervalSec = 15;
      persistStandaloneConfigFromState(st);
    });

    // 2. Populate temporary session discovery + metrics + workspace connection
    saveWorkspaceConnection({
      ssid: 'TempSessionWifi',
      ipAddress: '192.168.0.1',
      subnetCidr: '192.168.0.0/24',
      adapterType: 'mercusys-mw301r',
      authenticated: true,
      lastConnectedAt: new Date().toISOString(),
    });

    const now = new Date().toISOString();
    await standaloneProcessDiscoveryBatch([
      {
        macAddress: 'AA:BB:CC:DD:EE:01',
        ipAddress: '192.168.0.10',
        hostname: 'SessionPhone',
        status: 'online',
        discoveryMethod: 'arp',
        seenAt: now,
      },
    ]);
    await standaloneProcessMetricsBatch([
      {
        target: '192.168.0.1',
        targetType: 'gateway',
        latencyMs: 4,
        packetLossPercent: 0,
        isReachable: true,
        measurementSource: 'probe',
        measuredAt: now,
      },
    ]);

    // Verify replacement semantics on a new batch with replaceAll: true
    await standaloneProcessDiscoveryBatch(
      [
        {
          macAddress: '11:22:33:44:55:66',
          ipAddress: '192.168.1.25',
          hostname: 'ReplacedDevice',
          status: 'online',
          discoveryMethod: 'arp',
          seenAt: now,
        },
      ],
      { replaceAll: true }
    );
    const listAfterReplace = await api.get<ApiResponse<NetworkDevice[]>>('/devices');
    expect(listAfterReplace.data.data).toHaveLength(1);
    expect(listAfterReplace.data.data[0].hostname).toBe('ReplacedDevice');

    // Assert NO temporary scan data leaked into localStorage or sessionStorage
    const dumpLs = JSON.stringify({ ...localStorage });
    expect(dumpLs).not.toContain('SessionPhone');
    expect(dumpLs).not.toContain('ReplacedDevice');
    expect(dumpLs).not.toContain('TempSessionWifi');
    expect(dumpLs).not.toContain('11:22:33:44:55:66');
    expect(sessionStorage.length).toBe(0);

    // 3. Simulate app restart (in-memory wiped, localStorage untouched)
    resetStandaloneMemoryOnlyForTest();
    clearSavedWorkspaceConnection();

    expect(loadSavedWorkspaceConnection()).toBeNull();
    const freshOverview = await standaloneGetOverview();
    expect(freshOverview.totalDevices).toBe(0);
    expect(freshOverview.recentEvents).toHaveLength(0);
    expect(freshOverview.averageLatencyMs).toBeNull();

    // Legitimate persistent settings & connection mode survived!
    const freshState = await getStandaloneState();
    expect(freshState.monitoringSettings.availabilityIntervalSec).toBe(15);
    expect(getConnectionModeConfig().remoteServerUrl).toBe('http://192.168.1.50:3001');

    // Clean standalone runner cycle no-op guard
    await clearStandaloneSessionData();
    const cycleRes = await runStandaloneDiscoveryCycle();
    expect(cycleRes.scannedCount).toBe(0);
  });

  it('clears previous router devices and brand when switching to a different router IP/SSID', async () => {
    const mwTransport: Mw301rTransport = {
      post: async (url) => {
        if (new URL(url).searchParams.get('code') === '2') {
          return { status: 404, text: '' };
        }
        return { status: 200, text: '00000\r\n' };
      },
    };

    // Seed session with MW301R discovery
    await standaloneProcessDiscoveryBatch([
      {
        macAddress: 'AA:BB:CC:DD:EE:99',
        ipAddress: '192.168.0.105',
        hostname: 'MW301R-Client',
        status: 'online',
        discoveryMethod: 'router_dhcp',
        seenAt: new Date().toISOString(),
      },
    ]);

    // Connect to a completely different generic router (192.168.1.1 / CafeWifi)
    const result = await standaloneConnectToRouter(
      {
        ipAddress: '192.168.1.1',
        ssid: 'CafeWifi',
        subnetCidr: '192.168.1.0/24',
        saveCredentials: false,
      },
      {
        transport: mwTransport,
        probeHttp: async () => ({
          httpAdminReachable: true,
          httpsAdminReachable: false,
          latencyMs: 5,
          detectedBanner: 'OpenWrt LuCI',
          detectedModelHint: null,
        }),
        readMw301rInfo: async () => null,
      }
    );

    expect(result.routerStatus.ipAddress).toBe('192.168.1.1');
    expect(result.routerStatus.brand).not.toBe('MERCUSYS');

    const overview = await standaloneGetOverview();
    expect(overview.totalDevices).toBe(0);
  });
});
