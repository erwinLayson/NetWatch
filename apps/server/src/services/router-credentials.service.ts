import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import type { Mw301rCredentials } from '../adapters/mercusys-mw301r/mw301r.types.js';

const ephemeralCredentials = new Map<number, Mw301rCredentials>();

export function decryptStoredCredentials(encrypted: string | null): Mw301rCredentials | null {
  if (!encrypted) return null;
  try {
    const parsed = JSON.parse(decryptSecret(encrypted)) as Partial<Mw301rCredentials>;
    if (!parsed.password) return null;
    return { username: parsed.username ?? '', password: parsed.password };
  } catch {
    return null;
  }
}

export function resolveEffectiveCredentials(
  routerId: number,
  encrypted: string | null
): Mw301rCredentials | null {
  return ephemeralCredentials.get(routerId) ?? decryptStoredCredentials(encrypted);
}

export function hasEffectiveCredentials(routerId: number, encrypted: string | null): boolean {
  return resolveEffectiveCredentials(routerId, encrypted) !== null;
}

export function hasSavedCredentialsOnDisk(encrypted: string | null): boolean {
  return decryptStoredCredentials(encrypted) !== null;
}

export function setEphemeralCredentials(routerId: number, credentials: Mw301rCredentials | null) {
  if (!credentials) {
    ephemeralCredentials.delete(routerId);
    return;
  }
  ephemeralCredentials.set(routerId, {
    username: credentials.username ?? '',
    password: credentials.password,
  });
}

export function clearAllEphemeralCredentials(routerId?: number) {
  if (routerId !== undefined) {
    ephemeralCredentials.delete(routerId);
    return;
  }
  ephemeralCredentials.clear();
}

export function encryptRouterCredentials(credentials: Mw301rCredentials): string {
  return encryptSecret(
    JSON.stringify({
      username: credentials.username ?? '',
      password: credentials.password,
    })
  );
}
