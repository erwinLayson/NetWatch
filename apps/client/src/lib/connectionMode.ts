import { invoke, isTauri } from '@tauri-apps/api/core';

export type NetwatchConnectionMode = 'standalone' | 'remote';

export interface ConnectionModeConfig {
  mode: NetwatchConnectionMode;
  remoteServerUrl: string;
}

export interface RuntimePlatformInfo {
  os: string;
  isMobile: boolean;
  isDesktop: boolean;
  supportsLocalServices: boolean;
  supportsNativeWifiScan: boolean;
}

const CONNECTION_MODE_STORAGE_KEY = 'netwatch_connection_mode_v1';
const DEFAULT_DESKTOP_SERVER_URL = 'http://127.0.0.1:3001';

let cachedPlatformInfo: RuntimePlatformInfo | null = null;
const listeners = new Set<(cfg: ConnectionModeConfig) => void>();

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && (isTauri() || '__TAURI_INTERNALS__' in window);
}

export function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isTauriMobile(): boolean {
  if (!isTauriRuntime()) return false;
  if (cachedPlatformInfo) return cachedPlatformInfo.isMobile;
  return isMobileUserAgent();
}

export function isTauriDesktop(): boolean {
  return isTauriRuntime() && !isTauriMobile();
}

export async function loadRuntimePlatformInfo(): Promise<RuntimePlatformInfo> {
  if (cachedPlatformInfo) return cachedPlatformInfo;

  if (!isTauriRuntime()) {
    cachedPlatformInfo = {
      os: 'web',
      isMobile: isMobileUserAgent(),
      isDesktop: false,
      supportsLocalServices: false,
      supportsNativeWifiScan: false,
    };
    return cachedPlatformInfo;
  }

  try {
    const info = await invoke<RuntimePlatformInfo>('get_runtime_platform_info');
    cachedPlatformInfo = info;
    return info;
  } catch {
    cachedPlatformInfo = {
      os: isMobileUserAgent() ? 'android' : 'desktop',
      isMobile: isMobileUserAgent(),
      isDesktop: !isMobileUserAgent(),
      supportsLocalServices: !isMobileUserAgent(),
      supportsNativeWifiScan: true,
    };
    return cachedPlatformInfo;
  }
}

export function normalizeServerBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_DESKTOP_SERVER_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function getDefaultConnectionModeConfig(): ConnectionModeConfig {
  const defaultMode: NetwatchConnectionMode = isTauriMobile() ? 'standalone' : 'remote';
  return {
    mode: defaultMode,
    remoteServerUrl: import.meta.env.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).replace(/\/api\/v1\/?$/, '')
      : DEFAULT_DESKTOP_SERVER_URL,
  };
}

export function getConnectionModeConfig(): ConnectionModeConfig {
  const fallback = getDefaultConnectionModeConfig();
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(CONNECTION_MODE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ConnectionModeConfig>;
    const mode: NetwatchConnectionMode =
      parsed.mode === 'standalone' || parsed.mode === 'remote' ? parsed.mode : fallback.mode;
    const remoteServerUrl = parsed.remoteServerUrl
      ? normalizeServerBaseUrl(parsed.remoteServerUrl)
      : fallback.remoteServerUrl;
    return { mode, remoteServerUrl };
  } catch {
    return fallback;
  }
}

export function getConnectionMode(): NetwatchConnectionMode {
  return getConnectionModeConfig().mode;
}

export function setConnectionModeConfig(next: ConnectionModeConfig): ConnectionModeConfig {
  const normalized: ConnectionModeConfig = {
    mode: next.mode,
    remoteServerUrl: normalizeServerBaseUrl(next.remoteServerUrl),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CONNECTION_MODE_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota issues
  }
  for (const listener of listeners) {
    listener(normalized);
  }
  return normalized;
}

export function subscribeConnectionMode(
  listener: (cfg: ConnectionModeConfig) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getEffectiveApiBaseUrl(): string {
  if (import.meta.env.VITE_API_BASE_URL) {
    return String(import.meta.env.VITE_API_BASE_URL);
  }
  const cfg = getConnectionModeConfig();
  if (isTauriRuntime()) {
    return `${normalizeServerBaseUrl(cfg.remoteServerUrl)}/api/v1`;
  }
  return '/api/v1';
}

export function getEffectiveSocketUrl(): string {
  if (import.meta.env.VITE_SOCKET_URL) {
    return String(import.meta.env.VITE_SOCKET_URL);
  }
  const cfg = getConnectionModeConfig();
  if (isTauriRuntime()) {
    return normalizeServerBaseUrl(cfg.remoteServerUrl);
  }
  return '/';
}
