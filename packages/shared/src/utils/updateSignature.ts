import { UPDATE_SIGNATURE_DOMAIN } from '../constants/update.constants.js';
import type { AndroidAppRelease } from '../types/update.types.js';

export type ReleaseSignaturePayloadFields = Pick<
  AndroidAppRelease,
  | 'applicationId'
  | 'platform'
  | 'versionCode'
  | 'minSupportedVersionCode'
  | 'versionName'
  | 'mandatory'
  | 'apkUrl'
  | 'apkSha256'
>;

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64ToBytes(value: string): Uint8Array {
  const clean = value.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean.endsWith('==')
    ? clean.slice(0, -2)
    : clean.endsWith('=')
      ? clean.slice(0, -1)
      : clean;
  const bytes = new Uint8Array(Math.ceil((padded.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let offset = 0;
  for (const char of padded) {
    const index = BASE64_ALPHABET.indexOf(char);
    if (index < 0) throw new TypeError('Invalid base64 input');
    buffer = (buffer << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[offset++] = (buffer >> bits) & 0xff;
    }
  }
  return bytes.subarray(0, offset);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    output += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    output += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    output += i + 1 < bytes.length ? BASE64_ALPHABET[(triple >> 6) & 0x3f] : '=';
    output += i + 2 < bytes.length ? BASE64_ALPHABET[triple & 0x3f] : '=';
  }
  return output;
}

export function buildReleaseSignaturePayload(release: ReleaseSignaturePayloadFields): string {
  return [
    UPDATE_SIGNATURE_DOMAIN,
    release.applicationId,
    release.platform,
    String(release.versionCode),
    String(release.minSupportedVersionCode),
    release.versionName,
    String(release.mandatory),
    release.apkUrl,
    release.apkSha256.toLowerCase(),
    '',
  ].join('\n');
}

export function utf8Bytes(value: string): Uint8Array {
  const encoded = encodeURIComponent(value).replace(
    /%([0-9A-F]{2})/gi,
    (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))
  );
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function buildReleaseSignatureBytes(release: ReleaseSignaturePayloadFields): Uint8Array {
  return utf8Bytes(buildReleaseSignaturePayload(release));
}

export interface SubtleCryptoLike {
  importKey(
    format: string,
    keyData: ArrayBuffer | Uint8Array,
    algorithm: unknown,
    extractable: boolean,
    keyUsages: string[]
  ): Promise<unknown>;
  verify(
    algorithm: string | { name: string; hash?: string },
    key: unknown,
    signature: ArrayBuffer | Uint8Array,
    data: ArrayBuffer | Uint8Array
  ): Promise<boolean>;
}

export async function verifyReleaseSignature(
  release: ReleaseSignaturePayloadFields & { signature: string },
  publicKeySpkiBase64: string,
  subtle: SubtleCryptoLike | undefined = (globalThis as { crypto?: { subtle?: SubtleCryptoLike } })
    .crypto?.subtle
): Promise<boolean> {
  if (!publicKeySpkiBase64.trim()) {
    throw new Error('No trusted Android update public key is configured.');
  }
  if (!subtle) {
    throw new Error('WebCrypto is unavailable; release signature cannot be verified.');
  }
  try {
    const key = await subtle.importKey(
      'spki',
      base64ToBytes(publicKeySpkiBase64),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    return await subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      key,
      base64ToBytes(release.signature),
      buildReleaseSignatureBytes(release)
    );
  } catch {
    return false;
  }
}
