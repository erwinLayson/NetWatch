#[cfg(windows)]
mod platform {
    use core::ffi::c_void;
    use std::thread;
    use std::time::Duration;

    use windows::Win32::Foundation::{
        ERROR_ACCESS_DENIED, ERROR_SERVICE_NOT_ACTIVE, ERROR_SUCCESS, HANDLE,
    };
    const RPC_SERVER_UNAVAILABLE_CODE: u32 = 1722;
    use windows::Win32::NetworkManagement::WiFi::{
        dot11_BSS_type_any, dot11_phy_type_dsss, dot11_phy_type_eht, dot11_phy_type_erp,
        dot11_phy_type_fhss, dot11_phy_type_he, dot11_phy_type_hrdsss, dot11_phy_type_ht,
        dot11_phy_type_ofdm, dot11_phy_type_vht, dot11_radio_state_off,
        wlan_interface_state_associating, wlan_interface_state_authenticating,
        wlan_interface_state_connected, wlan_interface_state_disconnected,
        wlan_interface_state_discovering, wlan_intf_opcode_current_connection,
        wlan_intf_opcode_radio_state, WlanCloseHandle, WlanEnumInterfaces, WlanFreeMemory,
        WlanGetAvailableNetworkList, WlanGetNetworkBssList, WlanOpenHandle, WlanQueryInterface,
        WlanScan, DOT11_AUTH_ALGORITHM, DOT11_AUTH_ALGO_80211_OPEN,
        DOT11_AUTH_ALGO_80211_SHARED_KEY, DOT11_AUTH_ALGO_OWE, DOT11_AUTH_ALGO_RSNA,
        DOT11_AUTH_ALGO_RSNA_PSK, DOT11_AUTH_ALGO_WPA, DOT11_AUTH_ALGO_WPA3,
        DOT11_AUTH_ALGO_WPA3_ENT, DOT11_AUTH_ALGO_WPA3_SAE, DOT11_AUTH_ALGO_WPA_PSK,
        DOT11_CIPHER_ALGORITHM, DOT11_CIPHER_ALGO_CCMP, DOT11_CIPHER_ALGO_CCMP_256,
        DOT11_CIPHER_ALGO_GCMP, DOT11_CIPHER_ALGO_GCMP_256, DOT11_CIPHER_ALGO_NONE,
        DOT11_CIPHER_ALGO_TKIP, DOT11_CIPHER_ALGO_WEP, DOT11_CIPHER_ALGO_WEP104,
        DOT11_CIPHER_ALGO_WEP40, DOT11_CAPABILITY_INFO_PRIVACY, DOT11_PHY_TYPE,
        WLAN_AVAILABLE_NETWORK_CONNECTED, WLAN_AVAILABLE_NETWORK_HAS_PROFILE,
        WLAN_AVAILABLE_NETWORK_INCLUDE_ALL_MANUAL_HIDDEN_PROFILES, WLAN_AVAILABLE_NETWORK_LIST,
        WLAN_BSS_LIST, WLAN_CONNECTION_ATTRIBUTES, WLAN_INTERFACE_INFO, WLAN_INTERFACE_INFO_LIST,
        WLAN_INTERFACE_STATE, WLAN_RADIO_STATE,
    };
    use windows::core::GUID;

    use crate::wifi::mapper::{
        decode_ssid, format_mac_bytes, merge_scanned_networks, utc_now_iso, utf16_slice_to_string,
        RawAvailableNetwork, RawBssObservation,
    };
    use crate::wifi::types::{WifiInterfaceInfo, WifiScanResult, WifiScanStatus};

    struct WlanHandleGuard(HANDLE);

    impl Drop for WlanHandleGuard {
        fn drop(&mut self) {
            unsafe {
                let _ = WlanCloseHandle(self.0, None);
            }
        }
    }

    struct WlanMemGuard(*const c_void);

    impl Drop for WlanMemGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    WlanFreeMemory(self.0);
                }
            }
        }
    }

    fn format_guid(guid: &GUID) -> String {
        format!(
            "{{{0:08X}-{1:04X}-{2:04X}-{3:02X}{4:02X}-{5:02X}{6:02X}{7:02X}{8:02X}{9:02X}{10:02X}}}",
            guid.data1,
            guid.data2,
            guid.data3,
            guid.data4[0],
            guid.data4[1],
            guid.data4[2],
            guid.data4[3],
            guid.data4[4],
            guid.data4[5],
            guid.data4[6],
            guid.data4[7],
        )
    }

    fn map_interface_state(state: WLAN_INTERFACE_STATE) -> &'static str {
        if state == wlan_interface_state_connected {
            "connected"
        } else if state == wlan_interface_state_disconnected {
            "disconnected"
        } else if state == wlan_interface_state_associating
            || state == wlan_interface_state_authenticating
            || state == wlan_interface_state_discovering
        {
            "associating"
        } else {
            "unknown"
        }
    }

    fn map_auth_algorithm(algo: DOT11_AUTH_ALGORITHM, security_enabled: bool) -> String {
        if !security_enabled || algo == DOT11_AUTH_ALGO_80211_OPEN {
            "Open".to_string()
        } else if algo == DOT11_AUTH_ALGO_80211_SHARED_KEY {
            "WEP-Shared".to_string()
        } else if algo == DOT11_AUTH_ALGO_WPA {
            "WPA-Enterprise".to_string()
        } else if algo == DOT11_AUTH_ALGO_WPA_PSK {
            "WPA-Personal".to_string()
        } else if algo == DOT11_AUTH_ALGO_RSNA {
            "WPA2-Enterprise".to_string()
        } else if algo == DOT11_AUTH_ALGO_RSNA_PSK {
            "WPA2-Personal".to_string()
        } else if algo == DOT11_AUTH_ALGO_WPA3_SAE {
            "WPA3-Personal".to_string()
        } else if algo == DOT11_AUTH_ALGO_WPA3 || algo == DOT11_AUTH_ALGO_WPA3_ENT {
            "WPA3-Enterprise".to_string()
        } else if algo == DOT11_AUTH_ALGO_OWE {
            "OWE (Enhanced Open)".to_string()
        } else {
            format!("Secured ({})", algo.0)
        }
    }

    fn map_cipher_algorithm(cipher: DOT11_CIPHER_ALGORITHM) -> Option<String> {
        if cipher == DOT11_CIPHER_ALGO_NONE {
            None
        } else if cipher == DOT11_CIPHER_ALGO_CCMP {
            Some("CCMP (AES)".to_string())
        } else if cipher == DOT11_CIPHER_ALGO_CCMP_256 {
            Some("CCMP-256".to_string())
        } else if cipher == DOT11_CIPHER_ALGO_GCMP {
            Some("GCMP-128".to_string())
        } else if cipher == DOT11_CIPHER_ALGO_GCMP_256 {
            Some("GCMP-256".to_string())
        } else if cipher == DOT11_CIPHER_ALGO_TKIP {
            Some("TKIP".to_string())
        } else if cipher == DOT11_CIPHER_ALGO_WEP
            || cipher == DOT11_CIPHER_ALGO_WEP40
            || cipher == DOT11_CIPHER_ALGO_WEP104
        {
            Some("WEP".to_string())
        } else {
            None
        }
    }

    fn map_phy_type(phy: DOT11_PHY_TYPE) -> Option<String> {
        if phy == dot11_phy_type_eht {
            Some("802.11be (Wi-Fi 7)".to_string())
        } else if phy == dot11_phy_type_he {
            Some("802.11ax (Wi-Fi 6)".to_string())
        } else if phy == dot11_phy_type_vht {
            Some("802.11ac (Wi-Fi 5)".to_string())
        } else if phy == dot11_phy_type_ht {
            Some("802.11n (Wi-Fi 4)".to_string())
        } else if phy == dot11_phy_type_ofdm {
            Some("802.11a".to_string())
        } else if phy == dot11_phy_type_erp {
            Some("802.11g".to_string())
        } else if phy == dot11_phy_type_hrdsss || phy == dot11_phy_type_dsss {
            Some("802.11b".to_string())
        } else if phy == dot11_phy_type_fhss {
            Some("802.11 FHSS".to_string())
        } else {
            None
        }
    }

    fn check_radio_off(handle: HANDLE, guid: &GUID) -> bool {
        let mut size = 0u32;
        let mut ptr: *mut c_void = std::ptr::null_mut();
        let code = unsafe {
            WlanQueryInterface(
                handle,
                guid,
                wlan_intf_opcode_radio_state,
                None,
                &mut size,
                &mut ptr,
                None,
            )
        };
        if code != ERROR_SUCCESS.0 || ptr.is_null() {
            return false;
        }
        let _guard = WlanMemGuard(ptr);
        if (size as usize) < std::mem::size_of::<WLAN_RADIO_STATE>() {
            return false;
        }
        let state = unsafe { &*(ptr as *const WLAN_RADIO_STATE) };
        let count = (state.dwNumberOfPhys as usize).min(state.PhyRadioState.len());
        if count == 0 {
            return false;
        }
        state.PhyRadioState[..count].iter().all(|phy| {
            phy.dot11SoftwareRadioState == dot11_radio_state_off
                || phy.dot11HardwareRadioState == dot11_radio_state_off
        })
    }

    fn query_current_connection(handle: HANDLE, iface: &WLAN_INTERFACE_INFO) -> WifiInterfaceInfo {
        let description = utf16_slice_to_string(&iface.strInterfaceDescription);
        let guid_str = format_guid(&iface.InterfaceGuid);
        let state = map_interface_state(iface.isState).to_string();

        let mut info = WifiInterfaceInfo {
            name: description.clone(),
            description,
            guid: guid_str,
            mac_address: None,
            state,
            connected_ssid: None,
            connected_bssid: None,
            band: None,
            channel: None,
            signal_percent: None,
            radio_type: None,
            authentication: None,
            cipher: None,
        };

        if iface.isState != wlan_interface_state_connected {
            return info;
        }

        let mut size = 0u32;
        let mut ptr: *mut c_void = std::ptr::null_mut();
        let code = unsafe {
            WlanQueryInterface(
                handle,
                &iface.InterfaceGuid,
                wlan_intf_opcode_current_connection,
                None,
                &mut size,
                &mut ptr,
                None,
            )
        };
        if code != ERROR_SUCCESS.0 || ptr.is_null() {
            return info;
        }
        let _guard = WlanMemGuard(ptr);
        if (size as usize) < std::mem::size_of::<WLAN_CONNECTION_ATTRIBUTES>() {
            return info;
        }

        let attrs = unsafe { &*(ptr as *const WLAN_CONNECTION_ATTRIBUTES) };
        let ssid_len = (attrs.wlanAssociationAttributes.dot11Ssid.uSSIDLength as usize).min(32);
        let (ssid, is_hidden) =
            decode_ssid(&attrs.wlanAssociationAttributes.dot11Ssid.ucSSID[..ssid_len]);
        if !is_hidden {
            info.connected_ssid = Some(ssid);
        }
        info.connected_bssid = format_mac_bytes(&attrs.wlanAssociationAttributes.dot11Bssid);
        info.signal_percent = Some(attrs.wlanAssociationAttributes.wlanSignalQuality.min(100));
        info.radio_type = map_phy_type(attrs.wlanAssociationAttributes.dot11PhyType);
        info.authentication = Some(map_auth_algorithm(
            attrs.wlanSecurityAttributes.dot11AuthAlgorithm,
            attrs.wlanSecurityAttributes.bSecurityEnabled.as_bool(),
        ));
        info.cipher = map_cipher_algorithm(attrs.wlanSecurityAttributes.dot11CipherAlgorithm);
        info
    }

    pub fn scan_wifi_networks_native(refresh: bool) -> WifiScanResult {
        let scanned_at = utc_now_iso();
        let mut negotiated_version = 0u32;
        let mut handle = HANDLE::default();

        let open_res = unsafe { WlanOpenHandle(2, None, &mut negotiated_version, &mut handle) };
        if open_res != ERROR_SUCCESS.0 {
            let status = if open_res == ERROR_ACCESS_DENIED.0 {
                WifiScanStatus::PermissionDenied
            } else if open_res == ERROR_SERVICE_NOT_ACTIVE.0
                || open_res == RPC_SERVER_UNAVAILABLE_CODE
            {
                WifiScanStatus::AdapterMissing
            } else {
                WifiScanStatus::Error
            };

            let error_message = match status {
                WifiScanStatus::PermissionDenied => {
                    "Windows denied access to wireless LAN scanning. Enable Location Services in Windows Settings > Privacy & security > Location."
                }
                WifiScanStatus::AdapterMissing => {
                    "No wireless adapter or WLAN AutoConfig service is active on this computer."
                }
                _ => "Unable to initialize Windows Native WiFi service.",
            }
            .to_string();

            return WifiScanResult {
                status,
                error_message: Some(error_message),
                scanned_at,
                source: "windows_wlan_api".to_string(),
                interfaces: Vec::new(),
                networks: Vec::new(),
                connected_network: None,
            };
        }

        let _handle_guard = WlanHandleGuard(handle);

        let mut list_ptr: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
        let enum_res = unsafe { WlanEnumInterfaces(handle, None, &mut list_ptr) };
        if enum_res != ERROR_SUCCESS.0 || list_ptr.is_null() {
            return WifiScanResult {
                status: WifiScanStatus::AdapterMissing,
                error_message: Some("Failed to enumerate Windows wireless interfaces.".to_string()),
                scanned_at,
                source: "windows_wlan_api".to_string(),
                interfaces: Vec::new(),
                networks: Vec::new(),
                connected_network: None,
            };
        }
        let _list_guard = WlanMemGuard(list_ptr as *const c_void);

        let iface_count = unsafe { (*list_ptr).dwNumberOfItems as usize };
        if iface_count == 0 {
            return WifiScanResult {
                status: WifiScanStatus::AdapterMissing,
                error_message: Some("No WiFi network adapter was detected on this machine.".to_string()),
                scanned_at,
                source: "windows_wlan_api".to_string(),
                interfaces: Vec::new(),
                networks: Vec::new(),
                connected_network: None,
            };
        }

        let iface_slice =
            unsafe { std::slice::from_raw_parts((*list_ptr).InterfaceInfo.as_ptr(), iface_count) };

        if refresh {
            let mut triggered_scan = false;
            for iface in iface_slice {
                if !check_radio_off(handle, &iface.InterfaceGuid) {
                    let scan_code =
                        unsafe { WlanScan(handle, &iface.InterfaceGuid, None, None, None) };
                    if scan_code == ERROR_SUCCESS.0 {
                        triggered_scan = true;
                    }
                }
            }
            if triggered_scan {
                thread::sleep(Duration::from_millis(1600));
            }
        }

        let mut interfaces = Vec::with_capacity(iface_count);
        let mut available_entries = Vec::new();
        let mut bss_entries = Vec::new();
        let mut any_radio_on = false;
        let mut permission_denied = false;

        for iface in iface_slice {
            let radio_off = check_radio_off(handle, &iface.InterfaceGuid);
            if !radio_off {
                any_radio_on = true;
            }

            let conn_info = query_current_connection(handle, iface);
            let iface_name = conn_info.name.clone();
            interfaces.push(conn_info);

            if radio_off {
                continue;
            }

            let mut net_list_ptr: *mut WLAN_AVAILABLE_NETWORK_LIST = std::ptr::null_mut();
            let net_res = unsafe {
                WlanGetAvailableNetworkList(
                    handle,
                    &iface.InterfaceGuid,
                    WLAN_AVAILABLE_NETWORK_INCLUDE_ALL_MANUAL_HIDDEN_PROFILES,
                    None,
                    &mut net_list_ptr,
                )
            };

            if net_res == ERROR_ACCESS_DENIED.0 {
                permission_denied = true;
            } else if net_res == ERROR_SUCCESS.0 && !net_list_ptr.is_null() {
                let _net_guard = WlanMemGuard(net_list_ptr as *const c_void);
                let count = unsafe { (*net_list_ptr).dwNumberOfItems as usize };
                let slice = unsafe {
                    std::slice::from_raw_parts((*net_list_ptr).Network.as_ptr(), count)
                };

                for net in slice {
                    let is_connected = (net.dwFlags & WLAN_AVAILABLE_NETWORK_CONNECTED) != 0;
                    // Manual hidden profiles saved on disk appear even when out of range with 0 BSSIDs
                    if !is_connected && net.uNumberOfBssids == 0 {
                        continue;
                    }

                    let ssid_len = (net.dot11Ssid.uSSIDLength as usize).min(32);
                    let (decoded_ssid, decoded_hidden) =
                        decode_ssid(&net.dot11Ssid.ucSSID[..ssid_len]);
                    let has_profile = (net.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE) != 0;
                    let profile_name = utf16_slice_to_string(&net.strProfileName);
                    let ssid = if decoded_hidden && has_profile && !profile_name.is_empty() {
                        profile_name
                    } else {
                        decoded_ssid
                    };
                    let security = map_auth_algorithm(
                        net.dot11DefaultAuthAlgorithm,
                        net.bSecurityEnabled.as_bool(),
                    );
                    let cipher = map_cipher_algorithm(net.dot11DefaultCipherAlgorithm);
                    let radio_type = if net.uNumberOfPhyTypes > 0 {
                        map_phy_type(net.dot11PhyTypes[0])
                    } else {
                        None
                    };

                    available_entries.push(RawAvailableNetwork {
                        ssid,
                        is_hidden_ssid: decoded_hidden,
                        signal_percent: Some(net.wlanSignalQuality.min(100)),
                        security,
                        cipher,
                        radio_type,
                        interface_name: iface_name.clone(),
                        is_connected,
                    });
                }
            }

            let mut bss_list_ptr: *mut WLAN_BSS_LIST = std::ptr::null_mut();
            let bss_res = unsafe {
                WlanGetNetworkBssList(
                    handle,
                    &iface.InterfaceGuid,
                    None,
                    dot11_BSS_type_any,
                    false,
                    None,
                    &mut bss_list_ptr,
                )
            };

            if bss_res == ERROR_ACCESS_DENIED.0 {
                permission_denied = true;
            } else if bss_res == ERROR_SUCCESS.0 && !bss_list_ptr.is_null() {
                let _bss_guard = WlanMemGuard(bss_list_ptr as *const c_void);
                let count = unsafe { (*bss_list_ptr).dwNumberOfItems as usize };
                let slice = unsafe {
                    std::slice::from_raw_parts((*bss_list_ptr).wlanBssEntries.as_ptr(), count)
                };

                for bss in slice {
                    let ssid_len = (bss.dot11Ssid.uSSIDLength as usize).min(32);
                    let (ssid, is_hidden_ssid) =
                        decode_ssid(&bss.dot11Ssid.ucSSID[..ssid_len]);
                    let privacy_enabled =
                        (bss.usCapabilityInformation as u32 & DOT11_CAPABILITY_INFO_PRIVACY) != 0;
                    bss_entries.push(RawBssObservation {
                        ssid,
                        is_hidden_ssid,
                        bssid: format_mac_bytes(&bss.dot11Bssid),
                        rssi_dbm: bss.lRssi,
                        link_quality: bss.uLinkQuality,
                        center_freq_khz: bss.ulChCenterFrequency,
                        privacy_enabled,
                        radio_type: map_phy_type(bss.dot11BssPhyType),
                        interface_name: iface_name.clone(),
                    });
                }
            }
        }

        let networks = merge_scanned_networks(available_entries, bss_entries, &interfaces);
        let connected_network = networks.iter().find(|n| n.is_connected).cloned();

        let (status, error_message) = if !any_radio_on {
            (
                WifiScanStatus::RadioOff,
                Some("WiFi radio is turned off on all wireless adapters.".to_string()),
            )
        } else if permission_denied && networks.is_empty() {
            (
                WifiScanStatus::PermissionDenied,
                Some("Windows Location permission is required to list nearby WiFi networks. Enable Settings > Privacy & security > Location and retry.".to_string()),
            )
        } else if permission_denied {
            (
                WifiScanStatus::PermissionDenied,
                Some("Nearby WiFi network discovery is restricted by Windows Location permissions. Currently connected WiFi info is still shown.".to_string()),
            )
        } else {
            (WifiScanStatus::Ok, None)
        };

        WifiScanResult {
            status,
            error_message,
            scanned_at,
            source: "windows_wlan_api".to_string(),
            interfaces,
            networks,
            connected_network,
        }
    }
}

#[cfg(not(windows))]
mod platform {
    use crate::wifi::mapper::utc_now_iso;
    use crate::wifi::types::{WifiScanResult, WifiScanStatus};

    pub fn scan_wifi_networks_native(_refresh: bool) -> WifiScanResult {
        WifiScanResult {
            status: WifiScanStatus::UnsupportedEnvironment,
            error_message: Some("Native Windows WLAN scanning is unavailable on this OS.".to_string()),
            scanned_at: utc_now_iso(),
            source: "windows_wlan_api".to_string(),
            interfaces: Vec::new(),
            networks: Vec::new(),
            connected_network: None,
        }
    }
}

pub use platform::scan_wifi_networks_native;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "Requires live Windows WLAN hardware outside sandbox"]
    fn live_windows_hardware_scan() {
        let result = scan_wifi_networks_native(true);
        println!(
            "LIVE_WIFI_SCAN={}",
            serde_json::to_string_pretty(&result).unwrap()
        );
        let ifaces = crate::wifi::detect_local_interfaces_native().unwrap();
        println!(
            "LIVE_INTERFACES={}",
            serde_json::to_string_pretty(&ifaces).unwrap()
        );
    }
}
