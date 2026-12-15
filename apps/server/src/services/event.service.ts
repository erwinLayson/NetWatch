import { and, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import type { EventSeverity, NetworkEventRecord, NetworkEventType } from '@netwatch/shared';
import { db } from '../db/index.js';
import { networkEvents } from '../db/schema/index.js';

export async function createNetworkEvent(input: {
  eventType: NetworkEventType;
  severity: EventSeverity;
  title: string;
  description?: string | null;
  deviceId?: number | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: string;
}): Promise<NetworkEventRecord> {
  const inserted = await db
    .insert(networkEvents)
    .values({
      eventType: input.eventType,
      severity: input.severity,
      title: input.title,
      description: input.description ?? null,
      deviceId: input.deviceId ?? null,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    })
    .returning()
    .get();

  return {
    id: inserted.id,
    eventType: inserted.eventType as NetworkEventType,
    severity: inserted.severity,
    title: inserted.title,
    description: inserted.description,
    deviceId: inserted.deviceId,
    metadata: inserted.metadataJson
      ? (JSON.parse(inserted.metadataJson) as Record<string, unknown>)
      : null,
    createdAt: inserted.createdAt,
  };
}

export async function listNetworkEvents(filters?: {
  eventType?: string;
  from?: string;
  to?: string;
  limit?: number;
}): Promise<NetworkEventRecord[]> {
  const limit = Math.min(filters?.limit ?? 100, 500);
  const conditions: SQL[] = [];

  if (filters?.eventType) {
    conditions.push(eq(networkEvents.eventType, filters.eventType));
  }
  if (filters?.from) {
    conditions.push(gte(networkEvents.createdAt, filters.from));
  }
  if (filters?.to) {
    conditions.push(lte(networkEvents.createdAt, filters.to));
  }

  const rows =
    conditions.length > 0
      ? await db
          .select()
          .from(networkEvents)
          .where(and(...conditions))
          .orderBy(desc(networkEvents.createdAt))
          .limit(limit)
          .all()
      : await db
          .select()
          .from(networkEvents)
          .orderBy(desc(networkEvents.createdAt))
          .limit(limit)
          .all();

  return rows.map((row) => ({
    id: row.id,
    eventType: row.eventType as NetworkEventType,
    severity: row.severity,
    title: row.title,
    description: row.description,
    deviceId: row.deviceId,
    metadata: row.metadataJson ? (JSON.parse(row.metadataJson) as Record<string, unknown>) : null,
    createdAt: row.createdAt,
  }));
}
