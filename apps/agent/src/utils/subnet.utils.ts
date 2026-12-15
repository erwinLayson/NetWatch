export function netmaskToPrefixLength(netmask: string): number {
  const parts = netmask.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return 24;
  }
  return parts.reduce((bits, octet) => {
    let count = 0;
    let val = octet;
    while (val > 0) {
      count += val & 1;
      val >>= 1;
    }
    return bits + count;
  }, 0);
}

export function ipAndMaskToCidr(ip4: string, netmask: string): string | null {
  const ipParts = ip4.split('.').map(Number);
  const maskParts = netmask.split('.').map(Number);
  if (ipParts.length !== 4 || maskParts.length !== 4) return null;
  if (ipParts.some(Number.isNaN) || maskParts.some(Number.isNaN)) return null;

  const networkParts = ipParts.map((octet, idx) => octet & maskParts[idx]);
  const prefix = netmaskToPrefixLength(netmask);
  return `${networkParts.join('.')}/${prefix}`;
}
