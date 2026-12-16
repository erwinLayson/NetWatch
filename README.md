# NetWatch — WiFi Network Monitoring & Management System

NetWatch is a local WiFi and LAN monitoring and management system built with a pnpm workspace monorepo, supporting **Desktop (Windows + Tauri)**, **Web**, and **Full Standalone Mobile App (Android / iOS via Tauri v2)**.

## Components

- **React + Tauri App (`apps/client` & `apps/client/src-tauri`)**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, Socket.IO Client, React Hook Form + Zod, plus Tauri v2 Desktop & Mobile (`netwatch-mobile` Kotlin/Swift plugin + Rust async LAN/router probes).
- **Standalone On-Device Engine (`apps/client/src/standalone`)**: Runs completely standalone on mobile (or desktop/web) with IndexedDB persistence, WebCrypto AES-GCM credential encryption, native WiFi/interface scanning, LAN host probing, gateway/internet latency monitoring, and direct router management (including MERCUSYS MW301R) — plus an optional Settings switch to pair with a remote NetWatch server.
- **Express Backend (`apps/server`)**: Node.js, Express, TypeScript, Socket.IO, Helmet, CORS, rate limiting, `better-sqlite3`, and Drizzle ORM.
- **Windows Monitoring Agent (`apps/agent`)**: Standalone Node.js + TypeScript service using `systeminformation`, Windows `arp -a`, ICMP ping, TCP probes, and reverse DNS.
- **Shared Package (`packages/shared`)**: Shared TypeScript types, Zod schemas, constants, OUI lookup, subnet utilities, router banner classifier, and MW301R protocol modules.
- **SQLite Database (`database/netwatch.db`)**: Persistent SQLite database in WAL mode with foreign keys enabled, Drizzle migrations, automated daily backups, and retention pruning.

## Quick Start

1. **Install dependencies**:
   ```powershell
   pnpm install
   ```
2. **Configure environment** (for Server/Agent mode):
   Copy `.env.example` to `.env` and update secrets (`AGENT_SHARED_SECRET`, `ROUTER_CREDENTIALS_KEY`).
3. **Initialize SQLite database** (for Server/Agent mode):
   ```powershell
   pnpm build
   pnpm db:migrate
   pnpm db:seed
   ```
4. **Run in development**:
   - Web + Server + Agent: `pnpm dev`
   - Desktop app: `pnpm dev:desktop`
   - Android mobile app (after `pnpm mobile:android:init`): `pnpm mobile:android:dev`

## Production Build & Tests

```powershell
pnpm build
pnpm test
pnpm mobile:android:build
```

See [docs/setup.md](docs/setup.md) for mobile Android/iOS build setup, Windows Scheduled Task scripts (`scripts/windows/*.ps1`), SQLite backup/recovery, and troubleshooting.

## Documentation

- [Architecture](docs/architecture.md)
- [Setup & Deployment](docs/setup.md)
- [REST & WebSocket API](docs/api.md)
- [Windows Monitoring Agent](docs/agent.md)
- [Router Integration Guide](docs/router-integration.md)
- [Android In-App Updates](docs/android-updates.md)
