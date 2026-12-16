import fs from 'node:fs';
import path from 'node:path';
import { parseAndroidAppRelease, type AndroidAppRelease } from '@netwatch/shared';
import { AppError } from '../middlewares/errorHandler.js';

export interface AppReleaseServiceOptions {
  releasesDir: string;
  allowInsecureUrls?: boolean;
  downloadBaseUrl?: string;
}

export class AppReleaseService {
  private readonly releasesDir: string;
  private readonly allowInsecureUrls: boolean;
  private readonly downloadBaseUrl: string | null;

  constructor(options: AppReleaseServiceOptions) {
    this.releasesDir = options.releasesDir;
    this.allowInsecureUrls = options.allowInsecureUrls === true;
    this.downloadBaseUrl = options.downloadBaseUrl?.replace(/\/+$/, '') ?? null;
  }

  getAndroidReleaseDir(versionCode: number): string {
    return path.join(this.releasesDir, 'android', String(versionCode));
  }

  getApkPath(release: AndroidAppRelease): string {
    return path.join(this.getAndroidReleaseDir(release.versionCode), 'app-release.apk');
  }

  listVersionCodes(): number[] {
    const androidRoot = path.join(this.releasesDir, 'android');
    if (!fs.existsSync(androidRoot)) return [];
    return fs
      .readdirSync(androidRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
      .map((entry) => Number.parseInt(entry.name, 10))
      .filter((code) => Number.isSafeInteger(code) && code > 0)
      .sort((left, right) => right - left);
  }

  loadRelease(versionCode: number): AndroidAppRelease {
    const releaseDir = this.getAndroidReleaseDir(versionCode);
    const metadataPath = path.join(releaseDir, 'release.json');

    if (!fs.existsSync(metadataPath)) {
      throw new AppError(404, 'RELEASE_NOT_FOUND', `No release metadata for versionCode ${versionCode}.`);
    }

    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(metadataPath, 'utf8')) as unknown;
    } catch {
      throw new AppError(
        404,
        'INVALID_RELEASE_METADATA',
        `Release metadata for versionCode ${versionCode} is not valid JSON.`
      );
    }

    const parsed = parseAndroidAppRelease(raw, { allowInsecureUrls: this.allowInsecureUrls });
    if (!parsed.success) {
      throw new AppError(
        404,
        'INVALID_RELEASE_METADATA',
        `Release metadata for versionCode ${versionCode} failed validation.`,
        { fieldErrors: parsed.error.flatten().fieldErrors }
      );
    }

    const release = parsed.data;
    if (release.versionCode !== versionCode) {
      throw new AppError(
        404,
        'INVALID_RELEASE_METADATA',
        'Release versionCode does not match its release directory.'
      );
    }

    if (this.downloadBaseUrl && !release.apkUrl.startsWith(`${this.downloadBaseUrl}/`)) {
      throw new AppError(
        404,
        'INVALID_RELEASE_METADATA',
        'APK URL is not hosted on the configured update download base URL.'
      );
    }

    if (!fs.existsSync(this.getApkPath(release))) {
      throw new AppError(404, 'APK_NOT_FOUND', `APK artifact for versionCode ${versionCode} is missing.`);
    }

    return release;
  }

  getLatestRelease(): AndroidAppRelease {
    const versionCodes = this.listVersionCodes();
    if (versionCodes.length === 0) {
      throw new AppError(
        404,
        'NO_RELEASE_AVAILABLE',
        'No Android release has been published on this update server.'
      );
    }
    return this.loadRelease(versionCodes[0]);
  }

  assertMonotonicVersionCode(versionCode: number): void {
    const highest = this.listVersionCodes()[0] ?? 0;
    if (versionCode <= highest) {
      throw new AppError(
        409,
        'VERSION_CODE_NOT_MONOTONIC',
        `versionCode must be monotonically increasing and greater than the latest published versionCode (${highest}).`
      );
    }
  }
}
