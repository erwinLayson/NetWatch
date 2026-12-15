export type {
  LocalNetworkInterface,
  WifiBand,
  WifiInterfaceInfo,
  WifiNetwork,
  WifiScanResult,
  WifiScanStatus,
} from '@netwatch/shared';

export type WifiSignalQuality = 'Excellent' | 'Good' | 'Fair' | 'Weak' | 'Unknown';

export interface ActiveWifiSelectionSummary {
  ssid: string;
  bssid: string | null;
  security: string;
  bandLabel: string;
  signalPercent: number | null;
  rssiDbm: number | null;
  isConnected: boolean;
  interfaceName: string;
  localIp: string | null;
  subnetCidr: string | null;
  detectedGatewayIp: string | null;
  dnsServers: string[];
}
