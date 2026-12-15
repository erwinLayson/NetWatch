import { eq } from 'drizzle-orm';
import { DEFAULT_MONITORING_INTERVALS } from '@netwatch/shared';
import { db } from '../db/index.js';
import { applicationSettings } from '../db/schema/index.js';

export async function getAllSettings() {
  const rows = await db.select().from(applicationSettings).all();
  const result: Record<string, unknown> = {};
  for (const row of rows) {
    result[row.key] = JSON.parse(row.valueJson);
  }
  return result;
}

export async function upsertSetting(key: string, value: unknown, description?: string) {
  const now = new Date().toISOString();
  const serialized = JSON.stringify(value);
  const existing = await db
    .select()
    .from(applicationSettings)
    .where(eq(applicationSettings.key, key))
    .get();

  if (existing) {
    await db
      .update(applicationSettings)
      .set({ valueJson: serialized, updatedAt: now })
      .where(eq(applicationSettings.id, existing.id));
  } else {
    await db.insert(applicationSettings).values({
      key,
      valueJson: serialized,
      description: description ?? null,
      updatedAt: now,
    });
  }
  return value;
}

export async function getMonitoringSettings() {
  const row = await db
    .select()
    .from(applicationSettings)
    .where(eq(applicationSettings.key, 'monitoring'))
    .get();

  if (!row) {
    return {
      ...DEFAULT_MONITORING_INTERVALS,
      externalTargets: ['1.1.1.1', '8.8.8.8'],
      retentionDays: 30,
    };
  }
  return JSON.parse(row.valueJson);
}
