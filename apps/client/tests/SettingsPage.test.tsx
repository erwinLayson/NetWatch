import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsPage } from '../src/features/settings/SettingsPage';
import { api } from '../src/lib/api';

describe('SettingsPage', () => {
  it('renders monitoring, network, router, agent, and backup controls', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/settings/monitoring') {
        return {
          data: {
            success: true,
            data: {
              discoveryIntervalSec: 60,
              availabilityIntervalSec: 30,
              heartbeatIntervalSec: 15,
              consecutiveFailuresForOffline: 3,
              externalTargets: ['1.1.1.1', '8.8.8.8'],
              retentionDays: 30,
            },
          },
        };
      }
      if (url === '/network/configuration') {
        return {
          data: {
            success: true,
            data: {
              name: 'Primary WiFi LAN',
              ssid: 'Adjong PrivateWifi 2',
              gatewayIp: '192.168.0.1',
              subnetCidr: '192.168.0.0/24',
              dnsServersJson: '["8.8.8.8","1.1.1.1"]',
            },
          },
        };
      }
      if (url === '/router/status') {
        return {
          data: {
            success: true,
            data: {
              name: 'Primary Gateway Router',
              brand: 'Mercury / Mercusys',
              model: null,
              ipAddress: '192.168.0.1',
              macAddress: '00:EB:D8:BA:3F:96',
              adapterType: 'generic',
              hasCredentials: false,
              isReachable: true,
              httpAdminReachable: true,
              httpsAdminReachable: false,
              latencyMs: 2,
              lastCheckedAt: null,
              capabilities: {
                deviceDiscovery: false,
                dhcpClients: false,
                snmp: false,
                bandwidthMonitoring: false,
                perDeviceBandwidth: false,
                deviceBlocking: false,
                deviceUnblocking: false,
              },
            },
          },
        };
      }
      return {
        data: {
          success: true,
          data: [],
        },
      };
    });

    render(<SettingsPage />);

    expect(await screen.findByText(/Monitoring Intervals & Data Retention/i)).toBeInTheDocument();
    expect(screen.getByText(/Monitored LAN Configuration/i)).toBeInTheDocument();
    expect(screen.getByText(/Router Adapter & Credentials/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create SQLite Backup Now/i })).toBeInTheDocument();
  });
});
