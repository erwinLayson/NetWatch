import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-bandwidth-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import fs from 'node:fs';
import { closeDatabase } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { getBandwidthAnalytics, sumCounterDeltas } from '../src/services/bandwidth.service.js';
import { processMetricsBatch } from '../src/services/monitoring.service.js';

describe('NetWatch Server Phase 5 Bandwidth Analytics', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('handles monotonic counter deltas and counter resets safely', () => {
    const totals = sumCounterDeltas([
      { rxBytes: 1000, txBytes: 500 },
      { rxBytes: 3000, txBytes: 1500 },
      { rxBytes: 200, txBytes: 100 }, // counter reset
      { rxBytes: 700, txBytes: 300 },
    ]);

    expect(totals).toEqual({ rxTotal: 2500, txTotal: 1200 });
  });

  it('reports host_interface coverage and perDeviceSupported=false honestly', async () => {
    const t1 = new Date(Date.now() - 30_000).toISOString();
    const t2 = new Date().toISOString();

    await processMetricsBatch([
      {
        target: 'Wi-Fi',
        targetType: 'host_interface',
        latencyMs: null,
        packetLossPercent: 0,
        isReachable: true,
        rxBytes: 10_000_000,
        txBytes: 2_000_000,
        rxRateBps: null,
        txRateBps: null,
        measurementSource: 'host_interface:Wi-Fi',
        measuredAt: t1,
      },
      {
        target: 'Wi-Fi',
        targetType: 'host_interface',
        latencyMs: null,
        packetLossPercent: 0,
        isReachable: true,
        rxBytes: 15_000_000,
        txBytes: 3_000_000,
        rxRateBps: 1_333_333,
        txRateBps: 266_666,
        measurementSource: 'host_interface:Wi-Fi',
        measuredAt: t2,
      },
    ]);

    const analytics = await getBandwidthAnalytics(60);
    expect(analytics.coverage).toBe('host_interface');
    expect(analytics.measurementSource).toBe('host_interface:Wi-Fi');
    expect(analytics.perDeviceSupported).toBe(false);
    expect(analytics.dailyRxBytes).toBe(5_000_000);
    expect(analytics.dailyTxBytes).toBe(1_000_000);
  });
});
