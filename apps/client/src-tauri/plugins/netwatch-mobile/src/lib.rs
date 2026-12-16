use std::sync::atomic::{AtomicBool, Ordering};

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

static UPDATE_DOWNLOAD_IN_FLIGHT: AtomicBool = AtomicBool::new(false);

#[tauri::command]
async fn get_installed_app_version<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<Option<InstalledAppVersion>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .get_installed_app_version()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("Installed version task failed: {e}"))?
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn download_android_update<R: Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
    expected_sha256: String,
    signature: String,
    version_code: i64,
    min_supported_version_code: i64,
    version_name: String,
    mandatory: bool,
    application_id: String,
    platform: String,
    allow_insecure: bool,
) -> std::result::Result<UpdateDownloadResult, String> {
    if UPDATE_DOWNLOAD_IN_FLIGHT
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("An update download is already in progress.".into());
    }

    let args = UpdateDownloadArgs {
        url,
        expected_sha256,
        signature,
        version_code,
        min_supported_version_code,
        version_name,
        mandatory,
        application_id,
        platform,
        allow_insecure,
    };
    let joined = tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .download_android_update(args)
            .map_err(|e| e.to_string())
    })
    .await;
    UPDATE_DOWNLOAD_IN_FLIGHT.store(false, Ordering::SeqCst);
    joined.map_err(|e| format!("Update download task failed: {e}"))?
}

#[tauri::command]
async fn cancel_android_update_download<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .cancel_android_update_download()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("Update download cancellation task failed: {e}"))?
}

#[tauri::command]
async fn install_android_update<R: Runtime>(
    app: tauri::AppHandle<R>,
    local_path: String,
    version_code: i64,
) -> std::result::Result<UpdateInstallState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .install_android_update(UpdateInstallArgs {
                local_path,
                version_code,
            })
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("Update installation task failed: {e}"))?
}

#[tauri::command]
async fn get_update_install_status<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<UpdateInstallState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .get_update_install_status()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("Install status task failed: {e}"))?
}

#[tauri::command]
async fn open_unknown_sources_settings<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.netwatch_mobile()
            .open_unknown_sources_settings()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("Unknown sources settings task failed: {e}"))?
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
            get_installed_app_version,
            download_android_update,
            cancel_android_update_download,
            install_android_update,
            get_update_install_status,
            open_unknown_sources_settings,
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
