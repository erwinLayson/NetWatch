import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import type { AuthTokenPayload, UserRole } from '@netwatch/shared';
import { env } from '../config/env.js';
import { db } from '../db/index.js';
import { agentInstances } from '../db/schema/index.js';
import { hashToken } from '../utils/crypto.js';
import { AppError } from './errorHandler.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
      agent?: {
        id: number;
        agentId: string;
        name: string;
      };
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid authorization token'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as unknown as AuthTokenPayload;
    req.user = decoded;
    next();
  } catch {
    next(new AppError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired'));
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions for this operation'));
      return;
    }
    next();
  };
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
