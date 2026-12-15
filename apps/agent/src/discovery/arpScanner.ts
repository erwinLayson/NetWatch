import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { normalizeMacAddress } from '@netwatch/shared';

const execFileAsync = promisify(execFile);

export interface ArpEntry {
  ipAddress: string;
  macAddress: string;
  type: 'dynamic' | 'static';
}

function isMulticastOrBroadcastIp(ip: string): boolean {
  const firstOctet = Number(ip.split('.')[0]);
  if (firstOctet >= 224) return true;
  if (ip.endsWith('.255') || ip === '0.0.0.0') return true;
  return false;
}

/**
 * Parses Windows `arp -a` output. When targetInterfaceIp is provided, only entries
 * under that `Interface: <ip>` section are returned so virtual interfaces are excluded.
 */
export function parseArpOutput(stdout: string, targetInterfaceIp?: string | null): ArpEntry[] {
  const entries: ArpEntry[] = [];
  const lines = stdout.split(/\r?\n/);
  let currentInterfaceIp: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const ifaceMatch = line.match(/^Interface:\s+(\d+\.\d+\.\d+\.\d+)/i);
    if (ifaceMatch) {
      currentInterfaceIp = ifaceMatch[1];
      continue;
    }

    if (targetInterfaceIp && currentInterfaceIp && currentInterfaceIp !== targetInterfaceIp) {
      continue;
    }

    const rowMatch = line.match(
      /^(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})\s+(dynamic|static)/i
    );
    if (!rowMatch) continue;

    const ipAddress = rowMatch[1];
    if (isMulticastOrBroadcastIp(ipAddress)) continue;

    const normalizedMac = normalizeMacAddress(rowMatch[2]);
    if (!normalizedMac) continue;

    entries.push({
      ipAddress,
      macAddress: normalizedMac,
      type: rowMatch[3].toLowerCase() as 'dynamic' | 'static',
    });
  }

  return entries;
}

export async function inspectArpTable(targetInterfaceIp?: string | null): Promise<ArpEntry[]> {
  try {
    const { stdout } = await execFileAsync('arp', ['-a'], { timeout: 5000 });
    return parseArpOutput(stdout, targetInterfaceIp);
  } catch {
    return [];
  }
}
