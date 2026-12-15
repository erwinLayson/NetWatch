import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/contexts/AuthContext';
import { SocketProvider } from '../src/contexts/SocketContext';
import { NetworkMonitoringPage } from '../src/features/monitoring/NetworkMonitoringPage';
import { api } from '../src/lib/api';

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 600, height: 300 }}>{children}</div>
    ),
  };
});

describe('NetworkMonitoringPage', () => {
  it('renders separated gateway and external internet stats and target breakdown', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          rangeMinutes: 60,
          gateway: {
            avgLatencyMs: 2.5,
            avgPacketLossPercent: 0,
            uptimePercent: 100,
            samples: 10,
          },
          external: {
            avgLatencyMs: 16.4,
            avgPacketLossPercent: 0,
            uptimePercent: 100,
            samples: 20,
          },
          series: [
            {
              id: 1,
              target: '192.168.0.1',
              targetType: 'gateway',
              latencyMs: 2.5,
              packetLossPercent: 0,
              isReachable: true,
              measurementSource: 'agent_icmp:Wi-Fi',
              measuredAt: '2026-12-15T02:00:00.000Z',
            },
            {
              id: 2,
              target: '1.1.1.1',
              targetType: 'external_dns',
              latencyMs: 16.4,
              packetLossPercent: 0,
              isReachable: true,
              measurementSource: 'agent_icmp:external',
              measuredAt: '2026-12-15T02:00:00.000Z',
            },
          ],
        },
      },
    });

    render(
      <AuthProvider>
        <SocketProvider>
          <NetworkMonitoringPage />
        </SocketProvider>
      </AuthProvider>
    );

    expect(await screen.findByText('Local Gateway (Router)')).toBeInTheDocument();
    expect(screen.getByText('External Internet (Multi-Target)')).toBeInTheDocument();
    expect(screen.getByText('192.168.0.1')).toBeInTheDocument();
    expect(screen.getByText('1.1.1.1')).toBeInTheDocument();
  });
});
