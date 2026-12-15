import { describe, expect, it } from 'vitest';
import type { NetworkDevice } from '@netwatch/shared';
import { isTauriDesktop } from '../src/lib/desktop';
import { serializeDevicesToCsv } from '../src/lib/exportDevices';
import { readOfflineCache, writeOfflineCache } from '../src/lib/offlineCache';

describe('Desktop Bridge & Offline Cache Utilities', () => {
  it('detects standard web environment when Tauri internals are absent', () => {
    expect(isTauriDesktop()).toBe(false);
  });

  it('serializes discovered devices into valid CSV with escaping', () => {
    const devices: NetworkDevice[] = [
      {
        id: 1,
        macAddress: '00:EB:D8:BA:3F:96',
        tempIdentifier: null,
        currentIp: '192.168.0.1',
        hostname: 'router.local',
        customName: 'Primary, "Main" Router',
        manufacturer: 'MERCUSYS',
        deviceType: 'router',
        status: 'online',
        isTrusted: true,
        isBlocked: false,
        discoveryMethod: 'icmp',
        notes: null,
        firstSeenAt: '2026-12-15T00:00:00.000Z',
        lastSeenAt: '2026-12-15T02:00:00.000Z',
        createdAt: '2026-12-15T00:00:00.000Z',
        updatedAt: '2026-12-15T02:00:00.000Z',
      },
    ];

    const csv = serializeDevicesToCsv(devices);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('MAC Address');
    expect(lines[1]).toContain('"Primary, ""Main"" Router"');
    expect(lines[1]).toContain('00:EB:D8:BA:3F:96');
  });

  it('writes and reads offline cache snapshots', () => {
    writeOfflineCache('test_snapshot', { ok: true, count: 3 });
    const cached = readOfflineCache<{ ok: boolean; count: number }>('test_snapshot');
    expect(cached?.data).toEqual({ ok: true, count: 3 });
    expect(cached?.savedAt).toBeTypeOf('string');
  });
});
