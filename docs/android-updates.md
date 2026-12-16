# NetWatch Android In-App Updates

NetWatch uses a self-hosted OTA update channel for the Android Tauri app. The web/desktop app keeps working without it, and local WiFi/LAN monitoring is never gated on update-server availability or account login.

## Components

| Layer | Location | Responsibility |
|---|---|---|
| Shared contracts | `packages/shared/src/{types,schemas,utils,constants}/update.*` | Release metadata schema, version comparison, availability rules, deterministic signature payload |
| Update API | `apps/server/src/routes/appUpdates.routes.ts`, `apps/server/src/services/appRelease.service.ts` | `GET /api/v1/app-updates/android/latest`, signed APK streaming |
| Update checker | `apps/client/src/services/updates/` | Manual/automatic checks, signature validation, download dedupe, install orchestration |
| Settings UI | `apps/client/src/features/settings/components/UpdateSettingsCard.tsx` | Installed/latest versions, release notes, progress, verification, retry states |
| Android plugin | `apps/client/src-tauri/plugins/netwatch-mobile` | HTTPS download, SHA-256, embedded-key signature check, FileProvider, package installer |

## API

- `GET /api/v1/app-updates/android/latest` returns `{ success: true, data: AndroidAppRelease }`.
- `GET /api/v1/app-updates/android/download/:versionCode` streams the signed APK.

`AndroidAppRelease` contains `versionName`, `versionCode`, `minSupportedVersionCode`, `platform` (`android`), `applicationId`, `mandatory`, `releaseNotes`, `apkUrl`, `apkSha256`, `signature`, and `publishedAt`. Metadata is validated with Zod on both server and client. HTTPS is required (`UPDATE_ALLOW_INSECURE_URLS=true` is a development-only escape hatch).

## Release layout

```
releases/
  android/
    1000/
      release.json       # signed metadata (tracked)
      app-release.apk    # binary (gitignored)
    1100/
      release.json
      app-release.apk
```

The server always selects the highest valid versionCode directory. A directory with invalid `release.json`, a mismatched versionCode, or a missing APK is rejected instead of silently serving an older release. Publishing requires no source-code change.

## Environment variables

Server (`.env`):

| Variable | Description |
|---|---|
| `UPDATE_RELEASES_DIR` | Root of the release tree (default `./releases`) |
| `UPDATE_DOWNLOAD_BASE_URL` | Public HTTPS base URL used to validate `apkUrl` (no trailing slash) |
| `UPDATE_ALLOW_INSECURE_URLS` | `true` only for local development; never enable in production |

Frontend (`.env`, baked into the build):

| Variable | Description |
|---|---|
| `VITE_UPDATE_API_BASE_URL` | Optional dedicated update server root; defaults to the configured remote NetWatch server |
| `VITE_ALLOW_INSECURE_UPDATES` | `true` only for local development with an http update server |

Release tooling (environment only, never committed):

| Variable | Description |
|---|---|
| `NETWATCH_UPDATE_PRIVATE_KEY` | Path to the RSA-3072 private release-signing key outside the repository (default `~/.netwatch/netwatch-update-private.pem`) |
| `ANDROID_KEYSTORE_PATH` | Path to the Android **release signing keystore** outside the repository |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Keystore credentials |

## One-time key provisioning

```powershell
pnpm updates:keys:generate
```

This generates an RSA-3072 key pair, writes the private key with mode `0600` outside the repository, and embeds the **public** SPKI key in `packages/shared/src/constants/update.constants.ts` and `apps/client/src-tauri/plugins/netwatch-mobile/android/src/main/java/com/netwatch/mobile/UpdateSigning.kt`. It prints a SHA-256 fingerprint to record and compare out-of-band. Rotating keys requires a rebuilt APK; rotate by setting `NETWATCH_UPDATE_KEY_FORCE=true`.

The Android application ID (`com.netwatch.mobile`) and the APK release signing certificate must never change between releases, otherwise Android will not preserve app data on reinstall. The update release-signing key is separate from the APK keystore.

## Publishing a release

1. Bump `version` in `apps/client/src-tauri/tauri.conf.json` and `bundle.android.versionCode` in `tauri.android.conf.json`. `versionCode` must be strictly greater than the last published release.
2. Build the signed APK (see below).
3. Publish metadata and artifact:

```powershell
pnpm updates:publish --apk .\path\to\app-release.apk `
  --version-code 1100 --version-name 0.2.0 --min-supported 1000 `
  --base-url https://updates.example.com/api/v1/app-updates/android/download `
  --release-notes-file .\notes.txt
```

Add `--mandatory` for security/compatibility updates and `--dry-run` to preview. The script validates schema, application ID, monotonic versionCode, HTTPS URL, embedded public key, and writes `release.json` plus `app-release.apk`. New releases are published by adding a directory; no application source change is needed.

## Android build and signing

```powershell
pnpm mobile:android:init
$env:ANDROID_KEYSTORE_PATH = 'C:\secure\netwatch-release.jks'
$env:ANDROID_KEYSTORE_PASSWORD = '...'
$env:ANDROID_KEY_ALIAS = 'netwatch'
$env:ANDROID_KEY_PASSWORD = '...'
pnpm mobile:android:sign-config
pnpm mobile:android:build
```

`mobile:android:sign-config` patches the generated (gitignored) Gradle project so the release build uses the external keystore. Keep the keystore and all signing secrets outside the repository. Debug builds use a separate application ID only if `debugApplicationIdSuffix` is configured; it is intentionally unset so on-device data is preserved across debug/release reinstalls.

## Installation flow and security

1. The checker fetches metadata, validates it, verifies the RSA-SHA256 signature over a canonical payload (applicationId, platform, versionCode, minimum version, versionName, mandatory, APK URL, SHA-256), and evaluates availability.
2. Download runs in the Android plugin to `filesDir/updates/`. Signature is verified **before** the checksum is trusted; progress is streamed to the UI. Only one download runs at a time (enforced in both TypeScript and Rust).
3. SHA-256 is recomputed on the downloaded bytes. On mismatch the partial file is deleted.
4. Install re-checks SHA-256, uses `FileProvider` with a `content://` URI, and opens the Android package installer. Unknown-source permission is detected and the user is sent to Android settings only on request. There is no silent install.
5. Cancellation/failure is reported by the installer result callback and by an on-resume installed-version check.

## Automatic checks

Automatic checks are opt-in in Settings (6/12/24 hour interval, or never). A check runs once when due (on app start or when the app returns to the foreground) and never polls continuously. If the update server is unreachable, the UI shows a retryable error and all local monitoring features remain available.

## Verification checklist for a real rollout

- `pnpm typecheck`, `pnpm test`, `pnpm build`
- `cargo check` in `apps/client/src-tauri`
- Debug APK build and install
- Signed release APK build and install
- On a physical device: install the older release, bump versionCode, publish, check, download, verify, approve installation, and confirm the newer versionCode is installed **with existing app data intact**

Do not describe OTA as functional until the last step has been completed on a physical Android device.
