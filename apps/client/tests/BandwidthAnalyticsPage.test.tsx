import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/contexts/AuthContext';
import { SocketProvider } from '../src/contexts/SocketContext';
import { BandwidthAnalyticsPage } from '../src/features/bandwidth/BandwidthAnalyticsPage';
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

describe('BandwidthAnalyticsPage', () => {
  it('shows explicit telemetry coverage and unsupported per-device notice', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          rangeMinutes: 1440,
          coverage: 'host_interface',
          measurementSource: 'host_interface:Wi-Fi',
          perDeviceSupported: false,
          currentRxRateBps: 12_500_000,
          currentTxRateBps: 2_500_000,
          windowRxBytes: 50_000_000,
          windowTxBytes: 10_000_000,
          dailyRxBytes: 50_000_000,
          dailyTxBytes: 10_000_000,
          monthlyRxBytes: 50_000_000,
          monthlyTxBytes: 10_000_000,
          series: [
            {
              measuredAt: '2026-12-15T02:00:00.000Z',
              rxRateBps: 12_500_000,
              txRateBps: 2_500_000,
            },
          ],
        },
      },
    });

    render(
      <AuthProvider>
        <SocketProvider>
          <BandwidthAnalyticsPage />
        </SocketProvider>
      </AuthProvider>
    );

    expect(
      await screen.findByText(/Windows Monitoring Host Interface Only/i)
    ).toBeInTheDocument();
    expect(screen.getByText('12.50 Mbps')).toBeInTheDocument();
    expect(
      screen.getByText(/Per-device bandwidth breakdown is unavailable/i)
    ).toBeInTheDocument();
  });
});
