use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

pub mod models;

#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;

#[cfg(desktop)]
pub use desktop::{Error, NetwatchMobile, Result};
#[cfg(mobile)]
pub use mobile::{Error, NetwatchMobile, Result};

pub use models::*;

pub trait NetwatchMobileExt<R: Runtime> {
    fn netwatch_mobile(&self) -> &NetwatchMobile<R>;
}

impl<R: Runtime, T: Manager<R>> NetwatchMobileExt<R> for T {
    fn netwatch_mobile(&self) -> &NetwatchMobile<R> {
        self.state::<NetwatchMobile<R>>().inner()
    }
}

#[tauri::command]
async fn scan_wifi_networks<R: Runtime>(
    app: tauri::AppHandle<R>,
    refresh: Option<bool>,
) -> std::result::Result<WifiScanResult, String> {
    let should_refresh = refresh.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .scan_wifi_networks(should_refresh)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("WiFi scan task failed: {e}"))?
}

#[tauri::command]
async fn detect_local_network_interfaces<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<Vec<LocalNetworkInterface>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .detect_local_network_interfaces()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("Interface detection task failed: {e}"))?
}

#[tauri::command]
async fn get_device_traffic_counters<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<Option<MobileTrafficCounters>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .get_device_traffic_counters()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("Traffic counter task failed: {e}"))?
}

#[tauri::command]
async fn check_wifi_permissions<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<WifiPermissionStatus, String> {
    app.netwatch_mobile()
        .check_wifi_permissions()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn request_wifi_permissions<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<WifiPermissionStatus, String> {
    app.netwatch_mobile()
        .request_wifi_permissions()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn open_wifi_settings<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<bool, String> {
    app.netwatch_mobile()
        .open_wifi_settings()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn share_or_save_export<R: Runtime>(
    app: tauri::AppHandle<R>,
    filename: String,
    mime_type: String,
    contents: String,
) -> std::result::Result<MobileExportResult, String> {
    app.netwatch_mobile()
        .share_or_save_export(MobileExportRequest {
            filename,
            mime_type,
            contents,
        })
        .map_err(|e| e.to_string())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("netwatch-mobile")
        .invoke_handler(tauri::generate_handler![
            scan_wifi_networks,
            detect_local_network_interfaces,
            get_device_traffic_counters,
            check_wifi_permissions,
            request_wifi_permissions,
            open_wifi_settings,
            share_or_save_export,
        ])
        .setup(|app, api| {
            #[cfg(mobile)]
            let state = mobile::init(app, api)?;
            #[cfg(desktop)]
            let state = {
                let _ = api;
                desktop::init(app)
            };
            app.manage(state);
            Ok(())
        })
        .build()
}
