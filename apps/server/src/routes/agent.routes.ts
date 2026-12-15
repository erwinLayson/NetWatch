import { Router } from 'express';
import {
  agentDiscoveryBatchSchema,
  agentEventInputSchema,
  agentHeartbeatSchema,
  agentMetricsBatchSchema,
  agentRegisterSchema,
} from '@netwatch/shared';
import {
  discoveryAgentController,
  eventsAgentController,
  heartbeatAgentController,
  listAgentsController,
  metricsAgentController,
  registerAgentController,
  revokeAgentController,
} from '../controllers/agent.controller.js';
import { requireAgentAuth, requireAuth, requireRole } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

export const agentRouter = Router();

agentRouter.post('/register', validateBody(agentRegisterSchema), registerAgentController);
agentRouter.post('/heartbeat', requireAgentAuth, validateBody(agentHeartbeatSchema), heartbeatAgentController);
agentRouter.post('/discovery', requireAgentAuth, validateBody(agentDiscoveryBatchSchema), discoveryAgentController);
agentRouter.post('/metrics', requireAgentAuth, validateBody(agentMetricsBatchSchema), metricsAgentController);
agentRouter.post('/events', requireAgentAuth, validateBody(agentEventInputSchema), eventsAgentController);
agentRouter.get('/instances', requireAuth, listAgentsController);
agentRouter.post('/instances/:id/revoke', requireAuth, requireRole('admin'), revokeAgentController);
