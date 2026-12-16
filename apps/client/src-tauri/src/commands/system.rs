use serde::Serialize;
use tauri::{AppHandle, Runtime};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppVersionInfo {
    pub version_name: String,
    pub platform: String,
    pub is_android: bool,
}

#[tauri::command]
pub fn get_app_version_info<R: Runtime>(app: AppHandle<R>) -> AppVersionInfo {
    AppVersionInfo {
        version_name: app.package_info().version.to_string(),
        platform: std::env::consts::OS.to_string(),
        is_android: cfg!(target_os = "android"),
    }
}
