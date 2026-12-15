import { describe, expect, it, vi } from 'vitest';
import type { AxiosInstance } from 'axios';
import { BackendClient } from '../src/communication/backendClient.js';

describe('Agent BackendClient Recovery', () => {
  it('automatically re-registers and retries when a heartbeat receives 401', async () => {
    let heartbeatAttempts = 0;

    const mockHttp = {
      post: vi.fn(async (url: string) => {
        if (url === '/agent/register') {
          return { data: { data: { token: 'fresh-token-123' } } };
        }
        if (url === '/agent/heartbeat') {
          heartbeatAttempts += 1;
          if (heartbeatAttempts === 1) {
            throw { response: { status: 401 } };
          }
          return { data: { data: { receivedAt: new Date().toISOString() } } };
        }
        throw new Error(`Unexpected url: ${url}`);
      }),
    } as unknown as AxiosInstance;

    const client = new BackendClient(mockHttp);
    await client.register(null);
    await client.sendHeartbeat(null);

    expect(heartbeatAttempts).toBe(2);
    expect(mockHttp.post).toHaveBeenCalledWith(
      '/agent/register',
      expect.any(Object),
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });
});
