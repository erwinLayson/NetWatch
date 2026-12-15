import { Router } from 'express';
import {
  bandwidthController,
  configurationController,
  metricsController,
  overviewController,
  statusController,
  updateConfigurationController,
  uptimeController,
} from '../controllers/network.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import { updateNetworkConfigSchema } from '@netwatch/shared';

export const networkRouter = Router();

networkRouter.use(requireAuth);
networkRouter.get('/overview', overviewController);
networkRouter.get('/status', statusController);
networkRouter.get('/configuration', configurationController);
networkRouter.patch(
  '/configuration',
  requireRole('admin'),
  validateBody(updateNetworkConfigSchema),
  updateConfigurationController
);
networkRouter.get('/metrics', metricsController);
networkRouter.get('/uptime', uptimeController);
networkRouter.get('/bandwidth', bandwidthController);
