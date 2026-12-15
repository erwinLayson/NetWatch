import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-watchdog-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import fs from 'node:fs';
import { eq } from 'drizzle-orm';
import { closeDatabase, db } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { agentInstances } from '../src/db/schema/index.js';
import { env } from '../src/config/env.js';
import { registerAgent } from '../src/services/agent.service.js';
import { listNetworkEvents } from '../src/services/event.service.js';
import { checkStaleAgents } from '../src/jobs/agentWatchdog.job.js';

describe('NetWatch Server Phase 4 Agent Watchdog', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('marks stale agents offline and records agent_disconnected event', async () => {
    const reg = await registerAgent(env.AGENT_SHARED_SECRET, {
      agentId: 'win-watchdog-test',
      name: 'Watchdog Test Agent',
      hostname: 'WIN-TEST',
      platform: 'win32',
      version: '0.1.0',
    });

    // Simulate lastHeartbeatAt 2 minutes in the past
    const oldTs = new Date(Date.now() - 120_000).toISOString();
    db.update(agentInstances)
      .set({ lastHeartbeatAt: oldTs })
      .where(eq(agentInstances.id, reg.agent.id))
      .run();

    const marked = await checkStaleAgents(Date.now());
    expect(marked).toBe(1);

    const updated = db
      .select()
      .from(agentInstances)
      .where(eq(agentInstances.id, reg.agent.id))
      .get();
    expect(updated?.status).toBe('offline');

    const events = await listNetworkEvents({ eventType: 'agent_disconnected' });
    expect(events.length).toBeGreaterThanOrEqual(1);
  });
});
