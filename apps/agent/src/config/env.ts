import dotenv from 'dotenv';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');

dotenv.config({ path: path.join(repoRoot, '.env') });

const agentEnvSchema = z.object({
  NETWATCH_SERVER_URL: z.string().url().default('http://localhost:3001'),
  AGENT_SHARED_SECRET: z.string().min(12).default('netwatch-dev-agent-secret'),
  NETWATCH_AGENT_ID: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().default(`win-${os.hostname().toLowerCase()}`)
  ),
  NETWATCH_AGENT_NAME: z.string().default(`${os.hostname()} Monitoring Agent`),
  NETWATCH_AGENT_TOKEN: z.string().optional(),
  NETWATCH_INTERFACE_NAME: z.string().optional(),
  NETWATCH_HEARTBEAT_INTERVAL_SEC: z.coerce.number().int().min(5).max(300).default(15),
  NETWATCH_DISCOVERY_INTERVAL_SEC: z.coerce.number().int().min(15).max(3600).default(60),
  NETWATCH_AVAILABILITY_INTERVAL_SEC: z.coerce.number().int().min(10).max(600).default(30),
  NETWATCH_EXTERNAL_TARGETS: z.string().default('1.1.1.1,8.8.8.8'),
});

const parsed = agentEnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid agent environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const agentConfig = {
  ...parsed.data,
  externalTargets: parsed.data.NETWATCH_EXTERNAL_TARGETS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
