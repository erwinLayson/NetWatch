use serde::Serialize;
use tauri::{AppHandle, Runtime};

use crate::models::{
    InstalledAppVersion, LocalNetworkInterface, MobileExportRequest, MobileExportResult,
    MobileTrafficCounters, UpdateDownloadArgs, UpdateDownloadResult, UpdateInstallArgs,
    UpdateInstallState, WifiPermissionStatus, WifiScanResult, WifiScanStatus,
};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0}")]
    Message(String),
}

impl From<tauri::Error> for Error {
    fn from(err: tauri::Error) -> Self {
        Error::Message(err.to_string())
    }
}

pub type Result<T> = std::result::Result<T, Error>;

impl Serialize for Error {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub struct NetwatchMobile<R: Runtime>(pub AppHandle<R>);

pub fn init<R: Runtime>(app: &AppHandle<R>) -> NetwatchMobile<R> {
    NetwatchMobile(app.clone())
}

impl<R: Runtime> NetwatchMobile<R> {
    pub fn scan_wifi_networks(&self, _refresh: bool) -> Result<WifiScanResult> {
        Ok(WifiScanResult {
            status: WifiScanStatus::UnsupportedEnvironment,
            error_message: Some("Mobile WiFi plugin is inactive on desktop.".into()),
            scanned_at: String::new(),
            source: "desktop_noop".into(),
            interfaces: Vec::new(),
            networks: Vec::new(),
            connected_network: None,
        })
    }

    pub fn detect_local_network_interfaces(&self) -> Result<Vec<LocalNetworkInterface>> {
        Ok(Vec::new())
    }

    pub fn get_device_traffic_counters(&self) -> Result<Option<MobileTrafficCounters>> {
        Ok(None)
    }

    pub fn check_wifi_permissions(&self) -> Result<WifiPermissionStatus> {
        Ok(WifiPermissionStatus {
            granted: true,
            fine_location_granted: true,
            nearby_wifi_granted: true,
            location_enabled: true,
            wifi_enabled: true,
            message: None,
        })
    }

    pub fn request_wifi_permissions(&self) -> Result<WifiPermissionStatus> {
        self.check_wifi_permissions()
    }

    pub fn open_wifi_settings(&self) -> Result<bool> {
        Ok(false)
    }

    pub fn share_or_save_export(&self, _req: MobileExportRequest) -> Result<MobileExportResult> {
        Err(Error::Message("Mobile export plugin is inactive on desktop.".into()))
    }

    pub fn get_installed_app_version(&self) -> Result<Option<InstalledAppVersion>> {
        Ok(None)
    }

    pub fn download_android_update(&self, _args: UpdateDownloadArgs) -> Result<UpdateDownloadResult> {
        Err(Error::Message("Android OTA updates are only available on Android.".into()))
    }

    pub fn cancel_android_update_download(&self) -> Result<bool> {
        Ok(false)
    }

    pub fn install_android_update(&self, _args: UpdateInstallArgs) -> Result<UpdateInstallState> {
        Err(Error::Message("Android OTA updates are only available on Android.".into()))
    }

    pub fn get_update_install_status(&self) -> Result<UpdateInstallState> {
        Ok(UpdateInstallState {
            status: "idle".into(),
            installed_version_code: 0,
            target_version_code: 0,
            message: Some("Android OTA updates are only available on Android.".into()),
        })
    }

    pub fn open_unknown_sources_settings(&self) -> Result<bool> {
        Ok(false)
    }
}
