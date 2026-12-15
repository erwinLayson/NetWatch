import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDatabase, closeDatabase } from './index.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(__dirname, '../../../../database/migrations');

export function runMigrations() {
  const { db } = getDatabase();
  logger.info('Running SQLite migrations', { migrationsFolder });
  migrate(db, { migrationsFolder });
  logger.info('SQLite migrations completed');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    runMigrations();
  } finally {
    closeDatabase();
  }
}
