import type { Request, Response, NextFunction } from 'express';
import {
  ingestDiscoveryBatch,
  ingestMetricsBatch,
  listAgentInstances,
  recordAgentHeartbeat,
  registerAgent,
  revokeAgentInstance,
} from '../services/agent.service.js';
import { createNetworkEvent } from '../services/event.service.js';

export async function registerAgentController(req: Request, res: Response, next: NextFunction) {
  try {
    const secret = req.headers['x-agent-secret'] as string | undefined;
    const result = await registerAgent(secret, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function heartbeatAgentController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await recordAgentHeartbeat(req.agent!.id, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function discoveryAgentController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await ingestDiscoveryBatch(req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function metricsAgentController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await ingestMetricsBatch(req.body.metrics);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function eventsAgentController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await createNetworkEvent({
      eventType: req.body.eventType,
      severity: req.body.severity,
      title: req.body.title,
      description: req.body.description ?? null,
      metadata: req.body.metadata ?? null,
      createdAt: req.body.occurredAt,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listAgentsController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await listAgentInstances();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function revokeAgentController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = await revokeAgentInstance(id, req.user!.sub, req.ip);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
