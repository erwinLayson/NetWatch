import { invoke } from '@tauri-apps/api/core';
import { lookupManufacturer, type ApiResponse } from '@netwatch/shared';
import { api } from '../lib/api';
import { isTauriRuntime } from '../lib/desktop';
import type { WifiNetwork, WifiScanResult } from '../types/wifi.types';

function enrichWifiNetwork(network: WifiNetwork): WifiNetwork {
  const vendorName =
    network.wpsManufacturer?.trim() ||
    network.vendorName?.trim() ||
    lookupManufacturer(network.bssid) ||
    null;
  return {
    ...network,
    vendorName,
    wpsManufacturer: network.wpsManufacturer ?? null,
    wpsModelName: network.wpsModelName ?? null,
  };
}

function enrichScanResult(result: WifiScanResult): WifiScanResult {
  const networks = result.networks.map(enrichWifiNetwork);
  const connectedNetwork = result.connectedNetwork
    ? enrichWifiNetwork(result.connectedNetwork)
    : null;
  return {
    ...result,
    networks,
    connectedNetwork,
  };
}

export async function scanWifiNetworks(refresh = true): Promise<WifiScanResult> {
  if (isTauriRuntime()) {
    const raw = await invoke<WifiScanResult>('scan_wifi_networks', { refresh });
    return enrichScanResult(raw);
  }

  try {
    const res = await api.get<ApiResponse<WifiScanResult>>('/network/wifi-scan');
    return enrichScanResult(res.data.data);
  } catch {
    return {
      status: 'unsupported_environment',
      errorMessage:
        'Native WiFi adapter scanning runs inside the NetWatch Desktop or Mobile application (or via a connected NetWatch backend).',
      scannedAt: new Date().toISOString(),
      source: 'web_fallback',
      interfaces: [],
      networks: [],
      connectedNetwork: null,
    };
  }
}
