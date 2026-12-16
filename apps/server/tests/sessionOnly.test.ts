import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-session-only-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import { closeDatabase, db } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import {
  agentHeartbeats,
  deviceConnections,
  deviceMetrics,
  devices,
  networkEvents,
  networkMetrics,
} from '../src/db/schema/index.js';
import { listDevices } from '../src/services/device.service.js';
import { processDiscoveryBatch } from '../src/services/discovery.service.js';
import { createNetworkEvent, listNetworkEvents } from '../src/services/event.service.js';
import { getMonitoringHistory, processMetricsBatch } from '../src/services/monitoring.service.js';
import { getNetworkOverview } from '../src/services/network.service.js';
import { clearServerSessionStore } from '../src/session/sessionStore.js';

describe('Server Session-Only Temporary Scan & Telemetry Storage', () => {
  beforeAll(async () => {
    clearServerSessionStore();
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    clearServerSessionStore();
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('never writes discovered devices, metrics, or events into SQLite tables', async () => {
    const now = new Date().toISOString();

    await processDiscoveryBatch({
      agentId: 'test-agent',
      replaceAll: true,
      devices: [
        {
          macAddress: 'AA:11:22:33:44:55',
          ipAddress: '192.168.0.44',
          hostname: 'EphemeralLaptop',
          status: 'online',
          discoveryMethod: 'arp',
          seenAt: now,
        },
      ],
    });

    await processMetricsBatch([
      {
        target: '192.168.0.1',
        targetType: 'gateway',
        latencyMs: 3,
        packetLossPercent: 0,
        isReachable: true,
        measurementSource: 'agent_icmp',
        measuredAt: now,
      },
    ]);

    await createNetworkEvent({
      eventType: 'device_discovered',
      severity: 'info',
      title: 'Temporary session event',
    });

    expect(await listDevices()).toHaveLength(1);
    expect((await getMonitoringHistory(60)).gateway.sampleCount).toBe(1);
    expect((await listNetworkEvents()).length).toBeGreaterThanOrEqual(1);

    // SQLite persistence tables for temporary scan/monitoring data must remain completely empty
    expect(db.select().from(devices).all()).toHaveLength(0);
    expect(db.select().from(deviceConnections).all()).toHaveLength(0);
    expect(db.select().from(networkMetrics).all()).toHaveLength(0);
    expect(db.select().from(deviceMetrics).all()).toHaveLength(0);
    expect(db.select().from(networkEvents).all()).toHaveLength(0);
    expect(db.select().from(agentHeartbeats).all()).toHaveLength(0);
  });

  it('replaces session devices on replaceAll scan and clears all temporary data on session reset', async () => {
    const now = new Date().toISOString();

    await processDiscoveryBatch({
      agentId: 'test-agent',
      replaceAll: true,
      devices: [
        {
          macAddress: 'BB:11:22:33:44:55',
          ipAddress: '192.168.1.90',
          hostname: 'ReplacementOnlyDevice',
          status: 'online',
          discoveryMethod: 'arp',
          seenAt: now,
        },
      ],
    });

    const currentDevices = await listDevices();
    expect(currentDevices).toHaveLength(1);
    expect(currentDevices[0].hostname).toBe('ReplacementOnlyDevice');

    clearServerSessionStore();
    expect(await listDevices()).toHaveLength(0);
    expect(await listNetworkEvents()).toHaveLength(0);
    const overview = await getNetworkOverview();
    expect(overview.totalDevices).toBe(0);
    expect(overview.averageLatencyMs).toBeNull();
  });
});
