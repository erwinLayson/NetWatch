import {
  DEFAULT_MONITORING_INTERVALS,
  type AuditLogRecord,
  type DeviceRuleRecord,
  type NetworkDevice,
  type NetworkEventRecord,
  type RouterCapabilities,
} from '@netwatch/shared';

export interface StandaloneDeviceRow extends NetworkDevice {
  consecutiveFailures: number;
}

export interface StandaloneDeviceConnectionRow {
  id: number;
  deviceId: number;
  ipAddress: string | null;
  status: string;
  discoveryMethod: string;
  connectedAt: string;
  disconnectedAt: string | null;
}

export interface StandaloneRouterRow {
  id: number;
  name: string;
  brand: string | null;
  model: string | null;
  firmwareVersion: string | null;
  detectedBanner: string | null;
  ipAddress: string;
  macAddress: string | null;
  adapterType: string;
  httpPort: number;
  httpsPort: number;
  encryptedCredentials: string | null;
  capabilities: RouterCapabilities;
  isReachable: boolean;
  httpAdminReachable: boolean;
  httpsAdminReachable: boolean;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  limitationReason: string | null;
  updatedAt: string;
}

export interface StandaloneNetworkConfigRow {
  id: number;
  name: string;
  ssid: string | null;
  gatewayIp: string;
  subnetCidr: string;
  dnsServersJson: string;
  routerId: number | null;
  isActive: boolean;
  updatedAt: string;
}

export interface StandaloneMetricRow {
  id: number;
  target: string;
  targetType: 'gateway' | 'external_dns' | 'external_http' | 'host_interface' | 'router_wan';
  latencyMs: number | null;
  packetLossPercent: number;
  isReachable: boolean;
  rxBytes: number | null;
  txBytes: number | null;
  rxRateBps: number | null;
  txRateBps: number | null;
  measurementSource: string;
  measuredAt: string;
}

export interface StandaloneMonitoringSettings {
  discoveryIntervalSec: number;
  availabilityIntervalSec: number;
  heartbeatIntervalSec: number;
  consecutiveFailuresForOffline: number;
  externalTargets: string[];
  retentionDays: number;
}

export interface StandaloneSavedRouterConfig {
  id: number;
  name: string;
  brand: string | null;
  model: string | null;
  firmwareVersion: string | null;
  ipAddress: string;
  macAddress: string | null;
  adapterType: string;
  httpPort: number;
  httpsPort: number;
  encryptedCredentials: string | null;
  updatedAt: string;
}

interface StandalonePersistentSettingsSnapshot {
  version: number;
  monitoringSettings: StandaloneMonitoringSettings;
  networkDefaults: {
    name: string;
    gatewayIp: string;
    subnetCidr: string;
    dnsServersJson: string;
    updatedAt: string;
  };
  savedRouterConfig: StandaloneSavedRouterConfig | null;
}

export interface StandaloneDatabaseState {
  version: number;
  devices: StandaloneDeviceRow[];
  deviceConnections: StandaloneDeviceConnectionRow[];
  router: StandaloneRouterRow | null;
  networkConfig: StandaloneNetworkConfigRow | null;
  networkMetrics: StandaloneMetricRow[];
  networkEvents: NetworkEventRecord[];
  auditLogs: AuditLogRecord[];
  deviceRules: DeviceRuleRecord[];
  monitoringSettings: StandaloneMonitoringSettings;
  nextIds: {
    device: number;
    connection: number;
    metric: number;
    event: number;
    audit: number;
    rule: number;
  };
}

const SETTINGS_STORAGE_KEY = 'netwatch_standalone_settings_v1';
const CRYPTO_KEY_STORAGE = 'netwatch_standalone_aes_key_v1';

const ephemeralCredentialsMap = new Map<number, { username?: string; password: string }>();

let memoryState: StandaloneDatabaseState | null = null;
let writeQueue: Promise<void> = Promise.resolve();
let sessionEpoch = 1;

function defaultMonitoringSettings(): StandaloneMonitoringSettings {
  return {
    discoveryIntervalSec: DEFAULT_MONITORING_INTERVALS.discoveryIntervalSec,
    availabilityIntervalSec: DEFAULT_MONITORING_INTERVALS.availabilityIntervalSec,
    heartbeatIntervalSec: DEFAULT_MONITORING_INTERVALS.heartbeatIntervalSec,
    consecutiveFailuresForOffline: DEFAULT_MONITORING_INTERVALS.consecutiveFailuresForOffline,
    externalTargets: ['1.1.1.1', '8.8.8.8'],
    retentionDays: 30,
  };
}

function defaultCapabilities(): RouterCapabilities {
  return {
    deviceDiscovery: false,
    dhcpClients: false,
    snmp: false,
    bandwidthMonitoring: false,
    perDeviceBandwidth: false,
    deviceBlocking: false,
    deviceUnblocking: false,
  };
}

function readPersistentSettings(): StandalonePersistentSettingsSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StandalonePersistentSettingsSnapshot;
  } catch {
    return null;
  }
}

function writePersistentSettings(snapshot: StandalonePersistentSettingsSnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function getSavedRouterConfig(): StandaloneSavedRouterConfig | null {
  return readPersistentSettings()?.savedRouterConfig ?? null;
}

export function savePersistentRouterConfig(config: StandaloneSavedRouterConfig | null): void {
  const existing = readPersistentSettings();
  const base = createInitialStandaloneState();
  writePersistentSettings({
    version: 1,
    monitoringSettings: existing?.monitoringSettings ?? base.monitoringSettings,
    networkDefaults: existing?.networkDefaults ?? {
      name: base.networkConfig?.name ?? 'Mobile WiFi LAN',
      gatewayIp: base.networkConfig?.gatewayIp ?? '192.168.0.1',
      subnetCidr: base.networkConfig?.subnetCidr ?? '192.168.0.0/24',
      dnsServersJson: base.networkConfig?.dnsServersJson ?? JSON.stringify(['8.8.8.8', '1.1.1.1']),
      updatedAt: new Date().toISOString(),
    },
    savedRouterConfig: config,
  });
}

export function persistStandaloneConfigFromState(state: StandaloneDatabaseState): void {
  const existing = readPersistentSettings();
  writePersistentSettings({
    version: 1,
    monitoringSettings: state.monitoringSettings,
    networkDefaults: {
      name: state.networkConfig?.name ?? 'Mobile WiFi LAN',
      gatewayIp: state.networkConfig?.gatewayIp ?? '192.168.0.1',
      subnetCidr: state.networkConfig?.subnetCidr ?? '192.168.0.0/24',
      dnsServersJson: state.networkConfig?.dnsServersJson ?? JSON.stringify(['8.8.8.8', '1.1.1.1']),
      updatedAt: state.networkConfig?.updatedAt ?? new Date().toISOString(),
    },
    savedRouterConfig: existing?.savedRouterConfig ?? null,
  });
}

export function createInitialStandaloneState(): StandaloneDatabaseState {
  const now = new Date().toISOString();
  const persisted = readPersistentSettings();
  const monitoring = {
    ...defaultMonitoringSettings(),
    ...(persisted?.monitoringSettings ?? {}),
  };

  return {
    version: 1,
    devices: [],
    deviceConnections: [],
    router: null,
    networkConfig: {
      id: 1,
      name: persisted?.networkDefaults?.name ?? 'Mobile WiFi LAN',
      ssid: null,
      gatewayIp: persisted?.networkDefaults?.gatewayIp ?? '192.168.0.1',
      subnetCidr: persisted?.networkDefaults?.subnetCidr ?? '192.168.0.0/24',
      dnsServersJson:
        persisted?.networkDefaults?.dnsServersJson ?? JSON.stringify(['8.8.8.8', '1.1.1.1']),
      routerId: null,
      isActive: true,
      updatedAt: persisted?.networkDefaults?.updatedAt ?? now,
    },
    networkMetrics: [],
    networkEvents: [],
    auditLogs: [],
    deviceRules: [],
    monitoringSettings: monitoring,
    nextIds: {
      device: 1,
      connection: 1,
      metric: 1,
      event: 1,
      audit: 1,
      rule: 1,
    },
  };
}

export function getStandaloneSessionEpoch(): number {
  return sessionEpoch;
}

export async function getStandaloneState(): Promise<StandaloneDatabaseState> {
  if (!memoryState) {
    memoryState = createInitialStandaloneState();
  }
  return memoryState;
}

export async function mutateStandaloneState<T>(
  mutator: (state: StandaloneDatabaseState) => T | Promise<T>
): Promise<T> {
  const result = writeQueue.then(async () => {
    const state = await getStandaloneState();
    return await mutator(state);
  });
  writeQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

/**
 * Clear all temporary session scan results, discovered devices, metrics, and events in memory
 * while preserving legitimate persistent application settings and saved router credentials.
 */
export async function clearStandaloneSessionData(): Promise<void> {
  sessionEpoch += 1;
  await mutateStandaloneState((state) => {
    const now = new Date().toISOString();
    state.devices = [];
    state.deviceConnections = [];
    state.networkMetrics = [];
    state.networkEvents = [];
    state.auditLogs = [];
    state.deviceRules = [];
    state.router = null;
    if (state.networkConfig) {
      state.networkConfig.ssid = null;
      state.networkConfig.routerId = null;
      state.networkConfig.updatedAt = now;
    }
    state.nextIds = {
      device: 1,
      connection: 1,
      metric: 1,
      event: 1,
      audit: 1,
      rule: 1,
    };
  });
}

export function resetStandaloneMemoryOnlyForTest(): void {
  sessionEpoch += 1;
  memoryState = null;
  ephemeralCredentialsMap.clear();
}

export async function resetStandaloneStateForTests(): Promise<void> {
  sessionEpoch += 1;
  memoryState = null;
  ephemeralCredentialsMap.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SETTINGS_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  memoryState = createInitialStandaloneState();
}

export function buildSessionRouterRowFromSaved(
  saved: StandaloneSavedRouterConfig
): StandaloneRouterRow {
  return {
    id: saved.id,
    name: saved.name,
    brand: saved.brand,
    model: saved.model,
    firmwareVersion: saved.firmwareVersion,
    detectedBanner: null,
    ipAddress: saved.ipAddress,
    macAddress: saved.macAddress,
    adapterType: saved.adapterType,
    httpPort: saved.httpPort,
    httpsPort: saved.httpsPort,
    encryptedCredentials: saved.encryptedCredentials,
    capabilities: defaultCapabilities(),
    isReachable: false,
    httpAdminReachable: false,
    httpsAdminReachable: false,
    lastLatencyMs: null,
    lastCheckedAt: null,
    limitationReason: null,
    updatedAt: saved.updatedAt,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getOrCreateAesKey(): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    let rawKeyB64 =
      typeof localStorage !== 'undefined' ? localStorage.getItem(CRYPTO_KEY_STORAGE) : null;
    if (!rawKeyB64) {
      const keyBytes = new Uint8Array(32);
      crypto.getRandomValues(keyBytes);
      rawKeyB64 = bytesToBase64(keyBytes);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CRYPTO_KEY_STORAGE, rawKeyB64);
      }
    }
    const rawKey = base64ToBytes(rawKeyB64);
    return await crypto.subtle.importKey(
      'raw',
      rawKey.buffer as ArrayBuffer,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

export async function encryptLocalCredentials(creds: {
  username?: string;
  password: string;
}): Promise<string> {
  const payload = JSON.stringify(creds);
  const key = await getOrCreateAesKey();
  if (!key) {
    return `b64:${bytesToBase64(new TextEncoder().encode(payload))}`;
  }
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(payload);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `gcm:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptLocalCredentials(
  encrypted: string | null
): Promise<{ username?: string; password: string } | null> {
  if (!encrypted) return null;
  try {
    if (encrypted.startsWith('b64:')) {
      const bytes = base64ToBytes(encrypted.slice(4));
      return JSON.parse(new TextDecoder().decode(bytes)) as {
        username?: string;
        password: string;
      };
    }
    if (encrypted.startsWith('gcm:')) {
      const [, ivB64, dataB64] = encrypted.split(':');
      const key = await getOrCreateAesKey();
      if (!key || !ivB64 || !dataB64) return null;
      const iv = base64ToBytes(ivB64);
      const cipher = base64ToBytes(dataB64);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
        key,
        cipher.buffer as ArrayBuffer
      );
      return JSON.parse(new TextDecoder().decode(plainBuf)) as {
        username?: string;
        password: string;
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function setStandaloneEphemeralCredentials(
  routerId: number,
  creds: { username?: string; password: string } | null
): void {
  if (!creds) {
    ephemeralCredentialsMap.delete(routerId);
  } else {
    ephemeralCredentialsMap.set(routerId, creds);
  }
}

export async function resolveStandaloneRouterCredentials(
  router: Pick<StandaloneRouterRow, 'id' | 'ipAddress' | 'encryptedCredentials'> | null
): Promise<{ username?: string; password: string } | null> {
  if (router) {
    const mem = ephemeralCredentialsMap.get(router.id);
    if (mem?.password) return mem;
    if (router.encryptedCredentials) {
      return decryptLocalCredentials(router.encryptedCredentials);
    }
  }
  const saved = getSavedRouterConfig();
  if (saved && (!router || saved.ipAddress === router.ipAddress) && saved.encryptedCredentials) {
    return decryptLocalCredentials(saved.encryptedCredentials);
  }
  return null;
}

export function hasStandaloneCredentials(
  router: Pick<StandaloneRouterRow, 'id' | 'ipAddress' | 'encryptedCredentials'> | null
): boolean {
  if (router && (router.encryptedCredentials || ephemeralCredentialsMap.get(router.id)?.password)) {
    return true;
  }
  const saved = getSavedRouterConfig();
  return Boolean(
    saved && (!router || saved.ipAddress === router.ipAddress) && saved.encryptedCredentials
  );
}

export async function exportStandaloneBackupJson(): Promise<string> {
  const state = await getStandaloneState();
  const safeSnapshot: StandaloneDatabaseState = {
    ...state,
    router: state.router
      ? {
          ...state.router,
          encryptedCredentials: null,
        }
      : null,
  };
  return JSON.stringify(
    {
      format: 'netwatch-standalone-backup-v1',
      exportedAt: new Date().toISOString(),
      state: safeSnapshot,
    },
    null,
    2
  );
}

export async function importStandaloneBackupJson(rawJson: string): Promise<{
  devicesImported: number;
  eventsImported: number;
}> {
  const parsed = JSON.parse(rawJson) as {
    format?: string;
    state?: Partial<StandaloneDatabaseState>;
  };
  if (parsed.format !== 'netwatch-standalone-backup-v1' || !parsed.state) {
    throw new Error('Invalid NetWatch standalone backup format.');
  }

  const imported = parsed.state;
  const summary = await mutateStandaloneState((state) => {
    const base = createInitialStandaloneState();
    state.devices = Array.isArray(imported.devices) ? imported.devices : [];
    state.deviceConnections = Array.isArray(imported.deviceConnections)
      ? imported.deviceConnections
      : [];
    state.router = imported.router ?? null;
    state.networkConfig = imported.networkConfig ?? base.networkConfig;
    state.networkMetrics = Array.isArray(imported.networkMetrics) ? imported.networkMetrics : [];
    state.networkEvents = Array.isArray(imported.networkEvents) ? imported.networkEvents : [];
    state.auditLogs = Array.isArray(imported.auditLogs) ? imported.auditLogs : [];
    state.deviceRules = Array.isArray(imported.deviceRules) ? imported.deviceRules : [];
    state.monitoringSettings = {
      ...base.monitoringSettings,
      ...(imported.monitoringSettings ?? {}),
    };
    state.nextIds = {
      ...base.nextIds,
      ...(imported.nextIds ?? {}),
    };
    persistStandaloneConfigFromState(state);
    return {
      devicesImported: state.devices.length,
      eventsImported: state.networkEvents.length,
    };
  });
  return summary;
}
