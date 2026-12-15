import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import type { AuthTokenPayload } from '@netwatch/shared';
import { getAllowedOrigins } from '../config/cors.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

let ioInstance: SocketIOServer | null = null;

export function initializeSocketServer(httpServer: HttpServer): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    const token =
      (socket.handshake.auth?.token as string | undefined) ||
      socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

    if (!token) {
      next(new Error('Authentication required'));
      return;
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET) as unknown as AuthTokenPayload;
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error('Invalid authentication token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    logger.debug('Dashboard WebSocket connected', {
      socketId: socket.id,
      userId: socket.data.user?.sub,
    });

    socket.on('disconnect', (reason) => {
      logger.debug('Dashboard WebSocket disconnected', {
        socketId: socket.id,
        reason,
      });
    });
  });

  return ioInstance;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}
