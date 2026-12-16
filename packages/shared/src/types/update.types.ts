export type AndroidUpdatePlatform = 'android';

export interface AndroidAppRelease {
  versionName: string;
  versionCode: number;
  minSupportedVersionCode: number;
  platform: AndroidUpdatePlatform;
  applicationId: string;
  mandatory: boolean;
  releaseNotes: string;
  apkUrl: string;
  apkSha256: string;
  signature: string;
  publishedAt: string;
}

export type AndroidAppReleaseInput = Omit<AndroidAppRelease, 'platform'> & {
  platform?: AndroidUpdatePlatform;
};

export interface InstalledAndroidAppVersion {
  versionName: string;
  versionCode: number;
  applicationId: string;
  platform: AndroidUpdatePlatform;
}

export type UpdateAvailabilityStatus = 'up_to_date' | 'update_available' | 'unsupported_version';

export interface UpdateAvailability {
  status: UpdateAvailabilityStatus;
  mandatory: boolean;
  reason: string;
  installedVersionCode: number;
  latestVersionCode: number;
  minSupportedVersionCode: number;
}

export type UpdateDownloadProgressState = 'downloading' | 'verifying' | 'completed' | 'failed' | 'cancelled';

export interface UpdateDownloadProgress {
  versionCode: number;
  downloadedBytes: number;
  totalBytes: number;
  progressPercent: number;
  state: UpdateDownloadProgressState;
}

export interface AndroidUpdateDownloadResult {
  localPath: string;
  versionCode: number;
  sha256: string;
  byteLength: number;
  signatureVerified: boolean;
  checksumVerified: boolean;
  applicationId: string;
}

export type AndroidInstallStatus =
  | 'idle'
  | 'awaiting_installer'
  | 'installed'
  | 'cancelled'
  | 'unknown_sources_required';

export interface AndroidInstallState {
  status: AndroidInstallStatus;
  installedVersionCode: number;
  targetVersionCode: number | null;
  message: string | null;
}

export interface AndroidUpdateError {
  code:
    | 'UNSUPPORTED_PLATFORM'
    | 'INVALID_METADATA'
    | 'INVALID_SIGNATURE'
    | 'INVALID_CHECKSUM'
    | 'APPLICATION_ID_MISMATCH'
    | 'UNSUPPORTED_INSTALLED_VERSION'
    | 'DOWNLOAD_FAILED'
    | 'DOWNLOAD_CANCELLED'
    | 'INSTALL_FAILED'
    | 'UNKNOWN_SOURCES_REQUIRED'
    | 'SERVER_UNAVAILABLE'
    | 'API_ERROR'
    | 'NO_UPDATE_AVAILABLE';
  message: string;
}
