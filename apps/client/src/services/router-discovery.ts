import type { ApiResponse } from '@netwatch/shared';
import { api } from '../lib/api';
import type { RouterDiscoveryCandidate, RouterStatus } from '../types/router.types';

export async function discoverRouterAtGateway(params: {
  ipAddress?: string;
  ssid?: string | null;
  subnetCidr?: string | null;
  interfaceName?: string | null;
  isConnectedWifiGateway?: boolean;
  httpPort?: number;
  httpsPort?: number;
}): Promise<RouterDiscoveryCandidate> {
  const res = await api.post<ApiResponse<RouterDiscoveryCandidate>>(
    '/router/discover-gateway',
    params
  );
  return res.data.data;
}

export async function fetchCurrentRouterStatus(): Promise<RouterStatus | null> {
  try {
    const res = await api.get<ApiResponse<RouterStatus>>('/router/status');
    return res.data.data;
  } catch {
    return null;
  }
}
