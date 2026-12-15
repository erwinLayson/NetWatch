import { z } from 'zod';

export const ROUTER_ADAPTER_TYPES = [
  'generic',
  'snmp',
  'mercusys',
  'mercusys-mw301r',
  'unsupported',
] as const;
export type RouterAdapterType = (typeof ROUTER_ADAPTER_TYPES)[number];

const ipv4Regex = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

export const updateRouterConfigSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  brand: z.string().trim().max(120).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  firmwareVersion: z.string().trim().max(120).nullable().optional(),
  ipAddress: z.string().trim().regex(ipv4Regex, 'Valid IPv4 address required').optional(),
  macAddress: z.string().trim().max(32).nullable().optional(),
  adapterType: z.enum(ROUTER_ADAPTER_TYPES).optional(),
  httpPort: z.number().int().min(1).max(65535).nullable().optional(),
  httpsPort: z.number().int().min(1).max(65535).nullable().optional(),
  username: z.string().trim().max(120).optional(),
  password: z.string().max(256).optional(),
});

export const discoverRouterSchema = z.object({
  ipAddress: z.string().trim().regex(ipv4Regex, 'Valid router IPv4 address required').optional(),
  ssid: z.string().trim().max(120).nullable().optional(),
  subnetCidr: z.string().trim().max(48).nullable().optional(),
  interfaceName: z.string().trim().max(120).nullable().optional(),
  isConnectedWifiGateway: z.boolean().optional(),
  httpPort: z.number().int().min(1).max(65535).optional(),
  httpsPort: z.number().int().min(1).max(65535).optional(),
});

export const connectRouterSchema = z.object({
  ipAddress: z.string().trim().regex(ipv4Regex, 'Valid router IPv4 address required'),
  ssid: z.string().trim().max(120).nullable().optional(),
  subnetCidr: z.string().trim().max(48).nullable().optional(),
  macAddress: z.string().trim().max(32).nullable().optional(),
  adapterType: z.enum(ROUTER_ADAPTER_TYPES).optional(),
  httpPort: z.number().int().min(1).max(65535).nullable().optional(),
  httpsPort: z.number().int().min(1).max(65535).nullable().optional(),
  username: z.string().trim().max(120).optional(),
  password: z.string().max(256).optional(),
  saveCredentials: z.boolean().optional(),
  useSavedCredentials: z.boolean().optional(),
});
