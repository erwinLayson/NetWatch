import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/contexts/AuthContext';
import { SocketProvider } from '../src/contexts/SocketContext';
import { NetworkEventsPage } from '../src/features/events/NetworkEventsPage';
import { api } from '../src/lib/api';

describe('NetworkEventsPage', () => {
  it('renders chronological network events', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: {
        success: true,
        data: [
          {
            id: 1,
            eventType: 'agent_connected',
            severity: 'info',
            title: 'Monitoring agent connected (Primary Windows Agent)',
            description: 'Host DESKTOP-TEST registered.',
            deviceId: null,
            metadata: null,
            createdAt: '2026-12-15T02:00:00.000Z',
          },
        ],
      },
    });

    render(
      <AuthProvider>
        <SocketProvider>
          <NetworkEventsPage />
        </SocketProvider>
      </AuthProvider>
    );

    expect(
      await screen.findByText('Monitoring agent connected (Primary Windows Agent)')
    ).toBeInTheDocument();
  });
});
