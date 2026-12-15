import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResponse, NetworkDevice } from '@netwatch/shared';
import { SocketProvider } from '../src/contexts/SocketContext';
import { ThemeProvider } from '../src/contexts/ThemeContext';
import { ConnectedDevicesPage } from '../src/features/devices/ConnectedDevicesPage';
import { DeviceDetailDrawer } from '../src/features/devices/components/DeviceDetailDrawer';
import { RuntimeModeSettingsCard } from '../src/features/settings/components/RuntimeModeSettingsCard';
import { WifiNetworkList } from '../src/features/wifi-discovery/components/WifiNetworkList';
import { DashboardLayout } from '../src/layouts/DashboardLayout';
import { api } from '../src/lib/api';
import {
  getConnectionModeConfig,
  setConnectionModeConfig,
} from '../src/lib/connectionMode';
import * as desktopLib from '../src/lib/desktop';

describe('Mobile Standalone UI & Navigation', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it('renders mobile bottom navigation bar and mode pill inside DashboardLayout', () => {
    setConnectionModeConfig({ mode: 'standalone', remoteServerUrl: 'http://127.0.0.1:3001' });

    render(
      <ThemeProvider>
        <SocketProvider>
          <MemoryRouter initialEntries={['/overview']}>
            <Routes>
              <Route element={<DashboardLayout />}>
                <Route path="/overview" element={<div>Overview Screen</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </SocketProvider>
      </ThemeProvider>
    );

    expect(screen.getByRole('navigation', { name: /Mobile navigation/i })).toBeInTheDocument();
    expect(screen.getByText('Standalone')).toBeInTheDocument();
    expect(screen.getByText('Standalone engine active')).toBeInTheDocument();
  });

  it('allows switching between Standalone On-Device and Remote Server modes in Settings', () => {
    setConnectionModeConfig({ mode: 'standalone', remoteServerUrl: 'http://127.0.0.1:3001' });
    const onModeChanged = vi.fn();

    render(<RuntimeModeSettingsCard onModeChanged={onModeChanged} />);

    const urlInput = screen.getByLabelText(/Remote NetWatch Server URL/i);
    fireEvent.change(urlInput, { target: { value: '192.168.0.105:3001' } });
    fireEvent.click(screen.getByRole('button', { name: /Remote \/ Local NetWatch Server/i }));

    expect(getConnectionModeConfig()).toEqual({
      mode: 'remote',
      remoteServerUrl: 'http://192.168.0.105:3001',
    });
    expect(onModeChanged).toHaveBeenCalledWith('remote');
  });

  it('shows mobile Wi-Fi permission & settings actions on permission_denied in Tauri Mobile', () => {
    vi.spyOn(desktopLib, 'isTauriMobile').mockReturnValue(true);

    render(
      <WifiNetworkList
        scanResult={{
          status: 'permission_denied',
          errorMessage: 'Grant Location and Nearby Wi-Fi permissions.',
          scannedAt: new Date().toISOString(),
          source: 'android_wifi_manager',
          interfaces: [],
          networks: [],
          connectedNetwork: null,
        }}
        scanning={false}
        searchQuery=""
        onSearchChange={() => {}}
        filteredNetworks={[]}
        selectedNetwork={null}
        onSelectNetwork={() => {}}
        onRefreshScan={() => {}}
      />
    );

    expect(screen.getByRole('button', { name: /Grant Wi-Fi & Location Access/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Wi-Fi Settings/i })).toBeInTheDocument();
  });

  it('shows Scan LAN Now button in ConnectedDevicesPage during standalone mode', async () => {
    setConnectionModeConfig({ mode: 'standalone', remoteServerUrl: 'http://127.0.0.1:3001' });
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [] as NetworkDevice[] } as ApiResponse<NetworkDevice[]>,
    });
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: { success: true, data: { createdCount: 0, updatedCount: 0, scannedCount: 0 } },
    });

    render(
      <ThemeProvider>
        <SocketProvider>
          <ConnectedDevicesPage />
        </SocketProvider>
      </ThemeProvider>
    );

    const scanBtn = await screen.findByRole('button', { name: /Scan LAN Now/i });
    fireEvent.click(scanBtn);

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/router/discover'));
    expect(getSpy).toHaveBeenCalledWith('/devices');
  });

  it('opens and closes the mobile drawer cleanly and exposes quick Switch link', () => {
    setConnectionModeConfig({ mode: 'standalone', remoteServerUrl: 'http://127.0.0.1:3001' });

    render(
      <ThemeProvider>
        <SocketProvider>
          <MemoryRouter initialEntries={['/overview']}>
            <Routes>
              <Route element={<DashboardLayout />}>
                <Route path="/overview" element={<div>Overview Screen</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </SocketProvider>
      </ThemeProvider>
    );

    expect(screen.getByRole('link', { name: /Switch active Wi-Fi or router/i })).toHaveAttribute(
      'href',
      '/'
    );

    const menuButton = screen.getByRole('button', { name: /Open navigation menu/i });
    fireEvent.click(menuButton);

    const closeButton = screen.getByRole('button', { name: /Close navigation menu/i });
    expect(closeButton).toBeInTheDocument();
    fireEvent.click(closeButton);

    expect(screen.queryByRole('button', { name: /Close navigation menu/i })).not.toBeInTheDocument();
  });

  it('renders DeviceDetailDrawer as a dialog sheet with compact header and close button', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [] } as ApiResponse<unknown[]>,
    });
    const onClose = vi.fn();

    render(
      <DeviceDetailDrawer
        device={{
          id: 1,
          macAddress: '00:EB:D8:BA:3F:96',
          tempIdentifier: null,
          currentIp: '192.168.0.105',
          hostname: 'pixel-8',
          customName: 'Living Room Phone',
          manufacturer: 'Google',
          deviceType: 'mobile',
          status: 'online',
          isTrusted: true,
          isBlocked: false,
          discoveryMethod: 'arp',
          notes: null,
          firstSeenAt: '2026-12-15T00:00:00.000Z',
          lastSeenAt: '2026-12-15T02:00:00.000Z',
          createdAt: '2026-12-15T00:00:00.000Z',
          updatedAt: '2026-12-15T02:00:00.000Z',
        }}
        routerCapabilities={null}
        onClose={onClose}
        onUpdated={() => {}}
      />
    );

    expect(await screen.findByText('Living Room Phone')).toBeInTheDocument();
    expect(screen.getByText('00:EB:D8:BA:3F:96')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close device details/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
