import http from 'node:http';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { closeDatabase, getDatabase } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { initializeSocketServer } from './sockets/index.js';
import { startAgentWatchdogJob } from './jobs/agentWatchdog.job.js';
import { startMaintenanceJobs } from './jobs/maintenance.job.js';
import { clearServerSessionStore } from './session/sessionStore.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
  getDatabase();
  runMigrations();
  await seedDatabase();

  const app = createApp();
  const httpServer = http.createServer(app);
  initializeSocketServer(httpServer);
  const watchdogTimer = startAgentWatchdogJob();
  const maintenanceTask = startMaintenanceJobs();

  httpServer.listen(env.PORT, () => {
    logger.info('NetWatch server listening', {
      port: env.PORT,
      environment: env.NODE_ENV,
      databasePath: env.DATABASE_PATH,
    });
  });

  const shutdown = () => {
    logger.info('Shutting down NetWatch server');
    clearInterval(watchdogTimer);
    maintenanceTask.stop();
    clearServerSessionStore();
    httpServer.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  logger.error('Failed to start NetWatch server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
