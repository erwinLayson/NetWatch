import { z } from 'zod';

export const monitoringSettingsSchema = z.object({
  discoveryIntervalSec: z.number().int().min(15).max(3600),
  availabilityIntervalSec: z.number().int().min(10).max(600),
  heartbeatIntervalSec: z.number().int().min(5).max(300),
  consecutiveFailuresForOffline: z.number().int().min(1).max(20),
  externalTargets: z.array(z.string().min(1)).min(1),
  retentionDays: z.number().int().min(1).max(365),
});

export const updateNetworkConfigSchema = z.object({
  name: z.string().trim().min(1).max(120),
  ssid: z.string().trim().max(64).nullable().optional(),
  gatewayIp: z
    .string()
    .trim()
    .regex(/^\d{1,3}(?:\.\d{1,3}){3}$/, 'Valid IPv4 gateway required'),
  subnetCidr: z
    .string()
    .trim()
    .regex(/^\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}$/, 'Valid CIDR subnet required'),
  dnsServers: z.array(z.string().trim().min(1)).min(1),
});
