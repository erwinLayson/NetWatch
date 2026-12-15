import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AccessControlPage } from '../src/features/access-control/AccessControlPage';
import { api } from '../src/lib/api';

describe('AccessControlPage', () => {
  it('renders router capabilities, disables unsupported blocking, and lists audit logs', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/router/status') {
        return {
          data: {
            success: true,
            data: {
              id: 1,
              name: 'Primary Gateway Router',
              brand: 'Mercury / Mercusys',
              model: null,
              ipAddress: '192.168.0.1',
              macAddress: '00:EB:D8:BA:3F:96',
              adapterType: 'generic',
              isReachable: true,
              httpAdminReachable: true,
              httpsAdminReachable: false,
              latencyMs: 2,
              lastCheckedAt: '2026-12-15T02:00:00.000Z',
              capabilities: {
                deviceDiscovery: false,
                dhcpClients: false,
                snmp: false,
                bandwidthMonitoring: false,
                perDeviceBandwidth: false,
                deviceBlocking: false,
                deviceUnblocking: false,
              },
              limitationReason:
                'Generic router adapter only verifies gateway/admin port reachability.',
            },
          },
        };
      }
      if (url === '/devices') {
        return {
          data: {
            success: true,
            data: [
              {
                id: 10,
                macAddress: 'AA:BB:CC:DD:EE:99',
                tempIdentifier: null,
                currentIp: '192.168.0.150',
                hostname: 'unknown-phone',
                customName: null,
                manufacturer: 'Samsung',
                deviceType: 'mobile',
                status: 'online',
                isTrusted: false,
                isBlocked: false,
                discoveryMethod: 'arp',
                notes: null,
                firstSeenAt: '2026-12-15T02:00:00.000Z',
                lastSeenAt: '2026-12-15T02:05:00.000Z',
                createdAt: '2026-12-15T02:00:00.000Z',
                updatedAt: '2026-12-15T02:05:00.000Z',
              },
            ],
          },
        };
      }
      return {
        data: {
          success: true,
          data: [
            {
              id: 1,
              userId: 1,
              action: 'router.probe',
              resourceType: 'router',
              resourceId: '1',
              outcome: 'success',
              details: { message: 'HTTP port 80 reachable' },
              ipAddress: '127.0.0.1',
              createdAt: '2026-12-15T02:05:00.000Z',
            },
          ],
        },
      };
    });

    render(<AccessControlPage />);

    expect(await screen.findByText('Primary Gateway Router')).toBeInTheDocument();
    expect(screen.getByText('unknown-phone')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^block$/i })).toBeDisabled();
    expect(screen.getByText('router.probe')).toBeInTheDocument();
  });
});
