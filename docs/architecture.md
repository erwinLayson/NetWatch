# NetWatch Architecture

## System Overview

NetWatch supports two runtime modes inside one unified codebase (`apps/client` + `apps/client/src-tauri`):

### 1. Standalone Mobile / On-Device Mode (Default on Android / iOS)
```text
NetWatch Mobile / Standalone UI (apps/client)
    │  In-App Standalone Engine (IndexedDB + WebCrypto AES-GCM + EventBus)
    ▼
Tauri v2 Rust + Native Mobile Bridge (apps/client/src-tauri)
    ├─► Native Android Kotlin Plugin (WifiManager, ConnectivityManager, TrafficStats, Share)
    ├─► Native iOS Swift Plugin (CaptiveNetwork / NEHotspotNetwork info)
    └─► Cross-Platform Rust Async Probes (TCP/HTTP router probes, CORS-free router HTTP, subnet scan)
    ▼
Active Physical WiFi LAN & Gateway Router
```

### 2. Desktop / Server-Backed Mode
```text
React Dashboard / Tauri Desktop (apps/client)
    │  REST API (/api/v1) + Socket.IO
    ▼
Express Backend (apps/server) ──► SQLite (database/netwatch.db, WAL mode)
    ▲
    │  Authenticated HTTP (/api/v1/agent/*)
Windows Monitoring Agent (apps/agent)
    │  ARP inspection, ICMP ping, TCP probes, DNS reverse lookup, iface counters
    ▼
Active Physical WiFi LAN & Gateway Router
```

## Security Boundaries

- **Frontend isolation in Server mode**: When paired with `apps/server`, the React dashboard never executes OS commands or reads plaintext router credentials.
- **Native LAN isolation in Standalone mode**: Direct router HTTP requests (`router_http_request`) execute through the Rust Tauri bridge restricted to private/loopback/link-local LAN IPv4 addresses, eliminating WebView CORS limitations without exposing arbitrary outbound proxy access.
- **Encrypted router secrets**: Server mode encrypts router credentials with AES-256-GCM (`ROUTER_CREDENTIALS_KEY`); Standalone mode encrypts credentials locally with WebCrypto AES-256-GCM and omits secrets from backups, API responses, and audit logs.
- **Agent authentication**: Desktop agents register with `AGENT_SHARED_SECRET`, receive a per-agent token whose SHA-256 hash is persisted in `agent_instances`, and support token revocation via `POST /api/v1/agent/instances/:id/revoke`.

## Database Schema (SQLite + Drizzle ORM)

13 normalized tables defined in `apps/server/src/db/schema/` (mirrored in the client standalone IndexedDB store):
- `users`
- `routers`, `network_configurations`
- `devices`, `device_connections`, `device_rules`
- `network_metrics`, `device_metrics`
- `network_events`, `audit_logs`
- `agent_instances`, `agent_heartbeats`
- `application_settings`

SQLite runs with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`.
