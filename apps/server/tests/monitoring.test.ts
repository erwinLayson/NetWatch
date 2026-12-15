import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-monitoring-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import { closeDatabase } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { getMonitoringHistory, processMetricsBatch } from '../src/services/monitoring.service.js';

describe('NetWatch Server Phase 3 Network Monitoring', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('does not declare internet outage when only one external target fails', async () => {
    const now = new Date().toISOString();
    const res = await processMetricsBatch([
      {
        target: '192.168.0.1',
        targetType: 'gateway',
        latencyMs: 2,
        packetLossPercent: 0,
        isReachable: true,
        measurementSource: 'agent_icmp:Wi-Fi',
        measuredAt: now,
      },
      {
        target: '1.1.1.1',
        targetType: 'external_dns',
        latencyMs: null,
        packetLossPercent: 100,
        isReachable: false,
        measurementSource: 'agent_icmp:external',
        measuredAt: now,
      },
      {
        target: '8.8.8.8',
        targetType: 'external_dns',
        latencyMs: 18,
        packetLossPercent: 0,
        isReachable: true,
        measurementSource: 'agent_icmp:external',
        measuredAt: now,
      },
    ]);

    expect(res.inserted).toBe(3);
    expect(res.internetEvent).toBeNull();
  });

  it('detects internet outage when all external targets fail and separates gateway vs external stats', async () => {
    const now = new Date().toISOString();
    const outage = await processMetricsBatch([
      {
        target: '192.168.0.1',
        targetType: 'gateway',
        latencyMs: 3,
        packetLossPercent: 0,
        isReachable: true,
        measurementSource: 'agent_icmp:Wi-Fi',
        measuredAt: now,
      },
      {
        target: '1.1.1.1',
        targetType: 'external_dns',
        latencyMs: null,
        packetLossPercent: 100,
        isReachable: false,
        measurementSource: 'agent_icmp:external',
        measuredAt: now,
      },
      {
        target: '8.8.8.8',
        targetType: 'external_dns',
        latencyMs: null,
        packetLossPercent: 100,
        isReachable: false,
        measurementSource: 'agent_icmp:external',
        measuredAt: now,
      },
    ]);

    expect(outage.internetEvent).toBe('disconnected');

    const history = await getMonitoringHistory(60);
    expect(history.gateway.uptimePercent).toBe(100);
    expect(history.gateway.avgLatencyMs).toBe(2.5);
    expect(history.external.uptimePercent).toBe(25);
  });
});
