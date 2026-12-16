import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  AndroidAppRelease,
  AndroidInstallState,
  AndroidUpdateDownloadResult,
  InstalledAndroidAppVersion,
  UpdateAvailability,
  UpdateDownloadProgress,
} from '@netwatch/shared';
import { StatusBadge } from '../../../components/StatusBadge';
import {
  getUpdatePreferences,
  markUpdateChecked,
  saveUpdatePreferences,
  shouldRunAutomaticCheck,
  type AutoCheckInterval,
  type UpdatePreferences,
} from '../../../services/updates/updatePreferences';
import { androidUpdateNative, supportsNativeAndroidUpdates } from '../../../services/updates/updateNative';
import { AndroidUpdateService, UpdateServiceError } from '../../../services/updates/updateService';

const updateService = new AndroidUpdateService();

function errorMessage(error: unknown): string {
  if (error instanceof UpdateServiceError) return error.message;
  return error instanceof Error ? error.message : 'Unexpected update error.';
}

function errorCode(error: unknown): string | null {
  return error instanceof UpdateServiceError ? error.code : null;
}

export function UpdateSettingsCard() {
  const [installed, setInstalled] = useState<InstalledAndroidAppVersion | null>(null);
  const [appVersionName, setAppVersionName] = useState<string | null>(null);
  const [release, setRelease] = useState<AndroidAppRelease | null>(null);
  const [availability, setAvailability] = useState<UpdateAvailability | null>(null);
  const [preferences, setPreferences] = useState<UpdatePreferences>(() => getUpdatePreferences());
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [download, setDownload] = useState<AndroidUpdateDownloadResult | null>(null);
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null);
  const [installState, setInstallState] = useState<AndroidInstallState | null>(null);
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null);
  const checkInFlight = useRef(false);
  const installedRef = useRef<InstalledAndroidAppVersion | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAndroid = supportsNativeAndroidUpdates();

  const performCheck = useCallback(async () => {
    if (checkInFlight.current) return;
    checkInFlight.current = true;
    setChecking(true);
    setError(null);
    try {
      const currentInstalled = installedRef.current ?? (await updateService.getInstalledVersion());
      if (!currentInstalled) {
        setError({
          code: 'UNSUPPORTED_PLATFORM',
          message: 'Native Android version information is unavailable in this environment.',
        });
        return;
      }
      installedRef.current = currentInstalled;
      setInstalled(currentInstalled);
      const result = await updateService.checkForUpdates(currentInstalled);
      setRelease(result.release);
      setAvailability(result.availability);
      markUpdateChecked(result.checkedAt);
      setPreferences(getUpdatePreferences());
      if (result.availability.status !== 'update_available') {
        setDownload(null);
      }
    } catch (checkError) {
      setError({ code: errorCode(checkError), message: errorMessage(checkError) });
    } finally {
      checkInFlight.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    void (async () => {
      const [installedVersion, versionName, status] = await Promise.all([
        updateService.getInstalledVersion(),
        androidUpdateNative.getAppVersionName(),
        updateService.getInstallStatus(),
      ]);
      if (disposed) return;
      installedRef.current = installedVersion;
      setInstalled(installedVersion);
      setAppVersionName(versionName);
      setInstallState(status);
      const initialPreferences = getUpdatePreferences();
      setPreferences(initialPreferences);
      if (installedVersion && shouldRunAutomaticCheck(initialPreferences)) {
        await performCheck();
      }
    })();

    let unsubscribe: (() => void) | null = null;
    void updateService.subscribeProgress((event) => {
      if (!disposed) setProgress(event);
    }).then((fn) => {
      unsubscribe = fn;
      if (disposed) fn();
    });

    return () => {
      disposed = true;
      unsubscribe?.();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [performCheck]);

  useEffect(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (!preferences.autoCheck || preferences.interval === 'never') return;
    const hours = preferences.interval === '6h' ? 6 : preferences.interval === '12h' ? 12 : 24;
    timeoutRef.current = setTimeout(() => {
      void performCheck().then(() => {
        timeoutRef.current = setTimeout(() => void performCheck(), hours * 60 * 60 * 1000);
      });
    }, hours * 60 * 60 * 1000);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [performCheck, preferences.autoCheck, preferences.interval]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void updateService.getInstallStatus().then((status) => {
        if (status) setInstallState(status);
      });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const handleDownload = async () => {
    if (!release || !installed) return;
    setDownloading(true);
    setError(null);
    try {
      const result = await updateService.downloadUpdate(release, installed);
      setDownload(result);
      setProgress(null);
    } catch (downloadError) {
      setError({ code: errorCode(downloadError), message: errorMessage(downloadError) });
    } finally {
      setDownloading(false);
    }
  };

  const handleCancel = async () => {
    await updateService.cancelDownload();
    setDownloading(false);
    setProgress(null);
  };

  const handleInstall = async () => {
    if (!download) return;
    setError(null);
    try {
      const status = await updateService.installDownloaded(download);
      setInstallState(status);
    } catch (installError) {
      setError({ code: errorCode(installError), message: errorMessage(installError) });
    }
  };

  const handlePreferenceChange = (patch: Partial<UpdatePreferences>) => {
    setPreferences(saveUpdatePreferences({ ...preferences, ...patch }));
  };

  const badgeVariant =
    availability?.status === 'update_available'
      ? 'warning'
      : availability?.status === 'unsupported_version'
        ? 'offline'
        : 'online';

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Application Updates
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Self-hosted Android OTA updates. Packages are signed, checksum-verified, and installed
            with your explicit approval.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            Android
          </span>
          {availability ? (
            <StatusBadge variant={badgeVariant}>
              {availability.status === 'update_available'
                ? availability.mandatory
                  ? 'Mandatory update'
                  : 'Update available'
                : availability.status === 'unsupported_version'
                  ? 'Unsupported version'
                  : 'Up to date'}
            </StatusBadge>
          ) : null}
        </div>
      </div>

      {!isAndroid ? (
        <p className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
          OTA installation is available in the NetWatch Android application. Local monitoring keeps
          working even when no update server is reachable.
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Installed version
          </p>
          <p className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100">
            {installed?.versionName ?? appVersionName ?? 'Unavailable'}
            {installed ? <span className="ml-1 text-xs text-slate-500">({installed.versionCode})</span> : null}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Latest available
          </p>
          <p className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100">
            {release ? `${release.versionName} (${release.versionCode})` : 'Not checked'}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={checking || !isAndroid}
          onClick={() => void performCheck()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          {checking ? 'Checking...' : 'Check for updates'}
        </button>
        {availability?.status === 'update_available' ? (
          download ? (
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Install update
            </button>
          ) : (
            <button
              type="button"
              disabled={downloading || !installed}
              onClick={() => void handleDownload()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            >
              {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
              {downloading ? 'Downloading...' : 'Download update'}
            </button>
          )
        ) : null}
        {downloading ? (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="rounded-md border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
          >
            Cancel download
          </button>
        ) : null}
        {installState?.status === 'unknown_sources_required' ? (
          <button
            type="button"
            onClick={() => void updateService.openUnknownSourcesSettings()}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Allow unknown sources
          </button>
        ) : null}
      </div>

      {availability?.status === 'unsupported_version' ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{availability.reason}</span>
        </div>
      ) : null}

      {release && availability?.status === 'update_available' ? (
        <div className="mt-4 rounded-md border border-slate-200 p-3 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">Release notes</p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {release.publishedAt}
            </span>
          </div>
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-sans text-xs text-slate-600 dark:text-slate-300">
            {release.releaseNotes || 'No release notes were provided.'}
          </pre>
        </div>
      ) : null}

      {downloading || download ? (
        <div className="mt-4 rounded-md border border-slate-200 p-3 dark:border-slate-700">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span>{downloading ? 'Downloading signed APK' : 'Download complete'}</span>
            <span className="font-mono">{progress?.progressPercent ?? (download ? 100 : 0)}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-slate-900 dark:bg-slate-100"
              style={{ width: `${progress?.progressPercent ?? (download ? 100 : 0)}%` }}
            />
          </div>
          {download ? (
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Release signature verified
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                SHA-256 checksum verified
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400">{download.sha256}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {installState && installState.status !== 'idle' ? (
        <p
          className={`mt-3 text-xs ${
            installState.status === 'installed'
              ? 'text-emerald-700 dark:text-emerald-300'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {installState.message}
        </p>
      ) : null}

      {error ? (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          <span className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {error.code ? <strong className="font-semibold">{error.code}: </strong> : null}
              {error.message}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void performCheck()}
            className="shrink-0 rounded border border-rose-300 px-2 py-1 font-medium hover:bg-rose-100 dark:border-rose-800"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={preferences.autoCheck}
            onChange={(event) => handlePreferenceChange({ autoCheck: event.target.checked })}
            className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-600"
          />
          Automatic update checks
        </label>
        <label className="text-xs text-slate-700 dark:text-slate-300">
          Interval{' '}
          <select
            value={preferences.interval}
            onChange={(event) =>
              handlePreferenceChange({ interval: event.target.value as AutoCheckInterval })
            }
            className="ml-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="6h">Every 6 hours</option>
            <option value="12h">Every 12 hours</option>
            <option value="24h">Every 24 hours</option>
            <option value="never">Never</option>
          </select>
        </label>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {preferences.lastCheckedAt
            ? `Last checked ${preferences.lastCheckedAt}`
            : 'No automatic check yet'}
        </span>
      </div>
    </section>
  );
}
