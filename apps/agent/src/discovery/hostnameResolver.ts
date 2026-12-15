import dns from 'node:dns/promises';

export async function resolveHostname(ip: string, timeoutMs = 800): Promise<string | null> {
  try {
    const result = await Promise.race([
      dns.reverse(ip),
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), timeoutMs)),
    ]);
    return result.length > 0 ? result[0] : null;
  } catch {
    return null;
  }
}
