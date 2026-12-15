import { invoke } from '@tauri-apps/api/core';
import type { ApiResponse } from '@netwatch/shared';
import { api } from '../lib/api';
import { isTauriDesktop } from '../lib/desktop';
import type { WifiScanResult } from '../types/wifi.types';

export async function scanWifiNetworks(refresh = true): Promise<WifiScanResult> {
  if (isTauriDesktop()) {
    return invoke<WifiScanResult>('scan_wifi_networks', { refresh });
  }

  try {
    const res = await api.get<ApiResponse<WifiScanResult>>('/network/wifi-scan');
    return res.data.data;
  } catch {
    return {
      status: 'unsupported_environment',
      errorMessage:
        'Native WiFi adapter scanning runs inside the NetWatch Desktop application (or via the local Windows backend when running in browser dev mode).',
      scannedAt: new Date().toISOString(),
      source: 'web_fallback',
      interfaces: [],
      networks: [],
      connectedNetwork: null,
    };
  }
}
