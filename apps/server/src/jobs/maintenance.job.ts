import cron from 'node-cron';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { backupDatabase } from '../db/backup.js';
import { serverSession } from '../session/sessionStore.js';
import { getMonitoringSettings } from '../services/settings.service.js';
import { logger } from '../utils/logger.js';

export async function purgeExpiredTelemetry(nowMs = Date.now()): Promise<{
  deletedNetworkMetrics: number;
  deletedDeviceMetrics: number;
  deletedHeartbeats: number;
}> {
  const settings = await getMonitoringSettings();
  const retentionDays = Math.max(1, Number(settings.retentionDays ?? 30));
  const cutoffIso = new Date(nowMs - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  const beforeNet = serverSession.networkMetrics.length;
  serverSession.networkMetrics = serverSession.networkMetrics.filter(
    (m) => m.measuredAt >= cutoffIso
  );
  const deletedNetworkMetrics = beforeNet - serverSession.networkMetrics.length;

  const beforeDev = serverSession.deviceMetrics.length;
  serverSession.deviceMetrics = serverSession.deviceMetrics.filter(
    (m) => m.measuredAt >= cutoffIso
  );
  const deletedDeviceMetrics = beforeDev - serverSession.deviceMetrics.length;

  const beforeHb = serverSession.agentHeartbeats.length;
  serverSession.agentHeartbeats = serverSession.agentHeartbeats.filter(
    (h) => h.receivedAt >= cutoffIso
  );
  const deletedHeartbeats = beforeHb - serverSession.agentHeartbeats.length;

  logger.info('Completed session telemetry retention cleanup', {
    retentionDays,
    cutoffIso,
    deletedNetworkMetrics,
    deletedDeviceMetrics,
    deletedHeartbeats,
  });

  return { deletedNetworkMetrics, deletedDeviceMetrics, deletedHeartbeats };
}

export async function runScheduledBackup(keepLast = 7): Promise<string> {
  const backupDir = path.join(env.REPO_ROOT, 'database', 'backups');
  const backupPath = await backupDatabase(backupDir);

  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('netwatch-') && f.endsWith('.db'))
    .sort()
    .reverse();

  for (const staleFile of files.slice(keepLast)) {
    fs.unlinkSync(path.join(backupDir, staleFile));
  }

  logger.info('Completed SQLite backup', { backupPath, retainedCount: Math.min(files.length, keepLast) });
  return backupPath;
}

export function startMaintenanceJobs() {
  // Run daily at 02:30 AM local time
  const task = cron.schedule('30 2 * * *', () => {
    void purgeExpiredTelemetry().catch((err) => {
      logger.error('Retention cleanup failed', { error: String(err) });
    });
    void runScheduledBackup().catch((err) => {
      logger.error('Scheduled SQLite backup failed', { error: String(err) });
    });
  });

  return task;
}
