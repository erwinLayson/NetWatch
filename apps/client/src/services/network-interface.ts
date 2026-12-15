import { invoke } from '@tauri-apps/api/core';
import type { ApiResponse } from '@netwatch/shared';
import { api } from '../lib/api';
import { isTauriDesktop } from '../lib/desktop';
import type { LocalNetworkInterface, WifiNetwork } from '../types/wifi.types';

export async function detectLocalNetworkInterfaces(): Promise<LocalNetworkInterface[]> {
  if (isTauriDesktop()) {
    return invoke<LocalNetworkInterface[]>('detect_local_network_interfaces');
  }

  try {
    const res = await api.get<ApiResponse<LocalNetworkInterface[]>>('/network/interfaces');
    if (res.data.data.length > 0) {
      return res.data.data;
    }
  } catch {
    // Fall back to saved network configuration below
  }

  try {
    const res = await api.get<
      ApiResponse<{
        ssid: string | null;
        gatewayIp: string;
        subnetCidr: string;
        dnsServersJson: string;
      } | null>
    >('/network/configuration');
    const cfg = res.data.data;
    if (!cfg) return [];

    let dnsServers: string[] = [];
    try {
      dnsServers = JSON.parse(cfg.dnsServersJson) as string[];
    } catch {
      dnsServers = [];
    }

    return [
      {
        name: 'Configured Backend Interface',
        description: cfg.ssid ? `WiFi (${cfg.ssid})` : 'Monitored LAN Gateway',
        interfaceType: 'wifi',
        macAddress: null,
        ipv4Address: null,
        prefixLength: Number(cfg.subnetCidr.split('/')[1]) || 24,
        subnetMask: null,
        subnetCidr: cfg.subnetCidr,
        gatewayIp: cfg.gatewayIp,
        dnsServers,
        isUp: true,
        isWireless: true,
        isVirtual: false,
      },
    ];
  } catch {
    return [];
  }
}

export function selectPrimaryNetworkInterface(
  interfaces: LocalNetworkInterface[],
  selectedWifi?: WifiNetwork | null
): LocalNetworkInterface | null {
  const physicalUp = interfaces.filter((iface) => iface.isUp && !iface.isVirtual);
  const pool = physicalUp.length > 0 ? physicalUp : interfaces.filter((i) => !i.isVirtual);
  if (pool.length === 0) return interfaces[0] ?? null;

  if (selectedWifi) {
    const targetName = selectedWifi.interfaceName.toLowerCase();
    const matched = pool.find(
      (i) =>
        i.name.toLowerCase() === targetName ||
        i.description.toLowerCase() === targetName ||
        (i.isWireless && i.gatewayIp !== null)
    );
    if (matched) return matched;
  }

  return (
    pool.find((i) => i.isWireless && Boolean(i.gatewayIp)) ??
    pool.find((i) => Boolean(i.gatewayIp)) ??
    pool[0] ??
    null
  );
}
