#[cfg(windows)]
mod platform {
    use std::ffi::CStr;
    use std::net::Ipv4Addr;

    use windows::Win32::Foundation::{ERROR_BUFFER_OVERFLOW, ERROR_SUCCESS};
    use windows::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GAA_FLAG_INCLUDE_GATEWAYS, GAA_FLAG_INCLUDE_PREFIX,
        IP_ADAPTER_ADDRESSES_LH,
    };
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows::Win32::Networking::WinSock::{AF_INET, SOCKADDR, SOCKADDR_IN};

    use crate::wifi::mapper::{
        format_mac_bytes, ipv4_and_prefix_to_cidr, is_virtual_interface_name,
    };
    use crate::wifi::types::LocalNetworkInterface;

    unsafe fn utf16_ptr_to_string(ptr: windows::core::PWSTR) -> String {
        if ptr.is_null() {
            return String::new();
        }
        ptr.to_string().unwrap_or_default().trim().to_string()
    }

    pub(crate) fn sockaddr_raw_ipv4_to_addr(raw: u32) -> Ipv4Addr {
        // WinSock IN_ADDR.S_addr stores bytes in network (big-endian) byte order in memory;
        // native memory bytes `[b0, b1, b2, b3]` correspond directly to `b0.b1.b2.b3`.
        Ipv4Addr::from(raw.to_ne_bytes())
    }

    unsafe fn sockaddr_to_ipv4(sockaddr_ptr: *const SOCKADDR) -> Option<Ipv4Addr> {
        if sockaddr_ptr.is_null() {
            return None;
        }
        let family = (*sockaddr_ptr).sa_family;
        if family != AF_INET {
            return None;
        }
        let addr_in = &*(sockaddr_ptr as *const SOCKADDR_IN);
        let raw = unsafe { addr_in.sin_addr.S_un.S_addr };
        Some(sockaddr_raw_ipv4_to_addr(raw))
    }

    pub fn detect_local_interfaces_native() -> Result<Vec<LocalNetworkInterface>, String> {
        let flags = GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_INCLUDE_PREFIX;
        let mut buf_len: u32 = 32 * 1024;
        let mut buffer = vec![0u8; buf_len as usize];

        let mut res = unsafe {
            GetAdaptersAddresses(
                AF_INET.0 as u32,
                flags,
                None,
                Some(buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
                &mut buf_len,
            )
        };

        if res == ERROR_BUFFER_OVERFLOW.0 {
            buffer.resize(buf_len as usize, 0);
            res = unsafe {
                GetAdaptersAddresses(
                    AF_INET.0 as u32,
                    flags,
                    None,
                    Some(buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
                    &mut buf_len,
                )
            };
        }

        if res != ERROR_SUCCESS.0 {
            return Err(format!("GetAdaptersAddresses failed with error {res}"));
        }

        let mut interfaces = Vec::new();
        let mut current = buffer.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;

        while !current.is_null() {
            let adapter = unsafe { &*current };
            let friendly_name = unsafe { utf16_ptr_to_string(adapter.FriendlyName) };
            let description = unsafe { utf16_ptr_to_string(adapter.Description) };
            let adapter_id = if adapter.AdapterName.is_null() {
                String::new()
            } else {
                unsafe { CStr::from_ptr(adapter.AdapterName.0 as *const i8) }
                    .to_string_lossy()
                    .to_string()
            };

            let name = if friendly_name.is_empty() {
                adapter_id
            } else {
                friendly_name
            };

            let is_wireless = adapter.IfType == 71; // IF_TYPE_IEEE80211
            let interface_type = if is_wireless {
                "wifi"
            } else if adapter.IfType == 6 {
                "ethernet"
            } else {
                "other"
            }
            .to_string();

            let is_up = adapter.OperStatus == IfOperStatusUp;
            let is_virtual =
                adapter.IfType == 24 || is_virtual_interface_name(&name, &description);

            let mac_address = if adapter.PhysicalAddressLength >= 6 {
                format_mac_bytes(&adapter.PhysicalAddress[..6])
            } else {
                None
            };

            let mut ipv4_address: Option<String> = None;
            let mut prefix_length: Option<u8> = None;
            let mut subnet_mask: Option<String> = None;
            let mut subnet_cidr: Option<String> = None;

            let mut unicast_ptr = adapter.FirstUnicastAddress;
            while !unicast_ptr.is_null() {
                let unicast = unsafe { &*unicast_ptr };
                if let Some(ip) = unsafe { sockaddr_to_ipv4(unicast.Address.lpSockaddr) } {
                    let octets = ip.octets();
                    if octets[0] != 127 && !(octets[0] == 169 && octets[1] == 254) {
                        let prefix = unicast.OnLinkPrefixLength;
                        let (mask, cidr) = ipv4_and_prefix_to_cidr(ip, prefix);
                        ipv4_address = Some(ip.to_string());
                        prefix_length = Some(prefix);
                        subnet_mask = Some(mask);
                        subnet_cidr = Some(cidr);
                        break;
                    }
                }
                unicast_ptr = unicast.Next;
            }

            let mut gateway_ip: Option<String> = None;
            let mut gw_ptr = adapter.FirstGatewayAddress;
            while !gw_ptr.is_null() {
                let gw = unsafe { &*gw_ptr };
                if let Some(ip) = unsafe { sockaddr_to_ipv4(gw.Address.lpSockaddr) } {
                    gateway_ip = Some(ip.to_string());
                    break;
                }
                gw_ptr = gw.Next;
            }

            let mut dns_servers = Vec::new();
            let mut dns_ptr = adapter.FirstDnsServerAddress;
            while !dns_ptr.is_null() {
                let dns = unsafe { &*dns_ptr };
                if let Some(ip) = unsafe { sockaddr_to_ipv4(dns.Address.lpSockaddr) } {
                    let s = ip.to_string();
                    if !dns_servers.contains(&s) {
                        dns_servers.push(s);
                    }
                }
                dns_ptr = dns.Next;
            }

            if ipv4_address.is_some() || (is_wireless && !is_virtual) {
                interfaces.push(LocalNetworkInterface {
                    name,
                    description,
                    interface_type,
                    mac_address,
                    ipv4_address,
                    prefix_length,
                    subnet_mask,
                    subnet_cidr,
                    gateway_ip,
                    dns_servers,
                    is_up,
                    is_wireless,
                    is_virtual,
                });
            }

            current = adapter.Next;
        }

        // Prioritize active connected physical Wi-Fi, then physical Ethernet, then virtual adapters
        interfaces.sort_by(|a, b| {
            a.is_virtual
                .cmp(&b.is_virtual)
                .then_with(|| b.is_up.cmp(&a.is_up))
                .then_with(|| b.gateway_ip.is_some().cmp(&a.gateway_ip.is_some()))
                .then_with(|| b.is_wireless.cmp(&a.is_wireless))
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(interfaces)
    }
}

#[cfg(not(windows))]
mod platform {
    use crate::wifi::types::LocalNetworkInterface;

    pub fn detect_local_interfaces_native() -> Result<Vec<LocalNetworkInterface>, String> {
        Ok(Vec::new())
    }
}

pub use platform::detect_local_interfaces_native;

#[cfg(all(test, windows))]
mod tests {
    use std::net::Ipv4Addr;

    #[test]
    fn decodes_winsock_network_byte_order_ipv4_correctly() {
        // Memory bytes [192, 168, 0, 1] represented as native u32
        let raw = u32::from_ne_bytes([192, 168, 0, 1]);
        assert_eq!(
            super::platform::sockaddr_raw_ipv4_to_addr(raw),
            Ipv4Addr::new(192, 168, 0, 1)
        );
    }
}
