use serde::{de::DeserializeOwned, Serialize};
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::models::{
    InstalledAppVersion, LocalNetworkInterface, MobileExportRequest, MobileExportResult,
    MobileTrafficCounters, UpdateBooleanResult, UpdateDownloadArgs, UpdateDownloadResult,
    UpdateInstallArgs, UpdateInstallState, WifiPermissionStatus, WifiScanResult,
};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.netwatch.mobile";

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_netwatch_mobile);

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    PluginInvoke(#[from] tauri::plugin::mobile::PluginInvokeError),
    #[error("{0}")]
    Message(String),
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

pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> Result<NetwatchMobile<R>> {
    #[cfg(target_os = "android")]
    let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "NetwatchMobilePlugin")?;
    #[cfg(target_os = "ios")]
    let handle = api.register_ios_plugin(init_plugin_netwatch_mobile)?;
    Ok(NetwatchMobile(handle))
}

pub struct NetwatchMobile<R: Runtime>(PluginHandle<R>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ScanArgs {
    refresh: bool,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct InterfacesResponse {
    interfaces: Vec<LocalNetworkInterface>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrafficResponse {
    counters: Option<MobileTrafficCounters>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct OpenSettingsResponse {
    opened: bool,
}

impl<R: Runtime> NetwatchMobile<R> {
    pub fn scan_wifi_networks(&self, refresh: bool) -> Result<WifiScanResult> {
        self.0
            .run_mobile_plugin("scanWifiNetworks", ScanArgs { refresh })
            .map_err(Into::into)
    }

    pub fn detect_local_network_interfaces(&self) -> Result<Vec<LocalNetworkInterface>> {
        self.0
            .run_mobile_plugin::<InterfacesResponse>("detectLocalNetworkInterfaces", ())
            .map(|r| r.interfaces)
            .map_err(Into::into)
    }

    pub fn get_device_traffic_counters(&self) -> Result<Option<MobileTrafficCounters>> {
        self.0
            .run_mobile_plugin::<TrafficResponse>("getDeviceTrafficCounters", ())
            .map(|r| r.counters)
            .map_err(Into::into)
    }

    pub fn check_wifi_permissions(&self) -> Result<WifiPermissionStatus> {
        self.0
            .run_mobile_plugin("checkWifiPermissions", ())
            .map_err(Into::into)
    }

    pub fn request_wifi_permissions(&self) -> Result<WifiPermissionStatus> {
        self.0
            .run_mobile_plugin("requestWifiPermissions", ())
            .map_err(Into::into)
    }

    pub fn open_wifi_settings(&self) -> Result<bool> {
        self.0
            .run_mobile_plugin::<OpenSettingsResponse>("openWifiSettings", ())
            .map(|r| r.opened)
            .map_err(Into::into)
    }

    pub fn share_or_save_export(&self, req: MobileExportRequest) -> Result<MobileExportResult> {
        self.0
            .run_mobile_plugin("shareOrSaveExport", req)
            .map_err(Into::into)
    }

    pub fn get_installed_app_version(&self) -> Result<Option<InstalledAppVersion>> {
        self.0
            .run_mobile_plugin("getInstalledAppVersion", ())
            .map(Some)
            .map_err(Into::into)
    }

    pub fn download_android_update(&self, args: UpdateDownloadArgs) -> Result<UpdateDownloadResult> {
        self.0
            .run_mobile_plugin("downloadAndroidUpdate", args)
            .map_err(Into::into)
    }

    pub fn cancel_android_update_download(&self) -> Result<bool> {
        self.0
            .run_mobile_plugin::<UpdateBooleanResult>("cancelAndroidUpdateDownload", ())
            .map(|r| r.cancelled.unwrap_or(false))
            .map_err(Into::into)
    }

    pub fn install_android_update(&self, args: UpdateInstallArgs) -> Result<UpdateInstallState> {
        self.0
            .run_mobile_plugin("installAndroidUpdate", args)
            .map_err(Into::into)
    }

    pub fn get_update_install_status(&self) -> Result<UpdateInstallState> {
        self.0
            .run_mobile_plugin("getUpdateInstallStatus", ())
            .map_err(Into::into)
    }

    pub fn open_unknown_sources_settings(&self) -> Result<bool> {
        self.0
            .run_mobile_plugin::<UpdateBooleanResult>("openUnknownSourcesSettings", ())
            .map(|r| r.opened.unwrap_or(false))
            .map_err(Into::into)
    }
}
