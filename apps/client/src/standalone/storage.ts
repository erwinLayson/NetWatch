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

const IDB_NAME = 'netwatch_standalone_db_v1';
const IDB_STORE = 'state';
const IDB_STATE_KEY = 'snapshot';
const LS_FALLBACK_KEY = 'netwatch_standalone_snapshot_v1';
const CRYPTO_KEY_STORAGE = 'netwatch_standalone_aes_key_v1';

const ephemeralCredentialsMap = new Map<number, { username?: string; password: string }>();

let memoryState: StandaloneDatabaseState | null = null;
let loadPromise: Promise<StandaloneDatabaseState> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export function createInitialStandaloneState(): StandaloneDatabaseState {
  const now = new Date().toISOString();
  return {
    version: 1,
    devices: [],
    deviceConnections: [],
    router: null,
    networkConfig: {
      id: 1,
      name: 'Mobile WiFi LAN',
      ssid: null,
      gatewayIp: '192.168.0.1',
      subnetCidr: '192.168.0.0/24',
      dnsServersJson: JSON.stringify(['8.8.8.8', '1.1.1.1']),
      routerId: null,
      isActive: true,
      updatedAt: now,
    },
    networkMetrics: [],
    networkEvents: [],
    auditLogs: [],
    deviceRules: [],
    monitoringSettings: {
      discoveryIntervalSec: DEFAULT_MONITORING_INTERVALS.discoveryIntervalSec,
      availabilityIntervalSec: DEFAULT_MONITORING_INTERVALS.availabilityIntervalSec,
      heartbeatIntervalSec: DEFAULT_MONITORING_INTERVALS.heartbeatIntervalSec,
      consecutiveFailuresForOffline: DEFAULT_MONITORING_INTERVALS.consecutiveFailuresForOffline,
      externalTargets: ['1.1.1.1', '8.8.8.8'],
      retentionDays: 30,
    },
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

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readIdbSnapshot(): Promise<StandaloneDatabaseState | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openIdb();
    return await new Promise<StandaloneDatabaseState | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_STATE_KEY);
      getReq.onsuccess = () => resolve((getReq.result as StandaloneDatabaseState | undefined) ?? null);
      getReq.onerror = () => reject(getReq.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

async function writeIdbSnapshot(state: StandaloneDatabaseState): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        const putReq = store.put(state, IDB_STATE_KEY);
        putReq.onsuccess = () => resolve();
        putReq.onerror = () => reject(putReq.error);
        tx.oncomplete = () => db.close();
      });
      return;
    } catch {
      // Fallback to localStorage below
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota issues in restricted environments
  }
}

function readLocalStorageFallback(): StandaloneDatabaseState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StandaloneDatabaseState;
  } catch {
    return null;
  }
}

export async function getStandaloneState(): Promise<StandaloneDatabaseState> {
  if (memoryState) return memoryState;
  if (!loadPromise) {
    loadPromise = (async () => {
      const loaded = (await readIdbSnapshot()) ?? readLocalStorageFallback();
      const initial = createInitialStandaloneState();
      memoryState = loaded
        ? {
            ...initial,
            ...loaded,
            monitoringSettings: {
              ...initial.monitoringSettings,
              ...(loaded.monitoringSettings ?? {}),
            },
            nextIds: {
              ...initial.nextIds,
              ...(loaded.nextIds ?? {}),
            },
          }
        : initial;
      return memoryState;
    })();
  }
  return loadPromise;
}

export async function mutateStandaloneState<T>(
  mutator: (state: StandaloneDatabaseState) => T | Promise<T>
): Promise<T> {
  const result = writeQueue.then(async () => {
    const state = await getStandaloneState();
    const out = await mutator(state);
    await writeIdbSnapshot(state);
    return out;
  });
  writeQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

export async function resetStandaloneStateForTests(): Promise<void> {
  memoryState = createInitialStandaloneState();
  loadPromise = Promise.resolve(memoryState);
  ephemeralCredentialsMap.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_FALLBACK_KEY);
    }
  } catch {
    // Ignore
  }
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
  router: StandaloneRouterRow | null
): Promise<{ username?: string; password: string } | null> {
  if (!router) return null;
  const mem = ephemeralCredentialsMap.get(router.id);
  if (mem?.password) return mem;
  return decryptLocalCredentials(router.encryptedCredentials);
}

export function hasStandaloneCredentials(router: StandaloneRouterRow | null): boolean {
  if (!router) return false;
  return Boolean(router.encryptedCredentials || ephemeralCredentialsMap.get(router.id)?.password);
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
  return mutateStandaloneState((state) => {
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
    return {
      devicesImported: state.devices.length,
      eventsImported: state.networkEvents.length,
    };
  });
}
