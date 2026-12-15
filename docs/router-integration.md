# Router Integration Guide

## Modular Adapter Architecture

All router interactions go through `RouterAdapter` (`apps/server/src/adapters/routerAdapter.interface.ts`):
- `getCapabilities(): Promise<RouterCapabilities>`
- `getStatus(): Promise<RouterStatus>`
- `getConnectedDevices(): Promise<NetworkDevice[]>`
- `getTrafficStatistics(): Promise<TrafficStatistics | null>`
- `blockDevice(macAddress: string): Promise<ManagementResult>`
- `unblockDevice(macAddress: string): Promise<ManagementResult>`

### Available Adapters
1. **`GenericRouterAdapter` (`generic`)**: Safely checks TCP ports 80/443 and reads passive HTTP landing `Server`/`<title>` headers (`routerInspector.ts`). Reports all management capabilities as `false`.
2. **`MercusysAdapter` (`mercusys`)**: Dedicated adapter for Mercury/Mercusys hardware. By policy, management operations remain disabled (`supported: false`) until the exact router model, firmware, and a verified API endpoint are confirmed.
3. **`GenericSnmpAdapter` (`snmp`)**: Read-only SNMP adapter placeholder; reports `snmp: true` / `bandwidthMonitoring: true` only when SNMP credentials are configured and verified.
4. **`UnsupportedRouterAdapter` (`unsupported`)**: Safe fallback that cleanly reports all management features as unsupported.

## Safety & Verification Rules
- NetWatch never submits credentials to unverified endpoints, never attempts authentication bypass, and never fakes MAC blocking by modifying database records without router verification (`result.success && result.routerVerified`).
- Optional router credentials configured via Settings are encrypted with AES-256-GCM (`ROUTER_CREDENTIALS_KEY`) and never returned by API endpoints or logged.
