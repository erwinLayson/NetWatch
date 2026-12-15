import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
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

describe('NetWatch Client', () => {
  it('opens directly into WiFi discovery without requiring an account login', async () => {
    vi.mocked(scanWifiNetworks).mockResolvedValueOnce({
      status: 'ok',
      errorMessage: null,
      scannedAt: '2026-12-15T11:00:00Z',
      source: 'windows_wlan_api',
      interfaces: [],
      networks: [],
      connectedNetwork: null,
    });
    vi.mocked(detectLocalNetworkInterfaces).mockResolvedValueOnce([]);

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Select Your WiFi Network & Connect Router/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  });
});
