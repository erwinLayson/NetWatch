export type WifiScanStatus =
  | 'ok'
  | 'permission_denied'
  | 'adapter_missing'
  | 'radio_off'
  | 'unsupported_environment'
  | 'error';

export type WifiBand = '2.4 GHz' | '5 GHz' | '6 GHz' | 'unknown';

export interface WifiNetwork {
  ssid: string;
  isHiddenSsid: boolean;
  bssid: string | null;
  bssidList: string[];
  signalPercent: number | null;
  rssiDbm: number | null;
  security: string;
  cipher: string | null;
  radioType: string | null;
  band: WifiBand;
  frequencyMhz: number | null;
  channel: number | null;
  interfaceName: string;
  isConnected: boolean;
  vendorName?: string | null;
  wpsManufacturer?: string | null;
  wpsModelName?: string | null;
}

export interface WifiInterfaceInfo {
  name: string;
  description: string;
  guid: string;
  macAddress: string | null;
  state: 'connected' | 'disconnected' | 'associating' | 'unknown';
  connectedSsid: string | null;
  connectedBssid: string | null;
  band: WifiBand | null;
  channel: number | null;
  signalPercent: number | null;
  radioType: string | null;
  authentication: string | null;
  cipher: string | null;
}

export interface WifiScanResult {
  status: WifiScanStatus;
  errorMessage: string | null;
  scannedAt: string;
  source: 'windows_wlan_api' | 'android_wifi_manager' | 'ios_captive_network' | 'web_fallback';
  interfaces: WifiInterfaceInfo[];
  networks: WifiNetwork[];
  connectedNetwork: WifiNetwork | null;
}
