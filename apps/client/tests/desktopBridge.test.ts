import { describe, expect, it } from 'vitest';
import type { NetworkDevice } from '@netwatch/shared';
import { isTauriDesktop } from '../src/lib/desktop';
import { serializeDevicesToCsv } from '../src/lib/exportDevices';
import { purgeLegacyScanPersistence } from '../src/lib/sessionCleanup';

describe('Desktop Bridge & Session Cleanup Utilities', () => {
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
        model: 'MW301R',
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
    expect(lines[0]).toContain('Model');
    expect(lines[1]).toContain('"Primary, ""Main"" Router"');
    expect(lines[1]).toContain('00:EB:D8:BA:3F:96');
    expect(lines[1]).toContain('MW301R');
  });

  it('purges legacy scan cache keys without touching persistent theme or mode preferences', async () => {
    localStorage.setItem('netwatch_theme', 'dark');
    localStorage.setItem('netwatch_offline_cache_v1_overview', '{"cached":true}');
    localStorage.setItem('netwatch_active_connection_v1', '{"routerIp":"192.168.0.1"}');
    localStorage.setItem('netwatch_standalone_snapshot_v1', '{"devices":[]}');

    await purgeLegacyScanPersistence();

    expect(localStorage.getItem('netwatch_offline_cache_v1_overview')).toBeNull();
    expect(localStorage.getItem('netwatch_active_connection_v1')).toBeNull();
    expect(localStorage.getItem('netwatch_standalone_snapshot_v1')).toBeNull();
    expect(localStorage.getItem('netwatch_theme')).toBe('dark');
  });
});
