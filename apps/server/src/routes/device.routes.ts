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
import { validateBody } from '../middlewares/validate.js';

export const deviceRouter = Router();

deviceRouter.get('/', listDevicesController);
deviceRouter.get('/:id', getDeviceController);
deviceRouter.patch('/:id', validateBody(updateDeviceSchema), updateDeviceController);
deviceRouter.get('/:id/history', deviceHistoryController);
deviceRouter.get('/:id/metrics', deviceMetricsController);
deviceRouter.post('/:id/trust', trustDeviceController);
deviceRouter.delete('/:id/trust', untrustDeviceController);
