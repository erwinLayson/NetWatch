import type { RouterCapabilities, RouterStatus } from './router.types.js';

export interface RouterDiscoveryCandidate {
  ipAddress: string;
  macAddress: string | null;
  subnetCidr: string | null;
  interfaceName: string | null;
  ssid: string | null;
  isConnectedWifiGateway: boolean;
  isReachable: boolean;
  httpAdminReachable: boolean;
  httpsAdminReachable: boolean;
  latencyMs: number | null;
  detectedBrand: string | null;
  detectedModel: string | null;
  detectedFirmware: string | null;
  detectedHardware: string | null;
  detectedBanner: string | null;
  recommendedAdapter: string;
  supportsManagement: boolean;
  requiresCredentials: boolean;
  hasSavedCredentials: boolean;
  capabilities: RouterCapabilities;
  limitationReason: string | null;
}

export interface RouterConnectionRequest {
  ipAddress: string;
  ssid?: string | null;
  subnetCidr?: string | null;
  macAddress?: string | null;
  adapterType?: string;
  httpPort?: number | null;
  httpsPort?: number | null;
  username?: string;
  password?: string;
  saveCredentials?: boolean;
  useSavedCredentials?: boolean;
}

export interface RouterConnectionResult {
  connected: boolean;
  authenticated: boolean;
  credentialsSaved: boolean;
  discoveredDevicesCount: number;
  routerStatus: RouterStatus;
  message: string;
  errorCode?: string | null;
}
