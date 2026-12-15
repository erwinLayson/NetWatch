import { normalizeMacAddress, type DeviceType } from '@netwatch/shared';
import { MW301R_DATA_BLOCK, type Mw301rAuthChallenge, type Mw301rDeviceInfo } from './mw301r.types.js';

export interface MerParsedBlock {
  blockId: number;
  scalars: Record<string, string>;
  rows: Array<Record<string, string>>;
}

/**
 * Mirrors MERProxy DataBlock definitions verified from the MW301R firmware so scalar
 * numeric fields (e.g. `ctrlEnable 1`, `isWhiteList 0`, `softVer 1.11.0...`) are never
 * mistaken for indexed array entries (`<field> <index> <value>`).
 */
const ARRAY_FIELDS_BY_BLOCK: Record<number, ReadonlySet<string>> = {
  [MW301R_DATA_BLOCK.DHCPS_LEASE]: new Set([
    'hostName',
    'mac',
    'reserved',
    'state',
    'ip',
    'expires',
  ]),
  [MW301R_DATA_BLOCK.STATION_CONTROL_TABLE]: new Set([
    'ip',
    'mac',
    'reserved',
    'bindEntry',
    'staMgtEntry',
    'name',
    'reserved_name',
    'blocked',
    'upLimit',
    'downLimit',
    'qosEntry',
    'priTime',
    'dhcpsEntry',
    'dhcpsEnable',
  ]),
  [MW301R_DATA_BLOCK.STATION_TABLE]: new Set([
    'ip',
    'mac',
    'reserved',
    'bindEntry',
    'staMgtEntry',
    'type',
    'online',
    'blocked',
    'up',
    'down',
    'upLimit',
    'downLimit',
    'name',
    'reserved_name',
    'qosPrior',
    'priTime',
    'leaseTime',
    'totalVal',
    'totalUnit',
    'dhcpsEntry',
    'DevType',
  ]),
  [MW301R_DATA_BLOCK.ACCESS_CONTROL_WHITE_LIST]: new Set([
    'devName',
    'reserved',
    'mac',
    'devType',
  ]),
  [MW301R_DATA_BLOCK.ACCESS_CONTROL_BLACK_LIST]: new Set([
    'devName',
    'reserved',
    'mac',
    'devType',
  ]),
};

export function splitMerErrorAndData(rawBody: string): {
  errorCode: number | null;
  data: string;
} {
  const firstBreak = rawBody.search(/\r|\n/);
  if (firstBreak === -1) {
    return { errorCode: null, data: rawBody };
  }

  const header = rawBody.slice(0, firstBreak).trim();
  if (!/^\d+$/.test(header)) {
    return { errorCode: null, data: rawBody };
  }

  const rest = rawBody.slice(firstBreak).replace(/^\r?\n/, '');
  return {
    errorCode: parseInt(header, 10),
    data: rest,
  };
}

export function parseAuthChallenge(data: string): Mw301rAuthChallenge | null {
  const trimmed = data.replace(/\r\n$/, '');
  const lines = trimmed.split(/\r?\n/);
  if (lines.length < 4) return null;

  const clientState = parseInt(lines[0], 10);
  const failedAttempts = parseInt(lines[1], 10);
  const key1 = lines[2];
  const key2 = lines[3];

  if (Number.isNaN(clientState) || !key1 || !key2) {
    return null;
  }

  return {
    clientState,
    failedAttempts: Number.isNaN(failedAttempts) ? 0 : failedAttempts,
    key1,
    key2,
  };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Parses MERProxy line-based block payloads (`id <block>|1,0,0`, `<key> <val>`, `<key> <idx> <val>`).
 */
export function parseMerBlocks(data: string): Map<number, MerParsedBlock> {
  const blocks = new Map<number, MerParsedBlock>();
  let current: MerParsedBlock | null = null;

  for (const rawLine of data.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('id ')) {
      const idToken = line.slice(3).trim();
      const blockId = parseInt(idToken.split('|')[0], 10);
      if (!Number.isNaN(blockId)) {
        current = { blockId, scalars: {}, rows: [] };
        blocks.set(blockId, current);
      }
      continue;
    }

    if (!current) continue;

    const spaceIdx = line.search(/[ \t]+/);
    if (spaceIdx === -1) continue;

    const field = line.slice(0, spaceIdx);
    const rest = line.slice(spaceIdx).replace(/^[ \t]+/, '');
    const arrayFields = ARRAY_FIELDS_BY_BLOCK[current.blockId];

    if (arrayFields?.has(field)) {
      const arrayMatch = rest.match(/^(\d+)(?:[ \t]+(.*))?$/);
      if (arrayMatch) {
        const index = parseInt(arrayMatch[1], 10);
        const val = safeDecode((arrayMatch[2] ?? '').trim());
        while (current.rows.length <= index) {
          current.rows.push({});
        }
        current.rows[index][field] = val;
        continue;
      }
    }

    current.scalars[field] = safeDecode(rest.trim());
  }

  return blocks;
}

export function parseDeviceInfoBlock(block: MerParsedBlock | undefined): Mw301rDeviceInfo | null {
  if (!block) return null;
  const s = block.scalars;
  return {
    fullName: s.fullName || null,
    manufacturer: s.facturer || s.brand || null,
    modelName: s.modelName || null,
    modelVersion: s.modelVer || null,
    hardwareVersion: s.hardVer || null,
    firmwareVersion: s.softVer || null,
  };
}

export function formatMacForMw301r(macAddress: string): string | null {
  const normalized = normalizeMacAddress(macAddress);
  if (!normalized) return null;
  return normalized.replace(/:/g, '-');
}

export function mapMw301rDeviceType(devType: string | null | undefined): DeviceType {
  if (!devType) return 'unknown';
  const val = devType.toLowerCase();
  if (val === '0' || val === 'pc') return 'desktop';
  if (val === '1' || val === 'phone') return 'mobile';
  if (val === '2' || val === 'laptop') return 'laptop';
  if (val === '3' || val === 'tablet' || val === 'pad') return 'tablet';
  if (val === '4' || val === 'entertainment') return 'tv';
  if (val === '5' || val === 'printer') return 'printer';
  if (val === '6' || val === 'iot_device') return 'iot';
  return 'unknown';
}
