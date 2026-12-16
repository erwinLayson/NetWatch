import { addPluginListener, invoke } from '@tauri-apps/api/core';
import type {
  AndroidAppRelease,
  AndroidInstallState,
  AndroidUpdateDownloadResult,
  InstalledAndroidAppVersion,
  UpdateDownloadProgress,
} from '@netwatch/shared';
import { ANDROID_APPLICATION_ID, UPDATE_PLUGIN_IDENTIFIER, UPDATE_PROGRESS_EVENT } from '@netwatch/shared';
import { isTauriMobile } from '../../lib/desktop';
import { isInsecureUpdatesAllowed } from './updateConfig';

export interface NativeDownloadArgs {
  url: string;
  expectedSha256: string;
  signature: string;
  versionCode: number;
  minSupportedVersionCode: number;
  versionName: string;
  mandatory: boolean;
  applicationId: string;
  platform: 'android';
  allowInsecure: boolean;
}

export interface UpdateNativeAdapter {
  getInstalledVersion(): Promise<InstalledAndroidAppVersion | null>;
  getAppVersionName(): Promise<string | null>;
  download(args: NativeDownloadArgs): Promise<AndroidUpdateDownloadResult>;
  cancelDownload(): Promise<boolean>;
  install(args: { localPath: string; versionCode: number }): Promise<AndroidInstallState>;
  getInstallStatus(): Promise<AndroidInstallState | null>;
  openUnknownSourcesSettings(): Promise<boolean>;
  subscribeProgress(listener: (progress: UpdateDownloadProgress) => void): Promise<() => void>;
}

export function supportsNativeAndroidUpdates(): boolean {
  return isTauriMobile();
}

function downloadArgsFromRelease(release: AndroidAppRelease): NativeDownloadArgs {
  return {
    url: release.apkUrl,
    expectedSha256: release.apkSha256,
    signature: release.signature,
    versionCode: release.versionCode,
    minSupportedVersionCode: release.minSupportedVersionCode,
    versionName: release.versionName,
    mandatory: release.mandatory,
    applicationId: release.applicationId,
    platform: 'android',
    allowInsecure: isInsecureUpdatesAllowed(),
  };
}

export const androidUpdateNative: UpdateNativeAdapter = {
  async getInstalledVersion() {
    if (!supportsNativeAndroidUpdates()) return null;
    try {
      const installed = await invoke<InstalledAndroidAppVersion | null>('get_installed_app_version');
      if (!installed || installed.applicationId !== ANDROID_APPLICATION_ID) return null;
      return installed;
    } catch {
      return null;
    }
  },

  async getAppVersionName() {
    try {
      const info = await invoke<{ versionName: string }>('get_app_version_info');
      return info.versionName;
    } catch {
      return null;
    }
  },

  async download(args) {
    if (!supportsNativeAndroidUpdates()) {
      throw new Error('Android native updates are only available in the Android app.');
    }
    return invoke<AndroidUpdateDownloadResult>('download_android_update', {
      url: args.url,
      expectedSha256: args.expectedSha256,
      signature: args.signature,
      versionCode: args.versionCode,
      minSupportedVersionCode: args.minSupportedVersionCode,
      versionName: args.versionName,
      mandatory: args.mandatory,
      applicationId: args.applicationId,
      platform: args.platform,
      allowInsecure: args.allowInsecure,
    });
  },

  async cancelDownload() {
    if (!supportsNativeAndroidUpdates()) return false;
    try {
      return await invoke<boolean>('cancel_android_update_download');
    } catch {
      return false;
    }
  },

  async install(args) {
    if (!supportsNativeAndroidUpdates()) {
      throw new Error('Android native updates are only available in the Android app.');
    }
    return invoke<AndroidInstallState>('install_android_update', {
      localPath: args.localPath,
      versionCode: args.versionCode,
    });
  },

  async getInstallStatus() {
    if (!supportsNativeAndroidUpdates()) return null;
    try {
      return await invoke<AndroidInstallState>('get_update_install_status');
    } catch {
      return null;
    }
  },

  async openUnknownSourcesSettings() {
    if (!supportsNativeAndroidUpdates()) return false;
    try {
      return await invoke<boolean>('open_unknown_sources_settings');
    } catch {
      return false;
    }
  },

  async subscribeProgress(listener) {
    if (!supportsNativeAndroidUpdates()) return () => undefined;
    const handle = await addPluginListener<UpdateDownloadProgress>(
      UPDATE_PLUGIN_IDENTIFIER,
      UPDATE_PROGRESS_EVENT,
      listener
    );
    return () => {
      void handle.unregister();
    };
  },
};

export { downloadArgsFromRelease };
