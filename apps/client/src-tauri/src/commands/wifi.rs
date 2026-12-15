use crate::wifi::types::{LocalNetworkInterface, WifiScanResult};
use crate::wifi::{detect_local_interfaces_native, scan_wifi_networks_native};

#[tauri::command]
pub async fn scan_wifi_networks(refresh: Option<bool>) -> Result<WifiScanResult, String> {
    let should_refresh = refresh.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || scan_wifi_networks_native(should_refresh))
        .await
        .map_err(|err| format!("WiFi scan task failed: {err}"))
}

#[tauri::command]
pub async fn detect_local_network_interfaces() -> Result<Vec<LocalNetworkInterface>, String> {
    tauri::async_runtime::spawn_blocking(detect_local_interfaces_native)
        .await
        .map_err(|err| format!("Interface detection task failed: {err}"))?
}
