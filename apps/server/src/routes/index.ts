import { Router } from 'express';
import { healthRouter } from './health.routes.js';
import { networkRouter } from './network.routes.js';
import { deviceRouter } from './device.routes.js';
import { routerRouter } from './router.routes.js';
import { eventRouter } from './event.routes.js';
import { agentRouter } from './agent.routes.js';
import { settingsRouter } from './settings.routes.js';
import { createAppUpdatesRouter } from './appUpdates.routes.js';
import { env } from '../config/env.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/network', networkRouter);
apiRouter.use('/devices', deviceRouter);
apiRouter.use('/router', routerRouter);
apiRouter.use('/events', eventRouter);
apiRouter.use('/agent', agentRouter);
apiRouter.use('/settings', settingsRouter);
apiRouter.use(
  '/app-updates',
  createAppUpdatesRouter({
    releasesDir: env.UPDATE_RELEASES_DIR,
    allowInsecureUrls: env.UPDATE_ALLOW_INSECURE_URLS,
    downloadBaseUrl: env.UPDATE_DOWNLOAD_BASE_URL,
  })
);
