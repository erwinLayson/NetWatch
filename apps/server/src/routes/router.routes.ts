import { Router } from 'express';
import {
  connectRouterSchema,
  discoverRouterSchema,
  updateRouterConfigSchema,
} from '@netwatch/shared';
import {
  blockDeviceController,
  connectRouterController,
  discoverGatewayController,
  forgetRouterCredentialsController,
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
import { validateBody } from '../middlewares/validate.js';

export const routerRouter = Router();

routerRouter.get('/status', routerStatusController);
routerRouter.post('/discover-gateway', validateBody(discoverRouterSchema), discoverGatewayController);
routerRouter.post('/connect', validateBody(connectRouterSchema), connectRouterController);
routerRouter.delete('/credentials', forgetRouterCredentialsController);
routerRouter.post('/probe', routerProbeController);
routerRouter.patch(
  '/configuration',
  validateBody(updateRouterConfigSchema),
  updateRouterConfigController
);
routerRouter.get('/capabilities', routerCapabilitiesController);
routerRouter.get('/devices', routerDevicesController);
routerRouter.get('/rules', routerRulesController);
routerRouter.get('/audit-logs', routerAuditLogsController);
routerRouter.post('/discover', routerDiscoverController);
routerRouter.post('/devices/:id/block', blockDeviceController);
routerRouter.post('/devices/:id/unblock', unblockDeviceController);
