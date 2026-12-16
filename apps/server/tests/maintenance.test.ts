import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-maintenance-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import fs from 'node:fs';
import { closeDatabase } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { backupDatabase } from '../src/db/backup.js';
import { env } from '../src/config/env.js';
import { listAgentInstances, registerAgent, revokeAgentInstance } from '../src/services/agent.service.js';
import { purgeExpiredTelemetry } from '../src/jobs/maintenance.job.js';
import { serverSession } from '../src/session/sessionStore.js';

describe('NetWatch Server Phase 7 Maintenance, Backup, and Agent Revocation', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('purges session telemetry older than retentionDays while keeping recent metrics', async () => {
    const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();
    const recentDate = new Date().toISOString();

    serverSession.networkMetrics = [
      {
        id: serverSession.nextIds.metric++,
        target: '1.1.1.1',
        targetType: 'external_dns',
        latencyMs: 12,
        packetLossPercent: 0,
        isReachable: true,
        rxBytes: null,
        txBytes: null,
        rxRateBps: null,
        txRateBps: null,
        measurementSource: 'test',
        measuredAt: oldDate,
      },
      {
        id: serverSession.nextIds.metric++,
        target: '1.1.1.1',
        targetType: 'external_dns',
        latencyMs: 14,
        packetLossPercent: 0,
        isReachable: true,
        rxBytes: null,
        txBytes: null,
        rxRateBps: null,
        txRateBps: null,
        measurementSource: 'test',
        measuredAt: recentDate,
      },
    ];

    const result = await purgeExpiredTelemetry(Date.now());
    expect(result.deletedNetworkMetrics).toBe(1);

    expect(serverSession.networkMetrics).toHaveLength(1);
    expect(serverSession.networkMetrics[0].measuredAt).toBe(recentDate);
  });

  it('creates an online SQLite backup file', async () => {
    const backupPath = await backupDatabase(tempDbDir);
    expect(fs.existsSync(backupPath)).toBe(true);
    expect(fs.statSync(backupPath).size).toBeGreaterThan(0);
  });

  it('lists agents without exposing tokenHash and revokes agent tokens', async () => {
    const reg = await registerAgent(env.AGENT_SHARED_SECRET, {
      agentId: 'win-revoke-test',
      name: 'Revoke Test Agent',
      hostname: 'WIN-REVOKE',
      platform: 'win32',
      version: '0.1.0',
    });

    const agents = await listAgentInstances();
    expect(agents).toHaveLength(1);
    expect('tokenHash' in agents[0]).toBe(false);

    const revoked = await revokeAgentInstance(reg.agent.id, '127.0.0.1');
    expect(revoked.isRevoked).toBe(true);
  });
});
