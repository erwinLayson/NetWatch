import { beforeEach, describe, expect, it } from 'vitest';
import {
  SOCKET_EVENTS,
  type ApiResponse,
  type Mw301rTransport,
  type NetworkDevice,
  type NetworkOverview,
} from '@netwatch/shared';
import { api } from '../src/lib/api';
import {
  getConnectionModeConfig,
  setConnectionModeConfig,
} from '../src/lib/connectionMode';
import { standaloneEventBus } from '../src/standalone/eventBus';
import {
  standaloneGetBandwidthAnalytics,
  standaloneGetMonitoringHistory,
  standaloneGetOverview,
  standaloneProcessDiscoveryBatch,
  standaloneProcessMetricsBatch,
} from '../src/standalone/lanEngine';
import {
  standaloneBlockOrUnblockDevice,
  standaloneConnectToRouter,
  standaloneDiscoverRouterGateway,
  standaloneForgetRouterCredentials,
} from '../src/standalone/routerService';
import {
  exportStandaloneBackupJson,
  importStandaloneBackupJson,
  resetStandaloneStateForTests,
} from '../src/standalone/storage';

const SAMPLE_CHALLENGE = [
  '00007',
  '00004',
  '00000',
  'h+W<WA6,*C1E+,eZo6!|nj^CMn3II4uM',
  'yLwVl0zKqws7LgKPRQ84Mdt708T1qQ3Ha7xv3H7NyU84p21BriUWBU43odz3iP4rBL3cD02KZciXTysVXiV8ngg6vL48rPJyAUw0HurW20xqxv9aYb4M9wK1Ae0wlro510qXeU07kV57fQMc8L6aLgMLwygtc0F10a0Dg70TOoouyFhdysuRMO51yY5ZlOZZLEal1h0t9YQW0Ko7oBwmCAHoic4HYbUyVeU3sfQ1xtXcPcf1aT303wAQhv66qzW',
  '00000',
].join('\r\n');

function createMockMw301rTransport(): Mw301rTransport {
  let aclEnabled = false;
  let blackList: Array<{ mac: string; devName: string }> = [];

  return {
    post: async (url, body) => {
      const parsed = new URL(url);
      const code = parsed.searchParams.get('code');
      const asyn = parsed.searchParams.get('asyn');
      const id = parsed.searchParams.get('id');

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
        return { status: 401, text: SAMPLE_CHALLENGE };
      }

      if (code === '7') {
        if (id) return { status: 200, text: '00000\r\n' };
        return { status: 401, text: SAMPLE_CHALLENGE.replace('00004', '00003') };
      }

      if (code === '11') {
        return { status: 200, text: '00000\r\n' };
      }

      if (code === '2' && asyn === '1') {
        const parts = ['00000'];
        if (body.includes('13|1,0,0')) {
          parts.push(
            'id 13|1,0,0',
            'ip 0 192.168.0.105',
            'mac 0 AA-BB-CC-DD-EE-11',
            'name 0 MobilePhone',
            'online 0 1',
            'blocked 0 0',
            'DevType 0 1'
          );
        }
        if (body.includes('58|1,0,0')) {
          parts.push('id 58|1,0,0', `ctrlEnable ${aclEnabled ? '1' : '0'}`, 'isWhiteList 0');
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
        }
        return { status: 200, text: parts.join('\r\n') + '\r\n' };
      }

      if (code === '0') {
        if (body === 'advanced bm -enable') aclEnabled = true;
        else if (body === 'advanced bm -list black') aclEnabled = false;
        else if (body.startsWith('advanced bm -add list:black')) {
          const mac = body.match(/mac:([0-9A-F-]+)/i)?.[1]?.toUpperCase();
          if (mac) blackList.push({ mac, devName: 'MobilePhone' });
        } else if (body.startsWith('advanced bm rule -del list:black')) {
          const mac = body.match(/mac:([0-9A-F-]+)/i)?.[1]?.toUpperCase();
          if (mac) blackList = blackList.filter((e) => e.mac !== mac);
        }
        return { status: 200, text: '00000\r\n' };
      }

      return { status: 404, text: '' };
    },
  };
}

describe('Standalone On-Device Engine & Mobile API Adapter', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetStandaloneStateForTests();
    setConnectionModeConfig({ mode: 'standalone', remoteServerUrl: 'http://127.0.0.1:3001' });
  });

  it('persists connection mode config and normalizes server URLs', () => {
    const updated = setConnectionModeConfig({
      mode: 'remote',
      remoteServerUrl: '192.168.0.50:3001/',
    });
    expect(updated.mode).toBe('remote');
    expect(updated.remoteServerUrl).toBe('http://192.168.0.50:3001');
    expect(getConnectionModeConfig()).toEqual(updated);
  });

  it('discovers, authenticates, blocks, unblocks, and forgets MW301R credentials standalone', async () => {
    const transport = createMockMw301rTransport();
    const hooks = {
      transport,
      probeHttp: async () => ({
        httpAdminReachable: true,
        httpsAdminReachable: false,
        latencyMs: 3,
        detectedBanner: 'Mercusys MW301R',
        detectedModelHint: 'MW301R',
      }),
    };

    const candidate = await standaloneDiscoverRouterGateway(
      { ipAddress: '192.168.0.1', ssid: 'HomeWifi', subnetCidr: '192.168.0.0/24' },
      hooks
    );
    expect(candidate.recommendedAdapter).toBe('mercusys-mw301r');
    expect(candidate.supportsManagement).toBe(true);

    const conn = await standaloneConnectToRouter(
      {
        ipAddress: '192.168.0.1',
        ssid: 'HomeWifi',
        subnetCidr: '192.168.0.0/24',
        password: 'RouterSecretPassword1',
        saveCredentials: true,
      },
      hooks
    );

    expect(conn.connected).toBe(true);
    expect(conn.authenticated).toBe(true);
    expect(conn.discoveredDevicesCount).toBe(1);
    expect(JSON.stringify(conn)).not.toContain('RouterSecretPassword1');

    // Verify Axios adapter routes /devices directly to standalone store
    const devRes = await api.get<ApiResponse<NetworkDevice[]>>('/devices');
    expect(devRes.data.data).toHaveLength(1);
    expect(devRes.data.data[0].macAddress).toBe('AA:BB:CC:DD:EE:11');

    const deviceId = devRes.data.data[0].id;
    const blockRes = await standaloneBlockOrUnblockDevice('block', deviceId, hooks);
    expect(blockRes.success).toBe(true);
    expect(blockRes.routerVerified).toBe(true);

    const afterBlock = await api.get<ApiResponse<NetworkDevice>>(`/devices/${deviceId}`);
    expect(afterBlock.data.data.isBlocked).toBe(true);

    const unblockRes = await standaloneBlockOrUnblockDevice('unblock', deviceId, hooks);
    expect(unblockRes.success).toBe(true);
    expect(unblockRes.routerVerified).toBe(true);

    const forgotten = await standaloneForgetRouterCredentials();
    expect(forgotten.hasCredentials).toBe(false);
    expect(forgotten.capabilities.deviceBlocking).toBe(false);
  });

  it('deduplicates devices, tracks connectivity outages/bandwidth, and roundtrips backups', async () => {
    const discoveredEvents: unknown[] = [];
    const listener = (payload: unknown) => discoveredEvents.push(payload);
    standaloneEventBus.on(SOCKET_EVENTS.DEVICE_DISCOVERED, listener);

    const now = new Date().toISOString();
    await standaloneProcessDiscoveryBatch([
      {
        macAddress: null,
        ipAddress: '192.168.0.42',
        hostname: 'phone-temp',
        status: 'online',
        discoveryMethod: 'tcp',
        seenAt: now,
      },
    ]);

    // Upgrade same IP when MAC becomes known via router DHCP
    await standaloneProcessDiscoveryBatch([
      {
        macAddress: '28:6A:B8:11:22:33',
        ipAddress: '192.168.0.42',
        hostname: 'Galaxy-S24',
        status: 'online',
        discoveryMethod: 'router_dhcp',
        seenAt: now,
      },
    ]);

    const devicesRes = await api.get<ApiResponse<NetworkDevice[]>>('/devices');
    expect(devicesRes.data.data).toHaveLength(1);
    expect(devicesRes.data.data[0].macAddress).toBe('28:6A:B8:11:22:33');
    expect(devicesRes.data.data[0].manufacturer).toBe('Samsung');
    expect(discoveredEvents).toHaveLength(1);

    await standaloneProcessMetricsBatch([
      {
        target: '192.168.0.1',
        targetType: 'gateway',
        latencyMs: 2.5,
        packetLossPercent: 0,
        isReachable: true,
        measurementSource: 'mobile_tcp:gateway',
        measuredAt: now,
      },
      {
        target: '1.1.1.1',
        targetType: 'external_dns',
        latencyMs: 14.2,
        packetLossPercent: 0,
        isReachable: true,
        measurementSource: 'mobile_tcp:external',
        measuredAt: now,
      },
      {
        target: 'wlan0',
        targetType: 'host_interface',
        latencyMs: null,
        packetLossPercent: 0,
        isReachable: true,
        rxBytes: 100_000,
        txBytes: 50_000,
        rxRateBps: 80_000,
        txRateBps: 40_000,
        measurementSource: 'android_traffic_stats:wlan0',
        measuredAt: now,
      },
      {
        target: 'wlan0',
        targetType: 'host_interface',
        latencyMs: null,
        packetLossPercent: 0,
        isReachable: true,
        rxBytes: 250_000,
        txBytes: 90_000,
        rxRateBps: 120_000,
        txRateBps: 60_000,
        measurementSource: 'android_traffic_stats:wlan0',
        measuredAt: new Date(Date.now() + 2000).toISOString(),
      },
    ]);

    const overviewRes = await api.get<ApiResponse<NetworkOverview>>('/network/overview');
    expect(overviewRes.data.data.internetConnected).toBe(true);
    expect(overviewRes.data.data.onlineDevices).toBe(1);

    const history = await standaloneGetMonitoringHistory(60);
    expect(history.gateway.avgLatencyMs).toBe(2.5);
    expect(history.external.uptimePercent).toBe(100);

    const bw = await standaloneGetBandwidthAnalytics(60);
    expect(bw.coverage).toBe('host_interface');
    expect(bw.windowRxBytes).toBe(150_000);
    expect(bw.windowTxBytes).toBe(40_000);

    const backupJson = await exportStandaloneBackupJson();
    await resetStandaloneStateForTests();
    expect((await standaloneGetOverview()).totalDevices).toBe(0);

    const restored = await importStandaloneBackupJson(backupJson);
    expect(restored.devicesImported).toBe(1);
    expect((await standaloneGetOverview()).totalDevices).toBe(1);

    standaloneEventBus.off(SOCKET_EVENTS.DEVICE_DISCOVERED, listener);
  });
});
