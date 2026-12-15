import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-mw301r-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  return dir;
});

import fs from 'node:fs';
import { closeDatabase, db } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { users } from '../src/db/schema/index.js';
import { createRouterAdapter } from '../src/adapters/adapterFactory.js';
import { MercusysMW301RAdapter } from '../src/adapters/mercusys-mw301r/mercusysMW301R.adapter.js';
import { deriveMw301rSessionId, tpEncrypt } from '../src/adapters/mercusys-mw301r/mw301r.crypto.js';
import { parseAuthChallenge, parseMerBlocks, splitMerErrorAndData } from '../src/adapters/mercusys-mw301r/mw301r.parser.js';
import type { Mw301rTransport } from '../src/adapters/mercusys-mw301r/mw301r.types.js';
import { processDiscoveryBatch } from '../src/services/discovery.service.js';
import { getDeviceById } from '../src/services/device.service.js';
import {
  blockDeviceOnRouter,
  listRouterAuditLogs,
  unblockDeviceOnRouter,
  updateRouterConfiguration,
} from '../src/services/router.service.js';

const SAMPLE_DEVICE_INFO = [
  '00000',
  'id 0|1,0,0',
  'fullName 300Mbps%20Wireless%20N%20Router',
  'facturer MERCUSYS',
  'modelName MW301R',
  'modelVer 3.0',
  'softVer 1.11.0%20Build%20220802%20Rel.52897n(4555)',
  'hardVer MW301R%203.0',
  'brand MERCUSYS',
].join('\r\n');

const SAMPLE_CHALLENGE = [
  '00007',
  '00004',
  '00000',
  'h+W<WA6,*C1E+,eZo6!|nj^CMn3II4uM',
  'yLwVl0zKqws7LgKPRQ84Mdt708T1qQ3Ha7xv3H7NyU84p21BriUWBU43odz3iP4rBL3cD02KZciXTysVXiV8ngg6vL48rPJyAUw0HurW20xqxv9aYb4M9wK1Ae0wlro510qXeU07kV57fQMc8L6aLgMLwygtc0F10a0Dg70TOoouyFhdysuRMO51yY5ZlOZZLEal1h0t9YQW0Ko7oBwmCAHoic4HYbUyVeU3sfQ1xtXcPcf1aT303wAQhv66qzW',
  '00000',
].join('\r\n');

function createMockMw301rTransport(options?: {
  initialMode?: 'blacklist' | 'whitelist';
  initialEnabled?: boolean;
  failAclVerify?: boolean;
  authErrorCode?: 'client_full' | 'bad_password';
}): {
  transport: Mw301rTransport;
  commands: string[];
  loggedOutCount: () => number;
} {
  let aclEnabled = options?.initialEnabled ?? false;
  let isWhiteList = options?.initialMode === 'whitelist';
  let blackList: Array<{ mac: string; devName: string }> = [];
  let whiteList: Array<{ mac: string; devName: string }> = [
    { mac: '11-22-33-44-55-66', devName: 'AdminPC' },
  ];
  const commands: string[] = [];
  let logouts = 0;

  const transport: Mw301rTransport = {
    post: async (url, body) => {
      const parsed = new URL(url);
      const code = parsed.searchParams.get('code');
      const asyn = parsed.searchParams.get('asyn');
      const id = parsed.searchParams.get('id');

      // Public device info read
      if (code === '2' && asyn === '0' && body === '0|1,0,0') {
        return { status: 200, text: SAMPLE_DEVICE_INFO };
      }

      // Challenge request
      if (code === '2' && asyn === '1' && body === '') {
        if (options?.authErrorCode === 'client_full') {
          return {
            status: 401,
            text: SAMPLE_CHALLENGE.replace('00004', '00000'),
          };
        }
        return { status: 401, text: SAMPLE_CHALLENGE };
      }

      // Login
      if (code === '7') {
        if (options?.authErrorCode === 'bad_password' || !id) {
          return {
            status: 401,
            text: SAMPLE_CHALLENGE.replace('00004', '00003'),
          };
        }
        return { status: 200, text: '00000\r\n' };
      }

      // Logout
      if (code === '11') {
        logouts += 1;
        return { status: 200, text: '00000\r\n' };
      }

      if (!id) {
        return { status: 401, text: SAMPLE_CHALLENGE };
      }

      // Authenticated read
      if (code === '2' && asyn === '1') {
        const parts: string[] = ['00000'];
        if (body.includes('13|1,0,0')) {
          parts.push(
            'id 13|1,0,0',
            'ip 0 192.168.0.105',
            'mac 0 AA-BB-CC-DD-EE-11',
            'name 0 PixelPhone',
            'online 0 1',
            'blocked 0 0',
            'DevType 0 1'
          );
        }
        if (body.includes('9|1,0,0')) {
          parts.push(
            'id 9|1,0,0',
            'hostName 0 PixelPhone',
            'mac 0 AA-BB-CC-DD-EE-11',
            'ip 0 192.168.0.105',
            'state 0 5',
            'expires 0 7200',
            'hostName 1 Laptop',
            'mac 1 11-22-33-44-55-66',
            'ip 1 192.168.0.101',
            'state 1 5',
            'expires 1 7200'
          );
        }
        if (body.includes('58|1,0,0')) {
          parts.push(
            'id 58|1,0,0',
            `ctrlEnable ${aclEnabled ? '1' : '0'}`,
            `isWhiteList ${isWhiteList ? '1' : '0'}`
          );
        }
        if (body.includes('73|1,0,0')) {
          parts.push('id 73|1,0,0');
          blackList.forEach((entry, idx) => {
            parts.push(`devName ${idx} ${encodeURIComponent(entry.devName)}`);
            parts.push(`mac ${idx} ${entry.mac}`);
            parts.push(`devType ${idx} 1`);
          });
        }
        if (body.includes('72|1,0,0')) {
          parts.push('id 72|1,0,0');
          whiteList.forEach((entry, idx) => {
            parts.push(`devName ${idx} ${encodeURIComponent(entry.devName)}`);
            parts.push(`mac ${idx} ${entry.mac}`);
            parts.push(`devType ${idx} 0`);
          });
        }
        return { status: 200, text: parts.join('\r\n') + '\r\n' };
      }

      // Authenticated instruction
      if (code === '0') {
        commands.push(body);
        if (body === 'advanced bm -enable') aclEnabled = true;
        else if (body === 'advanced bm -disable') aclEnabled = false;
        else if (body === 'advanced bm -list black') isWhiteList = false;
        else if (body === 'advanced bm -list white') isWhiteList = true;
        else if (body.startsWith('advanced bm -add list:black')) {
          if (!options?.failAclVerify) {
            const macMatch = body.match(/mac:([0-9A-F-]+)/i);
            const nameMatch = body.match(/name:([^\s]+)/i);
            if (macMatch) {
              blackList.push({
                mac: macMatch[1].toUpperCase(),
                devName: nameMatch ? decodeURIComponent(nameMatch[1]) : 'Device',
              });
            }
          }
        } else if (body.startsWith('advanced bm rule -del list:black')) {
          const macMatch = body.match(/mac:([0-9A-F-]+)/i);
          if (macMatch && !options?.failAclVerify) {
            blackList = blackList.filter((e) => e.mac !== macMatch[1].toUpperCase());
          }
        } else if (body.startsWith('advanced bm -add list:white')) {
          const macMatch = body.match(/mac:([0-9A-F-]+)/i);
          const nameMatch = body.match(/name:([^\s]+)/i);
          if (macMatch && !options?.failAclVerify) {
            whiteList.push({
              mac: macMatch[1].toUpperCase(),
              devName: nameMatch ? decodeURIComponent(nameMatch[1]) : 'Device',
            });
          }
        } else if (body.startsWith('advanced bm rule -del list:white')) {
          const macMatch = body.match(/mac:([0-9A-F-]+)/i);
          if (macMatch && !options?.failAclVerify) {
            whiteList = whiteList.filter((e) => e.mac !== macMatch[1].toUpperCase());
          }
        }
        return { status: 200, text: '00000\r\n' };
      }

      return { status: 404, text: '' };
    },
  };

  return { transport, commands, loggedOutCount: () => logouts };
}

describe('MERCUSYS MW301R Adapter & Protocol Modules', () => {
  let adminUserId: number;
  let deviceId: number;

  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
    adminUserId = db.select().from(users).get()!.id;

    await processDiscoveryBatch({
      agentId: 'test-agent',
      devices: [
        {
          macAddress: 'AA:BB:CC:DD:EE:11',
          ipAddress: '192.168.0.105',
          hostname: 'PixelPhone',
          status: 'online',
          discoveryMethod: 'arp',
          seenAt: new Date().toISOString(),
        },
      ],
    });
    deviceId = 1;
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('implements tpEncrypt and parses MW301R auth challenge and MERProxy blocks', () => {
    const encrypted = tpEncrypt('my-router-password');
    expect(encrypted.length).toBeGreaterThan(10);

    const { errorCode, data } = splitMerErrorAndData(SAMPLE_CHALLENGE);
    expect(errorCode).toBe(7);

    const challenge = parseAuthChallenge(data);
    expect(challenge?.clientState).toBe(4);
    expect(challenge?.key1).toBe('h+W<WA6,*C1E+,eZo6!|nj^CMn3II4uM');

    const sessionId = deriveMw301rSessionId(
      'my-router-password',
      challenge!.key1,
      challenge!.key2
    );
    expect(sessionId.length).toBe(challenge!.key1.length);

    const devInfoSplit = splitMerErrorAndData(SAMPLE_DEVICE_INFO);
    expect(devInfoSplit.errorCode).toBe(0);
    const blocks = parseMerBlocks(devInfoSplit.data);
    expect(blocks.get(0)?.scalars.modelName).toBe('MW301R');
    expect(blocks.get(0)?.scalars.softVer).toBe('1.11.0 Build 220802 Rel.52897n(4555)');
  });

  it('exposes only verified capabilities and disables management when credentials are absent', async () => {
    const { transport } = createMockMw301rTransport();
    const withoutCreds = new MercusysMW301RAdapter({
      name: 'MW301R',
      brand: 'MERCUSYS',
      model: 'MW301R',
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      transport,
    });

    const capsNoCreds = await withoutCreds.getCapabilities();
    expect(capsNoCreds).toEqual({
      deviceDiscovery: false,
      dhcpClients: false,
      snmp: false,
      bandwidthMonitoring: false,
      perDeviceBandwidth: false,
      deviceBlocking: false,
      deviceUnblocking: false,
    });

    const blockedNoCreds = await withoutCreds.blockDevice('AA:BB:CC:DD:EE:11');
    expect(blockedNoCreds.success).toBe(false);
    expect(blockedNoCreds.supported).toBe(false);

    const withCreds = new MercusysMW301RAdapter({
      name: 'MW301R',
      brand: 'MERCUSYS',
      model: 'MW301R',
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      credentials: { password: 'test-password' },
      transport,
    });

    expect(await withCreds.getCapabilities()).toEqual({
      deviceDiscovery: true,
      dhcpClients: true,
      snmp: false,
      bandwidthMonitoring: false,
      perDeviceBandwidth: false,
      deviceBlocking: true,
      deviceUnblocking: true,
    });
  });

  it('retrieves connected devices and DHCP leases cleanly and logs out session', async () => {
    const { transport, loggedOutCount } = createMockMw301rTransport();
    const adapter = new MercusysMW301RAdapter({
      name: 'MW301R',
      brand: 'MERCUSYS',
      model: 'MW301R',
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      credentials: { password: 'test-password' },
      transport,
    });

    const devices = await adapter.getConnectedDevices();
    expect(devices).toHaveLength(2);
    expect(devices[0].macAddress).toBe('AA:BB:CC:DD:EE:11');
    expect(devices[0].currentIp).toBe('192.168.0.105');
    expect(devices[0].discoveryMethod).toBe('router_dhcp');
    expect(devices[1].macAddress).toBe('11:22:33:44:55:66');
    expect(loggedOutCount()).toBe(1);
  });

  it('blocks and unblocks in Blacklist mode with post-write ACL verification', async () => {
    const { transport, commands, loggedOutCount } = createMockMw301rTransport({
      initialMode: 'blacklist',
      initialEnabled: false,
    });
    const adapter = new MercusysMW301RAdapter({
      name: 'MW301R',
      brand: 'MERCUSYS',
      model: 'MW301R',
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      credentials: { password: 'test-password' },
      transport,
    });

    const blockResult = await blockDeviceOnRouter(deviceId, adminUserId, '127.0.0.1', adapter);
    expect(blockResult.success).toBe(true);
    expect(blockResult.routerVerified).toBe(true);
    expect(commands).toContain('advanced bm -list black');
    expect(commands).toContain('advanced bm -enable');
    expect(commands.some((c) => c.startsWith('advanced bm -add list:black'))).toBe(true);
    expect((await getDeviceById(deviceId)).isBlocked).toBe(true);

    const unblockResult = await unblockDeviceOnRouter(deviceId, adminUserId, '127.0.0.1', adapter);
    expect(unblockResult.success).toBe(true);
    expect(unblockResult.routerVerified).toBe(true);
    expect(commands).toContain('advanced bm rule -del list:black mac:AA-BB-CC-DD-EE-11');
    expect((await getDeviceById(deviceId)).isBlocked).toBe(false);
    expect(loggedOutCount()).toBe(2);
  });

  it('never marks a device blocked when post-operation ACL verification fails', async () => {
    const { transport } = createMockMw301rTransport({
      initialMode: 'blacklist',
      initialEnabled: true,
      failAclVerify: true,
    });
    const adapter = new MercusysMW301RAdapter({
      name: 'MW301R',
      brand: 'MERCUSYS',
      model: 'MW301R',
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      credentials: { password: 'test-password' },
      transport,
    });

    const result = await blockDeviceOnRouter(deviceId, adminUserId, '127.0.0.1', adapter);
    expect(result.success).toBe(false);
    expect(result.routerVerified).toBe(false);
    expect((await getDeviceById(deviceId)).isBlocked).toBe(false);
  });

  it('supports Whitelist mode safely without switching modes', async () => {
    const { transport, commands } = createMockMw301rTransport({
      initialMode: 'whitelist',
      initialEnabled: true,
    });
    const adapter = new MercusysMW301RAdapter({
      name: 'MW301R',
      brand: 'MERCUSYS',
      model: 'MW301R',
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      credentials: { password: 'test-password' },
      transport,
    });

    const blocked = await adapter.blockDevice('11:22:33:44:55:66');
    expect(blocked.success).toBe(true);
    expect(commands).toContain('advanced bm rule -del list:white mac:11-22-33-44-55-66');
    expect(commands).not.toContain('advanced bm -list black');

    const unblocked = await adapter.unblockDevice('11:22:33:44:55:66');
    expect(unblocked.success).toBe(true);
    expect(commands.some((c) => c.startsWith('advanced bm -add list:white'))).toBe(true);
  });

  it('rejects malformed MACs, handles auth errors without leaking secrets, and wires factory', async () => {
    const { transport } = createMockMw301rTransport({ authErrorCode: 'bad_password' });
    const adapter = new MercusysMW301RAdapter({
      name: 'MW301R',
      brand: 'MERCUSYS',
      model: 'MW301R',
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      credentials: { password: 'wrong-secret-password' },
      transport,
    });

    const invalidMac = await adapter.blockDevice('not-a-mac');
    expect(invalidMac.success).toBe(false);
    expect(invalidMac.routerVerified).toBe(false);

    const authFail = await adapter.blockDevice('AA:BB:CC:DD:EE:11');
    expect(authFail.success).toBe(false);
    expect(authFail.message).not.toContain('wrong-secret-password');

    // Verify adapterFactory + encrypted credentials wiring
    const status = await updateRouterConfiguration(
      adminUserId,
      {
        brand: 'MERCUSYS',
        model: 'MW301R',
        adapterType: 'mercusys-mw301r',
        password: 'EncryptedRouterPassword123',
      },
      '127.0.0.1'
    );
    expect(status.adapterType).toBe('mercusys-mw301r');
    expect(status.hasCredentials).toBe(true);
    expect(JSON.stringify(status)).not.toContain('EncryptedRouterPassword123');

    const logs = await listRouterAuditLogs();
    expect(JSON.stringify(logs)).not.toContain('EncryptedRouterPassword123');

    const factoryAdapter = createRouterAdapter(
      {
        id: 1,
        name: 'MW301R',
        brand: 'MERCUSYS',
        model: 'MW301R',
        ipAddress: '192.168.0.1',
        macAddress: '00:EB:D8:BA:3F:96',
        adapterType: 'mercusys-mw301r',
        httpPort: 80,
        httpsPort: 443,
      },
      { password: 'EncryptedRouterPassword123' }
    );
    expect(factoryAdapter).toBeInstanceOf(MercusysMW301RAdapter);
  });
});
