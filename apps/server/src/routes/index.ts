import { Router } from 'express';
import { healthRouter } from './health.routes.js';
import { authRouter } from './auth.routes.js';
import { networkRouter } from './network.routes.js';
import { deviceRouter } from './device.routes.js';
import { routerRouter } from './router.routes.js';
import { eventRouter } from './event.routes.js';
import { agentRouter } from './agent.routes.js';
import { settingsRouter } from './settings.routes.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/network', networkRouter);
apiRouter.use('/devices', deviceRouter);
apiRouter.use('/router', routerRouter);
apiRouter.use('/events', eventRouter);
apiRouter.use('/agent', agentRouter);
apiRouter.use('/settings', settingsRouter);
