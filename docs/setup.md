# Setup, Build, and Deployment Guide

## Prerequisites

- **OS**: Windows 10 / Windows 11 (or macOS for iOS builds)
- **Node.js**: `>= 20.0.0` (verified on `v24.18.0`)
- **pnpm**: `>= 9.0.0` (verified on `v11.17.0`)
- **Mobile Builds (Android)**: JDK 21, Android SDK (`platforms;android-35` / `android-36`, `build-tools;36.0.0`), Android NDK (`27.2.12479018`), and Rust targets (`aarch64-linux-android`, `armv7-linux-androideabi`, `i686-linux-android`, `x86_64-linux-android`).

## Environment Variables

Copy `.env.example` to `.env` in the repository root:

| Variable | Description | Default |
|---|---|---|
| `NODE_ENV` | Runtime environment (`development`, `production`, `test`) | `development` |
| `PORT` | Express backend HTTP port | `3001` |
| `CORS_ORIGIN` | Allowed frontend origin | `http://localhost:5173` |
| `LOG_LEVEL` | Server log verbosity (`debug`, `info`, `warn`, `error`) | `info` |
| `DATABASE_PATH` | Persistent SQLite file path | `./database/netwatch.db` |
| `JWT_SECRET` | Secret for signing user JWTs (min 16 chars) | Dev fallback |
| `JWT_EXPIRES_IN` | JWT lifetime | `12h` |
| `AGENT_SHARED_SECRET` | Bootstrap secret for agent registration | Dev fallback |
| `ROUTER_CREDENTIALS_KEY` | Key used for AES-256-GCM router credential encryption | Dev fallback |
| `ADMIN_EMAIL` | Initial seeded administrator email | `admin@netwatch.local` |
| `ADMIN_PASSWORD` | Initial seeded administrator password | `ChangeMe123!` |
| `ADMIN_NAME` | Initial seeded administrator display name | `Network Administrator` |
| `VITE_API_BASE_URL` | Frontend API base URL | `http://localhost:3001/api/v1` |
| `VITE_SOCKET_URL` | Frontend Socket.IO server URL | `http://localhost:3001` |
| `NETWATCH_SERVER_URL` | Agent target backend URL | `http://localhost:3001` |
| `NETWATCH_AGENT_NAME` | Display name for this agent instance | Hostname-based |
| `NETWATCH_AGENT_TOKEN` | Optional pre-issued agent token | Auto-registered |
| `NETWATCH_INTERFACE_NAME` | Optional explicit interface name override | Auto-detected |
| `NETWATCH_DISCOVERY_INTERVAL_SEC` | LAN discovery scan interval (seconds) | `60` |
| `NETWATCH_AVAILABILITY_INTERVAL_SEC` | Gateway & external probe interval (seconds) | `30` |
| `NETWATCH_HEARTBEAT_INTERVAL_SEC` | Agent heartbeat interval (seconds) | `15` |
| `NETWATCH_EXTERNAL_TARGETS` | Comma-separated external connectivity targets | `1.1.1.1,8.8.8.8` |
| `UPDATE_RELEASES_DIR` | Root of the Android OTA release tree | `./releases` |
| `UPDATE_DOWNLOAD_BASE_URL` | Public HTTPS base URL for published APK URLs | Unset |
| `UPDATE_ALLOW_INSECURE_URLS` | Development-only http APK allowance | `false` |
| `VITE_UPDATE_API_BASE_URL` | Optional dedicated Android update server root | Remote server URL |
| `VITE_ALLOW_INSECURE_UPDATES` | Development-only http client allowance | `false` |

See [Android In-App Updates](android-updates.md) for key provisioning, release publishing, and signed APK build instructions.

## Standalone Mobile App (Tauri v2 Android & iOS)

NetWatch runs standalone on mobile devices with no external PC server required (while also allowing an optional switch to a Remote NetWatch Server in **Settings**):

1. **Initialize Android project**:
   ```powershell
   pnpm mobile:android:init
   ```
2. **Build Android APK**:
   ```powershell
   pnpm mobile:android:build
   ```
3. **Run on Android emulator / USB device**:
   ```powershell
   pnpm mobile:android:dev
   ```
4. **iOS (macOS + Xcode only)**:
   ```sh
   pnpm mobile:ios:init
   pnpm mobile:ios:build
   ```

## Database Initialization, Backup, and Recovery

- Generate migrations (when editing Drizzle schema): `pnpm db:generate`
- Apply migrations: `pnpm db:migrate`
- Seed default admin, router, network config, and monitoring settings: `pnpm db:seed`
- Manual backup (Server mode): Click **Create SQLite Backup Now** on the Settings page (`POST /api/v1/settings/backup`). Automated backups run daily at `02:30` into `database/backups/` (retaining the latest 7 files).
- Manual backup / restore (Standalone mode): Use **Export Backup JSON** and **Restore Backup JSON** in **Settings** (uses native Share / Save dialog on Android).

## Production Build & Windows Startup Integration

1. Build all packages:
   ```powershell
   pnpm build
   pnpm db:migrate
   pnpm db:seed
   ```
2. Register the Windows Agent and/or Server to run automatically at startup (run PowerShell as Administrator):
   ```powershell
   .\scripts\windows\install-agent-task.ps1
   .\scripts\windows\install-server-task.ps1
   ```
3. To remove the tasks:
   ```powershell
   .\scripts\windows\uninstall-agent-task.ps1
   .\scripts\windows\uninstall-server-task.ps1
   ```

## Troubleshooting

- **`EPERM` or build script warnings on Windows**: Ensure `pnpm install` runs with native module builds allowed (`pnpm-workspace.yaml` configures `allowBuilds` for `bcrypt`, `better-sqlite3`, and `esbuild`).
- **Agent reports no active interface**: Check `NETWATCH_INTERFACE_NAME` or confirm your physical WiFi/Ethernet interface is `up` with a valid non-APIPA IPv4 address.
- **Android WiFi scanning shows permission warning**: Grant Location (`ACCESS_FINE_LOCATION`) and Nearby Wi-Fi Devices (`NEARBY_WIFI_DEVICES`), and ensure Android Location Services are turned on.
- **Server & Client dev ports**: Backend defaults to `3001` and Vite dev server proxies `/api` and `/socket.io` from `5173` to `3001`.
