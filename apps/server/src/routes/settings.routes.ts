import { Router } from 'express';
import { monitoringSettingsSchema } from '@netwatch/shared';
import {
  getMonitoringSettingsController,
  getSettingsController,
  triggerBackupController,
  updateMonitoringSettingsController,
  updateSettingsController,
} from '../controllers/settings.controller.js';
import { validateBody } from '../middlewares/validate.js';

export const settingsRouter = Router();

settingsRouter.get('/', getSettingsController);
settingsRouter.patch('/', updateSettingsController);
settingsRouter.get('/monitoring', getMonitoringSettingsController);
settingsRouter.patch(
  '/monitoring',
  validateBody(monitoringSettingsSchema),
  updateMonitoringSettingsController
);
settingsRouter.post('/backup', triggerBackupController);
