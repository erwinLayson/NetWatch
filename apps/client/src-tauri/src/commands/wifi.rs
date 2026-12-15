use serde::Serialize;
use tauri::{AppHandle, Runtime};

#[cfg(mobile)]
use tauri_plugin_netwatch_mobile::NetwatchMobileExt;

use crate::wifi::types::{LocalNetworkInterface, WifiScanResult};
#[cfg(not(mobile))]
use crate::wifi::{detect_local_interfaces_native, scan_wifi_networks_native};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimePlatformInfo {
    pub os: String,
    pub is_mobile: bool,
    pub is_desktop: bool,
    pub supports_local_services: bool,
    pub supports_native_wifi_scan: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileTrafficCountersDto {
    pub interface_name: String,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub measurement_source: String,
    pub measured_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiPermissionStatusDto {
    pub granted: bool,
    pub fine_location_granted: bool,
    pub nearby_wifi_granted: bool,
    pub location_enabled: bool,
    pub wifi_enabled: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileExportResultDto {
    pub saved_path: String,
    pub shared: bool,
}

#[tauri::command]
pub fn get_runtime_platform_info() -> RuntimePlatformInfo {
    let is_mobile = cfg!(mobile);
    RuntimePlatformInfo {
        os: std::env::consts::OS.to_string(),
        is_mobile,
        is_desktop: !is_mobile,
        supports_local_services: !is_mobile,
        supports_native_wifi_scan: cfg!(any(windows, target_os = "android", target_os = "ios")),
    }
}

#[tauri::command]
pub async fn scan_wifi_networks<R: Runtime>(
    app: AppHandle<R>,
    refresh: Option<bool>,
) -> Result<WifiScanResult, String> {
    let should_refresh = refresh.unwrap_or(true);

    #[cfg(mobile)]
    {
        let mobile_res = tauri::async_runtime::spawn_blocking(move || {
            app.netwatch_mobile()
                .scan_wifi_networks(should_refresh)
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|err| format!("Mobile WiFi scan task failed: {err}"))??;

        let json = serde_json::to_value(&mobile_res)
            .map_err(|err| format!("Failed serializing mobile WiFi scan: {err}"))?;
        let converted: WifiScanResult = serde_json::from_value(json)
            .map_err(|err| format!("Failed converting mobile WiFi scan: {err}"))?;
        Ok(converted)
    }

    #[cfg(not(mobile))]
    {
        let _ = app;
        tauri::async_runtime::spawn_blocking(move || scan_wifi_networks_native(should_refresh))
            .await
            .map_err(|err| format!("WiFi scan task failed: {err}"))
    }
}

#[tauri::command]
pub async fn detect_local_network_interfaces<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Vec<LocalNetworkInterface>, String> {
    #[cfg(mobile)]
    {
        let mobile_ifaces = tauri::async_runtime::spawn_blocking(move || {
            app.netwatch_mobile()
                .detect_local_network_interfaces()
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|err| format!("Mobile interface detection task failed: {err}"))??;

        let json = serde_json::to_value(&mobile_ifaces)
            .map_err(|err| format!("Failed serializing mobile interfaces: {err}"))?;
        let converted: Vec<LocalNetworkInterface> = serde_json::from_value(json)
            .map_err(|err| format!("Failed converting mobile interfaces: {err}"))?;
        Ok(converted)
    }

    #[cfg(not(mobile))]
    {
        let _ = app;
        tauri::async_runtime::spawn_blocking(detect_local_interfaces_native)
            .await
            .map_err(|err| format!("Interface detection task failed: {err}"))?
    }
}

#[tauri::command]
pub async fn check_mobile_wifi_permissions<R: Runtime>(
    app: AppHandle<R>,
) -> Result<WifiPermissionStatusDto, String> {
    #[cfg(mobile)]
    {
        let res = app
            .netwatch_mobile()
            .check_wifi_permissions()
            .map_err(|e| e.to_string())?;
        Ok(WifiPermissionStatusDto {
            granted: res.granted,
            fine_location_granted: res.fine_location_granted,
            nearby_wifi_granted: res.nearby_wifi_granted,
            location_enabled: res.location_enabled,
            wifi_enabled: res.wifi_enabled,
            message: res.message,
        })
    }

    #[cfg(not(mobile))]
    {
        let _ = app;
        Ok(WifiPermissionStatusDto {
            granted: true,
            fine_location_granted: true,
            nearby_wifi_granted: true,
            location_enabled: true,
            wifi_enabled: true,
            message: None,
        })
    }
}

#[tauri::command]
pub async fn request_mobile_wifi_permissions<R: Runtime>(
    app: AppHandle<R>,
) -> Result<WifiPermissionStatusDto, String> {
    #[cfg(mobile)]
    {
        let res = app
            .netwatch_mobile()
            .request_wifi_permissions()
            .map_err(|e| e.to_string())?;
        Ok(WifiPermissionStatusDto {
            granted: res.granted,
            fine_location_granted: res.fine_location_granted,
            nearby_wifi_granted: res.nearby_wifi_granted,
            location_enabled: res.location_enabled,
            wifi_enabled: res.wifi_enabled,
            message: res.message,
        })
    }

    #[cfg(not(mobile))]
    {
        let _ = app;
        Ok(WifiPermissionStatusDto {
            granted: true,
            fine_location_granted: true,
            nearby_wifi_granted: true,
            location_enabled: true,
            wifi_enabled: true,
            message: None,
        })
    }
}

#[tauri::command]
pub async fn open_mobile_wifi_settings<R: Runtime>(app: AppHandle<R>) -> Result<bool, String> {
    #[cfg(mobile)]
    {
        app.netwatch_mobile()
            .open_wifi_settings()
            .map_err(|e| e.to_string())
    }

    #[cfg(not(mobile))]
    {
        let _ = app;
        Ok(false)
    }
}

#[tauri::command]
pub async fn get_mobile_traffic_counters<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Option<MobileTrafficCountersDto>, String> {
    #[cfg(mobile)]
    {
        let res = app
            .netwatch_mobile()
            .get_device_traffic_counters()
            .map_err(|e| e.to_string())?;
        Ok(res.map(|c| MobileTrafficCountersDto {
            interface_name: c.interface_name,
            rx_bytes: c.rx_bytes,
            tx_bytes: c.tx_bytes,
            measurement_source: c.measurement_source,
            measured_at: c.measured_at,
        }))
    }

    #[cfg(not(mobile))]
    {
        let _ = app;
        Ok(None)
    }
}

#[tauri::command]
pub async fn share_or_save_mobile_export<R: Runtime>(
    app: AppHandle<R>,
    filename: String,
    mime_type: String,
    contents: String,
) -> Result<MobileExportResultDto, String> {
    #[cfg(mobile)]
    {
        let res = app
            .netwatch_mobile()
            .share_or_save_export(tauri_plugin_netwatch_mobile::MobileExportRequest {
                filename,
                mime_type,
                contents,
            })
            .map_err(|e| e.to_string())?;
        Ok(MobileExportResultDto {
            saved_path: res.saved_path,
            shared: res.shared,
        })
    }

    #[cfg(not(mobile))]
    {
        let _ = (app, filename, mime_type, contents);
        Err("Mobile share export is only used on mobile devices.".to_string())
    }
}
