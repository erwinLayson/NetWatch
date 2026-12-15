export type {
  RouterCapabilities,
  RouterConnectionRequest,
  RouterConnectionResult,
  RouterDiscoveryCandidate,
  RouterStatus,
} from '@netwatch/shared';

export interface SavedWorkspaceConnection {
  ssid: string | null;
  ipAddress: string;
  subnetCidr: string | null;
  adapterType: string;
  authenticated: boolean;
  lastConnectedAt: string;
}
