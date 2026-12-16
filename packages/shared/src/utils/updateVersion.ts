import type { AndroidAppRelease, InstalledAndroidAppVersion, UpdateAvailability } from '../types/update.types.js';
import { ANDROID_UPDATE_PLATFORM } from '../constants/update.constants.js';

export function compareVersionCode(left: number, right: number): -1 | 0 | 1 {
  if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right)) {
    throw new TypeError('versionCode values must be safe integers');
  }
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export interface UpdateAvailabilityInput {
  installed: Pick<InstalledAndroidAppVersion, 'versionCode' | 'applicationId' | 'platform'>;
  release: Pick<
    AndroidAppRelease,
    'versionCode' | 'minSupportedVersionCode' | 'mandatory' | 'applicationId' | 'platform'
  >;
}

export function evaluateUpdateAvailability(input: UpdateAvailabilityInput): UpdateAvailability {
  const { installed, release } = input;
  const base = {
    installedVersionCode: installed.versionCode,
    latestVersionCode: release.versionCode,
    minSupportedVersionCode: release.minSupportedVersionCode,
    mandatory: release.mandatory,
  };

  if (installed.platform !== ANDROID_UPDATE_PLATFORM || release.platform !== ANDROID_UPDATE_PLATFORM) {
    return {
      ...base,
      status: 'unsupported_version',
      reason: 'OTA updates are only available for the Android application.',
    };
  }

  if (installed.applicationId !== release.applicationId) {
    return {
      ...base,
      status: 'unsupported_version',
      reason: 'The published release belongs to a different application and cannot be installed.',
    };
  }

  const comparison = compareVersionCode(release.versionCode, installed.versionCode);
  if (comparison <= 0) {
    return {
      ...base,
      status: 'up_to_date',
      reason: 'The installed version is current or newer than the published release.',
    };
  }

  if (installed.versionCode < release.minSupportedVersionCode) {
    return {
      ...base,
      status: 'unsupported_version',
      reason:
        'The installed version is too old for a direct update. Install an intermediate release first.',
    };
  }

  return {
    ...base,
    status: 'update_available',
    reason: release.mandatory
      ? 'A mandatory security or compatibility update is available.'
      : 'A newer version is available.',
  };
}
