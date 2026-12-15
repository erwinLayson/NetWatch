import { z } from 'zod';

export const ROUTER_ADAPTER_TYPES = [
  'generic',
  'snmp',
  'mercusys',
  'mercusys-mw301r',
  'unsupported',
] as const;
export type RouterAdapterType = (typeof ROUTER_ADAPTER_TYPES)[number];

export const updateRouterConfigSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  brand: z.string().trim().max(120).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  firmwareVersion: z.string().trim().max(120).nullable().optional(),
  ipAddress: z
    .string()
    .trim()
    .regex(/^\d{1,3}(?:\.\d{1,3}){3}$/, 'Valid IPv4 address required')
    .optional(),
  macAddress: z.string().trim().max(32).nullable().optional(),
  adapterType: z.enum(ROUTER_ADAPTER_TYPES).optional(),
  httpPort: z.number().int().min(1).max(65535).nullable().optional(),
  httpsPort: z.number().int().min(1).max(65535).nullable().optional(),
  username: z.string().trim().max(120).optional(),
  password: z.string().max(256).optional(),
});
