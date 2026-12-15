export const DEVICE_STATUSES = ['online', 'unreachable', 'offline', 'unknown'] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export const DEVICE_TYPES = [
  'router',
  'desktop',
  'laptop',
  'mobile',
  'tablet',
  'iot',
  'tv',
  'printer',
  'server',
  'unknown',
] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export const DISCOVERY_METHODS = [
  'arp',
  'icmp',
  'tcp',
  'router_dhcp',
  'snmp',
  'manual',
] as const;
export type DiscoveryMethod = (typeof DISCOVERY_METHODS)[number];
