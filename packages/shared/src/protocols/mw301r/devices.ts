import type { NetworkDevice } from '../../types/device.types.js';
import { normalizeMacAddress } from '../../utils/mac.js';
import type { Mw301rClient } from './client.js';
import { mapMw301rDeviceType, type MerParsedBlock } from './parser.js';
import {
  MW301R_DATA_BLOCK,
  type Mw301rConnectedStation,
  type Mw301rDhcpLease,
} from './types.js';

export function parseStationTableBlock(block: MerParsedBlock | undefined): Mw301rConnectedStation[] {
  if (!block) return [];
  const stations: Mw301rConnectedStation[] = [];

  for (const row of block.rows) {
    const mac = normalizeMacAddress(row.mac);
    if (!mac) continue;

    stations.push({
      ip: row.ip && row.ip !== '0.0.0.0' ? row.ip : null,
      mac,
      name: row.name || null,
      online: row.online === '1',
      blocked: row.blocked === '1',
      devType: row.DevType || null,
    });
  }

  return stations;
}

export function parseDhcpLeaseBlock(block: MerParsedBlock | undefined): Mw301rDhcpLease[] {
  if (!block) return [];
  const leases: Mw301rDhcpLease[] = [];

  for (const row of block.rows) {
    const mac = normalizeMacAddress(row.mac);
    if (!mac) continue;

    const ip = row.ip && row.ip !== '0.0.0.0' ? row.ip : null;
    if (!ip) continue;

    const expiresNum = row.expires ? Number(row.expires) : NaN;
    leases.push({
      ip,
      mac,
      hostName: row.hostName && row.hostName !== 'null' ? row.hostName : null,
      state: row.state ? Number(row.state) : 0,
      expiresSec: Number.isFinite(expiresNum) ? expiresNum : null,
    });
  }

  return leases;
}

export async function fetchMw301rConnectedDevices(
  client: Mw301rClient,
  sessionId: string
): Promise<NetworkDevice[]> {
  const blocks = await client.readBlocks(sessionId, [
    MW301R_DATA_BLOCK.STATION_TABLE,
    MW301R_DATA_BLOCK.DHCPS_LEASE,
    MW301R_DATA_BLOCK.STATION_CONTROL_TABLE,
  ]);

  const stations = parseStationTableBlock(blocks.get(MW301R_DATA_BLOCK.STATION_TABLE));
  const leases = parseDhcpLeaseBlock(blocks.get(MW301R_DATA_BLOCK.DHCPS_LEASE));

  const mergedByMac = new Map<string, NetworkDevice>();
  const now = new Date().toISOString();

  for (const st of stations) {
    mergedByMac.set(st.mac, {
      id: 0,
      macAddress: st.mac,
      tempIdentifier: null,
      currentIp: st.ip,
      hostname: st.name,
      customName: null,
      manufacturer: null,
      deviceType: mapMw301rDeviceType(st.devType),
      status: st.online ? 'online' : 'offline',
      isTrusted: false,
      isBlocked: st.blocked,
      discoveryMethod: 'router_dhcp',
      notes: null,
      firstSeenAt: now,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const lease of leases) {
    const existing = mergedByMac.get(lease.mac);
    if (existing) {
      if (!existing.currentIp && lease.ip) existing.currentIp = lease.ip;
      if (!existing.hostname && lease.hostName) existing.hostname = lease.hostName;
    } else if (lease.state === 5) {
      mergedByMac.set(lease.mac, {
        id: 0,
        macAddress: lease.mac,
        tempIdentifier: null,
        currentIp: lease.ip,
        hostname: lease.hostName,
        customName: null,
        manufacturer: null,
        deviceType: 'unknown',
        status: 'online',
        isTrusted: false,
        isBlocked: false,
        discoveryMethod: 'router_dhcp',
        notes: null,
        firstSeenAt: now,
        lastSeenAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  return Array.from(mergedByMac.values());
}
