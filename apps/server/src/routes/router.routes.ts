import { Router } from 'express';
import { updateRouterConfigSchema } from '@netwatch/shared';
import {
  blockDeviceController,
  routerAuditLogsController,
  routerCapabilitiesController,
  routerDevicesController,
  routerDiscoverController,
  routerProbeController,
  routerRulesController,
  routerStatusController,
  unblockDeviceController,
  updateRouterConfigController,
} from '../controllers/router.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

export const routerRouter = Router();

routerRouter.use(requireAuth);
routerRouter.get('/status', routerStatusController);
routerRouter.post('/probe', requireRole('admin'), routerProbeController);
routerRouter.patch(
  '/configuration',
  requireRole('admin'),
  validateBody(updateRouterConfigSchema),
  updateRouterConfigController
);
routerRouter.get('/capabilities', routerCapabilitiesController);
routerRouter.get('/devices', routerDevicesController);
routerRouter.get('/rules', routerRulesController);
routerRouter.get('/audit-logs', routerAuditLogsController);
routerRouter.post('/discover', requireRole('admin'), routerDiscoverController);
routerRouter.post('/devices/:id/block', requireRole('admin'), blockDeviceController);
routerRouter.post('/devices/:id/unblock', requireRole('admin'), unblockDeviceController);
