import { normalizeMacAddress, type ManagementResult } from '@netwatch/shared';
import type { Mw301rClient } from './mw301r.client.js';
import { formatMacForMw301r, type MerParsedBlock } from './mw301r.parser.js';
import {
  MW301R_DATA_BLOCK,
  type Mw301rAccessControlState,
  type Mw301rAclEntry,
} from './mw301r.types.js';

function parseAclList(block: MerParsedBlock | undefined, listKey: 'blackList' | 'whiteList'): Mw301rAclEntry[] {
  if (!block) return [];
  const entries: Mw301rAclEntry[] = [];

  for (const row of block.rows) {
    const mac = normalizeMacAddress(row.mac);
    if (!mac) continue;
    entries.push({
      name: row.devName || row.name || mac,
      mac,
      devType: row.devType || null,
    });
  }

  // Fallback if router returned scalar single-entry listKey
  if (entries.length === 0 && block.scalars.mac) {
    const mac = normalizeMacAddress(block.scalars.mac);
    if (mac) {
      entries.push({
        name: block.scalars.devName || mac,
        mac,
        devType: block.scalars.devType || null,
      });
    }
  }

  void listKey;
  return entries;
}

export function parseAccessControlBlocks(
  blocks: Map<number, MerParsedBlock>
): Mw301rAccessControlState {
  const sw = blocks.get(MW301R_DATA_BLOCK.ACCESS_CONTROL_SWITCH);
  const enabled = sw?.scalars.ctrlEnable === '1';
  const mode = sw?.scalars.isWhiteList === '1' ? 'whitelist' : 'blacklist';

  return {
    enabled,
    mode,
    blackList: parseAclList(blocks.get(MW301R_DATA_BLOCK.ACCESS_CONTROL_BLACK_LIST), 'blackList'),
    whiteList: parseAclList(blocks.get(MW301R_DATA_BLOCK.ACCESS_CONTROL_WHITE_LIST), 'whiteList'),
  };
}

export async function readMw301rAccessControl(
  client: Mw301rClient,
  sessionId: string
): Promise<Mw301rAccessControlState> {
  const blocks = await client.readBlocks(sessionId, [
    MW301R_DATA_BLOCK.ACCESS_CONTROL_SWITCH,
    MW301R_DATA_BLOCK.ACCESS_CONTROL_BLACK_LIST,
    MW301R_DATA_BLOCK.ACCESS_CONTROL_WHITE_LIST,
  ]);
  return parseAccessControlBlocks(blocks);
}

function sanitizeRuleName(name: string | null | undefined, fallbackMac: string): string {
  const cleaned = (name || fallbackMac)
    .replace(/[\r\n]/g, ' ')
    .trim()
    .slice(0, 32);
  return cleaned || fallbackMac;
}

export async function blockMacOnMw301r(
  client: Mw301rClient,
  sessionId: string,
  macAddress: string,
  deviceName?: string | null
): Promise<ManagementResult> {
  const normalizedMac = normalizeMacAddress(macAddress);
  const mwMac = formatMacForMw301r(macAddress);
  if (!normalizedMac || !mwMac) {
    return {
      success: false,
      supported: true,
      routerVerified: false,
      message: 'Invalid MAC address provided for MW301R access control.',
    };
  }

  const before = await readMw301rAccessControl(client, sessionId);
  const label = sanitizeRuleName(deviceName, mwMac);

  if (before.mode === 'whitelist') {
    // In whitelist mode, blocking means ensuring the device is removed from the allowlist
    // rather than silently switching modes and disconnecting other devices.
    if (before.whiteList.some((e) => e.mac === normalizedMac)) {
      await client.instruct(sessionId, `advanced bm rule -del list:white mac:${mwMac}`);
    }

    const after = await readMw301rAccessControl(client, sessionId);
    const verified = after.enabled && !after.whiteList.some((e) => e.mac === normalizedMac);

    return {
      success: verified,
      supported: true,
      routerVerified: verified,
      message: verified
        ? `Removed ${normalizedMac} from MW301R Whitelist and verified access-control table.`
        : `MW301R Whitelist verification failed for ${normalizedMac} after block attempt.`,
      details: { mode: after.mode, enabled: after.enabled },
    };
  }

  // Blacklist mode (default safe mode for blocking individual devices)
  if (!before.enabled) {
    await client.instruct(sessionId, 'advanced bm -list black');
    await client.instruct(sessionId, 'advanced bm -enable');
  }

  if (!before.blackList.some((e) => e.mac === normalizedMac)) {
    await client.instruct(
      sessionId,
      `advanced bm -add list:black name:${encodeURIComponent(label)} mac:${mwMac}`
    );
  }

  const after = await readMw301rAccessControl(client, sessionId);
  const verified =
    after.enabled &&
    after.mode === 'blacklist' &&
    after.blackList.some((e) => e.mac === normalizedMac);

  return {
    success: verified,
    supported: true,
    routerVerified: verified,
    message: verified
      ? `Blocked ${normalizedMac} on MW301R Blacklist and verified resulting configuration.`
      : `MW301R did not confirm ${normalizedMac} in active Blacklist during post-write verification.`,
    details: { mode: after.mode, enabled: after.enabled, blacklistCount: after.blackList.length },
  };
}

export async function unblockMacOnMw301r(
  client: Mw301rClient,
  sessionId: string,
  macAddress: string,
  deviceName?: string | null
): Promise<ManagementResult> {
  const normalizedMac = normalizeMacAddress(macAddress);
  const mwMac = formatMacForMw301r(macAddress);
  if (!normalizedMac || !mwMac) {
    return {
      success: false,
      supported: true,
      routerVerified: false,
      message: 'Invalid MAC address provided for MW301R access control.',
    };
  }

  const before = await readMw301rAccessControl(client, sessionId);
  const label = sanitizeRuleName(deviceName, mwMac);

  if (before.mode === 'whitelist') {
    if (!before.whiteList.some((e) => e.mac === normalizedMac)) {
      await client.instruct(
        sessionId,
        `advanced bm -add list:white name:${encodeURIComponent(label)} mac:${mwMac}`
      );
    }

    const after = await readMw301rAccessControl(client, sessionId);
    const verified = after.whiteList.some((e) => e.mac === normalizedMac);

    return {
      success: verified,
      supported: true,
      routerVerified: verified,
      message: verified
        ? `Added ${normalizedMac} to MW301R Whitelist and verified resulting configuration.`
        : `MW301R did not confirm ${normalizedMac} in Whitelist after unblock attempt.`,
      details: { mode: after.mode, enabled: after.enabled },
    };
  }

  if (before.blackList.some((e) => e.mac === normalizedMac)) {
    await client.instruct(sessionId, `advanced bm rule -del list:black mac:${mwMac}`);
  }

  const after = await readMw301rAccessControl(client, sessionId);
  const verified = !after.blackList.some((e) => e.mac === normalizedMac);

  return {
    success: verified,
    supported: true,
    routerVerified: verified,
    message: verified
      ? `Removed ${normalizedMac} from MW301R Blacklist and verified resulting configuration.`
      : `MW301R still lists ${normalizedMac} in Blacklist after unblock attempt.`,
    details: { mode: after.mode, enabled: after.enabled, blacklistCount: after.blackList.length },
  };
}
