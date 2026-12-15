# NetWatch — WiFi Network Monitoring & Management System

NetWatch is a local WiFi and LAN monitoring and management system built for Windows environments using a pnpm workspace monorepo.

## Components

- **React Dashboard (`apps/client`)**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, Socket.IO Client, React Hook Form + Zod.
- **Express Backend (`apps/server`)**: Node.js, Express, TypeScript, Socket.IO, JWT + bcrypt, Helmet, CORS, rate limiting, `better-sqlite3`, and Drizzle ORM.
- **Windows Monitoring Agent (`apps/agent`)**: Standalone Node.js + TypeScript service using `systeminformation`, Windows `arp -a`, ICMP ping, TCP probes, and reverse DNS.
- **Shared Package (`packages/shared`)**: Shared TypeScript types, Zod schemas, constants, and MAC address normalization.
- **SQLite Database (`database/netwatch.db`)**: Persistent SQLite database in WAL mode with foreign keys enabled, Drizzle migrations, automated daily backups, and retention pruning.

## Quick Start

1. **Install dependencies**:
   ```powershell
   pnpm install
   ```
2. **Configure environment**:
   Copy `.env.example` to `.env` and update secrets (`JWT_SECRET`, `AGENT_SHARED_SECRET`, `ROUTER_CREDENTIALS_KEY`, `ADMIN_PASSWORD`).
3. **Initialize SQLite database**:
   ```powershell
   pnpm build
   pnpm db:migrate
   pnpm db:seed
   ```
4. **Run in development** (3 terminals or `pnpm dev`):
   - Server: `pnpm dev:server` (`http://localhost:3001`)
   - Client: `pnpm dev:client` (`http://localhost:5173`)
   - Agent: `pnpm dev:agent`
5. **Sign in**:
   Open `http://localhost:5173` and log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` (default seed: `admin@netwatch.local` / `ChangeMe123!`).

## Production Build & Windows Startup

```powershell
pnpm build
pnpm test
```

See [docs/setup.md](docs/setup.md) for Windows Scheduled Task registration scripts (`scripts/windows/*.ps1`), SQLite backup/recovery, and troubleshooting.

## Documentation

- [Architecture](docs/architecture.md)
- [Setup & Deployment](docs/setup.md)
- [REST & WebSocket API](docs/api.md)
- [Windows Monitoring Agent](docs/agent.md)
- [Router Integration Guide](docs/router-integration.md)
