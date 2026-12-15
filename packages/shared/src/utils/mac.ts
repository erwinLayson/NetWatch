/**
 * Normalizes a MAC address to uppercase colon-separated format (e.g. 00:EB:D8:BA:3F:96).
 * Returns null if the input is not a valid 48-bit MAC address.
 */
export function normalizeMacAddress(input: string | null | undefined): string | null {
  if (!input) return null;
  const cleaned = input.trim().replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  if (cleaned.length !== 12) return null;
  // Reject broadcast / all-zero MACs as device identifiers
  if (cleaned === 'FFFFFFFFFFFF' || cleaned === '000000000000') return null;
  return cleaned.match(/.{1,2}/g)!.join(':');
}
