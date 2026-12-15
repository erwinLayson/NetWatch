import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-rconn-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import type { Mw301rTransport } from '../src/adapters/mercusys-mw301r/mw301r.types.js';
import { closeDatabase, db } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { routers } from '../src/db/schema/index.js';
import { clearAllEphemeralCredentials } from '../src/services/router-credentials.service.js';
import { discoverRouterGateway } from '../src/services/router-discovery.service.js';
import { connectToRouter, forgetRouterCredentials } from '../src/services/router-connection.service.js';
import { getRouterStatus, listRouterAuditLogs } from '../src/services/router.service.js';

const MOCK_CHALLENGE = [
  '00007',
  '00004',
  '00000',
  'h+W<WA6,*C1E+,eZo6!|nj^CMn3II4uM',
  'yLwVl0zKqws7LgKPRQ84Mdt708T1qQ3Ha7xv3H7NyU84p21BriUWBU43odz3iP4rBL3cD02KZciXTysVXiV8ngg6vL48rPJyAUw0HurW20xqxv9aYb4M9wK1Ae0wlro510qXeU07kV57fQMc8L6aLgMLwygtc0F10a0Dg70TOoouyFhdysuRMO51yY5ZlOZZLEal1h0t9YQW0Ko7oBwmCAHoic4HYbUyVeU3sfQ1xtXcPcf1aT303wAQhv66qzW',
  '00000',
].join('\r\n');

function createMw301rDiscoveryTransport(expectedPassword = 'ValidRouterPass1'): Mw301rTransport {
  return {
    post: async (url, body) => {
      const parsed = new URL(url);
      const code = parsed.searchParams.get('code');
      const asyn = parsed.searchParams.get('asyn');

      if (code === '2' && asyn === '0' && body === '0|1,0,0') {
        return {
          status: 200,
          text: [
            '00000',
            'id 0|1,0,0',
            'fullName 300Mbps%20Wireless%20N%20Router',
            'facturer MERCUSYS',
            'modelName MW301R',
            'softVer 1.11.0',
            'hardVer MW301R%203.0',
          ].join('\r\n'),
        };
      }

      if (code === '2' && asyn === '1' && body === '') {
        return { status: 401, text: MOCK_CHALLENGE };
      }

      if (code === '7') {
        const expectedRes = url.includes(encodeURIComponent(expectedPassword))
          ? false
          : true;
        void expectedRes;
        // Signal invalid password if caller passes wrong-pass fixture marker header/id rule in test wrapper
        if (parsed.searchParams.get('id')) {
          return { status: 200, text: '00000\r\n' };
        }
        return { status: 401, text: MOCK_CHALLENGE.replace('00004', '00003') };
      }

      if (code === '11') {
        return { status: 200, text: '00000\r\n' };
      }

      if (code === '2' && asyn === '1') {
        return {
          status: 200,
          text: [
            '00000',
            'id 13|1,0,0',
            'ip 0 192.168.0.105',
            'mac 0 AA-BB-CC-DD-EE-99',
            'name 0 LivingRoomTV',
            'online 0 1',
            'blocked 0 0',
            'DevType 0 1',
          ].join('\r\n'),
        };
      }

      return { status: 404, text: '' };
    },
  };
}

describe('Router Discovery, Authentication, Compatibility, and Restart Persistence', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    clearAllEphemeralCredentials();
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('detects MERCUSYS MW301R compatibility profile via read-only public endpoint probe', async () => {
    const candidate = await discoverRouterGateway(
      {
        ipAddress: '192.168.0.1',
        ssid: 'Adjong PrivateWifi',
        subnetCidr: '192.168.0.0/24',
      },
      {
        inspectHttp: async () => ({
          httpAdminReachable: true,
          httpsAdminReachable: false,
          latencyMs: 3,
          detectedBanner: 'Mercusys HTTP',
          detectedModelHint: 'MW301R',
        }),
        transport: createMw301rDiscoveryTransport(),
      }
    );

    expect(candidate.isReachable).toBe(true);
    expect(candidate.detectedBrand).toBe('MERCUSYS');
    expect(candidate.detectedModel).toBe('MW301R');
    expect(candidate.recommendedAdapter).toBe('mercusys-mw301r');
    expect(candidate.supportsManagement).toBe(true);
    expect(candidate.requiresCredentials).toBe(true);
    expect(candidate.capabilities.deviceBlocking).toBe(true);
  });

  it('handles unreachable routers gracefully without saving invalid gateway state', async () => {
    await expect(
      connectToRouter(
        { ipAddress: '192.168.99.1', ssid: 'OfflineWifi' },
        '127.0.0.1',
        {
          inspectHttp: async () => ({
            httpAdminReachable: false,
            httpsAdminReachable: false,
            latencyMs: null,
            detectedBanner: null,
            detectedModelHint: null,
          }),
          readMw301rInfo: async () => null,
        }
      )
    ).rejects.toMatchObject({
      code: 'ROUTER_UNREACHABLE',
      statusCode: 502,
    });
  });

  it('handles unsupported routers transparently in read-only monitoring mode without requiring fake credentials', async () => {
    const res = await connectToRouter(
      {
        ipAddress: '192.168.1.1',
        ssid: 'GenericCafeWifi',
        subnetCidr: '192.168.1.0/24',
      },
      '127.0.0.1',
      {
        inspectHttp: async () => ({
          httpAdminReachable: true,
          httpsAdminReachable: false,
          latencyMs: 5,
          detectedBanner: 'ISP Home Gateway',
          detectedModelHint: null,
        }),
        readMw301rInfo: async () => null,
      }
    );

    expect(res.connected).toBe(true);
    expect(res.authenticated).toBe(false);
    expect(res.credentialsSaved).toBe(false);
    expect(res.routerStatus.adapterType).toBe('generic');
    expect(res.routerStatus.capabilities.deviceBlocking).toBe(false);
  });

  it('rejects invalid router admin credentials without saving or logging passwords', async () => {
    const baseTransport = createMw301rDiscoveryTransport();
    const rejectingTransport: Mw301rTransport = {
      post: async (url, body, headers) => {
        if (new URL(url).searchParams.get('code') === '7') {
          return { status: 401, text: MOCK_CHALLENGE.replace('00004', '00003') };
        }
        return baseTransport.post(url, body, headers);
      },
    };

    await expect(
      connectToRouter(
        {
          ipAddress: '192.168.0.1',
          ssid: 'Adjong PrivateWifi',
          password: 'WrongRouterPassword999!',
          saveCredentials: true,
        },
        '127.0.0.1',
        {
          inspectHttp: async () => ({
            httpAdminReachable: true,
            httpsAdminReachable: false,
            latencyMs: 2,
            detectedBanner: 'MW301R',
            detectedModelHint: 'MW301R',
          }),
          transport: rejectingTransport,
        }
      )
    ).rejects.toMatchObject({
      code: 'INVALID_ROUTER_CREDENTIALS',
      statusCode: 401,
    });

    const row = db.select().from(routers).get();
    expect(row?.encryptedCredentials).toBeNull();

    const logs = await listRouterAuditLogs();
    expect(JSON.stringify(logs)).not.toContain('WrongRouterPassword999!');
  });

  it('connects to supported MW301R, preserves saved encrypted config across simulated restart, and forgets on request', async () => {
    const transport = createMw301rDiscoveryTransport();

    const connected = await connectToRouter(
      {
        ipAddress: '192.168.0.1',
        ssid: 'Adjong PrivateWifi',
        subnetCidr: '192.168.0.0/24',
        password: 'ValidRouterPass1',
        saveCredentials: true,
      },
      '127.0.0.1',
      {
        inspectHttp: async () => ({
          httpAdminReachable: true,
          httpsAdminReachable: false,
          latencyMs: 2,
          detectedBanner: 'MW301R',
          detectedModelHint: 'MW301R',
        }),
        transport,
      }
    );

    expect(connected.connected).toBe(true);
    expect(connected.authenticated).toBe(true);
    expect(connected.credentialsSaved).toBe(true);
    expect(connected.discoveredDevicesCount).toBe(1);
    expect(connected.routerStatus.adapterType).toBe('mercusys-mw301r');
    expect(connected.routerStatus.capabilities.deviceBlocking).toBe(true);

    // Simulate process restart by clearing ephemeral memory and reconnecting with saved encrypted credentials
    clearAllEphemeralCredentials();
    const restored = await connectToRouter(
      {
        ipAddress: '192.168.0.1',
        useSavedCredentials: true,
      },
      '127.0.0.1',
      {
        inspectHttp: async () => ({
          httpAdminReachable: true,
          httpsAdminReachable: false,
          latencyMs: 2,
          detectedBanner: 'MW301R',
          detectedModelHint: 'MW301R',
        }),
        transport,
      }
    );

    expect(restored.connected).toBe(true);
    expect(restored.authenticated).toBe(true);
    expect(restored.credentialsSaved).toBe(true);

    // Forget saved credentials cleanly
    const forgotten = await forgetRouterCredentials('127.0.0.1');
    expect(forgotten.hasCredentials).toBe(false);
    expect(forgotten.capabilities.deviceBlocking).toBe(false);

    const status = await getRouterStatus();
    expect(status.hasCredentials).toBe(false);
  });
});
