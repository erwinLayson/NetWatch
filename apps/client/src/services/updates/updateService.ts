import axios from 'axios';
import {
  evaluateUpdateAvailability,
  parseAndroidAppRelease,
  verifyReleaseSignature,
  type AndroidAppRelease,
  type AndroidInstallState,
  type AndroidUpdateDownloadResult,
  type AndroidUpdateError,
  type InstalledAndroidAppVersion,
  type UpdateAvailability,
} from '@netwatch/shared';
import { androidUpdateNative, downloadArgsFromRelease, type UpdateNativeAdapter } from './updateNative';
import {
  assertSecureUpdateUrl,
  getUpdateApiBaseUrl,
  getUpdatePublicKey,
  hasTrustedUpdateKey,
  isInsecureUpdatesAllowed,
} from './updateConfig';

export class UpdateServiceError extends Error {
  constructor(
    public readonly code: AndroidUpdateError['code'],
    message: string
  ) {
    super(message);
    this.name = 'UpdateServiceError';
  }
}

export interface UpdateCheckResult {
  release: AndroidAppRelease;
  availability: UpdateAvailability;
  checkedAt: string;
}

export interface UpdateServiceDependencies {
  apiBaseUrl?: string;
  fetchRelease?: (url: string) => Promise<unknown>;
  verifySignature?: (release: AndroidAppRelease, publicKey: string) => Promise<boolean>;
  hasTrustedKey?: () => boolean;
  native?: UpdateNativeAdapter;
  now?: () => string;
}

function toServiceError(error: unknown): UpdateServiceError {
  if (error instanceof UpdateServiceError) return error;
  if (axios.isAxiosError(error)) {
    if (error.response) {
      const status = error.response.status;
      const body = error.response.data as { error?: { message?: string } } | undefined;
      return new UpdateServiceError(
        'API_ERROR',
        body?.error?.message ?? `Update API returned HTTP ${status}.`
      );
    }
    return new UpdateServiceError('SERVER_UNAVAILABLE', 'The update server could not be reached.');
  }
  return new UpdateServiceError(
    'SERVER_UNAVAILABLE',
    error instanceof Error ? error.message : 'Unable to check for updates.'
  );
}

async function defaultFetchRelease(url: string): Promise<unknown> {
  const response = await axios.get(url, { timeout: 8000 });
  const payload = response.data as { success?: boolean; data?: unknown; error?: { message?: string } };
  if (!payload || payload.success !== true || !payload.data) {
    throw new UpdateServiceError('API_ERROR', payload?.error?.message ?? 'Update API returned an invalid response.');
  }
  return payload.data;
}

export class AndroidUpdateService {
  private readonly apiBaseUrl: string;
  private readonly fetchRelease: (url: string) => Promise<unknown>;
  private readonly verifySignature: (release: AndroidAppRelease, publicKey: string) => Promise<boolean>;
  private readonly native: UpdateNativeAdapter;
  private readonly trustedKey: () => boolean;
  private readonly now: () => string;
  private inFlightDownload: Promise<AndroidUpdateDownloadResult> | null = null;
  private lastDownload: AndroidUpdateDownloadResult | null = null;

  constructor(dependencies: UpdateServiceDependencies = {}) {
    this.apiBaseUrl = dependencies.apiBaseUrl ?? getUpdateApiBaseUrl();
    this.fetchRelease = dependencies.fetchRelease ?? defaultFetchRelease;
    this.verifySignature =
      dependencies.verifySignature ??
      ((release, key) => verifyReleaseSignature(release, key));
    this.native = dependencies.native ?? androidUpdateNative;
    this.trustedKey = dependencies.hasTrustedKey ?? hasTrustedUpdateKey;
    this.now = dependencies.now ?? (() => new Date().toISOString());
  }

  getLastDownload(): AndroidUpdateDownloadResult | null {
    return this.lastDownload;
  }

  async getInstalledVersion(): Promise<InstalledAndroidAppVersion | null> {
    return this.native.getInstalledVersion();
  }

  async checkForUpdates(installed: InstalledAndroidAppVersion): Promise<UpdateCheckResult> {
    const baseUrl = this.apiBaseUrl.replace(/\/+$/, '');
    const url = `${baseUrl}/app-updates/android/latest`;
    assertSecureUpdateUrl(url);

    let raw: unknown;
    try {
      raw = await this.fetchRelease(url);
    } catch (error) {
      throw toServiceError(error);
    }

    const parsed = parseAndroidAppRelease(raw, {
      allowInsecureUrls: isInsecureUpdatesAllowed(),
    });
    if (!parsed.success) {
      throw new UpdateServiceError(
        'INVALID_METADATA',
        'Update metadata is invalid or incomplete.'
      );
    }
    const release = parsed.data;

    if (!this.trustedKey()) {
      throw new UpdateServiceError(
        'INVALID_SIGNATURE',
        'No trusted update signing key is configured in this build.'
      );
    }
    const signatureValid = await this.verifySignature(release, getUpdatePublicKey());
    if (!signatureValid) {
      throw new UpdateServiceError(
        'INVALID_SIGNATURE',
        'Release signature verification failed. The update was not trusted.'
      );
    }

    const availability = evaluateUpdateAvailability({ installed, release });
    return { release, availability, checkedAt: this.now() };
  }

  async downloadUpdate(
    release: AndroidAppRelease,
    installed: InstalledAndroidAppVersion
  ): Promise<AndroidUpdateDownloadResult> {
    if (this.inFlightDownload) return this.inFlightDownload;
    const download = this.performDownload(release, installed);
    this.inFlightDownload = download;
    try {
      return await download;
    } finally {
      this.inFlightDownload = null;
    }
  }

  private async performDownload(
    release: AndroidAppRelease,
    installed: InstalledAndroidAppVersion
  ): Promise<AndroidUpdateDownloadResult> {
    const availability = evaluateUpdateAvailability({ installed, release });
    if (availability.status === 'unsupported_version') {
      throw new UpdateServiceError('UNSUPPORTED_INSTALLED_VERSION', availability.reason);
    }
    if (availability.status === 'up_to_date') {
      throw new UpdateServiceError('NO_UPDATE_AVAILABLE', availability.reason);
    }
    assertSecureUpdateUrl(release.apkUrl);

    const signatureValid = await this.verifySignature(release, getUpdatePublicKey());
    if (!signatureValid) {
      throw new UpdateServiceError('INVALID_SIGNATURE', 'Release signature verification failed.');
    }

    try {
      const result = await this.native.download(downloadArgsFromRelease(release));
      if (!result.signatureVerified || !result.checksumVerified) {
        throw new UpdateServiceError('INVALID_CHECKSUM', 'Native verification did not complete.');
      }
      this.lastDownload = result;
      return result;
    } catch (error) {
      if (error instanceof UpdateServiceError) throw error;
      throw new UpdateServiceError(
        'DOWNLOAD_FAILED',
        error instanceof Error ? error.message : 'The APK download failed.'
      );
    }
  }

  async cancelDownload(): Promise<boolean> {
    return this.native.cancelDownload();
  }

  async installDownloaded(download: AndroidUpdateDownloadResult): Promise<AndroidInstallState> {
    return this.native.install({
      localPath: download.localPath,
      versionCode: download.versionCode,
    });
  }

  async getInstallStatus(): Promise<AndroidInstallState | null> {
    return this.native.getInstallStatus();
  }

  async openUnknownSourcesSettings(): Promise<boolean> {
    return this.native.openUnknownSourcesSettings();
  }

  async subscribeProgress(listener: Parameters<UpdateNativeAdapter['subscribeProgress']>[0]) {
    return this.native.subscribeProgress(listener);
  }
}
