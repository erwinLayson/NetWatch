import { z } from 'zod';
import {
  EVENT_SEVERITIES,
  NETWORK_EVENT_TYPES,
} from '../constants/event.constants.js';
import { discoveredDeviceInputSchema } from './device.schema.js';

export const agentRegisterSchema = z.object({
  agentId: z.string().min(3).max(128),
  name: z.string().min(1).max(128),
  hostname: z.string().min(1).max(255),
  platform: z.string().min(1).max(64),
  version: z.string().min(1).max(32),
  interfaceName: z.string().nullable().optional(),
  interfaceIndex: z.number().int().nullable().optional(),
  localIp: z.string().nullable().optional(),
  gatewayIp: z.string().nullable().optional(),
  subnetCidr: z.string().nullable().optional(),
});

export const agentHeartbeatSchema = z.object({
  agentId: z.string().min(3).max(128),
  interfaceName: z.string().nullable().optional(),
  interfaceIndex: z.number().int().nullable().optional(),
  localIp: z.string().nullable().optional(),
  gatewayIp: z.string().nullable().optional(),
  subnetCidr: z.string().nullable().optional(),
  uptimeSec: z.number().nonnegative().optional(),
  timestamp: z.string().datetime().optional(),
});

export const agentDiscoveryBatchSchema = z.object({
  agentId: z.string().min(3).max(128),
  subnetCidr: z.string(),
  gatewayIp: z.string().nullable().optional(),
  devices: z.array(discoveredDeviceInputSchema),
  scannedAt: z.string().datetime(),
});

export const agentMetricInputSchema = z.object({
  target: z.string().min(1),
  targetType: z.enum(['gateway', 'external_dns', 'external_http', 'host_interface', 'router_wan']),
  latencyMs: z.number().nonnegative().nullable(),
  packetLossPercent: z.number().min(0).max(100),
  isReachable: z.boolean(),
  rxBytes: z.number().nonnegative().nullable().optional(),
  txBytes: z.number().nonnegative().nullable().optional(),
  rxRateBps: z.number().nonnegative().nullable().optional(),
  txRateBps: z.number().nonnegative().nullable().optional(),
  measurementSource: z.string().min(1),
  measuredAt: z.string().datetime(),
});

export const agentMetricsBatchSchema = z.object({
  agentId: z.string().min(3).max(128),
  metrics: z.array(agentMetricInputSchema).min(1),
});

export const agentEventInputSchema = z.object({
  agentId: z.string().min(3).max(128),
  eventType: z.enum(NETWORK_EVENT_TYPES),
  severity: z.enum(EVENT_SEVERITIES),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
  occurredAt: z.string().datetime().optional(),
});
