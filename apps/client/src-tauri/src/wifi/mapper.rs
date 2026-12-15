use std::collections::{HashMap, HashSet};
use std::net::Ipv4Addr;
use std::time::{SystemTime, UNIX_EPOCH};

use super::types::{WifiBand, WifiInterfaceInfo, WifiNetwork};

#[derive(Debug, Clone)]
pub struct RawAvailableNetwork {
    pub ssid: String,
    pub is_hidden_ssid: bool,
    pub signal_percent: Option<u32>,
    pub security: String,
    pub cipher: Option<String>,
    pub radio_type: Option<String>,
    pub interface_name: String,
    pub is_connected: bool,
}

#[derive(Debug, Clone)]
pub struct RawBssObservation {
    pub ssid: String,
    pub is_hidden_ssid: bool,
    pub bssid: Option<String>,
    pub rssi_dbm: i32,
    pub link_quality: u32,
    pub center_freq_khz: u32,
    pub privacy_enabled: bool,
    pub radio_type: Option<String>,
    pub interface_name: String,
}

pub fn utc_now_iso() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hour = rem / 3600;
    let minute = (rem % 3600) / 60;
    let second = rem % 60;

    // Civil date from days since 1970-01-01 (Howard Hinnant algorithm)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let year = y + if m <= 2 { 1 } else { 0 };

    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}Z")
}

pub fn utf16_slice_to_string(buf: &[u16]) -> String {
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..end]).trim().to_string()
}

pub fn decode_ssid(raw: &[u8]) -> (String, bool) {
    let trimmed: Vec<u8> = raw
        .iter()
        .copied()
        .take_while(|&b| b != 0)
        .collect();
    if trimmed.is_empty() {
        return ("<Hidden Network>".to_string(), true);
    }
    let decoded = String::from_utf8_lossy(&trimmed).trim().to_string();
    if decoded.is_empty() {
        ("<Hidden Network>".to_string(), true)
    } else {
        (decoded, false)
    }
}

pub fn format_mac_bytes(bytes: &[u8]) -> Option<String> {
    if bytes.len() < 6 {
        return None;
    }
    let six = &bytes[..6];
    let all_zero = six.iter().all(|&b| b == 0);
    let all_ff = six.iter().all(|&b| b == 0xFF);
    if all_zero || all_ff {
        return None;
    }
    Some(format!(
        "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
        six[0], six[1], six[2], six[3], six[4], six[5]
    ))
}

pub fn freq_khz_to_mhz(freq_khz: u32) -> Option<u32> {
    if freq_khz < 1_000_000 {
        None
    } else {
        Some(freq_khz / 1_000)
    }
}

pub fn freq_mhz_to_band(freq_mhz: u32) -> WifiBand {
    match freq_mhz {
        2400..=2500 => WifiBand::Band24Ghz,
        5000..=5900 => WifiBand::Band5Ghz,
        5925..=7125 => WifiBand::Band6Ghz,
        _ => WifiBand::Unknown,
    }
}

pub fn freq_mhz_to_channel(freq_mhz: u32) -> Option<u32> {
    if freq_mhz == 2484 {
        return Some(14);
    }
    if (2412..=2472).contains(&freq_mhz) {
        return Some((freq_mhz - 2407) / 5);
    }
    if (5160..=5885).contains(&freq_mhz) {
        return Some((freq_mhz - 5000) / 5);
    }
    if (5955..=7115).contains(&freq_mhz) {
        return Some((freq_mhz - 5950) / 5);
    }
    None
}

pub fn rssi_to_signal_percent(rssi_dbm: i32) -> u32 {
    if rssi_dbm <= -100 {
        0
    } else if rssi_dbm >= -50 {
        100
    } else {
        ((rssi_dbm + 100) * 2) as u32
    }
}

pub fn ipv4_and_prefix_to_cidr(ip: Ipv4Addr, prefix_length: u8) -> (String, String) {
    let prefix = prefix_length.min(32);
    let mask_u32: u32 = if prefix == 0 {
        0
    } else {
        !0u32 << (32 - prefix)
    };
    let ip_u32 = u32::from(ip);
    let net_u32 = ip_u32 & mask_u32;
    let mask = Ipv4Addr::from(mask_u32);
    let network = Ipv4Addr::from(net_u32);
    (mask.to_string(), format!("{network}/{prefix}"))
}

pub fn is_virtual_interface_name(name: &str, description: &str) -> bool {
    let combined = format!("{name} {description}").to_ascii_lowercase();
    let virtual_keywords = [
        "vethernet",
        "hyper-v",
        "vmware",
        "virtualbox",
        "loopback",
        "teredo",
        "isatap",
        "6to4",
        "tap-windows",
        "wintun",
        "wireguard",
        "tailscale",
        "bluetooth",
        "wi-fi direct",
        "virtual adapter",
        "npcap",
        "kernel debug",
    ];
    virtual_keywords.iter().any(|kw| combined.contains(kw))
}

pub fn merge_scanned_networks(
    available: Vec<RawAvailableNetwork>,
    bss_entries: Vec<RawBssObservation>,
    interfaces: &[WifiInterfaceInfo],
) -> Vec<WifiNetwork> {
    let connected_ssids: HashMap<String, &WifiInterfaceInfo> = interfaces
        .iter()
        .filter(|i| i.state == "connected")
        .filter_map(|i| i.connected_ssid.as_ref().map(|s| (s.clone(), i)))
        .collect();

    let connected_bssids: HashMap<String, &WifiInterfaceInfo> = interfaces
        .iter()
        .filter(|i| i.state == "connected")
        .filter_map(|i| i.connected_bssid.as_ref().map(|b| (b.clone(), i)))
        .collect();

    // Key is (interface_name, unique_network_key):
    // - Named SSIDs (including manual hidden profiles resolved to a name): "ssid::<name>"
    // - Anonymous hidden BSS entries: "hidden-bss::<bssid>" (keeps each hidden AP separate)
    let mut by_key: HashMap<(String, String), WifiNetwork> = HashMap::new();
    let mut hidden_available_by_iface: HashMap<String, Vec<RawAvailableNetwork>> = HashMap::new();

    for item in available {
        if item.is_hidden_ssid && item.ssid == "<Hidden Network>" {
            hidden_available_by_iface
                .entry(item.interface_name.clone())
                .or_default()
                .push(item);
            continue;
        }

        let key = (item.interface_name.clone(), format!("ssid::{}", item.ssid));
        let conn_iface = connected_ssids.get(&item.ssid).copied();
        let is_connected = item.is_connected || conn_iface.is_some();

        let entry = by_key.entry(key).or_insert_with(|| WifiNetwork {
            ssid: item.ssid.clone(),
            is_hidden_ssid: item.is_hidden_ssid,
            bssid: conn_iface.and_then(|c| c.connected_bssid.clone()),
            bssid_list: Vec::new(),
            signal_percent: item.signal_percent,
            rssi_dbm: None,
            security: item.security.clone(),
            cipher: item.cipher.clone(),
            radio_type: item.radio_type.clone(),
            band: conn_iface.and_then(|c| c.band).unwrap_or(WifiBand::Unknown),
            frequency_mhz: None,
            channel: conn_iface.and_then(|c| c.channel),
            interface_name: item.interface_name.clone(),
            is_connected,
        });

        if is_connected {
            entry.is_connected = true;
        }
        if item.is_hidden_ssid {
            entry.is_hidden_ssid = true;
        }
        if let Some(sig) = item.signal_percent {
            if entry.signal_percent.map_or(true, |cur| sig > cur) {
                entry.signal_percent = Some(sig);
            }
        }
    }

    let mut interfaces_with_hidden_bss: HashSet<String> = HashSet::new();

    for (idx, bss) in bss_entries.into_iter().enumerate() {
        let matched_conn_by_bssid = bss
            .bssid
            .as_ref()
            .and_then(|b| connected_bssids.get(b).copied());

        if bss.is_hidden_ssid {
            interfaces_with_hidden_bss.insert(bss.interface_name.clone());

            // Correlate hidden beacon BSSID onto an active connected named SSID when they share the radio AP
            if let Some(conn) = matched_conn_by_bssid {
                if let Some(conn_ssid) = &conn.connected_ssid {
                    let key = (bss.interface_name.clone(), format!("ssid::{conn_ssid}"));
                    if let Some(existing) = by_key.get_mut(&key) {
                        attach_bss(existing, &bss);
                        continue;
                    }
                }
            }

            // Key unassociated hidden BSS entries by BSSID so multiple nearby hidden APs remain separate
            let bss_key_suffix = bss
                .bssid
                .clone()
                .unwrap_or_else(|| format!("nobss-{idx}"));
            let key = (
                bss.interface_name.clone(),
                format!("hidden-bss::{bss_key_suffix}"),
            );

            let (default_security, default_cipher) = infer_hidden_bss_security(
                bss.privacy_enabled,
                hidden_available_by_iface.get(&bss.interface_name),
            );

            let existing = by_key.entry(key).or_insert_with(|| WifiNetwork {
                ssid: "<Hidden Network>".to_string(),
                is_hidden_ssid: true,
                bssid: None,
                bssid_list: Vec::new(),
                signal_percent: Some(if bss.link_quality > 0 {
                    bss.link_quality.min(100)
                } else {
                    rssi_to_signal_percent(bss.rssi_dbm)
                }),
                rssi_dbm: Some(bss.rssi_dbm),
                security: default_security,
                cipher: default_cipher,
                radio_type: bss.radio_type.clone(),
                band: WifiBand::Unknown,
                frequency_mhz: None,
                channel: None,
                interface_name: bss.interface_name.clone(),
                is_connected: matched_conn_by_bssid.is_some(),
            });

            if matched_conn_by_bssid.is_some() {
                existing.is_connected = true;
            }
            attach_bss(existing, &bss);
            continue;
        }

        let target_ssid = bss.ssid.clone();
        let key = (
            bss.interface_name.clone(),
            format!("ssid::{target_ssid}"),
        );
        let conn_by_ssid = connected_ssids.get(&target_ssid).copied();
        let is_connected = conn_by_ssid.is_some() || matched_conn_by_bssid.is_some();

        let existing = by_key.entry(key).or_insert_with(|| WifiNetwork {
            ssid: target_ssid,
            is_hidden_ssid: false,
            bssid: None,
            bssid_list: Vec::new(),
            signal_percent: Some(if bss.link_quality > 0 {
                bss.link_quality.min(100)
            } else {
                rssi_to_signal_percent(bss.rssi_dbm)
            }),
            rssi_dbm: Some(bss.rssi_dbm),
            security: conn_by_ssid
                .and_then(|c| c.authentication.clone())
                .unwrap_or_else(|| {
                    if bss.privacy_enabled {
                        "Secured".to_string()
                    } else {
                        "Open".to_string()
                    }
                }),
            cipher: conn_by_ssid.and_then(|c| c.cipher.clone()),
            radio_type: bss.radio_type.clone(),
            band: WifiBand::Unknown,
            frequency_mhz: None,
            channel: None,
            interface_name: bss.interface_name.clone(),
            is_connected,
        });

        if is_connected {
            existing.is_connected = true;
        }
        attach_bss(existing, &bss);
    }

    // Fallback when a WLAN driver returns anonymous <Hidden Network> items without BSS entries
    for (iface_name, hidden_items) in hidden_available_by_iface {
        if interfaces_with_hidden_bss.contains(&iface_name) {
            continue;
        }
        for (idx, item) in hidden_items.into_iter().enumerate() {
            let key = (iface_name.clone(), format!("hidden-avail::{idx}"));
            by_key.entry(key).or_insert_with(|| WifiNetwork {
                ssid: item.ssid,
                is_hidden_ssid: true,
                bssid: None,
                bssid_list: Vec::new(),
                signal_percent: item.signal_percent,
                rssi_dbm: None,
                security: item.security,
                cipher: item.cipher,
                radio_type: item.radio_type,
                band: WifiBand::Unknown,
                frequency_mhz: None,
                channel: None,
                interface_name: iface_name.clone(),
                is_connected: item.is_connected,
            });
        }
    }

    // Ensure every actively connected interface appears even if scan cache is stale
    for iface in interfaces.iter().filter(|i| i.state == "connected") {
        if let Some(ssid) = &iface.connected_ssid {
            let key = (iface.name.clone(), format!("ssid::{ssid}"));
            by_key.entry(key).or_insert_with(|| WifiNetwork {
                ssid: ssid.clone(),
                is_hidden_ssid: false,
                bssid: iface.connected_bssid.clone(),
                bssid_list: iface.connected_bssid.iter().cloned().collect(),
                signal_percent: iface.signal_percent,
                rssi_dbm: None,
                security: iface
                    .authentication
                    .clone()
                    .unwrap_or_else(|| "Unknown".to_string()),
                cipher: iface.cipher.clone(),
                radio_type: iface.radio_type.clone(),
                band: iface.band.unwrap_or(WifiBand::Unknown),
                frequency_mhz: None,
                channel: iface.channel,
                interface_name: iface.name.clone(),
                is_connected: true,
            });
        }
    }

    let mut list: Vec<WifiNetwork> = by_key.into_values().collect();
    list.sort_by(|a, b| {
        b.is_connected
            .cmp(&a.is_connected)
            .then_with(|| b.signal_percent.unwrap_or(0).cmp(&a.signal_percent.unwrap_or(0)))
            .then_with(|| a.ssid.to_lowercase().cmp(&b.ssid.to_lowercase()))
            .then_with(|| a.bssid.cmp(&b.bssid))
    });
    list
}

fn infer_hidden_bss_security(
    privacy_enabled: bool,
    iface_hidden_available: Option<&Vec<RawAvailableNetwork>>,
) -> (String, Option<String>) {
    if !privacy_enabled {
        return ("Open".to_string(), None);
    }

    if let Some(items) = iface_hidden_available {
        let secured: Vec<&RawAvailableNetwork> = items
            .iter()
            .filter(|i| !i.security.eq_ignore_ascii_case("Open"))
            .collect();
        if secured.len() == 1 {
            return (secured[0].security.clone(), secured[0].cipher.clone());
        }
    }

    ("Secured".to_string(), None)
}

fn attach_bss(target: &mut WifiNetwork, bss: &RawBssObservation) {
    if let Some(mac) = &bss.bssid {
        if !target.bssid_list.contains(mac) {
            target.bssid_list.push(mac.clone());
        }
        if target.bssid.is_none() || target.rssi_dbm.map_or(false, |cur| bss.rssi_dbm > cur) {
            target.bssid = Some(mac.clone());
        }
    }

    let derived_sig = if bss.link_quality > 0 {
        bss.link_quality.min(100)
    } else {
        rssi_to_signal_percent(bss.rssi_dbm)
    };
    if target.signal_percent.map_or(true, |cur| derived_sig > cur) {
        target.signal_percent = Some(derived_sig);
    }
    if target.rssi_dbm.map_or(true, |cur| bss.rssi_dbm > cur) {
        target.rssi_dbm = Some(bss.rssi_dbm);
    }

    if let Some(mhz) = freq_khz_to_mhz(bss.center_freq_khz) {
        if target.frequency_mhz.is_none() {
            target.frequency_mhz = Some(mhz);
            target.band = freq_mhz_to_band(mhz);
            target.channel = freq_mhz_to_channel(mhz);
        }
    }
    if target.radio_type.is_none() && bss.radio_type.is_some() {
        target.radio_type = bss.radio_type.clone();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_frequency_band_channel_and_cidr_accurately() {
        assert_eq!(freq_khz_to_mhz(2_457_000), Some(2457));
        assert_eq!(freq_mhz_to_band(2457), WifiBand::Band24Ghz);
        assert_eq!(freq_mhz_to_channel(2457), Some(10));
        assert_eq!(freq_mhz_to_band(5180), WifiBand::Band5Ghz);
        assert_eq!(freq_mhz_to_channel(5180), Some(36));

        let (mask, cidr) = ipv4_and_prefix_to_cidr(Ipv4Addr::new(192, 168, 0, 101), 24);
        assert_eq!(mask, "255.255.255.0");
        assert_eq!(cidr, "192.168.0.0/24");
    }

    #[test]
    fn formats_mac_and_decodes_hidden_ssids() {
        assert_eq!(
            format_mac_bytes(&[0x00, 0xeb, 0xd8, 0xba, 0x3f, 0x96]),
            Some("00:EB:D8:BA:3F:96".to_string())
        );
        assert_eq!(format_mac_bytes(&[0; 6]), None);
        assert_eq!(decode_ssid(b""), ("<Hidden Network>".to_string(), true));
        assert_eq!(
            decode_ssid(b"Adjong PrivateWifi\0"),
            ("Adjong PrivateWifi".to_string(), false)
        );
    }

    #[test]
    fn ranks_connected_network_first_and_keeps_distinct_hidden_bssids_separate() {
        let iface = WifiInterfaceInfo {
            name: "Intel Wi-Fi 6 AX201".to_string(),
            description: "Intel Wi-Fi 6 AX201".to_string(),
            guid: "{1234}".to_string(),
            mac_address: Some("E8:F4:08:CE:5C:4D".to_string()),
            state: "connected".to_string(),
            connected_ssid: Some("Adjong PrivateWifi".to_string()),
            connected_bssid: Some("00:EB:D8:BA:3F:96".to_string()),
            band: Some(WifiBand::Band24Ghz),
            channel: Some(10),
            signal_percent: Some(86),
            radio_type: Some("802.11n".to_string()),
            authentication: Some("WPA2-Personal".to_string()),
            cipher: Some("CCMP".to_string()),
        };

        let networks = merge_scanned_networks(
            vec![
                RawAvailableNetwork {
                    ssid: "<Hidden Network>".to_string(),
                    is_hidden_ssid: true,
                    signal_percent: Some(74),
                    security: "WPA2-Personal".to_string(),
                    cipher: Some("CCMP (AES)".to_string()),
                    radio_type: Some("802.11ax".to_string()),
                    interface_name: "Intel Wi-Fi 6 AX201".to_string(),
                    is_connected: false,
                },
                RawAvailableNetwork {
                    ssid: "Adjong PrivateWifi".to_string(),
                    is_hidden_ssid: false,
                    signal_percent: Some(86),
                    security: "WPA2-Personal".to_string(),
                    cipher: Some("CCMP".to_string()),
                    radio_type: Some("802.11n".to_string()),
                    interface_name: "Intel Wi-Fi 6 AX201".to_string(),
                    is_connected: true,
                },
            ],
            vec![
                // Hidden beacon from the connected router AP -> should merge onto Adjong PrivateWifi
                RawBssObservation {
                    ssid: String::new(),
                    is_hidden_ssid: true,
                    bssid: Some("00:EB:D8:BA:3F:96".to_string()),
                    rssi_dbm: -56,
                    link_quality: 86,
                    center_freq_khz: 2_457_000,
                    privacy_enabled: true,
                    radio_type: Some("802.11n".to_string()),
                    interface_name: "Intel Wi-Fi 6 AX201".to_string(),
                },
                // Two distinct unassociated hidden APs -> must stay separate by BSSID
                RawBssObservation {
                    ssid: String::new(),
                    is_hidden_ssid: true,
                    bssid: Some("11:22:33:44:55:AA".to_string()),
                    rssi_dbm: -64,
                    link_quality: 74,
                    center_freq_khz: 5_180_000,
                    privacy_enabled: true,
                    radio_type: Some("802.11ax".to_string()),
                    interface_name: "Intel Wi-Fi 6 AX201".to_string(),
                },
                RawBssObservation {
                    ssid: String::new(),
                    is_hidden_ssid: true,
                    bssid: Some("66:77:88:99:AA:BB".to_string()),
                    rssi_dbm: -78,
                    link_quality: 44,
                    center_freq_khz: 2_412_000,
                    privacy_enabled: false,
                    radio_type: Some("802.11n".to_string()),
                    interface_name: "Intel Wi-Fi 6 AX201".to_string(),
                },
            ],
            &[iface],
        );

        assert_eq!(networks.len(), 3);
        assert_eq!(networks[0].ssid, "Adjong PrivateWifi");
        assert!(networks[0].is_connected);
        assert_eq!(networks[0].rssi_dbm, Some(-56));

        assert_eq!(networks[1].ssid, "<Hidden Network>");
        assert!(networks[1].is_hidden_ssid);
        assert_eq!(networks[1].bssid.as_deref(), Some("11:22:33:44:55:AA"));
        assert_eq!(networks[1].security, "WPA2-Personal");
        assert_eq!(networks[1].channel, Some(36));

        assert_eq!(networks[2].ssid, "<Hidden Network>");
        assert!(networks[2].is_hidden_ssid);
        assert_eq!(networks[2].bssid.as_deref(), Some("66:77:88:99:AA:BB"));
        assert_eq!(networks[2].security, "Open");
        assert_eq!(networks[2].channel, Some(1));
    }
}
