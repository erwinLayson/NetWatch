import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.js';
import { auditLogs } from '../db/schema/index.js';
import { runScheduledBackup } from '../jobs/maintenance.job.js';
import {
  getAllSettings,
  getMonitoringSettings,
  upsertSetting,
} from '../services/settings.service.js';

export async function getSettingsController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getAllSettings();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updateSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const entries = Object.entries(req.body as Record<string, unknown>);
    for (const [key, value] of entries) {
      await upsertSetting(key, value);
    }
    const updated = await getAllSettings();
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function getMonitoringSettingsController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await getMonitoringSettings();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updateMonitoringSettingsController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await upsertSetting('monitoring', req.body, 'Monitoring intervals and targets');
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function triggerBackupController(req: Request, res: Response, next: NextFunction) {
  try {
    const backupPath = await runScheduledBackup();
    await db.insert(auditLogs).values({
      userId: req.user!.sub,
      action: 'database.backup',
      resourceType: 'database',
      resourceId: 'netwatch.db',
      outcome: 'success',
      detailsJson: JSON.stringify({ backupPath }),
      ipAddress: req.ip ?? null,
    });
    res.json({ success: true, data: { backupPath, createdAt: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
}
