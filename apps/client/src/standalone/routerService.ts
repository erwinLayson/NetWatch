import {
  Mw301rAuthError,
  Mw301rClient,
  SOCKET_EVENTS,
  blockMacOnMw301r,
  classifyRouterDiscoveryCandidate,
  fetchMw301rConnectedDevices,
  lookupManufacturer,
  normalizeMacAddress,
  parseRouterBannerHint,
  unblockMacOnMw301r,
  type AuditLogRecord,
  type DeviceRuleRecord,
  type ManagementResult,
  type Mw301rDeviceInfo,
  type Mw301rTransport,
  type RouterCapabilities,
  type RouterConnectionRequest,
  type RouterConnectionResult,
  type RouterDiscoveryCandidate,
  type RouterStatus,
} from '@netwatch/shared';
import {
  isTauriRuntime,
  probeRouterEndpointNative,
  routerHttpRequestNative,
} from '../lib/desktop';
import { standaloneEventBus } from './eventBus';
import {
  StandaloneApiError,
  buildStandaloneRouterStatus,
  standaloneProcessDiscoveryBatch,
} from './lanEngine';
import {
  buildSessionRouterRowFromSaved,
  encryptLocalCredentials,
  getSavedRouterConfig,
  getStandaloneState,
  hasStandaloneCredentials,
  mutateStandaloneState,
  resolveStandaloneRouterCredentials,
  savePersistentRouterConfig,
  setStandaloneEphemeralCredentials,
} from './storage';

export class TauriMw301rTransport implements Mw301rTransport {
  constructor(private readonly timeoutMs = 4500) {}

  async post(
    url: string,
    body: string,
    headers: Record<string, string>
  ): Promise<{ status: number; text: string }> {
    if (isTauriRuntime()) {
      return routerHttpRequestNative({
        url,
        method: 'POST',
        headers,
        body,
        timeoutMs: this.timeoutMs,
      });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    return { status: res.status, text: await res.text() };
  }
}

export interface StandaloneRouterHooks {
  transport?: Mw301rTransport;
  probeHttp?: (
    ipAddress: string,
    httpPort: number,
    httpsPort: number
  ) => Promise<{
    httpAdminReachable: boolean;
    httpsAdminReachable: boolean;
    latencyMs: number | null;
    detectedBanner: string | null;
    detectedModelHint: string | null;
    ssdpManufacturer?: string | null;
    ssdpModelName?: string | null;
    ssdpModelNumber?: string | null;
  }>;
  readMw301rInfo?: (ipAddress: string, httpPort: number) => Promise<Mw301rDeviceInfo | null>;
}

async function defaultProbeHttp(ipAddress: string, httpPort: number, httpsPort: number) {
  if (isTauriRuntime()) {
    const res = await probeRouterEndpointNative(ipAddress, httpPort, httpsPort);
    if (res) {
      const parsed = parseRouterBannerHint(res.serverHeader, res.htmlSnippet, res.extraHeaders);
      return {
        httpAdminReachable: res.httpAdminReachable,
        httpsAdminReachable: res.httpsAdminReachable,
        latencyMs: res.latencyMs,
        detectedBanner: parsed.detectedBanner,
        detectedModelHint: parsed.detectedModelHint,
        ssdpManufacturer: res.ssdpManufacturer ?? null,
        ssdpModelName: res.ssdpModelName ?? null,
        ssdpModelNumber: res.ssdpModelNumber ?? null,
      };
    }
  }

  try {
    const started = performance.now();
    const url = httpPort === 80 ? `http://${ipAddress}/` : `http://${ipAddress}:${httpPort}/`;
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(2200),
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const extraHeaders = [
      res.headers.get('www-authenticate'),
      res.headers.get('x-powered-by'),
    ]
      .filter(Boolean)
      .join(' | ');
    const body = await res.text();
    const parsed = parseRouterBannerHint(
      res.headers.get('server'),
      body.slice(0, 16384),
      extraHeaders || null
    );
    return {
      httpAdminReachable: true,
      httpsAdminReachable: false,
      latencyMs,
      detectedBanner: parsed.detectedBanner,
      detectedModelHint: parsed.detectedModelHint,
    };
  } catch {
    return {
      httpAdminReachable: false,
      httpsAdminReachable: false,
      latencyMs: null,
      detectedBanner: null,
      detectedModelHint: null,
    };
  }
}

export async function standaloneDiscoverRouterGateway(
  options: {
    ipAddress?: string;
    ssid?: string | null;
    subnetCidr?: string | null;
    interfaceName?: string | null;
    isConnectedWifiGateway?: boolean;
    httpPort?: number;
    httpsPort?: number;
  } = {},
  hooks?: StandaloneRouterHooks
): Promise<RouterDiscoveryCandidate> {
  const state = await getStandaloneState();
  const targetIp =
    options.ipAddress?.trim() ||
    state.networkConfig?.gatewayIp ||
    state.router?.ipAddress ||
    '192.168.0.1';
  const httpPort = options.httpPort ?? 80;
  const httpsPort = options.httpsPort ?? 443;

  const transport = hooks?.transport ?? new TauriMw301rTransport();
  const probeHttp = hooks?.probeHttp ?? defaultProbeHttp;
  const readMw301rInfo =
    hooks?.readMw301rInfo ??
    ((ip: string, port: number) => new Mw301rClient(ip, port, transport).readPublicDeviceInfo());

  const [inspection, mw301rInfo] = await Promise.all([
    probeHttp(targetIp, httpPort, httpsPort),
    readMw301rInfo(targetIp, httpPort),
  ]);

  const isReachable =
    Boolean(mw301rInfo) || inspection.httpAdminReachable || inspection.httpsAdminReachable;
  const httpAdminReachable = Boolean(mw301rInfo) || inspection.httpAdminReachable;
  const httpsAdminReachable = inspection.httpsAdminReachable;

  const matchedDevice = state.devices.find((d) => d.currentIp === targetIp);
  const savedConfig = getSavedRouterConfig();
  const existingRouter =
    state.router?.ipAddress === targetIp
      ? state.router
      : savedConfig && savedConfig.ipAddress === targetIp
        ? buildSessionRouterRowFromSaved(savedConfig)
        : null;
  const gatewayMac = matchedDevice?.macAddress ?? existingRouter?.macAddress ?? null;

  const classification = classifyRouterDiscoveryCandidate({
    targetIp,
    httpPort,
    httpsPort,
    isReachable,
    detectedBanner: inspection.detectedBanner,
    detectedModelHint: inspection.detectedModelHint,
    ssdpManufacturer: inspection.ssdpManufacturer ?? null,
    ssdpModelName: inspection.ssdpModelName ?? null,
    ssdpModelNumber: inspection.ssdpModelNumber ?? null,
    gatewayMacVendor: lookupManufacturer(gatewayMac),
    mw301rInfo,
  });

  return {
    ipAddress: targetIp,
    macAddress: gatewayMac,
    subnetCidr: options.subnetCidr ?? null,
    interfaceName: options.interfaceName ?? null,
    ssid: options.ssid ?? null,
    isConnectedWifiGateway: options.isConnectedWifiGateway ?? true,
    isReachable,
    httpAdminReachable,
    httpsAdminReachable,
    latencyMs: inspection.latencyMs,
    detectedBrand: classification.detectedBrand,
    detectedModel: classification.detectedModel,
    detectedFirmware: classification.detectedFirmware,
    detectedHardware: classification.detectedHardware,
    detectedBanner: classification.detectedBanner,
    recommendedAdapter: classification.recommendedAdapter,
    supportsManagement: classification.supportsManagement,
    requiresCredentials: classification.requiresCredentials,
    hasSavedCredentials: hasStandaloneCredentials(existingRouter),
    capabilities: classification.capabilities,
    limitationReason: classification.limitationReason,
  };
}

async function appendAuditLog(
  action: string,
  resourceType: string,
  resourceId: string | null,
  outcome: AuditLogRecord['outcome'],
  details: Record<string, unknown> | null
) {
  await mutateStandaloneState((state) => {
    state.auditLogs.unshift({
      id: state.nextIds.audit++,
      userId: null,
      action,
      resourceType,
      resourceId,
      outcome,
      details,
      ipAddress: null,
      createdAt: new Date().toISOString(),
    });
    if (state.auditLogs.length > 500) {
      state.auditLogs.length = 500;
    }
  });
}

export async function standaloneConnectToRouter(
  request: RouterConnectionRequest,
  hooks?: StandaloneRouterHooks
): Promise<RouterConnectionResult> {
  const httpPort = request.httpPort ?? 80;
  const httpsPort = request.httpsPort ?? 443;
  const transport = hooks?.transport ?? new TauriMw301rTransport();

  const candidate = await standaloneDiscoverRouterGateway(
    {
      ipAddress: request.ipAddress,
      ssid: request.ssid ?? null,
      subnetCidr: request.subnetCidr ?? null,
      httpPort,
      httpsPort,
    },
    hooks
  );

  if (!candidate.isReachable) {
    await appendAuditLog('router.connect', 'router', request.ipAddress, 'failure', {
      ipAddress: request.ipAddress,
      reason: 'ROUTER_UNREACHABLE',
    });
    throw new StandaloneApiError(
      502,
      'ROUTER_UNREACHABLE',
      candidate.limitationReason ||
        `Router at ${request.ipAddress} is unreachable on HTTP/HTTPS ports.`
    );
  }

  const state = await getStandaloneState();
  const savedForTarget = getSavedRouterConfig();
  const existingRow =
    state.router ??
    (savedForTarget && savedForTarget.ipAddress === request.ipAddress
      ? buildSessionRouterRowFromSaved(savedForTarget)
      : null);
  const targetAdapterType = request.adapterType || candidate.recommendedAdapter;
  const isDifferentRouterOrSsid = Boolean(
    (state.router && state.router.ipAddress !== request.ipAddress) ||
      (state.networkConfig?.ssid && request.ssid && state.networkConfig.ssid !== request.ssid) ||
      (state.devices.length > 0 &&
        state.networkConfig?.gatewayIp &&
        state.networkConfig.gatewayIp !== request.ipAddress)
  );
  const normalizedMac = normalizeMacAddress(
    request.macAddress ?? candidate.macAddress ?? (isDifferentRouterOrSsid ? null : existingRow?.macAddress ?? null)
  );

  if (isDifferentRouterOrSsid) {
    await mutateStandaloneState((st) => {
      st.devices = [];
      st.deviceConnections = [];
      st.networkMetrics = [];
      st.networkEvents = [];
      st.deviceRules = [];
    });
  }

  let effectiveCreds: { username?: string; password: string } | null = null;
  let authenticated = false;
  let discoveredDevicesCount = 0;

  if (targetAdapterType === 'mercusys-mw301r') {
    if (request.password && request.password.length > 0) {
      effectiveCreds = {
        username: request.username ?? '',
        password: request.password,
      };
    } else if (
      request.useSavedCredentials !== false &&
      existingRow &&
      existingRow.ipAddress === request.ipAddress
    ) {
      effectiveCreds = await resolveStandaloneRouterCredentials(existingRow);
    }

    if (!effectiveCreds?.password) {
      throw new StandaloneApiError(
        400,
        'ROUTER_CREDENTIALS_REQUIRED',
        'Router administrator password is required to authenticate with MERCUSYS MW301R.'
      );
    }

    const client = new Mw301rClient(request.ipAddress, httpPort, transport);
    try {
      const devices = await client.withAuthenticatedSession(effectiveCreds.password, (sessionId) =>
        fetchMw301rConnectedDevices(client, sessionId)
      );
      authenticated = true;

      if (devices.length > 0) {
        const ingested = await standaloneProcessDiscoveryBatch(
          devices.map((d) => ({
            macAddress: d.macAddress,
            tempIdentifier: d.tempIdentifier,
            ipAddress: d.currentIp,
            hostname: d.hostname,
            manufacturer: d.manufacturer,
            deviceType: d.deviceType,
            status: d.status,
            discoveryMethod: 'router_dhcp',
            seenAt: d.lastSeenAt,
          })),
          { replaceAll: true }
        );
        discoveredDevicesCount = ingested.createdCount + ingested.updatedCount;
      }
    } catch (err) {
      if (err instanceof Mw301rAuthError) {
        const httpStatus =
          err.code === 'INVALID_PASSWORD'
            ? 401
            : err.code === 'CLIENT_LOCKED'
              ? 423
              : err.code === 'CLIENT_FULL'
                ? 409
                : 502;
        const appCode =
          err.code === 'INVALID_PASSWORD'
            ? 'INVALID_ROUTER_CREDENTIALS'
            : err.code === 'CLIENT_LOCKED'
              ? 'ROUTER_LOCKED'
              : err.code === 'CLIENT_FULL'
                ? 'ROUTER_SESSION_FULL'
                : 'ROUTER_AUTH_FAILED';
        await appendAuditLog('router.connect', 'router', request.ipAddress, 'failure', {
          ipAddress: request.ipAddress,
          adapterType: targetAdapterType,
          errorCode: appCode,
        });
        throw new StandaloneApiError(httpStatus, appCode, err.message);
      }

      await appendAuditLog('router.connect', 'router', request.ipAddress, 'failure', {
        ipAddress: request.ipAddress,
        adapterType: targetAdapterType,
        errorCode: 'ROUTER_CONNECT_FAILED',
      });
      throw new StandaloneApiError(
        502,
        'ROUTER_CONNECT_FAILED',
        err instanceof Error ? err.message : 'Unable to authenticate with router.'
      );
    }
  }

  const shouldPersistCredentials = Boolean(request.saveCredentials && effectiveCreds?.password);
  const usingExistingSaved =
    !request.password &&
    request.useSavedCredentials !== false &&
    Boolean(existingRow && existingRow.ipAddress === request.ipAddress && existingRow.encryptedCredentials);

  const encryptedCredentials = shouldPersistCredentials
    ? await encryptLocalCredentials(effectiveCreds!)
    : usingExistingSaved && request.saveCredentials !== false
      ? existingRow!.encryptedCredentials
      : null;

  const caps: RouterCapabilities =
    targetAdapterType === 'mercusys-mw301r' && authenticated
      ? {
          deviceDiscovery: true,
          dhcpClients: true,
          snmp: false,
          bandwidthMonitoring: false,
          perDeviceBandwidth: false,
          deviceBlocking: true,
          deviceUnblocking: true,
        }
      : { ...candidate.capabilities };

  const now = new Date().toISOString();
  const displayName = candidate.detectedModel
    ? `${candidate.detectedBrand ?? 'Router'} ${candidate.detectedModel}`.trim()
    : candidate.detectedBrand || 'Primary Gateway Router';

  const savedRouter = await mutateStandaloneState((st) => {
    const id = st.router?.id ?? 1;
    st.router = {
      id,
      name: displayName,
      brand: candidate.detectedBrand ?? null,
      model: candidate.detectedModel,
      firmwareVersion: candidate.detectedFirmware,
      detectedBanner: candidate.detectedBanner,
      ipAddress: request.ipAddress,
      macAddress: normalizedMac,
      adapterType: targetAdapterType,
      httpPort,
      httpsPort,
      encryptedCredentials,
      capabilities: caps,
      isReachable: true,
      httpAdminReachable: candidate.httpAdminReachable,
      httpsAdminReachable: candidate.httpsAdminReachable,
      lastLatencyMs: candidate.latencyMs,
      lastCheckedAt: now,
      limitationReason: authenticated ? null : candidate.limitationReason,
      updatedAt: now,
    };

    if (st.networkConfig) {
      st.networkConfig.ssid = request.ssid !== undefined ? request.ssid : st.networkConfig.ssid;
      st.networkConfig.gatewayIp = request.ipAddress;
      st.networkConfig.subnetCidr = request.subnetCidr || st.networkConfig.subnetCidr;
      st.networkConfig.routerId = id;
      st.networkConfig.updatedAt = now;
    } else {
      st.networkConfig = {
        id: 1,
        name: request.ssid || 'Mobile WiFi LAN',
        ssid: request.ssid ?? null,
        gatewayIp: request.ipAddress,
        subnetCidr: request.subnetCidr || '192.168.0.0/24',
        dnsServersJson: JSON.stringify(['8.8.8.8', '1.1.1.1']),
        routerId: id,
        isActive: true,
        updatedAt: now,
      };
    }

    return st.router;
  });

  if (encryptedCredentials) {
    savePersistentRouterConfig({
      id: savedRouter.id,
      name: savedRouter.name,
      brand: savedRouter.brand,
      model: savedRouter.model,
      firmwareVersion: savedRouter.firmwareVersion,
      ipAddress: savedRouter.ipAddress,
      macAddress: savedRouter.macAddress,
      adapterType: savedRouter.adapterType,
      httpPort: savedRouter.httpPort,
      httpsPort: savedRouter.httpsPort,
      encryptedCredentials,
      updatedAt: now,
    });
  }

  if (authenticated && effectiveCreds && !encryptedCredentials) {
    setStandaloneEphemeralCredentials(savedRouter.id, effectiveCreds);
  } else {
    setStandaloneEphemeralCredentials(savedRouter.id, null);
  }

  const routerStatus = buildStandaloneRouterStatus(savedRouter);

  await appendAuditLog('router.connect', 'router', String(savedRouter.id), 'success', {
    ipAddress: savedRouter.ipAddress,
    ssid: request.ssid ?? null,
    adapterType: savedRouter.adapterType,
    authenticated,
    credentialsSaved: Boolean(savedRouter.encryptedCredentials),
    discoveredDevicesCount,
  });

  standaloneEventBus.emit(SOCKET_EVENTS.ROUTER_STATUS, routerStatus);

  return {
    connected: true,
    authenticated,
    credentialsSaved: Boolean(savedRouter.encryptedCredentials),
    discoveredDevicesCount,
    routerStatus,
    message: authenticated
      ? `Connected and authenticated with ${savedRouter.name} (${discoveredDevicesCount} devices synced).`
      : candidate.limitationReason ||
        `Connected in passive mobile LAN mode (${savedRouter.ipAddress}). Automated router blocking is unavailable for this router.`,
  };
}

export async function standaloneForgetRouterCredentials(): Promise<RouterStatus> {
  savePersistentRouterConfig(null);
  const status = await mutateStandaloneState((state) => {
    if (!state.router) {
      throw new StandaloneApiError(404, 'ROUTER_NOT_CONFIGURED', 'No router is configured');
    }
    setStandaloneEphemeralCredentials(state.router.id, null);
    state.router.encryptedCredentials = null;
    state.router.capabilities = {
      deviceDiscovery: false,
      dhcpClients: false,
      snmp: false,
      bandwidthMonitoring: false,
      perDeviceBandwidth: false,
      deviceBlocking: false,
      deviceUnblocking: false,
    };
    state.router.updatedAt = new Date().toISOString();
    return buildStandaloneRouterStatus(state.router);
  });

  await appendAuditLog('router.forget_credentials', 'router', String(status.id ?? 1), 'success', {
    ipAddress: status.ipAddress,
  });

  return status;
}

export async function standaloneGetRouterStatus(
  hooks?: StandaloneRouterHooks
): Promise<RouterStatus> {
  const state = await getStandaloneState();
  if (!state.router) {
    const fallbackIp = state.networkConfig?.gatewayIp || '192.168.0.1';
    return {
      name: 'Unconfigured Gateway Router',
      brand: null,
      model: null,
      ipAddress: fallbackIp,
      macAddress: null,
      adapterType: 'generic',
      hasCredentials: false,
      isReachable: false,
      httpAdminReachable: false,
      httpsAdminReachable: false,
      latencyMs: null,
      lastCheckedAt: null,
      capabilities: {
        deviceDiscovery: false,
        dhcpClients: false,
        snmp: false,
        bandwidthMonitoring: false,
        perDeviceBandwidth: false,
        deviceBlocking: false,
        deviceUnblocking: false,
      },
      limitationReason: 'Select or discover your gateway router on the WiFi Discovery screen.',
    };
  }

  const candidate = await standaloneDiscoverRouterGateway(
    {
      ipAddress: state.router.ipAddress,
      httpPort: state.router.httpPort,
      httpsPort: state.router.httpsPort,
    },
    hooks
  );

  const creds = await resolveStandaloneRouterCredentials(state.router);
  const authConfigured = Boolean(creds?.password);

  const updatedStatus = await mutateStandaloneState((st) => {
    if (!st.router) return null;
    st.router.isReachable = candidate.isReachable;
    st.router.httpAdminReachable = candidate.httpAdminReachable;
    st.router.httpsAdminReachable = candidate.httpsAdminReachable;
    st.router.lastLatencyMs = candidate.latencyMs;
    st.router.lastCheckedAt = new Date().toISOString();
    if (candidate.detectedModel) st.router.model = candidate.detectedModel;
    if (candidate.detectedFirmware) st.router.firmwareVersion = candidate.detectedFirmware;
    if (candidate.detectedBanner) st.router.detectedBanner = candidate.detectedBanner;

    if (st.router.adapterType === 'mercusys-mw301r') {
      st.router.capabilities = {
        deviceDiscovery: authConfigured,
        dhcpClients: authConfigured,
        snmp: false,
        bandwidthMonitoring: false,
        perDeviceBandwidth: false,
        deviceBlocking: authConfigured,
        deviceUnblocking: authConfigured,
      };
      st.router.limitationReason = authConfigured
        ? null
        : 'MERCUSYS MW301R detected, but router admin password is not configured.';
    } else {
      st.router.limitationReason = candidate.limitationReason;
    }

    return buildStandaloneRouterStatus(st.router);
  });

  const finalStatus = updatedStatus!;
  standaloneEventBus.emit(SOCKET_EVENTS.ROUTER_STATUS, finalStatus);
  return finalStatus;
}

export async function standaloneProbeRouter(hooks?: StandaloneRouterHooks): Promise<RouterStatus> {
  const status = await standaloneGetRouterStatus(hooks);
  await appendAuditLog('router.probe', 'router', String(status.id ?? 'primary'), status.isReachable ? 'success' : 'failure', {
    ipAddress: status.ipAddress,
    httpAdminReachable: status.httpAdminReachable,
    httpsAdminReachable: status.httpsAdminReachable,
    detectedBanner: status.detectedBanner ?? null,
  });
  return status;
}

export async function standaloneUpdateRouterConfig(updates: {
  name?: string;
  brand?: string | null;
  model?: string | null;
  firmwareVersion?: string | null;
  ipAddress?: string;
  macAddress?: string | null;
  adapterType?: string;
  httpPort?: number | null;
  httpsPort?: number | null;
  username?: string;
  password?: string;
}): Promise<RouterStatus> {
  let encryptedCreds: string | undefined;
  if (updates.username !== undefined || updates.password !== undefined) {
    encryptedCreds = await encryptLocalCredentials({
      username: updates.username ?? '',
      password: updates.password ?? '',
    });
  }

  const saved = await mutateStandaloneState((state) => {
    const now = new Date().toISOString();
    if (!state.router) {
      state.router = {
        id: 1,
        name: updates.name || 'Primary Gateway Router',
        brand: updates.brand ?? null,
        model: updates.model ?? null,
        firmwareVersion: updates.firmwareVersion ?? null,
        detectedBanner: null,
        ipAddress: updates.ipAddress || state.networkConfig?.gatewayIp || '192.168.0.1',
        macAddress: normalizeMacAddress(updates.macAddress ?? null),
        adapterType: updates.adapterType || 'generic',
        httpPort: updates.httpPort ?? 80,
        httpsPort: updates.httpsPort ?? 443,
        encryptedCredentials: encryptedCreds ?? null,
        capabilities: {
          deviceDiscovery: false,
          dhcpClients: false,
          snmp: false,
          bandwidthMonitoring: false,
          perDeviceBandwidth: false,
          deviceBlocking: false,
          deviceUnblocking: false,
        },
        isReachable: false,
        httpAdminReachable: false,
        httpsAdminReachable: false,
        lastLatencyMs: null,
        lastCheckedAt: null,
        limitationReason: null,
        updatedAt: now,
      };
    } else {
      if (updates.name !== undefined) state.router.name = updates.name;
      if (updates.brand !== undefined) state.router.brand = updates.brand;
      if (updates.model !== undefined) state.router.model = updates.model;
      if (updates.firmwareVersion !== undefined) state.router.firmwareVersion = updates.firmwareVersion;
      if (updates.ipAddress !== undefined) state.router.ipAddress = updates.ipAddress;
      if (updates.macAddress !== undefined) {
        state.router.macAddress = normalizeMacAddress(updates.macAddress);
      }
      if (updates.adapterType !== undefined) state.router.adapterType = updates.adapterType;
      if (updates.httpPort !== undefined && updates.httpPort !== null) {
        state.router.httpPort = updates.httpPort;
      }
      if (updates.httpsPort !== undefined && updates.httpsPort !== null) {
        state.router.httpsPort = updates.httpsPort;
      }
      if (encryptedCreds !== undefined) {
        setStandaloneEphemeralCredentials(state.router.id, null);
        state.router.encryptedCredentials = encryptedCreds;
      }
      state.router.updatedAt = now;
    }

    return state.router;
  });

  savePersistentRouterConfig({
    id: saved.id,
    name: saved.name,
    brand: saved.brand,
    model: saved.model,
    firmwareVersion: saved.firmwareVersion,
    ipAddress: saved.ipAddress,
    macAddress: saved.macAddress,
    adapterType: saved.adapterType,
    httpPort: saved.httpPort,
    httpsPort: saved.httpsPort,
    encryptedCredentials: saved.encryptedCredentials,
    updatedAt: saved.updatedAt,
  });

  await appendAuditLog('router.update_config', 'router', String(saved.id), 'success', {
    name: saved.name,
    ipAddress: saved.ipAddress,
    adapterType: saved.adapterType,
    credentialsUpdated: encryptedCreds !== undefined,
  });

  return standaloneGetRouterStatus();
}

export async function standaloneBlockOrUnblockDevice(
  action: 'block' | 'unblock',
  deviceId: number,
  hooks?: StandaloneRouterHooks
): Promise<ManagementResult> {
  const state = await getStandaloneState();
  const device = state.devices.find((d) => d.id === deviceId);
  if (!device) {
    throw new StandaloneApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  }
  const normalizedMac = normalizeMacAddress(device.macAddress);
  if (!normalizedMac) {
    throw new StandaloneApiError(
      400,
      'MAC_REQUIRED',
      'Device does not have a valid verified MAC address'
    );
  }

  const router = state.router;
  if (!router) {
    throw new StandaloneApiError(404, 'ROUTER_NOT_CONFIGURED', 'No router is configured');
  }

  let result: ManagementResult;
  if (router.adapterType !== 'mercusys-mw301r') {
    result = {
      success: false,
      supported: false,
      routerVerified: false,
      message: `Router adapter '${router.adapterType}' does not expose a verified device blocking API.`,
    };
  } else {
    const creds = await resolveStandaloneRouterCredentials(router);
    if (!creds?.password) {
      result = {
        success: false,
        supported: false,
        routerVerified: false,
        message: 'Router admin password is not configured. Configure MW301R credentials in Settings first.',
      };
    } else {
      const transport = hooks?.transport ?? new TauriMw301rTransport();
      const client = new Mw301rClient(router.ipAddress, router.httpPort, transport);
      try {
        result = await client.withAuthenticatedSession(creds.password, async (sessionId) => {
          let friendlyName = device.customName || device.hostname;
          try {
            const stations = await fetchMw301rConnectedDevices(client, sessionId);
            const match = stations.find((s) => s.macAddress === normalizedMac);
            if (match?.hostname) friendlyName = match.hostname;
          } catch {
            // Optional friendly name resolution
          }
          return action === 'block'
            ? blockMacOnMw301r(client, sessionId, normalizedMac, friendlyName)
            : unblockMacOnMw301r(client, sessionId, normalizedMac, friendlyName);
        });
      } catch (err) {
        result = {
          success: false,
          supported: true,
          routerVerified: false,
          message: err instanceof Error ? err.message : 'MW301R communication failure.',
        };
      }
    }
  }

  const outcome: AuditLogRecord['outcome'] = result.supported
    ? result.success
      ? 'success'
      : 'failure'
    : 'unsupported';
  const ruleStatus: DeviceRuleRecord['status'] = !result.supported
    ? 'unsupported'
    : result.success && result.routerVerified
      ? action === 'block'
        ? 'active'
        : 'revoked'
      : 'failed';
  const now = new Date().toISOString();

  await mutateStandaloneState((st) => {
    st.auditLogs.unshift({
      id: st.nextIds.audit++,
      userId: null,
      action: action === 'block' ? 'router.block_device' : 'router.unblock_device',
      resourceType: 'device',
      resourceId: String(deviceId),
      outcome,
      details: {
        macAddress: device.macAddress,
        supported: result.supported,
        routerVerified: result.routerVerified,
        message: result.message,
      },
      ipAddress: null,
      createdAt: now,
    });

    st.deviceRules.unshift({
      id: st.nextIds.rule++,
      deviceId,
      ruleType: action === 'block' ? 'block' : 'allow',
      status: ruleStatus,
      reason: result.message,
      routerVerified: result.routerVerified,
      createdByUserId: null,
      createdAt: now,
      updatedAt: now,
    });

    st.networkEvents.unshift({
      id: st.nextIds.event++,
      eventType: 'management_operation',
      severity: result.success ? 'info' : 'warning',
      title: `${action === 'block' ? 'Block' : 'Unblock'} device ${result.success && result.routerVerified ? 'verified' : outcome}: ${device.customName || device.hostname || device.macAddress}`,
      description: result.message,
      deviceId,
      metadata: null,
      createdAt: now,
    });

    if (result.success && result.routerVerified) {
      const target = st.devices.find((d) => d.id === deviceId);
      if (target) {
        target.isBlocked = action === 'block';
        target.updatedAt = now;
      }
    }
  });

  standaloneEventBus.emit(
    result.success && result.routerVerified
      ? SOCKET_EVENTS.MANAGEMENT_COMPLETED
      : SOCKET_EVENTS.MANAGEMENT_FAILED,
    { deviceId, action, result }
  );

  return result;
}
