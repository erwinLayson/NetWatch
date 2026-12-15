# NetWatch REST & WebSocket API

Base URL: `/api/v1`

All protected routes require `Authorization: Bearer <jwt>`. Administrative operations require `role === 'admin'`.

## Authentication
- `POST /auth/login` — Authenticate with email/password, returns `{ token, user }`.
- `POST /auth/logout` — Authenticated logout endpoint.
- `GET /auth/me` — Returns current authenticated user profile.

## Network & Telemetry
- `GET /network/overview` — Aggregated connectivity, router, agent, device counts, bandwidth, and recent events.
- `GET /network/status` — Compact connectivity summary.
- `GET /network/configuration` — Active LAN configuration (`ssid`, `gatewayIp`, `subnetCidr`, `dnsServersJson`).
- `PATCH /network/configuration` *(admin)* — Update active LAN configuration.
- `GET /network/metrics?minutes=60` — Separated local gateway vs. external internet stats and time series.
- `GET /network/uptime` — 24h availability summary.
- `GET /network/bandwidth?minutes=1440` — Bandwidth rates, 24h/30d totals, coverage (`router_wan` | `host_interface` | `unavailable`), and `perDeviceSupported`.

## Devices
- `GET /devices?filter=all|online|offline|unknown|trusted` — List discovered devices.
- `GET /devices/:id` — Single device details.
- `PATCH /devices/:id` *(admin)* — Update `customName`, `deviceType`, `notes`, or `isTrusted`.
- `GET /devices/:id/history` — Connection history (`device_connections`).
- `GET /devices/:id/metrics` — Per-device metrics (`device_metrics`).
- `POST /devices/:id/trust` *(admin)* — Mark device trusted.
- `DELETE /devices/:id/trust` *(admin)* — Remove device trust.

## Router & Access Control
- `GET /router/status` — Live/cached router status and `capabilities`.
- `POST /router/probe` *(admin)* — Passive HTTP/HTTPS reachability and banner inspection.
- `PATCH /router/configuration` *(admin)* — Update router metadata, adapter type, and encrypted credentials.
- `GET /router/capabilities` — Adapter capability flags.
- `GET /router/devices` — Router-reported connected devices (when supported by adapter).
- `GET /router/rules` — Device management rule history (`device_rules`).
- `GET /router/audit-logs` — Management and probe audit logs (`audit_logs`).
- `POST /router/devices/:id/block` *(admin)* — Attempt verified router-side blocking (returns `501` when unsupported).
- `POST /router/devices/:id/unblock` *(admin)* — Attempt verified router-side unblocking (returns `501` when unsupported).

## Events & Settings
- `GET /events?eventType=&from=&to=&limit=100` — Chronological network events.
- `GET /settings` / `PATCH /settings` *(admin)* — Application settings key/value store.
- `GET /settings/monitoring` / `PATCH /settings/monitoring` *(admin)* — Polling intervals, external targets, and retention days.
- `POST /settings/backup` *(admin)* — Trigger an immediate SQLite online backup.

## Agent Endpoints
- `POST /agent/register` *(header `x-agent-secret`)* — Register agent and issue bearer token.
- `POST /agent/heartbeat` *(agent bearer token)* — Submit interface and uptime heartbeat.
- `POST /agent/discovery` *(agent bearer token)* — Submit LAN device discovery batch.
- `POST /agent/metrics` *(agent bearer token)* — Submit gateway/external ping and host-interface traffic metrics.
- `POST /agent/events` *(agent bearer token)* — Submit agent-observed network events.
- `GET /agent/instances` *(user JWT)* — List registered agents.
- `POST /agent/instances/:id/revoke` *(admin JWT)* — Revoke an agent's bearer token.

## Socket.IO Events
Authenticated via `socket.handshake.auth.token` (JWT):
`device:discovered`, `device:online`, `device:offline`, `network:metrics`, `network:disconnected`, `network:restored`, `router:status`, `agent:connected`, `agent:disconnected`, `management:completed`, `management:failed`.
