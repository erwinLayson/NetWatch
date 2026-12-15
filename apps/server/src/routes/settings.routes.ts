import { Router } from 'express';
import { monitoringSettingsSchema } from '@netwatch/shared';
import {
  getMonitoringSettingsController,
  getSettingsController,
  triggerBackupController,
  updateMonitoringSettingsController,
  updateSettingsController,
} from '../controllers/settings.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);
settingsRouter.get('/', getSettingsController);
settingsRouter.patch('/', requireRole('admin'), updateSettingsController);
settingsRouter.get('/monitoring', getMonitoringSettingsController);
settingsRouter.patch(
  '/monitoring',
  requireRole('admin'),
  validateBody(monitoringSettingsSchema),
  updateMonitoringSettingsController
);
settingsRouter.post('/backup', requireRole('admin'), triggerBackupController);
