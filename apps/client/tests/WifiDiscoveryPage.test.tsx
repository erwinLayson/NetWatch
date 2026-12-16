import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../src/contexts/ThemeContext';
import { WifiDiscoveryPage } from '../src/features/wifi-discovery/WifiDiscoveryPage';
import { api } from '../src/lib/api';
import { loadSavedWorkspaceConnection } from '../src/services/router-connection';
import { scanWifiNetworks } from '../src/services/wifi.service';
import { detectLocalNetworkInterfaces } from '../src/services/network-interface';

vi.mock('../src/services/wifi.service', () => ({
  scanWifiNetworks: vi.fn(),
}));

vi.mock('../src/services/network-interface', async () => {
  const actual = await vi.importActual<typeof import('../src/services/network-interface')>(
    '../src/services/network-interface'
  );
  return {
    ...actual,
    detectLocalNetworkInterfaces: vi.fn(),
  };
});

const MOCK_SCAN = {
  status: 'ok' as const,
  errorMessage: null,
  scannedAt: '2026-12-15T11:00:00Z',
  source: 'windows_wlan_api' as const,
  interfaces: [],
  networks: [
    {
      ssid: 'Adjong PrivateWifi',
      isHiddenSsid: false,
      bssid: '00:EB:D8:BA:3F:96',
      bssidList: ['00:EB:D8:BA:3F:96'],
      signalPercent: 86,
      rssiDbm: -56,
      security: 'WPA2-Personal',
      cipher: 'CCMP (AES)',
      radioType: '802.11n (Wi-Fi 4)',
      band: '2.4 GHz' as const,
      frequencyMhz: 2457,
      channel: 10,
      interfaceName: 'Wi-Fi',
      isConnected: true,
    },
    {
      ssid: 'Neighbor5G',
      isHiddenSsid: false,
      bssid: 'AA:BB:CC:DD:EE:01',
      bssidList: ['AA:BB:CC:DD:EE:01'],
      signalPercent: 52,
      rssiDbm: -74,
      security: 'WPA3-Personal',
      cipher: 'GCMP-128',
      radioType: '802.11ax (Wi-Fi 6)',
      band: '5 GHz' as const,
      frequencyMhz: 5180,
      channel: 36,
      interfaceName: 'Wi-Fi',
      isConnected: false,
    },
  ],
  connectedNetwork: {
    ssid: 'Adjong PrivateWifi',
    isHiddenSsid: false,
    bssid: '00:EB:D8:BA:3F:96',
    bssidList: ['00:EB:D8:BA:3F:96'],
    signalPercent: 86,
    rssiDbm: -56,
    security: 'WPA2-Personal',
    cipher: 'CCMP (AES)',
    radioType: '802.11n (Wi-Fi 4)',
    band: '2.4 GHz' as const,
    frequencyMhz: 2457,
    channel: 10,
    interfaceName: 'Wi-Fi',
    isConnected: true,
  },
};

const MOCK_INTERFACES = [
  {
    name: 'Wi-Fi',
    description: 'Intel(R) Wi-Fi 6 AX201 160MHz',
    interfaceType: 'wifi' as const,
    macAddress: 'E8:F4:08:CE:5C:4D',
    ipv4Address: '192.168.0.101',
    prefixLength: 24,
    subnetMask: '255.255.255.0',
    subnetCidr: '192.168.0.0/24',
    gatewayIp: '192.168.0.1',
    dnsServers: ['8.8.8.8', '1.1.1.1'],
    isUp: true,
    isWireless: true,
    isVirtual: false,
  },
];

function renderDiscoveryPage() {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<WifiDiscoveryPage />} />
          <Route path="/overview" element={<div>Overview Dashboard Ready</div>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe('WifiDiscoveryPage & Router Selection Workflow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('lists scanned WiFi networks, distinguishes connected vs nearby, and discovers MERCUSYS MW301R', async () => {
    vi.mocked(scanWifiNetworks).mockResolvedValue(MOCK_SCAN);
    vi.mocked(detectLocalNetworkInterfaces).mockResolvedValue(MOCK_INTERFACES);

    vi.spyOn(api, 'post').mockImplementation(async (url, payload) => {
      if (url === '/router/discover-gateway') {
        return {
          data: {
            success: true,
            data: {
              ipAddress: (payload as { ipAddress?: string })?.ipAddress || '192.168.0.1',
              macAddress: '00:EB:D8:BA:3F:96',
              subnetCidr: '192.168.0.0/24',
              interfaceName: 'Wi-Fi',
              ssid: 'Adjong PrivateWifi',
              isConnectedWifiGateway: true,
              isReachable: true,
              httpAdminReachable: true,
              httpsAdminReachable: false,
              latencyMs: 2,
              detectedBrand: 'MERCUSYS',
              detectedModel: 'MW301R',
              detectedFirmware: '1.11.0',
              detectedHardware: 'MW301R 3.0',
              detectedBanner: '300Mbps Wireless N Router (MW301R 3.0)',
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
            },
          },
        };
      }

      if (url === '/router/connect') {
        return {
          data: {
            success: true,
            data: {
              connected: true,
              authenticated: true,
              credentialsSaved: true,
              discoveredDevicesCount: 2,
              message: 'Connected',
              routerStatus: {
                id: 1,
                name: 'MERCUSYS MW301R',
                brand: 'MERCUSYS',
                model: 'MW301R',
                ipAddress: '192.168.0.1',
                macAddress: '00:EB:D8:BA:3F:96',
                adapterType: 'mercusys-mw301r',
                isReachable: true,
                httpAdminReachable: true,
                httpsAdminReachable: false,
                latencyMs: 2,
                lastCheckedAt: new Date().toISOString(),
                capabilities: {
                  deviceDiscovery: true,
                  dhcpClients: true,
                  snmp: false,
                  bandwidthMonitoring: false,
                  perDeviceBandwidth: false,
                  deviceBlocking: true,
                  deviceUnblocking: true,
                },
              },
            },
          },
        };
      }
      throw new Error(`Unexpected POST ${url}`);
    });

    renderDiscoveryPage();

    expect(await screen.findByText('Adjong PrivateWifi')).toBeInTheDocument();
    expect(screen.getByText('Neighbor5G')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'MERCUSYS MW301R' })).toBeInTheDocument();

    // Selecting a nearby disconnected network clearly informs the user without switching WiFi
    fireEvent.click(screen.getByRole('button', { name: /Neighbor5G/i }));
    expect(
      screen.getByText(/NetWatch does not automatically switch your Windows WiFi connection/i)
    ).toBeInTheDocument();

    // Re-select connected WiFi & authenticate with MW301R
    fireEvent.click(screen.getByRole('button', { name: /Adjong PrivateWifi/i }));
    fireEvent.change(await screen.findByLabelText(/Router Administrator Password/i), {
      target: { value: 'RouterSecret123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Connect & Open Dashboard/i }));

    expect(await screen.findByText('Overview Dashboard Ready')).toBeInTheDocument();
    expect(loadSavedWorkspaceConnection()?.ipAddress).toBe('192.168.0.1');
    expect(localStorage.getItem('netwatch_active_connection_v1')).toBeNull();
  });

  it('displays invalid router password errors gracefully and supports unreachable/unsupported states', async () => {
    vi.mocked(scanWifiNetworks).mockResolvedValue(MOCK_SCAN);
    vi.mocked(detectLocalNetworkInterfaces).mockResolvedValue(MOCK_INTERFACES);

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url, payload) => {
      const ip = (payload as { ipAddress?: string })?.ipAddress;
      if (url === '/router/discover-gateway') {
        if (ip === '192.168.8.1') {
          return {
            data: {
              success: true,
              data: {
                ipAddress: '192.168.8.1',
                macAddress: null,
                subnetCidr: '192.168.0.0/24',
                interfaceName: 'Wi-Fi',
                ssid: 'Adjong PrivateWifi',
                isConnectedWifiGateway: false,
                isReachable: false,
                httpAdminReachable: false,
                httpsAdminReachable: false,
                latencyMs: null,
                detectedBrand: null,
                detectedModel: null,
                detectedFirmware: null,
                detectedHardware: null,
                detectedBanner: null,
                recommendedAdapter: 'generic',
                supportsManagement: false,
                requiresCredentials: false,
                hasSavedCredentials: false,
                capabilities: {
                  deviceDiscovery: false,
                  dhcpClients: false,
                  snmp: false,
                  bandwidthMonitoring: false,
                  perDeviceBandwidth: false,
                  deviceBlocking: false,
                  deviceUnblocking: false,
                },
                limitationReason: 'Router administration ports (80/443) did not respond at 192.168.8.1.',
              },
            },
          };
        }

        return {
          data: {
            success: true,
            data: {
              ipAddress: '192.168.0.1',
              macAddress: '00:EB:D8:BA:3F:96',
              subnetCidr: '192.168.0.0/24',
              interfaceName: 'Wi-Fi',
              ssid: 'Adjong PrivateWifi',
              isConnectedWifiGateway: true,
              isReachable: true,
              httpAdminReachable: true,
              httpsAdminReachable: false,
              latencyMs: 2,
              detectedBrand: 'MERCUSYS',
              detectedModel: 'MW301R',
              detectedFirmware: '1.11.0',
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
            },
          },
        };
      }

      if (url === '/router/connect') {
        const axiosErr = Object.assign(new Error('Unauthorized'), {
          isAxiosError: true,
          response: {
            status: 401,
            data: {
              success: false,
              error: {
                code: 'INVALID_ROUTER_CREDENTIALS',
                message: 'MW301R authentication rejected: invalid router administrator password.',
              },
            },
          },
        });
        throw axiosErr;
      }

      throw new Error(`Unexpected POST ${url}`);
    });

    renderDiscoveryPage();
    expect(
      await screen.findByRole('heading', { name: 'MERCUSYS MW301R' })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Router Administrator Password/i), {
      target: { value: 'wrong-pass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Connect & Open Dashboard/i }));

    expect(
      await screen.findByText(/invalid router administrator password/i)
    ).toBeInTheDocument();

    // Test manual unreachable router IP entry
    fireEvent.change(screen.getByLabelText(/Router Gateway IPv4 Address/i), {
      target: { value: '192.168.8.1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Discover Router/i }));

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/router/discover-gateway', expect.objectContaining({ ipAddress: '192.168.8.1' })));
    expect(await screen.findByRole('heading', { name: 'Router Unreachable' })).toBeInTheDocument();
  });

  it('keeps distinct unassociated hidden BSS entries separate with Hidden SSID badges', async () => {
    vi.mocked(scanWifiNetworks).mockResolvedValue({
      ...MOCK_SCAN,
      networks: [
        ...MOCK_SCAN.networks,
        {
          ssid: '<Hidden Network>',
          isHiddenSsid: true,
          bssid: '11:22:33:44:55:AA',
          bssidList: ['11:22:33:44:55:AA'],
          signalPercent: 72,
          rssiDbm: -64,
          security: 'WPA2-Personal',
          cipher: 'CCMP (AES)',
          radioType: '802.11ax (Wi-Fi 6)',
          band: '5 GHz',
          frequencyMhz: 5180,
          channel: 36,
          interfaceName: 'Wi-Fi',
          isConnected: false,
        },
        {
          ssid: '<Hidden Network>',
          isHiddenSsid: true,
          bssid: '66:77:88:99:AA:BB',
          bssidList: ['66:77:88:99:AA:BB'],
          signalPercent: 44,
          rssiDbm: -78,
          security: 'Open',
          cipher: null,
          radioType: '802.11n (Wi-Fi 4)',
          band: '2.4 GHz',
          frequencyMhz: 2412,
          channel: 1,
          interfaceName: 'Wi-Fi',
          isConnected: false,
        },
      ],
    });
    vi.mocked(detectLocalNetworkInterfaces).mockResolvedValue(MOCK_INTERFACES);
    vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: {
          ipAddress: '192.168.0.1',
          macAddress: null,
          subnetCidr: '192.168.0.0/24',
          interfaceName: 'Wi-Fi',
          ssid: 'Adjong PrivateWifi',
          isConnectedWifiGateway: true,
          isReachable: false,
          httpAdminReachable: false,
          httpsAdminReachable: false,
          latencyMs: null,
          detectedBrand: null,
          detectedModel: null,
          detectedFirmware: null,
          detectedHardware: null,
          detectedBanner: null,
          recommendedAdapter: 'generic',
          supportsManagement: false,
          requiresCredentials: false,
          hasSavedCredentials: false,
          capabilities: {
            deviceDiscovery: false,
            dhcpClients: false,
            snmp: false,
            bandwidthMonitoring: false,
            perDeviceBandwidth: false,
            deviceBlocking: false,
            deviceUnblocking: false,
          },
          limitationReason: null,
        },
      },
    });

    renderDiscoveryPage();

    expect(await screen.findByText(/BSSID: 11:22:33:44:55:AA/i)).toBeInTheDocument();
    expect(screen.getByText(/BSSID: 66:77:88:99:AA:BB/i)).toBeInTheDocument();
    expect(screen.getAllByText('Hidden SSID')).toHaveLength(2);

    fireEvent.change(screen.getByPlaceholderText(/Filter by SSID, BSSID, security, or band/i), {
      target: { value: 'hidden' },
    });
    expect(screen.queryByText('Adjong PrivateWifi')).not.toBeInTheDocument();
    expect(screen.getAllByText('<Hidden Network>')).toHaveLength(2);
  });
});
