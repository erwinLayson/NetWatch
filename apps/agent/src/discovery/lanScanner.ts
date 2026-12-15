import type { z } from 'zod';
import { discoveredDeviceInputSchema, normalizeMacAddress } from '@netwatch/shared';
import type { DetectedInterface } from '../types/index.js';
import { enumerateSubnetHosts, isIpInSubnet } from '../utils/subnetHosts.utils.js';
import { inspectArpTable } from './arpScanner.js';
import { resolveHostname } from './hostnameResolver.js';
import { lookupManufacturer } from './ouiLookup.js';
import { pingHost, tcpProbeAnyPort } from './pingProbe.js';

export type DiscoveredDevicePayload = z.infer<typeof discoveredDeviceInputSchema>;

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function next() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

export async function scanLocalNetwork(
  iface: DetectedInterface,
  options: { concurrency?: number; pingTimeoutMs?: number } = {}
): Promise<DiscoveredDevicePayload[]> {
  const concurrency = options.concurrency ?? 20;
  const pingTimeoutMs = options.pingTimeoutMs ?? 700;
  const cidr = iface.subnetCidr;
  if (!cidr) return [];

  const hosts = enumerateSubnetHosts(cidr, 254);

  // 1. Controlled ICMP ping sweep to refresh ARP neighbor table and measure reachability
  const pingResults = await runWithConcurrency(hosts, concurrency, async (ip) => {
    const res = await pingHost(ip, pingTimeoutMs);
    return { ip, ...res };
  });

  const reachableIps = new Set(pingResults.filter((r) => r.reachable).map((r) => r.ip));

  // 2. Inspect ARP table scoped to the active physical interface
  const arpEntries = await inspectArpTable(iface.ip4);
  const arpByIp = new Map<string, string>();
  for (const entry of arpEntries) {
    if (isIpInSubnet(entry.ipAddress, cidr)) {
      arpByIp.set(entry.ipAddress, entry.macAddress);
    }
  }

  // Ensure local host itself is represented accurately
  const localMac = normalizeMacAddress(iface.mac);
  if (localMac) {
    arpByIp.set(iface.ip4, localMac);
    reachableIps.add(iface.ip4);
  }

  // 3. Combine candidate IPs (ping-reachable + ARP neighbors)
  const candidateIps = new Set<string>([...reachableIps, ...arpByIp.keys()]);

  const seenAt = new Date().toISOString();
  const discovered = await runWithConcurrency(Array.from(candidateIps), 12, async (ip) => {
    const macAddress = arpByIp.get(ip) ?? null;
    let isOnline = reachableIps.has(ip);
    let discoveryMethod: DiscoveredDevicePayload['discoveryMethod'] = isOnline ? 'icmp' : 'arp';

    // If in ARP table but didn't answer ICMP, try lightweight TCP probe
    if (!isOnline && macAddress) {
      const tcpUp = await tcpProbeAnyPort(ip, [80, 443, 445, 22], 400);
      if (tcpUp) {
        isOnline = true;
        discoveryMethod = 'tcp';
      }
    }

    const hostname = await resolveHostname(ip, 700);
    const manufacturer = lookupManufacturer(macAddress);
    const isGateway = iface.defaultGateway === ip;

    return {
      macAddress,
      tempIdentifier: macAddress ? null : `ip:${ip}`,
      ipAddress: ip,
      hostname,
      manufacturer,
      deviceType: isGateway ? ('router' as const) : ('unknown' as const),
      status: isOnline ? ('online' as const) : ('unreachable' as const),
      discoveryMethod,
      seenAt,
    };
  });

  return discovered;
}
