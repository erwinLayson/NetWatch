import type { Request, Response, NextFunction } from 'express';
import { listNetworkEvents } from '../services/event.service.js';

export async function listEventsController(req: Request, res: Response, next: NextFunction) {
  try {
    const eventType = typeof req.query.eventType === 'string' && req.query.eventType ? req.query.eventType : undefined;
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    const data = await listNetworkEvents({ eventType, from, to, limit });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
