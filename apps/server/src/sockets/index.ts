import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { getAllowedOrigins } from '../config/cors.js';
import { logger } from '../utils/logger.js';

let ioInstance: SocketIOServer | null = null;

export function initializeSocketServer(httpServer: HttpServer): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      credentials: true,
    },
  });

  ioInstance.on('connection', (socket) => {
    logger.debug('Dashboard WebSocket connected', {
      socketId: socket.id,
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
