# Windows Monitoring Agent (`apps/agent`)

The NetWatch agent runs independently on Windows to inspect the local physical LAN and send verified measurements to the Express backend.

## Interface Detection
- Uses `systeminformation` to inspect active network interfaces (`interfaceDetector.ts`).
- **Never hardcodes interface index 7**: dynamically filters out disconnected (`operstate !== 'up'`), APIPA (`169.254.x.x`), loopback, and virtual adapters (Hyper-V `vEthernet`, VMware, VirtualBox, WSL, Docker, VPN TUN/TAP) via `VIRTUAL_NAME_PATTERNS` (`config/interfacePatterns.ts`), prioritizing the connected physical WiFi adapter.
- Can be pinned explicitly via `NETWATCH_INTERFACE_NAME` if multiple physical NICs are active.

## LAN Discovery (`discovery/lanScanner.ts`)
1. Bounded-concurrency ICMP ping sweep across the active CIDR subnet (`subnetHosts.utils.ts`).
2. `arp -a` inspection (`arpScanner.ts`), strictly filtered to the `Interface: <localIp>` block so Hyper-V neighbor tables are never mixed with physical LAN results.
3. Lightweight TCP fallback probes (`80, 443, 445, 22`) for ARP neighbors that suppress ICMP.
4. Timeout-bounded reverse DNS (`hostnameResolver.ts`) and local OUI prefix lookup (`ouiLookup.ts`). Missing data is left `null` rather than fabricated.

## Connectivity & Bandwidth Monitoring
- `connectivityMonitor.ts`: Multi-packet ping probes to both the local gateway (`targetType: 'gateway'`) and multiple external targets (`NETWATCH_EXTERNAL_TARGETS`, default `1.1.1.1,8.8.8.8`).
- `trafficCollector.ts`: Samples host-interface `rx_bytes` and `tx_bytes` counters and calculates rates (`rxRateBps`, `txRateBps`) labeled explicitly as `host_interface:<iface>`.

## Recovery & Logging
- `BackendClient` (`communication/backendClient.ts`) automatically re-registers with `AGENT_SHARED_SECRET` if an API request returns HTTP `401` (e.g., after server restart or token rotation).
- Structured JSON logs are written to stdout and rotated in `logs/agent.log` (5 MB rotation threshold).
