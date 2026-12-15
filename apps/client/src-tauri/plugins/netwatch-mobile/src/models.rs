use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum WifiBand {
    #[serde(rename = "2.4 GHz")]
    Band24Ghz,
    #[serde(rename = "5 GHz")]
    Band5Ghz,
    #[serde(rename = "6 GHz")]
    Band6Ghz,
    #[serde(rename = "unknown")]
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WifiScanStatus {
    Ok,
    PermissionDenied,
    AdapterMissing,
    RadioOff,
    UnsupportedEnvironment,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    pub is_hidden_ssid: bool,
    pub bssid: Option<String>,
    pub bssid_list: Vec<String>,
    pub signal_percent: Option<u32>,
    pub rssi_dbm: Option<i32>,
    pub security: String,
    pub cipher: Option<String>,
    pub radio_type: Option<String>,
    pub band: WifiBand,
    pub frequency_mhz: Option<u32>,
    pub channel: Option<u32>,
    pub interface_name: String,
    pub is_connected: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiInterfaceInfo {
    pub name: String,
    pub description: String,
    pub guid: String,
    pub mac_address: Option<String>,
    pub state: String,
    pub connected_ssid: Option<String>,
    pub connected_bssid: Option<String>,
    pub band: Option<WifiBand>,
    pub channel: Option<u32>,
    pub signal_percent: Option<u32>,
    pub radio_type: Option<String>,
    pub authentication: Option<String>,
    pub cipher: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiScanResult {
    pub status: WifiScanStatus,
    pub error_message: Option<String>,
    pub scanned_at: String,
    pub source: String,
    pub interfaces: Vec<WifiInterfaceInfo>,
    pub networks: Vec<WifiNetwork>,
    pub connected_network: Option<WifiNetwork>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalNetworkInterface {
    pub name: String,
    pub description: String,
    pub interface_type: String,
    pub mac_address: Option<String>,
    pub ipv4_address: Option<String>,
    pub prefix_length: Option<u8>,
    pub subnet_mask: Option<String>,
    pub subnet_cidr: Option<String>,
    pub gateway_ip: Option<String>,
    pub dns_servers: Vec<String>,
    pub is_up: bool,
    pub is_wireless: bool,
    pub is_virtual: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileTrafficCounters {
    pub interface_name: String,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub measurement_source: String,
    pub measured_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiPermissionStatus {
    pub granted: bool,
    pub fine_location_granted: bool,
    pub nearby_wifi_granted: bool,
    pub location_enabled: bool,
    pub wifi_enabled: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileExportRequest {
    pub filename: String,
    pub mime_type: String,
    pub contents: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileExportResult {
    pub saved_path: String,
    pub shared: bool,
}
