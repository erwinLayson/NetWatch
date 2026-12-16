import { z } from 'zod';
import {
  DEVICE_STATUSES,
  DEVICE_TYPES,
  DISCOVERY_METHODS,
} from '../constants/device.constants.js';

export const updateDeviceSchema = z.object({
  customName: z.string().trim().max(100).nullable().optional(),
  deviceType: z.enum(DEVICE_TYPES).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  isTrusted: z.boolean().optional(),
});

export const discoveredDeviceInputSchema = z.object({
  macAddress: z.string().nullable().optional(),
  tempIdentifier: z.string().nullable().optional(),
  ipAddress: z.string().nullable().optional(),
  hostname: z.string().nullable().optional(),
  manufacturer: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  deviceType: z.enum(DEVICE_TYPES).optional(),
  status: z.enum(DEVICE_STATUSES),
  discoveryMethod: z.enum(DISCOVERY_METHODS),
  seenAt: z.string().datetime(),
});
