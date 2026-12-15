# NetWatch Architecture

## System Overview

```text
React Dashboard (apps/client)
    │  REST API (/api/v1) + Authenticated Socket.IO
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

- **Frontend isolation**: The React dashboard never executes OS commands, never scans the LAN directly, and never receives plaintext router credentials.
- **Backend persistence**: Only the Express server reads and writes `database/netwatch.db`.
- **Encrypted router secrets**: Optional router admin credentials are encrypted at rest with AES-256-GCM (`ROUTER_CREDENTIALS_KEY`) and omitted from API responses and audit logs.
- **Agent authentication**: Agents register with `AGENT_SHARED_SECRET`, receive a per-agent token whose SHA-256 hash is persisted in `agent_instances`, and support token revocation via `POST /api/v1/agent/instances/:id/revoke`.

## Database Schema (SQLite + Drizzle ORM)

13 normalized tables defined in `apps/server/src/db/schema/`:
- `users`
- `routers`, `network_configurations`
- `devices`, `device_connections`, `device_rules`
- `network_metrics`, `device_metrics`
- `network_events`, `audit_logs`
- `agent_instances`, `agent_heartbeats`
- `application_settings`

SQLite runs with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`.
