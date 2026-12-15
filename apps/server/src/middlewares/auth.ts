import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { agentInstances } from '../db/schema/index.js';
import { hashToken } from '../utils/crypto.js';
import { AppError } from './errorHandler.js';

declare global {
  namespace Express {
    interface Request {
      agent?: {
        id: number;
        agentId: string;
        name: string;
      };
    }
  }
}

export async function requireAgentAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    next(new AppError(401, 'AGENT_UNAUTHORIZED', 'Missing agent authorization token'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const tokenHash = hashToken(token);

  const agent = await db
    .select({
      id: agentInstances.id,
      agentId: agentInstances.agentId,
      name: agentInstances.name,
      isRevoked: agentInstances.isRevoked,
    })
    .from(agentInstances)
    .where(eq(agentInstances.tokenHash, tokenHash))
    .get();

  if (!agent || agent.isRevoked) {
    next(new AppError(401, 'AGENT_INVALID_TOKEN', 'Agent token is invalid or revoked'));
    return;
  }

  req.agent = {
    id: agent.id,
    agentId: agent.agentId,
    name: agent.name,
  };
  next();
}
