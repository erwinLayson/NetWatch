import { defineConfig } from 'drizzle-kit';
import path from 'node:path';

export default defineConfig({
  schema: './dist/db/schema/*.js',
  out: '../../database/migrations',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.DATABASE_PATH
      ? path.resolve(process.env.DATABASE_PATH)
      : path.resolve('../../database/netwatch.db'),
  },
});
