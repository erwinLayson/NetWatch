import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-discovery-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import { closeDatabase } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { listDevices, setDeviceTrust, updateDevice } from '../src/services/device.service.js';
import { processDiscoveryBatch } from '../src/services/discovery.service.js';

describe('NetWatch Server Phase 2 Discovery & Deduplication', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('creates devices, prevents duplicates across DHCP IP changes, and upgrades tempIdentifier to MAC', async () => {
    const t1 = '2026-12-15T02:00:00.000Z';
    const first = await processDiscoveryBatch({
      agentId: 'win-agent-1',
      devices: [
        {
          macAddress: '00-eb-d8-ba-3f-96',
          ipAddress: '192.168.0.1',
          hostname: 'router.local',
          manufacturer: 'Mercusys / Mercury',
          deviceType: 'router',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t1,
        },
        {
          macAddress: null,
          tempIdentifier: 'ip:192.168.0.50',
          ipAddress: '192.168.0.50',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t1,
        },
      ],
    });

    expect(first.createdCount).toBe(2);

    // Second scan: router stays same MAC, second device gets MAC, another IP change happens
    const t2 = '2026-12-15T02:01:00.000Z';
    const second = await processDiscoveryBatch({
      agentId: 'win-agent-1',
      devices: [
        {
          macAddress: '00:EB:D8:BA:3F:96',
          ipAddress: '192.168.0.1',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t2,
        },
        {
          macAddress: 'A4:83:E7:11:22:33',
          ipAddress: '192.168.0.50',
          hostname: 'macbook.local',
          status: 'online',
          discoveryMethod: 'arp',
          seenAt: t2,
        },
      ],
    });

    expect(second.createdCount).toBe(0);
    expect(second.updatedCount).toBe(2);

    // Third scan: macbook changes IP via DHCP to .55 -> should still be 2 total devices
    const t3 = '2026-12-15T02:02:00.000Z';
    await processDiscoveryBatch({
      agentId: 'win-agent-1',
      devices: [
        {
          macAddress: '00:EB:D8:BA:3F:96',
          ipAddress: '192.168.0.1',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t3,
        },
        {
          macAddress: 'A4:83:E7:11:22:33',
          ipAddress: '192.168.0.55',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t3,
        },
      ],
    });

    const all = await listDevices();
    expect(all).toHaveLength(2);
    const macbook = all.find((d) => d.macAddress === 'A4:83:E7:11:22:33');
    expect(macbook?.currentIp).toBe('192.168.0.55');
  });

  it('transitions missing devices to unreachable first and offline after 3 consecutive failures', async () => {
    const t4 = '2026-12-15T02:03:00.000Z';
    // Omit A4:83:E7:11:22:33 for 1st missed scan -> unreachable
    await processDiscoveryBatch({
      agentId: 'win-agent-1',
      devices: [
        {
          macAddress: '00:EB:D8:BA:3F:96',
          ipAddress: '192.168.0.1',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t4,
        },
      ],
    });

    let macbook = (await listDevices()).find((d) => d.macAddress === 'A4:83:E7:11:22:33');
    expect(macbook?.status).toBe('unreachable');

    // 2nd missed scan -> still unreachable
    await processDiscoveryBatch({
      agentId: 'win-agent-1',
      devices: [
        {
          macAddress: '00:EB:D8:BA:3F:96',
          ipAddress: '192.168.0.1',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t4,
        },
      ],
    });
    macbook = (await listDevices()).find((d) => d.macAddress === 'A4:83:E7:11:22:33');
    expect(macbook?.status).toBe('unreachable');

    // 3rd missed scan -> offline
    await processDiscoveryBatch({
      agentId: 'win-agent-1',
      devices: [
        {
          macAddress: '00:EB:D8:BA:3F:96',
          ipAddress: '192.168.0.1',
          status: 'online',
          discoveryMethod: 'icmp',
          seenAt: t4,
        },
      ],
    });
    macbook = (await listDevices()).find((d) => d.macAddress === 'A4:83:E7:11:22:33');
    expect(macbook?.status).toBe('offline');
  });

  it('updates device metadata and trust status', async () => {
    const all = await listDevices();
    const target = all[0];

    const updated = await updateDevice(target.id, {
      customName: 'Main Router',
      deviceType: 'router',
      notes: 'ISP gateway',
    });
    expect(updated.customName).toBe('Main Router');

    const trusted = await setDeviceTrust(target.id, true);
    expect(trusted.isTrusted).toBe(true);
  });
});
