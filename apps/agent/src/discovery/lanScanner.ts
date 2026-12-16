import type { z } from 'zod';
import {
  classifyNetworkDevice,
  discoveredDeviceInputSchema,
  normalizeMacAddress,
} from '@netwatch/shared';
import type { DetectedInterface } from '../types/index.js';
import { enumerateSubnetHosts, isIpInSubnet } from '../utils/subnetHosts.utils.js';
import { inspectArpTable } from './arpScanner.js';
import { resolveHostname } from './hostnameResolver.js';
import { pingHost, probeOpenPorts } from './pingProbe.js';
import { discoverSsdpLanMetadata } from './ssdpScanner.js';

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

  // 1. Run ICMP ping sweep and passive LAN SSDP discovery in parallel
  const [pingResults, ssdpMap] = await Promise.all([
    runWithConcurrency(hosts, concurrency, async (ip) => {
      const res = await pingHost(ip, pingTimeoutMs);
      return { ip, ...res };
    }),
    discoverSsdpLanMetadata(600),
  ]);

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

  // 3. Combine candidate IPs (ping-reachable + ARP neighbors + SSDP responders in subnet)
  const candidateIps = new Set<string>([...reachableIps, ...arpByIp.keys()]);
  for (const ssdpIp of ssdpMap.keys()) {
    if (isIpInSubnet(ssdpIp, cidr)) {
      candidateIps.add(ssdpIp);
    }
  }

  const seenAt = new Date().toISOString();
  const discovered = await runWithConcurrency(Array.from(candidateIps), 12, async (ip) => {
    const macAddress = arpByIp.get(ip) ?? null;
    let isOnline = reachableIps.has(ip);
    let discoveryMethod: DiscoveredDevicePayload['discoveryMethod'] = isOnline ? 'icmp' : 'arp';

    const openPorts = await probeOpenPorts(ip, undefined, 250);
    if (!isOnline && openPorts.length > 0) {
      isOnline = true;
      discoveryMethod = 'tcp';
    }

    const ssdp = ssdpMap.get(ip);
    const resolvedHostname = await resolveHostname(ip, 700);
    const hostname = resolvedHostname ?? ssdp?.friendlyName ?? null;
    const isGateway = iface.defaultGateway === ip;

    const classification = classifyNetworkDevice({
      ipAddress: ip,
      macAddress,
      hostname,
      openPorts,
      ssdpManufacturer: ssdp?.manufacturer,
      ssdpModelName: ssdp?.modelName,
      ssdpModelNumber: ssdp?.modelNumber,
      ssdpDeviceType: ssdp?.deviceType,
      isGateway,
    });

    return {
      macAddress,
      tempIdentifier: macAddress ? null : `ip:${ip}`,
      ipAddress: ip,
      hostname,
      manufacturer: classification.manufacturer,
      model: classification.model,
      deviceType: classification.deviceType,
      status: isOnline ? ('online' as const) : ('unreachable' as const),
      discoveryMethod,
      seenAt,
    };
  });

  return discovered;
}
