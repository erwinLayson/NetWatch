import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import {
  connectRouterSchema,
  discoverRouterSchema,
  monitoringSettingsSchema,
  updateDeviceSchema,
  updateNetworkConfigSchema,
  updateRouterConfigSchema,
  type AgentInstanceInfo,
  type ApiResponse,
} from '@netwatch/shared';
import { detectLocalNetworkInterfaces } from '../services/network-interface';
import { isTauriRuntime } from '../lib/desktop';
import {
  StandaloneApiError,
  resetStandaloneLanEngineState,
  runStandaloneDiscoveryCycle,
  runStandaloneMonitoringCycle,
  standaloneGetBandwidthAnalytics,
  standaloneGetDeviceById,
  standaloneGetDeviceHistory,
  standaloneGetMonitoringHistory,
  standaloneGetOverview,
  standaloneListDevices,
  standaloneListEvents,
  standaloneUpdateDevice,
} from './lanEngine';
import {
  standaloneBlockOrUnblockDevice,
  standaloneConnectToRouter,
  standaloneDiscoverRouterGateway,
  standaloneForgetRouterCredentials,
  standaloneGetRouterStatus,
  standaloneProbeRouter,
  standaloneUpdateRouterConfig,
} from './routerService';
import {
  clearStandaloneSessionData,
  exportStandaloneBackupJson,
  getStandaloneState,
  mutateStandaloneState,
  persistStandaloneConfigFromState,
} from './storage';

function parseBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') {
    return raw as Record<string, unknown>;
  }
  return {};
}

function buildUrlAndParams(config: InternalAxiosRequestConfig): {
  path: string;
  searchParams: URLSearchParams;
} {
  const rawUrl = config.url ?? '/';
  const [pathnamePart, queryPart] = rawUrl.split('?');
  const path = pathnamePart.replace(/^\/api\/v1/, '') || '/';
  const searchParams = new URLSearchParams(queryPart ?? '');

  if (config.params && typeof config.params === 'object') {
    for (const [k, v] of Object.entries(config.params as Record<string, unknown>)) {
      if (v !== undefined && v !== null) {
        searchParams.set(k, String(v));
      }
    }
  }

  return { path: path.startsWith('/') ? path : `/${path}`, searchParams };
}

function okResponse<T>(config: InternalAxiosRequestConfig, data: T) {
  const payload: ApiResponse<T> = { success: true, data };
  return {
    data: payload,
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders({ 'content-type': 'application/json' }),
    config,
  };
}

function throwAxiosError(
  config: InternalAxiosRequestConfig,
  status: number,
  code: string,
  message: string
): never {
  const response = {
    data: {
      success: false,
      error: { code, message },
    },
    status,
    statusText: 'Error',
    headers: new AxiosHeaders({ 'content-type': 'application/json' }),
    config,
  };
  throw new AxiosError(message, code, config, undefined, response);
}

export async function handleStandaloneApiRequest(config: InternalAxiosRequestConfig) {
  const method = (config.method ?? 'GET').toUpperCase();
  const { path, searchParams } = buildUrlAndParams(config);
  const body = parseBody(config.data);

  try {
    // Health
    if (method === 'GET' && path === '/health') {
      return okResponse(config, {
        status: 'ok',
        mode: 'standalone',
        timestamp: new Date().toISOString(),
      });
    }

    // Network
    if (method === 'GET' && path === '/network/overview') {
      return okResponse(config, await standaloneGetOverview());
    }

    if (method === 'GET' && path === '/network/status') {
      const overview = await standaloneGetOverview();
      return okResponse(config, {
        internetConnected: overview.internetConnected,
        averageLatencyMs: overview.averageLatencyMs,
        packetLossPercent: overview.packetLossPercent,
        uptimePercent24h: overview.uptimePercent24h,
      });
    }

    if (method === 'GET' && path === '/network/configuration') {
      const state = await getStandaloneState();
      return okResponse(config, state.networkConfig);
    }

    if (method === 'PATCH' && path === '/network/configuration') {
      const parsed = updateNetworkConfigSchema.safeParse(body);
      if (!parsed.success) {
        throw new StandaloneApiError(400, 'VALIDATION_ERROR', 'Invalid network configuration payload.');
      }
      const updated = await mutateStandaloneState((state) => {
        const now = new Date().toISOString();
        state.networkConfig = {
          id: state.networkConfig?.id ?? 1,
          name: parsed.data.name,
          ssid: null,
          gatewayIp: parsed.data.gatewayIp,
          subnetCidr: parsed.data.subnetCidr,
          dnsServersJson: JSON.stringify(parsed.data.dnsServers),
          routerId: state.router?.id ?? null,
          isActive: true,
          updatedAt: now,
        };
        persistStandaloneConfigFromState(state);
        return state.networkConfig;
      });
      return okResponse(config, updated);
    }

    if (method === 'GET' && path === '/network/metrics') {
      const minutes = Number(searchParams.get('minutes')) || 60;
      return okResponse(config, await standaloneGetMonitoringHistory(minutes));
    }

    if (method === 'GET' && path === '/network/bandwidth') {
      const minutes = Number(searchParams.get('minutes')) || 1440;
      return okResponse(config, await standaloneGetBandwidthAnalytics(minutes));
    }

    if (method === 'GET' && path === '/network/interfaces') {
      const ifaces = isTauriRuntime() ? await detectLocalNetworkInterfaces() : [];
      return okResponse(config, ifaces);
    }

    if (method === 'DELETE' && path === '/network/session') {
      resetStandaloneLanEngineState();
      await clearStandaloneSessionData();
      return okResponse(config, { cleared: true });
    }

    // Devices
    if (method === 'GET' && path === '/devices') {
      const filter = searchParams.get('filter') ?? undefined;
      return okResponse(config, await standaloneListDevices(filter));
    }

    const deviceHistoryMatch = path.match(/^\/devices\/(\d+)\/history$/);
    if (method === 'GET' && deviceHistoryMatch) {
      return okResponse(config, await standaloneGetDeviceHistory(Number(deviceHistoryMatch[1])));
    }

    const deviceMetricsMatch = path.match(/^\/devices\/(\d+)\/metrics$/);
    if (method === 'GET' && deviceMetricsMatch) {
      await standaloneGetDeviceById(Number(deviceMetricsMatch[1]));
      return okResponse(config, []);
    }

    const deviceTrustMatch = path.match(/^\/devices\/(\d+)\/trust$/);
    if (deviceTrustMatch && (method === 'POST' || method === 'DELETE')) {
      return okResponse(
        config,
        await standaloneUpdateDevice(Number(deviceTrustMatch[1]), {
          isTrusted: method === 'POST',
        })
      );
    }

    const deviceIdMatch = path.match(/^\/devices\/(\d+)$/);
    if (deviceIdMatch) {
      const id = Number(deviceIdMatch[1]);
      if (method === 'GET') {
        return okResponse(config, await standaloneGetDeviceById(id));
      }
      if (method === 'PATCH') {
        const parsed = updateDeviceSchema.safeParse(body);
        if (!parsed.success) {
          throw new StandaloneApiError(400, 'VALIDATION_ERROR', 'Invalid device update payload.');
        }
        return okResponse(config, await standaloneUpdateDevice(id, parsed.data));
      }
    }

    // Router
    if (method === 'POST' && path === '/router/discover-gateway') {
      const parsed = discoverRouterSchema.safeParse(body);
      if (!parsed.success) {
        throw new StandaloneApiError(400, 'VALIDATION_ERROR', 'Invalid router gateway IP or options.');
      }
      return okResponse(config, await standaloneDiscoverRouterGateway(parsed.data));
    }

    if (method === 'POST' && path === '/router/connect') {
      const parsed = connectRouterSchema.safeParse(body);
      if (!parsed.success) {
        throw new StandaloneApiError(400, 'VALIDATION_ERROR', 'Invalid router connection request.');
      }
      const result = await standaloneConnectToRouter(parsed.data);
      // Trigger an immediate LAN & connectivity scan once connected
      void runStandaloneDiscoveryCycle();
      void runStandaloneMonitoringCycle();
      return okResponse(config, result);
    }

    if (method === 'DELETE' && path === '/router/credentials') {
      return okResponse(config, await standaloneForgetRouterCredentials());
    }

    if (method === 'GET' && path === '/router/status') {
      return okResponse(config, await standaloneGetRouterStatus());
    }

    if (method === 'POST' && path === '/router/probe') {
      return okResponse(config, await standaloneProbeRouter());
    }

    if (method === 'PATCH' && path === '/router/configuration') {
      const parsed = updateRouterConfigSchema.safeParse(body);
      if (!parsed.success) {
        throw new StandaloneApiError(400, 'VALIDATION_ERROR', 'Invalid router configuration payload.');
      }
      return okResponse(config, await standaloneUpdateRouterConfig(parsed.data));
    }

    if (method === 'GET' && path === '/router/capabilities') {
      const status = await standaloneGetRouterStatus();
      return okResponse(config, status.capabilities);
    }

    if (method === 'GET' && path === '/router/audit-logs') {
      const state = await getStandaloneState();
      return okResponse(config, state.auditLogs);
    }

    if (method === 'GET' && path === '/router/rules') {
      const state = await getStandaloneState();
      return okResponse(config, state.deviceRules);
    }

    if (method === 'POST' && path === '/router/discover') {
      const summary = await runStandaloneDiscoveryCycle();
      return okResponse(config, summary);
    }

    const routerBlockMatch = path.match(/^\/router\/devices\/(\d+)\/(block|unblock)$/);
    if (method === 'POST' && routerBlockMatch) {
      const devId = Number(routerBlockMatch[1]);
      const action = routerBlockMatch[2] as 'block' | 'unblock';
      return okResponse(config, await standaloneBlockOrUnblockDevice(action, devId));
    }

    // Events
    if (method === 'GET' && path === '/events') {
      const eventType = searchParams.get('eventType') ?? undefined;
      const from = searchParams.get('from') ?? undefined;
      return okResponse(config, await standaloneListEvents({ eventType, from }));
    }

    // Agent instances (virtual on-device scanner)
    if (method === 'GET' && path === '/agent/instances') {
      const state = await getStandaloneState();
      const nowIso = new Date().toISOString();
      const virtualAgent: AgentInstanceInfo & { isRevoked: boolean } = {
        id: 1,
        agentId: 'mobile-on-device-scanner',
        name: 'On-Device Mobile Scanner',
        hostname: 'This Device',
        platform: 'mobile-standalone',
        interfaceName: 'wlan0',
        interfaceIndex: null,
        localIp: null,
        gatewayIp: state.networkConfig?.gatewayIp ?? null,
        subnetCidr: state.networkConfig?.subnetCidr ?? null,
        status: 'online',
        lastHeartbeatAt: nowIso,
        createdAt: nowIso,
        isRevoked: false,
      };
      return okResponse(config, [virtualAgent]);
    }

    // Settings & Backup
    if (method === 'GET' && path === '/settings/monitoring') {
      const state = await getStandaloneState();
      return okResponse(config, state.monitoringSettings);
    }

    if (method === 'PATCH' && path === '/settings/monitoring') {
      const parsed = monitoringSettingsSchema.safeParse(body);
      if (!parsed.success) {
        throw new StandaloneApiError(400, 'VALIDATION_ERROR', 'Invalid monitoring settings bounds.');
      }
      const updated = await mutateStandaloneState((state) => {
        state.monitoringSettings = parsed.data;
        persistStandaloneConfigFromState(state);
        return state.monitoringSettings;
      });
      return okResponse(config, updated);
    }

    if (method === 'POST' && path === '/settings/backup') {
      const jsonContents = await exportStandaloneBackupJson();
      const backupPath = `netwatch-standalone-backup-${new Date().toISOString().slice(0, 10)}.json`;
      return okResponse(config, { backupPath, contents: jsonContents });
    }

    throw new StandaloneApiError(
      404,
      'STANDALONE_ENDPOINT_NOT_FOUND',
      `Endpoint ${method} ${path} is not implemented in standalone mode.`
    );
  } catch (err) {
    if (err instanceof StandaloneApiError) {
      throwAxiosError(config, err.statusCode, err.code, err.message);
    }
    throwAxiosError(
      config,
      500,
      'STANDALONE_ENGINE_ERROR',
      err instanceof Error ? err.message : 'Standalone engine error'
    );
  }
}
