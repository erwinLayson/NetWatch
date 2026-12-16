import { Router } from 'express';
import { updateNetworkConfigSchema } from '@netwatch/shared';
import {
  bandwidthController,
  clearSessionController,
  configurationController,
  metricsController,
  overviewController,
  localInterfacesController,
  statusController,
  updateConfigurationController,
  uptimeController,
  wifiScanController,
} from '../controllers/network.controller.js';
import { validateBody } from '../middlewares/validate.js';

export const networkRouter = Router();

networkRouter.get('/overview', overviewController);
networkRouter.get('/status', statusController);
networkRouter.get('/configuration', configurationController);
networkRouter.patch(
  '/configuration',
  validateBody(updateNetworkConfigSchema),
  updateConfigurationController
);
networkRouter.get('/metrics', metricsController);
networkRouter.get('/uptime', uptimeController);
networkRouter.get('/bandwidth', bandwidthController);
networkRouter.get('/wifi-scan', wifiScanController);
networkRouter.get('/interfaces', localInterfacesController);
networkRouter.delete('/session', clearSessionController);
