import type { EventSeverity, NetworkEventRecord, NetworkEventType } from '@netwatch/shared';
import { pushSessionNetworkEvent, serverSession } from '../session/sessionStore.js';

export async function createNetworkEvent(input: {
  eventType: NetworkEventType;
  severity: EventSeverity;
  title: string;
  description?: string | null;
  deviceId?: number | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: string;
}): Promise<NetworkEventRecord> {
  return pushSessionNetworkEvent(input);
}

export async function listNetworkEvents(filters?: {
  eventType?: string;
  from?: string;
  to?: string;
  limit?: number;
}): Promise<NetworkEventRecord[]> {
  const limit = Math.min(filters?.limit ?? 100, 500);
  return serverSession.networkEvents
    .filter((ev) => {
      if (filters?.eventType && ev.eventType !== filters.eventType) return false;
      if (filters?.from && ev.createdAt < filters.from) return false;
      if (filters?.to && ev.createdAt > filters.to) return false;
      return true;
    })
    .slice(0, limit);
}
