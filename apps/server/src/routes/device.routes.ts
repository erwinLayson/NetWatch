import { Router } from 'express';
import { updateDeviceSchema } from '@netwatch/shared';
import {
  deviceHistoryController,
  deviceMetricsController,
  getDeviceController,
  listDevicesController,
  trustDeviceController,
  untrustDeviceController,
  updateDeviceController,
} from '../controllers/device.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

export const deviceRouter = Router();

deviceRouter.use(requireAuth);
deviceRouter.get('/', listDevicesController);
deviceRouter.get('/:id', getDeviceController);
deviceRouter.patch('/:id', requireRole('admin'), validateBody(updateDeviceSchema), updateDeviceController);
deviceRouter.get('/:id/history', deviceHistoryController);
deviceRouter.get('/:id/metrics', deviceMetricsController);
deviceRouter.post('/:id/trust', requireRole('admin'), trustDeviceController);
deviceRouter.delete('/:id/trust', requireRole('admin'), untrustDeviceController);
