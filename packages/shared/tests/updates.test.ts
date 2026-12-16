import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ANDROID_APPLICATION_ID,
  buildReleaseSignaturePayload,
  compareVersionCode,
  evaluateUpdateAvailability,
  parseAndroidAppRelease,
  verifyReleaseSignature,
  type AndroidAppRelease,
} from '../src/index.js';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicKeyBase64 = publicKey
  .export({ type: 'spki', format: 'pem' })
  .toString()
  .replace(/-----[^-]+-----/g, '')
  .replace(/\s/g, '');

function signRelease(release: Omit<AndroidAppRelease, 'signature'>): AndroidAppRelease {
  const signature = crypto
    .sign('sha256', Buffer.from(buildReleaseSignaturePayload(release), 'utf8'), privateKey)
    .toString('base64');
  return { ...release, signature };
}

function makeRelease(overrides: Partial<AndroidAppRelease> = {}): AndroidAppRelease {
  return signRelease({
    versionName: '0.2.0',
    versionCode: 1100,
    minSupportedVersionCode: 1000,
    platform: 'android',
    applicationId: ANDROID_APPLICATION_ID,
    mandatory: false,
    releaseNotes: 'Network monitoring improvements.',
    apkUrl: 'https://updates.example.com/api/v1/app-updates/android/download/1100',
    apkSha256: 'a'.repeat(64),
    publishedAt: '2026-12-15T00:00:00.000Z',
    ...overrides,
  });
}

const installed = {
  versionCode: 1000,
  applicationId: ANDROID_APPLICATION_ID,
  platform: 'android' as const,
};

describe('Android update version comparison and availability', () => {
  it('compares versionCode values numerically', () => {
    expect(compareVersionCode(999, 1000)).toBe(-1);
    expect(compareVersionCode(1000, 1000)).toBe(0);
    expect(compareVersionCode(1100, 1000)).toBe(1);
    expect(() => compareVersionCode(Number.NaN, 1)).toThrow(TypeError);
  });

  it('reports up-to-date for equal or newer installed versions', () => {
    const result = evaluateUpdateAvailability({
      installed: { ...installed, versionCode: 1200 },
      release: makeRelease(),
    });
    expect(result.status).toBe('up_to_date');
    expect(result.mandatory).toBe(false);
  });

  it('reports optional and mandatory updates', () => {
    const optional = evaluateUpdateAvailability({ installed, release: makeRelease() });
    expect(optional.status).toBe('update_available');
    expect(optional.mandatory).toBe(false);

    const mandatory = evaluateUpdateAvailability({
      installed,
      release: makeRelease({ mandatory: true }),
    });
    expect(mandatory.status).toBe('update_available');
    expect(mandatory.mandatory).toBe(true);
  });

  it('reports unsupported installed versions and application mismatches', () => {
    const tooOld = evaluateUpdateAvailability({
      installed: { ...installed, versionCode: 900 },
      release: makeRelease({ minSupportedVersionCode: 1000 }),
    });
    expect(tooOld.status).toBe('unsupported_version');

    const wrongApp = evaluateUpdateAvailability({
      installed: { ...installed, applicationId: 'com.other.app' },
      release: makeRelease(),
    });
    expect(wrongApp.status).toBe('unsupported_version');

    const wrongPlatform = evaluateUpdateAvailability({
      installed: { ...installed, platform: 'ios' as never },
      release: makeRelease(),
    });
    expect(wrongPlatform.status).toBe('unsupported_version');
  });
});

describe('Android release metadata validation', () => {
  it('accepts signed HTTPS metadata and rejects insecure or malformed metadata', () => {
    expect(parseAndroidAppRelease(makeRelease()).success).toBe(true);
    expect(parseAndroidAppRelease(makeRelease({ apkUrl: 'http://updates.example.com/app.apk' })).success).toBe(false);
    expect(
      parseAndroidAppRelease(makeRelease({ apkUrl: 'http://10.0.0.5/app.apk' }), {
        allowInsecureUrls: true,
      }).success
    ).toBe(true);
    expect(parseAndroidAppRelease(makeRelease({ apkSha256: 'xyz' })).success).toBe(false);
    expect(
      parseAndroidAppRelease(makeRelease({ minSupportedVersionCode: 1200 })).success
    ).toBe(false);
    expect(parseAndroidAppRelease(makeRelease({ platform: 'ios' as never })).success).toBe(false);
    expect(parseAndroidAppRelease({ ...makeRelease(), unexpected: true }).success).toBe(false);
  });
});

describe('Android release signature verification', () => {
  it('accepts a correctly signed release', async () => {
    const release = makeRelease();
    await expect(verifyReleaseSignature(release, publicKeyBase64, globalThis.crypto.subtle)).resolves.toBe(true);
  });

  it('rejects tampered checksums, URLs, and unrelated keys', async () => {
    const release = makeRelease();
    await expect(
      verifyReleaseSignature({ ...release, apkSha256: 'b'.repeat(64) }, publicKeyBase64, globalThis.crypto.subtle)
    ).resolves.toBe(false);
    await expect(
      verifyReleaseSignature(
        { ...release, apkUrl: 'https://attacker.example.com/app.apk' },
        publicKeyBase64,
        globalThis.crypto.subtle
      )
    ).resolves.toBe(false);

    const otherKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
    const otherKeyBase64 = otherKey
      .export({ type: 'spki', format: 'pem' })
      .toString()
      .replace(/-----[^-]+-----/g, '')
      .replace(/\s/g, '');
    await expect(verifyReleaseSignature(release, otherKeyBase64, globalThis.crypto.subtle)).resolves.toBe(false);
  });

  it('fails closed when no trusted key is configured', async () => {
    await expect(verifyReleaseSignature(makeRelease(), '', globalThis.crypto.subtle)).rejects.toThrow(
      'No trusted Android update public key'
    );
  });
});
