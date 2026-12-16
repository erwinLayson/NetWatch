import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NetworkDevice } from '@netwatch/shared';
import { SocketProvider } from '../src/contexts/SocketContext';
import { ConnectedDevicesPage } from '../src/features/devices/ConnectedDevicesPage';
import { api } from '../src/lib/api';

const MOCK_DEVICES: NetworkDevice[] = [
  {
    id: 1,
    macAddress: '00:EB:D8:BA:3F:96',
    tempIdentifier: null,
    currentIp: '192.168.0.1',
    hostname: 'router.local',
    customName: 'Primary Gateway',
    manufacturer: 'Mercusys / Mercury',
    model: 'MW301R',
    deviceType: 'router',
    status: 'online',
    isTrusted: true,
    isBlocked: false,
    discoveryMethod: 'icmp',
    notes: null,
    firstSeenAt: '2026-12-15T00:00:00.000Z',
    lastSeenAt: '2026-12-15T02:00:00.000Z',
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T02:00:00.000Z',
  },
  {
    id: 2,
    macAddress: 'A4:83:E7:11:22:33',
    tempIdentifier: null,
    currentIp: '192.168.0.55',
    hostname: 'guest-phone',
    customName: null,
    manufacturer: 'Apple',
    model: 'iPhone 15',
    deviceType: 'mobile',
    status: 'offline',
    isTrusted: false,
    isBlocked: false,
    discoveryMethod: 'arp',
    notes: null,
    firstSeenAt: '2026-12-15T00:00:00.000Z',
    lastSeenAt: '2026-12-15T01:00:00.000Z',
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T01:00:00.000Z',
  },
];

describe('ConnectedDevicesPage', () => {
  it('renders discovered devices and filters by status and search query', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/devices') {
        return { data: { success: true, data: MOCK_DEVICES } };
      }
      return {
        data: {
          success: true,
          data: {
            deviceDiscovery: false,
            dhcpClients: false,
            snmp: false,
            bandwidthMonitoring: false,
            perDeviceBandwidth: false,
            deviceBlocking: false,
            deviceUnblocking: false,
          },
        },
      };
    });

    render(
      <SocketProvider>
        <ConnectedDevicesPage />
      </SocketProvider>
    );

    expect(await screen.findByText('Primary Gateway')).toBeInTheDocument();
    expect(screen.getByText('guest-phone')).toBeInTheDocument();
    expect(screen.getByText('MW301R')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Offline' }));
    expect(screen.queryByText('Primary Gateway')).not.toBeInTheDocument();
    expect(screen.getByText('guest-phone')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All Devices' }));
    fireEvent.change(screen.getByPlaceholderText(/search name, ip, mac/i), {
      target: { value: 'iPhone 15' },
    });
    expect(screen.getByText('guest-phone')).toBeInTheDocument();
    expect(screen.queryByText('Primary Gateway')).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/search name, ip, mac/i), {
      target: { value: '192.168.0.1' },
    });
    expect(screen.getByText('Primary Gateway')).toBeInTheDocument();
    expect(screen.queryByText('guest-phone')).not.toBeInTheDocument();
  });
});
