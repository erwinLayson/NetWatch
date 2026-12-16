import type {
  DeviceStatus,
  DeviceType,
  DiscoveryMethod,
} from '../constants/device.constants.js';

export interface NetworkDevice {
  id: number;
  macAddress: string | null;
  tempIdentifier: string | null;
  currentIp: string | null;
  hostname: string | null;
  customName: string | null;
  manufacturer: string | null;
  model?: string | null;
  deviceType: DeviceType;
  status: DeviceStatus;
  isTrusted: boolean;
  isBlocked: boolean;
  discoveryMethod: DiscoveryMethod;
  notes: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}
