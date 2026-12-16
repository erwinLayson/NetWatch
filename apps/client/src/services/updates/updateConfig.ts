import {
  ANDROID_UPDATE_PUBLIC_KEY_SPKI_BASE64,
  isUpdateSigningKeyConfigured,
} from '@netwatch/shared';
import { getConnectionModeConfig, normalizeServerBaseUrl } from '../../lib/connectionMode';

function normalizeApiBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (/\/api\/v1$/i.test(trimmed)) return trimmed;
  return `${trimmed}/api/v1`;
}

export function getUpdateApiBaseUrl(): string {
  const explicit = import.meta.env.VITE_UPDATE_API_BASE_URL;
  if (explicit) return normalizeApiBase(normalizeServerBaseUrl(String(explicit)));
  return normalizeApiBase(normalizeServerBaseUrl(getConnectionModeConfig().remoteServerUrl));
}

export function isInsecureUpdatesAllowed(): boolean {
  return (
    import.meta.env.VITE_ALLOW_INSECURE_UPDATES === 'true' ||
    (import.meta.env.DEV === true && import.meta.env.VITE_ALLOW_INSECURE_UPDATES !== 'false')
  );
}

export function assertSecureUpdateUrl(url: string, allowInsecure = isInsecureUpdatesAllowed()): void {
  if (/^https:\/\//i.test(url)) return;
  if (allowInsecure && /^http:\/\//i.test(url)) return;
  throw new Error('Update URLs must use HTTPS. Configure an HTTPS update server.');
}

export function getUpdatePublicKey(): string {
  return ANDROID_UPDATE_PUBLIC_KEY_SPKI_BASE64;
}

export function hasTrustedUpdateKey(): boolean {
  return isUpdateSigningKeyConfigured();
}
