import { AxiosError } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { ANDROID_APPLICATION_ID, type AndroidAppRelease } from '@netwatch/shared';
import {
  AndroidUpdateService,
  UpdateServiceError,
} from '../src/services/updates/updateService';
import type { UpdateNativeAdapter } from '../src/services/updates/updateNative';
import {
  getDefaultUpdatePreferences,
  shouldRunAutomaticCheck,
} from '../src/services/updates/updatePreferences';

const installed = {
  versionCode: 1000,
  versionName: '0.1.0',
  applicationId: ANDROID_APPLICATION_ID,
  platform: 'android' as const,
};

function makeRelease(overrides: Partial<AndroidAppRelease> = {}): AndroidAppRelease {
  return {
    versionName: '0.2.0',
    versionCode: 1100,
    minSupportedVersionCode: 1000,
    platform: 'android',
    applicationId: ANDROID_APPLICATION_ID,
    mandatory: false,
    releaseNotes: 'Bug fixes.',
    apkUrl: 'https://updates.example.com/api/v1/app-updates/android/download/1100',
    apkSha256: 'c'.repeat(64),
    signature: 'd'.repeat(344),
    publishedAt: '2026-12-15T00:00:00.000Z',
    ...overrides,
  };
}

function makeNative(overrides: Partial<UpdateNativeAdapter> = {}): UpdateNativeAdapter {
  return {
    getInstalledVersion: vi.fn(async () => installed),
    getAppVersionName: vi.fn(async () => '0.1.0'),
    download: vi.fn(async () => ({
      localPath: '/data/user/0/com.netwatch.mobile/files/updates/update.apk',
      versionCode: 1100,
      sha256: 'c'.repeat(64),
      byteLength: 1234,
      signatureVerified: true,
      checksumVerified: true,
      applicationId: ANDROID_APPLICATION_ID,
    })),
    cancelDownload: vi.fn(async () => true),
    install: vi.fn(async () => ({
      status: 'awaiting_installer' as const,
      installedVersionCode: 1000,
      targetVersionCode: 1100,
      message: null,
    })),
    getInstallStatus: vi.fn(async () => null),
    openUnknownSourcesSettings: vi.fn(async () => true),
    subscribeProgress: vi.fn(async () => () => undefined),
    ...overrides,
  };
}

function makeService(options: {
  release?: AndroidAppRelease;
  fetchError?: unknown;
  signatureValid?: boolean;
  native?: UpdateNativeAdapter;
}) {
  return new AndroidUpdateService({
    apiBaseUrl: 'https://updates.example.com/api/v1',
    hasTrustedKey: () => true,
    fetchRelease: options.fetchError
      ? () => Promise.reject(options.fetchError)
      : async () => options.release ?? makeRelease(),
    verifySignature: async () => options.signatureValid ?? true,
    native: options.native ?? makeNative(),
    now: () => '2026-12-15T00:00:00.000Z',
  });
}

describe('Android update checker', () => {
  it('detects up-to-date, optional, and mandatory releases', async () => {
    const upToDate = await makeService({
      release: makeRelease({ versionCode: 900, minSupportedVersionCode: 900 }),
    }).checkForUpdates(installed);
    expect(upToDate.availability.status).toBe('up_to_date');

    const optional = await makeService({}).checkForUpdates(installed);
    expect(optional.availability.status).toBe('update_available');
    expect(optional.availability.mandatory).toBe(false);

    const mandatory = await makeService({
      release: makeRelease({ mandatory: true }),
    }).checkForUpdates(installed);
    expect(mandatory.availability.mandatory).toBe(true);
    expect(mandatory.checkedAt).toBe('2026-12-15T00:00:00.000Z');
  });

  it('rejects invalid metadata and invalid signatures', async () => {
    const invalid = makeService({ release: makeRelease({ apkSha256: 'not-a-hash' }) });
    await expect(invalid.checkForUpdates(installed)).rejects.toMatchObject({
      code: 'INVALID_METADATA',
    });

    const badSignature = makeService({ signatureValid: false });
    await expect(badSignature.checkForUpdates(installed)).rejects.toMatchObject({
      code: 'INVALID_SIGNATURE',
    });
  });

  it('handles unreachable servers and API errors', async () => {
    const offline = makeService({ fetchError: new Error('Network Error') });
    await expect(offline.checkForUpdates(installed)).rejects.toMatchObject({
      code: 'SERVER_UNAVAILABLE',
    });

    const apiError = new AxiosError(
      'Request failed with status code 500',
      'ERR_BAD_RESPONSE',
      undefined,
      undefined,
      {
        status: 500,
        data: { error: { message: 'Update API failed' } },
        statusText: 'Server Error',
        headers: {},
        config: { headers: { toJSON: () => ({}) } },
      } as never
    );
    const failing = makeService({ fetchError: apiError });
    await expect(failing.checkForUpdates(installed)).rejects.toMatchObject({
      code: 'API_ERROR',
      message: 'Update API failed',
    });
  });

  it('rejects downloads for unsupported installed versions', async () => {
    const native = makeNative();
    const service = makeService({ native });
    const release = makeRelease({ minSupportedVersionCode: 1050 });
    await expect(service.downloadUpdate(release, installed)).rejects.toMatchObject({
      code: 'UNSUPPORTED_INSTALLED_VERSION',
    });
    expect(native.download).not.toHaveBeenCalled();
  });

  it('reports invalid checksums and native download failures', async () => {
    const badChecksum = makeNative({
      download: vi.fn(async () => ({
        localPath: '/tmp/update.apk',
        versionCode: 1100,
        sha256: 'c'.repeat(64),
        byteLength: 1,
        signatureVerified: true,
        checksumVerified: false,
        applicationId: ANDROID_APPLICATION_ID,
      })),
    });
    await expect(
      makeService({ native: badChecksum }).downloadUpdate(makeRelease(), installed)
    ).rejects.toMatchObject({ code: 'INVALID_CHECKSUM' });

    const failedNative = makeNative({
      download: vi.fn(() => Promise.reject(new Error('HTTP 503'))),
    });
    await expect(
      makeService({ native: failedNative }).downloadUpdate(makeRelease(), installed)
    ).rejects.toMatchObject({ code: 'DOWNLOAD_FAILED', message: 'HTTP 503' });
  });

  it('prevents duplicate simultaneous downloads', async () => {
    const download = vi.fn(
      () =>
        new Promise<Awaited<ReturnType<UpdateNativeAdapter['download']>>>((resolve) => {
          setTimeout(
            () =>
              resolve({
                localPath: '/tmp/update.apk',
                versionCode: 1100,
                sha256: 'c'.repeat(64),
                byteLength: 1,
                signatureVerified: true,
                checksumVerified: true,
                applicationId: ANDROID_APPLICATION_ID,
              }),
            20
          );
        })
    );
    const native = makeNative({ download });
    const service = makeService({ native });
    const release = makeRelease();
    const [first, second] = await Promise.all([
      service.downloadUpdate(release, installed),
      service.downloadUpdate(release, installed),
    ]);
    expect(first).toBe(second);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('passes verified download state to the installer', async () => {
    const install = vi.fn(async () => ({
      status: 'unknown_sources_required' as const,
      installedVersionCode: 1000,
      targetVersionCode: 1100,
      message: 'Allow unknown sources.',
    }));
    const service = makeService({ native: makeNative({ install }) });
    const download = await service.downloadUpdate(makeRelease(), installed);
    const state = await service.installDownloaded(download);
    expect(install).toHaveBeenCalledWith({ localPath: download.localPath, versionCode: 1100 });
    expect(state.status).toBe('unknown_sources_required');
  });

  it('does not schedule automatic checks continuously', () => {
    const prefs = getDefaultUpdatePreferences();
    expect(shouldRunAutomaticCheck(prefs)).toBe(false);
    expect(shouldRunAutomaticCheck({ ...prefs, autoCheck: true })).toBe(true);
    const checkedAt = new Date('2026-12-15T00:00:00.000Z').getTime();
    expect(shouldRunAutomaticCheck({ ...prefs, autoCheck: true, lastCheckedAt: '2026-12-15T00:00:00.000Z' }, checkedAt + 60 * 60 * 1000)).toBe(false);
    expect(shouldRunAutomaticCheck({ ...prefs, autoCheck: true, lastCheckedAt: '2026-12-15T00:00:00.000Z' }, checkedAt + 25 * 60 * 60 * 1000)).toBe(true);
    expect(shouldRunAutomaticCheck({ ...prefs, autoCheck: true, interval: 'never' })).toBe(false);
  });
});
