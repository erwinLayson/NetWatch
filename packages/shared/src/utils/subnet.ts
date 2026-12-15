export function ipToUint32(ip: string): number | null {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export function uint32ToIp(val: number): string {
  return [
    (val >>> 24) & 0xff,
    (val >>> 16) & 0xff,
    (val >>> 8) & 0xff,
    val & 0xff,
  ].join('.');
}

/**
 * Enumerates usable host IPv4 addresses for a CIDR block (e.g. 192.168.0.0/24).
 * Caps host count at maxHosts to prevent aggressive scans on large subnets (/16, /8).
 */
export function enumerateSubnetHosts(cidr: string, maxHosts = 512): string[] {
  const [networkStr, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const baseIp = ipToUint32(networkStr);

  if (baseIp === null || Number.isNaN(prefix) || prefix < 8 || prefix > 30) {
    return [];
  }

  const hostBits = 32 - prefix;
  const totalAddresses = Math.pow(2, hostBits);
  const mask = (~((1 << hostBits) - 1)) >>> 0;
  const networkAddr = (baseIp & mask) >>> 0;

  const usableCount = Math.max(0, totalAddresses - 2);
  const limit = Math.min(usableCount, maxHosts);

  const hosts: string[] = [];
  for (let offset = 1; offset <= limit; offset++) {
    hosts.push(uint32ToIp((networkAddr + offset) >>> 0));
  }
  return hosts;
}

export function isIpInSubnet(ip: string, cidr: string): boolean {
  const [networkStr, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const ipVal = ipToUint32(ip);
  const netVal = ipToUint32(networkStr);

  if (ipVal === null || netVal === null || Number.isNaN(prefix) || prefix < 0 || prefix > 32) {
    return false;
  }
  if (prefix === 0) return true;
  const mask = (~((1 << (32 - prefix)) - 1)) >>> 0;
  return (ipVal & mask) === (netVal & mask);
}
