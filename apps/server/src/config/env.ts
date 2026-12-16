import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');

dotenv.config({ path: path.join(repoRoot, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_PATH: z.string().default(path.join(repoRoot, 'database', 'netwatch.db')),
  JWT_SECRET: z.string().min(16).default('netwatch-dev-jwt-secret-change-in-prod'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  AGENT_SHARED_SECRET: z.string().min(12).default('netwatch-dev-agent-secret'),
  ROUTER_CREDENTIALS_KEY: z.string().min(16).default('netwatch-dev-router-key-32-chars!'),
  ADMIN_EMAIL: z.string().email().default('admin@netwatch.local'),
  ADMIN_PASSWORD: z.string().min(6).default('ChangeMe123!'),
  ADMIN_NAME: z.string().default('Network Administrator'),
  UPDATE_RELEASES_DIR: z.string().default(path.join(repoRoot, 'releases')),
  UPDATE_DOWNLOAD_BASE_URL: z.string().optional(),
  UPDATE_ALLOW_INSECURE_URLS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid server environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const resolvedDbPath = path.isAbsolute(parsed.data.DATABASE_PATH)
  ? parsed.data.DATABASE_PATH
  : path.resolve(repoRoot, parsed.data.DATABASE_PATH);

export const env = {
  ...parsed.data,
  DATABASE_PATH: resolvedDbPath,
  UPDATE_RELEASES_DIR: path.isAbsolute(parsed.data.UPDATE_RELEASES_DIR)
    ? parsed.data.UPDATE_RELEASES_DIR
    : path.resolve(repoRoot, parsed.data.UPDATE_RELEASES_DIR),
  REPO_ROOT: repoRoot,
};
