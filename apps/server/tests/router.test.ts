import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-router-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import fs from 'node:fs';
import { eq } from 'drizzle-orm';
import { closeDatabase, db } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { routers, users } from '../src/db/schema/index.js';
import type { RouterAdapter } from '../src/adapters/routerAdapter.interface.js';
import { MercusysAdapter } from '../src/adapters/mercusys.adapter.js';
import { processDiscoveryBatch } from '../src/services/discovery.service.js';
import { getDeviceById } from '../src/services/device.service.js';
import {
  blockDeviceOnRouter,
  listDeviceRules,
  listRouterAuditLogs,
  unblockDeviceOnRouter,
  updateRouterConfiguration,
} from '../src/services/router.service.js';
import { parseRouterBannerHint } from '../src/utils/routerInspector.js';

describe('NetWatch Server Phase 6 Router Management (Mocked Adapters)', () => {
  let adminUserId: number;
  let testDeviceId: number;

  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
    const admin = db.select().from(users).get();
    adminUserId = admin!.id;

    await processDiscoveryBatch({
      agentId: 'test-agent',
      devices: [
        {
          macAddress: 'AA:BB:CC:DD:EE:11',
          ipAddress: '192.168.0.120',
          hostname: 'test-client',
          status: 'online',
          discoveryMethod: 'arp',
          seenAt: new Date().toISOString(),
        },
      ],
    });
    const inserted = await processDiscoveryBatch({
      agentId: 'test-agent',
      devices: [
        {
          macAddress: 'AA:BB:CC:DD:EE:11',
          ipAddress: '192.168.0.120',
          status: 'online',
          discoveryMethod: 'arp',
          seenAt: new Date().toISOString(),
        },
      ],
    });
    expect(inserted.updatedCount).toBe(1);
    const allRulesTarget = await db.query?.devices;
    void allRulesTarget;
    testDeviceId = 1;
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('extracts passive router banner and model hints without guessing', () => {
    const parsed = parseRouterBannerHint(
      'Mercusys-httpd/1.0',
      '<html><head><title>MERCUSYS MR30G</title></head></html>'
    );
    expect(parsed.detectedBanner).toBe('Mercusys-httpd/1.0 | MERCUSYS MR30G');
    expect(parsed.detectedModelHint).toBe('MR30G');
  });

  it('MercusysAdapter refuses unverified blocking rather than simulating it', async () => {
    const adapter = new MercusysAdapter({
      name: 'Gateway',
      brand: 'Mercury / Mercusys',
      model: null,
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
    });

    const caps = await adapter.getCapabilities();
    expect(caps.deviceBlocking).toBe(false);

    const res = await blockDeviceOnRouter(testDeviceId, adminUserId, '127.0.0.1', adapter);
    expect(res.success).toBe(false);
    expect(res.supported).toBe(false);
    expect(res.routerVerified).toBe(false);

    const dev = await getDeviceById(testDeviceId);
    expect(dev.isBlocked).toBe(false);
  });

  it('does not mark device blocked when mocked adapter fails verification', async () => {
    const failingAdapter: RouterAdapter = {
      getCapabilities: async () => ({
        deviceDiscovery: true,
        dhcpClients: true,
        snmp: false,
        bandwidthMonitoring: false,
        perDeviceBandwidth: false,
        deviceBlocking: true,
        deviceUnblocking: true,
      }),
      getStatus: async () => ({
        name: 'Mock',
        brand: 'MockBrand',
        model: 'M1',
        ipAddress: '192.168.0.1',
        macAddress: '00:EB:D8:BA:3F:96',
        adapterType: 'mock',
        isReachable: true,
        httpAdminReachable: true,
        httpsAdminReachable: false,
        latencyMs: 2,
        lastCheckedAt: new Date().toISOString(),
        capabilities: {
          deviceDiscovery: true,
          dhcpClients: true,
          snmp: false,
          bandwidthMonitoring: false,
          perDeviceBandwidth: false,
          deviceBlocking: true,
          deviceUnblocking: true,
        },
      }),
      getConnectedDevices: async () => [],
      getTrafficStatistics: async () => null,
      blockDevice: async () => ({
        success: false,
        supported: true,
        routerVerified: false,
        message: 'Router rejected MAC filter rule',
      }),
      unblockDevice: async () => ({
        success: false,
        supported: true,
        routerVerified: false,
        message: 'Failed',
      }),
    };

    const res = await blockDeviceOnRouter(testDeviceId, adminUserId, '127.0.0.1', failingAdapter);
    expect(res.success).toBe(false);
    expect((await getDeviceById(testDeviceId)).isBlocked).toBe(false);
  });

  it('updates isBlocked and audit trail when mocked router adapter verifies block & unblock', async () => {
    const verifiedAdapter: RouterAdapter = {
      getCapabilities: async () => ({
        deviceDiscovery: true,
        dhcpClients: true,
        snmp: false,
        bandwidthMonitoring: false,
        perDeviceBandwidth: false,
        deviceBlocking: true,
        deviceUnblocking: true,
      }),
      getStatus: async () => ({
        name: 'Mock',
        brand: 'MockBrand',
        model: 'M1',
        ipAddress: '192.168.0.1',
        macAddress: '00:EB:D8:BA:3F:96',
        adapterType: 'mock',
        isReachable: true,
        httpAdminReachable: true,
        httpsAdminReachable: false,
        latencyMs: 2,
        lastCheckedAt: new Date().toISOString(),
        capabilities: {
          deviceDiscovery: true,
          dhcpClients: true,
          snmp: false,
          bandwidthMonitoring: false,
          perDeviceBandwidth: false,
          deviceBlocking: true,
          deviceUnblocking: true,
        },
      }),
      getConnectedDevices: async () => [],
      getTrafficStatistics: async () => null,
      blockDevice: async (mac) => ({
        success: true,
        supported: true,
        routerVerified: true,
        message: `Blocked ${mac} on router`,
      }),
      unblockDevice: async (mac) => ({
        success: true,
        supported: true,
        routerVerified: true,
        message: `Unblocked ${mac} on router`,
      }),
    };

    const blocked = await blockDeviceOnRouter(
      testDeviceId,
      adminUserId,
      '127.0.0.1',
      verifiedAdapter
    );
    expect(blocked.success).toBe(true);
    expect((await getDeviceById(testDeviceId)).isBlocked).toBe(true);

    const unblocked = await unblockDeviceOnRouter(
      testDeviceId,
      adminUserId,
      '127.0.0.1',
      verifiedAdapter
    );
    expect(unblocked.success).toBe(true);
    expect((await getDeviceById(testDeviceId)).isBlocked).toBe(false);

    const rules = await listDeviceRules();
    expect(rules.some((r) => r.status === 'active' && r.routerVerified)).toBe(true);
    expect(rules.some((r) => r.status === 'revoked' && r.routerVerified)).toBe(true);
  });

  it('encrypts router credentials and never exposes them in status or audit logs', async () => {
    const status = await updateRouterConfiguration(
      adminUserId,
      {
        brand: 'Mercusys',
        model: 'MR30G',
        adapterType: 'mercusys',
        username: 'admin',
        password: 'SuperSecretRouterPassword!',
      },
      '127.0.0.1'
    );

    expect(status.hasCredentials).toBe(true);
    expect(JSON.stringify(status)).not.toContain('SuperSecretRouterPassword!');

    const row = db.select().from(routers).where(eq(routers.id, status.id!)).get();
    expect(row?.encryptedCredentials).toBeTruthy();
    expect(row?.encryptedCredentials).not.toContain('SuperSecretRouterPassword!');

    const logs = await listRouterAuditLogs();
    expect(JSON.stringify(logs)).not.toContain('SuperSecretRouterPassword!');
  });
});
