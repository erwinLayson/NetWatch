use serde::Serialize;
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::net::TcpStream;
use tokio::sync::Semaphore;
use tokio::time::timeout;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RouterEndpointProbeResult {
    pub ip_address: String,
    pub http_admin_reachable: bool,
    pub https_admin_reachable: bool,
    pub latency_ms: Option<u64>,
    pub server_header: Option<String>,
    pub html_snippet: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeHttpResponse {
    pub status: u16,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeDiscoveredHost {
    pub ip_address: String,
    pub mac_address: Option<String>,
    pub latency_ms: Option<u64>,
    pub discovery_method: String,
    pub open_ports: Vec<u16>,
    pub reachable: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeTargetProbe {
    pub target: String,
    pub target_type: String,
    pub is_reachable: bool,
    pub latency_ms: Option<f64>,
    pub packet_loss_percent: f64,
    pub measurement_source: String,
}

async fn check_tcp_port(ip: IpAddr, port: u16, wait_ms: u64) -> (bool, Option<u64>) {
    let addr = SocketAddr::new(ip, port);
    let started = Instant::now();
    match timeout(Duration::from_millis(wait_ms), TcpStream::connect(addr)).await {
        Ok(Ok(_)) => (true, Some(started.elapsed().as_millis().max(1) as u64)),
        _ => (false, None),
    }
}

fn is_allowed_lan_target(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_private() || v4.is_loopback() || v4.is_link_local()
        }
        IpAddr::V6(v6) => v6.is_loopback(),
    }
}

fn build_lan_http_client(timeout_ms: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_millis(timeout_ms.clamp(500, 15000)))
        .redirect(reqwest::redirect::Policy::none())
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|e| format!("Failed to construct HTTP client: {e}"))
}

#[tauri::command]
pub async fn probe_router_endpoint(
    ip_address: String,
    http_port: Option<u16>,
    https_port: Option<u16>,
) -> Result<RouterEndpointProbeResult, String> {
    let parsed_ip: Ipv4Addr = ip_address
        .trim()
        .parse()
        .map_err(|_| format!("Invalid router IPv4 address: {ip_address}"))?;

    let http_p = http_port.unwrap_or(80);
    let https_p = https_port.unwrap_or(443);
    let ip = IpAddr::V4(parsed_ip);

    let http_handle = tokio::spawn(check_tcp_port(ip, http_p, 2000));
    let https_handle = tokio::spawn(check_tcp_port(ip, https_p, 2000));
    let (http_open, http_lat) = http_handle.await.unwrap_or((false, None));
    let (https_open, https_lat) = https_handle.await.unwrap_or((false, None));

    let mut server_header: Option<String> = None;
    let mut html_snippet: Option<String> = None;

    if http_open || https_open {
        if let Ok(client) = build_lan_http_client(2200) {
            let url = if http_open {
                if http_p == 80 {
                    format!("http://{parsed_ip}/")
                } else {
                    format!("http://{parsed_ip}:{http_p}/")
                }
            } else if https_p == 443 {
                format!("https://{parsed_ip}/")
            } else {
                format!("https://{parsed_ip}:{https_p}/")
            };

            if let Ok(res) = client.get(&url).send().await {
                server_header = res
                    .headers()
                    .get("server")
                    .and_then(|v| v.to_str().ok())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());

                if let Ok(body) = res.text().await {
                    let trimmed: String = body.chars().take(8192).collect();
                    if !trimmed.is_empty() {
                        html_snippet = Some(trimmed);
                    }
                }
            }
        }
    }

    Ok(RouterEndpointProbeResult {
        ip_address: parsed_ip.to_string(),
        http_admin_reachable: http_open,
        https_admin_reachable: https_open,
        latency_ms: http_lat.or(https_lat),
        server_header,
        html_snippet,
    })
}

#[tauri::command]
pub async fn router_http_request(
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<NativeHttpResponse, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|e| format!("Invalid URL: {e}"))?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("Only HTTP and HTTPS schemes are permitted.".to_string());
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| "URL must include a host address.".to_string())?;
    let host_ip: IpAddr = host
        .parse()
        .map_err(|_| "Router requests require a local/private IP address.".to_string())?;

    if !is_allowed_lan_target(host_ip) {
        return Err("Router HTTP bridge only permits private LAN or loopback addresses.".to_string());
    }

    let client = build_lan_http_client(timeout_ms.unwrap_or(4500))?;
    let req_method = match method
        .unwrap_or_else(|| "POST".to_string())
        .to_ascii_uppercase()
        .as_str()
    {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        other => return Err(format!("Unsupported HTTP method: {other}")),
    };

    let mut req = client.request(req_method, parsed);
    if let Some(hdrs) = headers {
        for (k, v) in hdrs {
            req = req.header(&k, &v);
        }
    }
    if let Some(b) = body {
        req = req.body(b);
    }

    let res = req
        .send()
        .await
        .map_err(|e| format!("Router HTTP request failed: {e}"))?;

    let status = res.status().as_u16();
    let text = res
        .text()
        .await
        .map_err(|e| format!("Failed reading router response body: {e}"))?;

    Ok(NativeHttpResponse { status, text })
}

fn enumerate_subnet_ipv4(cidr: &str, max_hosts: usize) -> Vec<Ipv4Addr> {
    let Some((net_str, prefix_str)) = cidr.split_once('/') else {
        return Vec::new();
    };
    let Ok(base_ip) = net_str.trim().parse::<Ipv4Addr>() else {
        return Vec::new();
    };
    let Ok(prefix) = prefix_str.trim().parse::<u32>() else {
        return Vec::new();
    };
    if !(8..=30).contains(&prefix) {
        return Vec::new();
    }

    let host_bits = 32 - prefix;
    let total_addrs = 1u64 << host_bits;
    let mask = !0u32 << host_bits;
    let network = u32::from(base_ip) & mask;
    let usable = total_addrs.saturating_sub(2).min(max_hosts as u64) as u32;

    (1..=usable).map(|i| Ipv4Addr::from(network + i)).collect()
}

fn read_proc_arp_table() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Ok(contents) = std::fs::read_to_string("/proc/net/arp") else {
        return map;
    };
    for line in contents.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() >= 4 {
            let ip = cols[0];
            let mac = cols[3].to_ascii_uppercase();
            if mac.len() == 17 && mac != "00:00:00:00:00:00" && mac != "FF:FF:FF:FF:FF:FF" {
                map.insert(ip.to_string(), mac);
            }
        }
    }
    map
}

#[tauri::command]
pub async fn scan_lan_subnet(
    subnet_cidr: String,
    local_ip: Option<String>,
    gateway_ip: Option<String>,
    max_hosts: Option<usize>,
) -> Result<Vec<NativeDiscoveredHost>, String> {
    let cap = max_hosts.unwrap_or(254).clamp(1, 254);
    let hosts = enumerate_subnet_ipv4(&subnet_cidr, cap);
    if hosts.is_empty() {
        return Ok(Vec::new());
    }

    let probe_ports: [u16; 7] = [80, 443, 62078, 8008, 445, 22, 8080];
    let semaphore = Arc::new(Semaphore::new(48));
    let mut handles = Vec::with_capacity(hosts.len());

    for host in hosts {
        let sem = Arc::clone(&semaphore);
        let local_match = local_ip.as_deref() == Some(&host.to_string());
        let gw_match = gateway_ip.as_deref() == Some(&host.to_string());

        handles.push(tokio::spawn(async move {
            let _permit = sem.acquire().await.ok()?;
            if local_match {
                return Some(NativeDiscoveredHost {
                    ip_address: host.to_string(),
                    mac_address: None,
                    latency_ms: Some(1),
                    discovery_method: "self".to_string(),
                    open_ports: Vec::new(),
                    reachable: true,
                });
            }

            let mut open_ports = Vec::new();
            let mut responded_rst = false;
            let mut best_latency: Option<u64> = None;

            for port in probe_ports {
                let addr = SocketAddr::new(IpAddr::V4(host), port);
                let started = Instant::now();
                match timeout(Duration::from_millis(if gw_match { 450 } else { 240 }), TcpStream::connect(addr)).await {
                    Ok(Ok(_)) => {
                        let ms = started.elapsed().as_millis().max(1) as u64;
                        best_latency = Some(best_latency.map_or(ms, |b| b.min(ms)));
                        open_ports.push(port);
                        // Once we find an open port (plus check 80/443 if needed), stop early for non-gateway
                        if open_ports.len() >= 2 {
                            break;
                        }
                    }
                    Ok(Err(err)) if err.kind() == std::io::ErrorKind::ConnectionRefused => {
                        let ms = started.elapsed().as_millis().max(1) as u64;
                        best_latency = Some(best_latency.map_or(ms, |b| b.min(ms)));
                        responded_rst = true;
                        // A TCP RST immediately confirms host is alive on the LAN
                        break;
                    }
                    _ => {}
                }
            }

            if !open_ports.is_empty() || responded_rst {
                Some(NativeDiscoveredHost {
                    ip_address: host.to_string(),
                    mac_address: None,
                    latency_ms: best_latency,
                    discovery_method: "tcp".to_string(),
                    open_ports,
                    reachable: true,
                })
            } else {
                None
            }
        }));
    }

    let arp_table = read_proc_arp_table();
    let mut results = Vec::new();
    for handle in handles {
        if let Ok(Some(mut item)) = handle.await {
            if let Some(mac) = arp_table.get(&item.ip_address) {
                item.mac_address = Some(mac.clone());
            }
            results.push(item);
        }
    }

    // Include any additional ARP neighbors discovered even if TCP ports dropped packets
    for (ip, mac) in arp_table {
        if !results.iter().any(|r| r.ip_address == ip) {
            results.push(NativeDiscoveredHost {
                ip_address: ip,
                mac_address: Some(mac),
                latency_ms: None,
                discovery_method: "arp".to_string(),
                open_ports: Vec::new(),
                reachable: false,
            });
        }
    }

    Ok(results)
}

async fn probe_host_samples(host: &str, ports: &[u16], samples: usize, timeout_ms: u64) -> (bool, Option<f64>, f64) {
    let Ok(ip) = host.trim().parse::<IpAddr>() else {
        return (false, None, 100.0);
    };

    let mut successes = 0usize;
    let mut latencies = Vec::new();

    for _ in 0..samples {
        let mut hit = None;
        for &port in ports {
            let addr = SocketAddr::new(ip, port);
            let started = Instant::now();
            match timeout(Duration::from_millis(timeout_ms), TcpStream::connect(addr)).await {
                Ok(Ok(_)) => {
                    hit = Some(started.elapsed().as_secs_f64() * 1000.0);
                    break;
                }
                Ok(Err(e)) if e.kind() == std::io::ErrorKind::ConnectionRefused => {
                    hit = Some(started.elapsed().as_secs_f64() * 1000.0);
                    break;
                }
                _ => {}
            }
        }
        if let Some(ms) = hit {
            successes += 1;
            latencies.push(ms);
        }
    }

    let is_reachable = successes > 0;
    let packet_loss = (((samples - successes) as f64) / (samples as f64)) * 100.0;
    let avg_latency = if latencies.is_empty() {
        None
    } else {
        let sum: f64 = latencies.iter().sum();
        Some((sum / (latencies.len() as f64) * 100.0).round() / 100.0)
    };

    (is_reachable, avg_latency, (packet_loss * 100.0).round() / 100.0)
}

#[tauri::command]
pub async fn probe_connectivity_targets(
    gateway_ip: Option<String>,
    external_targets: Vec<String>,
) -> Result<Vec<NativeTargetProbe>, String> {
    let mut probes = Vec::new();
    let source_prefix = if cfg!(target_os = "android") {
        "mobile_tcp"
    } else if cfg!(target_os = "ios") {
        "ios_tcp"
    } else {
        "native_tcp"
    };

    if let Some(gw) = gateway_ip.filter(|s| !s.trim().is_empty()) {
        let (reachable, latency_ms, loss) = probe_host_samples(&gw, &[80, 443, 53], 3, 800).await;
        probes.push(NativeTargetProbe {
            target: gw,
            target_type: "gateway".to_string(),
            is_reachable: reachable,
            latency_ms,
            packet_loss_percent: loss,
            measurement_source: format!("{source_prefix}:gateway"),
        });
    }

    for target in external_targets.into_iter().take(6) {
        let trimmed = target.trim().to_string();
        if trimmed.is_empty() {
            continue;
        }
        let (reachable, latency_ms, loss) = probe_host_samples(&trimmed, &[443, 53, 80], 3, 1000).await;
        probes.push(NativeTargetProbe {
            target: trimmed,
            target_type: "external_dns".to_string(),
            is_reachable: reachable,
            latency_ms,
            packet_loss_percent: loss,
            measurement_source: format!("{source_prefix}:external"),
        });
    }

    Ok(probes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enumerates_ipv4_subnet_cleanly() {
        let hosts = enumerate_subnet_ipv4("192.168.0.0/24", 10);
        assert_eq!(hosts.len(), 10);
        assert_eq!(hosts[0], Ipv4Addr::new(192, 168, 0, 1));
    }

    #[test]
    fn enforces_private_lan_target_restriction() {
        assert!(is_allowed_lan_target(IpAddr::V4(Ipv4Addr::new(192, 168, 0, 1))));
        assert!(is_allowed_lan_target(IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1))));
        assert!(!is_allowed_lan_target(IpAddr::V4(Ipv4Addr::new(8, 8, 8, 8))));
    }
}
