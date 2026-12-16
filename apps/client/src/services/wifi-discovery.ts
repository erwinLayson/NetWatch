import type {
  ActiveWifiSelectionSummary,
  LocalNetworkInterface,
  WifiNetwork,
  WifiSignalQuality,
} from '../types/wifi.types';

export function classifySignalQuality(signalPercent: number | null): WifiSignalQuality {
  if (signalPercent === null || !Number.isFinite(signalPercent)) return 'Unknown';
  if (signalPercent >= 75) return 'Excellent';
  if (signalPercent >= 55) return 'Good';
  if (signalPercent >= 35) return 'Fair';
  return 'Weak';
}

export function formatWifiBandAndChannel(network: WifiNetwork): string {
  const parts: string[] = [];
  if (network.band !== 'unknown') {
    parts.push(network.band);
  }
  if (network.channel !== null) {
    parts.push(`Ch ${network.channel}`);
  }
  if (network.frequencyMhz !== null) {
    parts.push(`${network.frequencyMhz} MHz`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Band unknown';
}

export function rankAndFilterWifiNetworks(
  networks: WifiNetwork[],
  searchQuery: string,
  includeHidden = true
): WifiNetwork[] {
  const needle = searchQuery.trim().toLowerCase();

  return networks
    .filter((net) => {
      if (!includeHidden && net.isHiddenSsid) return false;
      if (!needle) return true;
      const hay = `${net.ssid} ${net.bssid ?? ''} ${net.vendorName ?? ''} ${net.wpsModelName ?? ''} ${net.security} ${net.band} ${net.isHiddenSsid ? 'hidden' : ''}`.toLowerCase();
      return hay.includes(needle);
    })
    .sort((a, b) => {
      if (a.isConnected !== b.isConnected) return a.isConnected ? -1 : 1;
      const sigDiff = (b.signalPercent ?? 0) - (a.signalPercent ?? 0);
      if (sigDiff !== 0) return sigDiff;
      return a.ssid.localeCompare(b.ssid);
    });
}

export function summarizeSelectedWifiNetwork(
  network: WifiNetwork,
  matchedInterface: LocalNetworkInterface | null
): ActiveWifiSelectionSummary {
  const canUseHostGateway = network.isConnected && matchedInterface !== null;

  return {
    ssid: network.ssid,
    bssid: network.bssid,
    security: network.cipher ? `${network.security} (${network.cipher})` : network.security,
    bandLabel: formatWifiBandAndChannel(network),
    signalPercent: network.signalPercent,
    rssiDbm: network.rssiDbm,
    isConnected: network.isConnected,
    interfaceName: network.interfaceName,
    localIp: canUseHostGateway ? matchedInterface.ipv4Address : null,
    subnetCidr: canUseHostGateway ? matchedInterface.subnetCidr : null,
    detectedGatewayIp: canUseHostGateway ? matchedInterface.gatewayIp : null,
    dnsServers: canUseHostGateway ? matchedInterface.dnsServers : [],
  };
}
