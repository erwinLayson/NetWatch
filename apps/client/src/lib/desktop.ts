import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import {
  isTauriDesktop,
  isTauriMobile,
  isTauriRuntime,
  loadRuntimePlatformInfo,
  type RuntimePlatformInfo,
} from './connectionMode';

export { isTauriDesktop, isTauriMobile, isTauriRuntime, loadRuntimePlatformInfo };
export type { RuntimePlatformInfo };

export interface DesktopRuntimeInfo {
  apiBaseUrl: string;
  socketUrl: string;
  backendReachable: boolean;
  managedServerRunning: boolean;
  managedAgentRunning: boolean;
  appDataDir: string;
}

export interface WifiPermissionStatus {
  granted: boolean;
  fineLocationGranted: boolean;
  nearbyWifiGranted: boolean;
  locationEnabled: boolean;
  wifiEnabled: boolean;
  message: string | null;
}

export interface MobileTrafficCounters {
  interfaceName: string;
  rxBytes: number;
  txBytes: number;
  measurementSource: string;
  measuredAt: string;
}

export interface RouterEndpointProbeResult {
  ipAddress: string;
  httpAdminReachable: boolean;
  httpsAdminReachable: boolean;
  latencyMs: number | null;
  serverHeader: string | null;
  extraHeaders?: string | null;
  htmlSnippet: string | null;
  ssdpManufacturer?: string | null;
  ssdpModelName?: string | null;
  ssdpModelNumber?: string | null;
}

export interface NativeHttpResponse {
  status: number;
  text: string;
}

export interface NativeDiscoveredHost {
  ipAddress: string;
  macAddress: string | null;
  latencyMs: number | null;
  discoveryMethod: string;
  openPorts: number[];
  reachable: boolean;
  hostname?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  ssdpDeviceType?: string | null;
}

export interface NativeTargetProbe {
  target: string;
  targetType: 'gateway' | 'external_dns' | 'external_http';
  isReachable: boolean;
  latencyMs: number | null;
  packetLossPercent: number;
  measurementSource: string;
}

export async function getDesktopRuntimeInfo(): Promise<DesktopRuntimeInfo | null> {
  if (!isTauriDesktop()) return null;
  try {
    return await invoke<DesktopRuntimeInfo>('get_desktop_runtime_info');
  } catch {
    return null;
  }
}

export async function startLocalDesktopServices(): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  return invoke<boolean>('start_local_services');
}

export async function checkMobileWifiPermissions(): Promise<WifiPermissionStatus | null> {
  if (!isTauriMobile()) return null;
  try {
    return await invoke<WifiPermissionStatus>('check_mobile_wifi_permissions');
  } catch {
    return null;
  }
}

export async function requestMobileWifiPermissions(): Promise<WifiPermissionStatus | null> {
  if (!isTauriMobile()) return null;
  try {
    return await invoke<WifiPermissionStatus>('request_mobile_wifi_permissions');
  } catch {
    return null;
  }
}

export async function openMobileWifiSettings(): Promise<boolean> {
  if (!isTauriMobile()) return false;
  try {
    return await invoke<boolean>('open_mobile_wifi_settings');
  } catch {
    return false;
  }
}

export async function getMobileTrafficCounters(): Promise<MobileTrafficCounters | null> {
  if (!isTauriMobile()) return null;
  try {
    return await invoke<MobileTrafficCounters | null>('get_mobile_traffic_counters');
  } catch {
    return null;
  }
}

export async function probeRouterEndpointNative(
  ipAddress: string,
  httpPort = 80,
  httpsPort = 443
): Promise<RouterEndpointProbeResult | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<RouterEndpointProbeResult>('probe_router_endpoint', {
      ipAddress,
      httpPort,
      httpsPort,
    });
  } catch {
    return null;
  }
}

export async function routerHttpRequestNative(options: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}): Promise<NativeHttpResponse> {
  return invoke<NativeHttpResponse>('router_http_request', {
    url: options.url,
    method: options.method ?? 'POST',
    headers: options.headers ?? {},
    body: options.body ?? null,
    timeoutMs: options.timeoutMs ?? 4500,
  });
}

export async function scanLanSubnetNative(options: {
  subnetCidr: string;
  localIp?: string | null;
  gatewayIp?: string | null;
  maxHosts?: number;
}): Promise<NativeDiscoveredHost[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<NativeDiscoveredHost[]>('scan_lan_subnet', {
      subnetCidr: options.subnetCidr,
      localIp: options.localIp ?? null,
      gatewayIp: options.gatewayIp ?? null,
      maxHosts: options.maxHosts ?? 254,
    });
  } catch {
    return [];
  }
}

export async function probeConnectivityTargetsNative(options: {
  gatewayIp?: string | null;
  externalTargets: string[];
}): Promise<NativeTargetProbe[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<NativeTargetProbe[]>('probe_connectivity_targets', {
      gatewayIp: options.gatewayIp ?? null,
      externalTargets: options.externalTargets,
    });
  } catch {
    return [];
  }
}

export async function saveTextFileWithDialog(options: {
  title: string;
  defaultFileName: string;
  filterName: string;
  extensions: string[];
  contents: string;
}): Promise<string | null> {
  if (isTauriMobile()) {
    const ext = options.extensions[0]?.toLowerCase() ?? 'txt';
    const mimeType =
      ext === 'csv' ? 'text/csv' : ext === 'json' ? 'application/json' : 'text/plain';
    const result = await invoke<{ savedPath: string; shared: boolean }>(
      'share_or_save_mobile_export',
      {
        filename: options.defaultFileName,
        mimeType,
        contents: options.contents,
      }
    );
    return result.savedPath;
  }

  if (isTauriDesktop()) {
    const selectedPath = await save({
      title: options.title,
      defaultPath: options.defaultFileName,
      filters: [{ name: options.filterName, extensions: options.extensions }],
    });
    if (!selectedPath) return null;
    return invoke<string>('export_text_file', {
      path: selectedPath,
      contents: options.contents,
    });
  }

  // Standard web browser download fallback
  const blob = new Blob([options.contents], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = options.defaultFileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return options.defaultFileName;
}

export async function openJsonFileWithDialog(title = 'Open JSON File'): Promise<string | null> {
  if (isTauriDesktop()) {
    const selected = await open({
      title,
      multiple: false,
      directory: false,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    return invoke<string>('import_json_file', { path: selected });
  }

  // Mobile / Web file picker fallback using hidden file input
  if (typeof document !== 'undefined') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        try {
          resolve(await file.text());
        } catch {
          resolve(null);
        }
      };
      input.click();
    });
  }

  return null;
}

export async function saveDatabaseBackupWithDialog(sourcePath: string): Promise<string | null> {
  if (!isTauriDesktop()) return null;
  const defaultName = sourcePath.split(/[\\/]/).pop() || 'netwatch-backup.db';
  const destinationPath = await save({
    title: 'Save NetWatch SQLite Backup',
    defaultPath: defaultName,
    filters: [{ name: 'SQLite Database', extensions: ['db'] }],
  });
  if (!destinationPath) return null;

  return invoke<string>('copy_database_backup', {
    sourcePath,
    destinationPath,
  });
}

export async function sendDesktopNotification(title: string, body: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      const permission = await requestPermission();
      granted = permission === 'granted';
    }
    if (granted) {
      sendNotification({ title, body });
    }
  } catch {
    // Ignore OS notification errors without interrupting monitoring
  }
}
