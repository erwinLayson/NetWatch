import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildReleaseSignaturePayload, type AndroidAppRelease } from '@netwatch/shared';
import { createAppUpdatesRouter } from '../src/routes/appUpdates.routes.js';
import { AppReleaseService } from '../src/services/appRelease.service.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
let releasesDir: string;

function makeRelease(versionCode: number): AndroidAppRelease {
  const unsigned = {
    versionName: '0.2.0',
    versionCode,
    minSupportedVersionCode: 1000,
    platform: 'android' as const,
    applicationId: 'com.netwatch.mobile',
    mandatory: false,
    releaseNotes: 'Stable update.',
    apkUrl: `https://updates.example.com/api/v1/app-updates/android/download/${versionCode}`,
    apkSha256: crypto.createHash('sha256').update(`apk-${versionCode}`).digest('hex'),
    publishedAt: '2026-12-15T00:00:00.000Z',
  };
  const signature = crypto
    .sign('sha256', Buffer.from(buildReleaseSignaturePayload(unsigned), 'utf8'), privateKey)
    .toString('base64');
  return { ...unsigned, signature };
}

function publishRelease(release: AndroidAppRelease, apkContents = Buffer.from(`apk-${release.versionCode}`)) {
  const dir = path.join(releasesDir, 'android', String(release.versionCode));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'release.json'), JSON.stringify(release));
  fs.writeFileSync(path.join(dir, 'app-release.apk'), apkContents);
  return dir;
}

function buildTestApp() {
  const app = express();
  app.use(
    '/api/v1/app-updates',
    createAppUpdatesRouter({
      releasesDir,
      downloadBaseUrl: 'https://updates.example.com/api/v1/app-updates/android/download',
    })
  );
  app.use(errorHandler);
  return app;
}

describe('Android app update API', () => {
  beforeAll(() => {
    releasesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'netwatch-releases-'));
  });

  afterAll(() => {
    fs.rmSync(releasesDir, { recursive: true, force: true });
  });

  it('returns signed latest release metadata', async () => {
    publishRelease(makeRelease(1000));
    publishRelease(makeRelease(1100));

    const response = await request(buildTestApp()).get('/api/v1/app-updates/android/latest');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      versionName: '0.2.0',
      versionCode: 1100,
      minSupportedVersionCode: 1000,
      platform: 'android',
      applicationId: 'com.netwatch.mobile',
      mandatory: false,
      apkSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(typeof response.body.data.signature).toBe('string');
  });

  it('rejects invalid metadata and missing APK artifacts', async () => {
    const invalidDir = path.join(releasesDir, 'android', '1200');
    fs.mkdirSync(invalidDir, { recursive: true });
    fs.writeFileSync(path.join(invalidDir, 'release.json'), JSON.stringify({ versionCode: 'bad' }));

    const invalidResponse = await request(buildTestApp()).get('/api/v1/app-updates/android/latest');
    expect(invalidResponse.status).toBe(404);
    expect(invalidResponse.body.error.code).toBe('INVALID_RELEASE_METADATA');

    const missingApkRelease = makeRelease(1300);
    const missingDir = path.join(releasesDir, 'android', '1300');
    fs.mkdirSync(missingDir, { recursive: true });
    fs.writeFileSync(path.join(missingDir, 'release.json'), JSON.stringify(missingApkRelease));

    const missingResponse = await request(buildTestApp()).get('/api/v1/app-updates/android/latest');
    expect(missingResponse.status).toBe(404);
    expect(missingResponse.body.error.code).toBe('APK_NOT_FOUND');
  });

  it('serves the APK artifact and validates versionCode parameters', async () => {
    const apk = Buffer.from('signed-apk-bytes');
    const release = makeRelease(1400);
    publishRelease(release, apk);

    const download = await request(buildTestApp()).get(
      '/api/v1/app-updates/android/download/1400'
    );
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('application/vnd.android.package-archive');
    expect(download.text).toBe(apk.toString('utf8'));

    const badRequest = await request(buildTestApp()).get(
      '/api/v1/app-updates/android/download/not-a-number'
    );
    expect(badRequest.status).toBe(400);
    expect(badRequest.body.error.code).toBe('INVALID_VERSION_CODE');
  });

  it('reports API errors with the standard error envelope', async () => {
    const response = await request(buildTestApp()).get('/api/v1/app-updates/android/download/999999');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'RELEASE_NOT_FOUND' },
    });
  });

  it('enforces monotonically increasing versionCodes', () => {
    const service = new AppReleaseService({
      releasesDir,
      downloadBaseUrl: 'https://updates.example.com/api/v1/app-updates/android/download',
    });
    expect(() => service.assertMonotonicVersionCode(1400)).toThrow(/monotonically/);
    expect(() => service.assertMonotonicVersionCode(1500)).not.toThrow();
  });
});
