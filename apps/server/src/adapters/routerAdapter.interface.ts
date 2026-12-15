import type {
  ManagementResult,
  NetworkDevice,
  RouterCapabilities,
  RouterStatus,
  TrafficStatistics,
} from '@netwatch/shared';

export interface RouterAdapter {
  getCapabilities(): Promise<RouterCapabilities>;
  getStatus(): Promise<RouterStatus>;
  getConnectedDevices(): Promise<NetworkDevice[]>;
  getTrafficStatistics(): Promise<TrafficStatistics | null>;
  blockDevice(macAddress: string): Promise<ManagementResult>;
  unblockDevice(macAddress: string): Promise<ManagementResult>;
}
