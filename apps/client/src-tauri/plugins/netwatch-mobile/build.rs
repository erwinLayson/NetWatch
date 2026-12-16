const COMMANDS: &[&str] = &[
    "scan_wifi_networks",
    "detect_local_network_interfaces",
    "get_device_traffic_counters",
    "check_wifi_permissions",
    "request_wifi_permissions",
    "open_wifi_settings",
    "share_or_save_export",
    "get_installed_app_version",
    "download_android_update",
    "cancel_android_update_download",
    "install_android_update",
    "get_update_install_status",
    "open_unknown_sources_settings",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .ios_path("ios")
        .build();
}
