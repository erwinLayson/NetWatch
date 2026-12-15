import axios, { type AxiosInstance } from 'axios';
import os from 'node:os';
import { API_PREFIX } from '@netwatch/shared';
import { agentConfig } from '../config/env.js';
import type { DiscoveredDevicePayload } from '../discovery/lanScanner.js';
import type { MetricPayload } from '../monitoring/connectivityMonitor.js';
import type { DetectedInterface } from '../types/index.js';
import { agentLogger } from '../utils/logger.js';

function isUnauthorizedError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'response' in err &&
    typeof (err as { response?: { status?: number } }).response?.status === 'number' &&
    (err as { response: { status: number } }).response.status === 401
  );
}

export class BackendClient {
  private readonly http: AxiosInstance;
  private token: string | null;

  constructor(httpClient?: AxiosInstance) {
    this.token = agentConfig.NETWATCH_AGENT_TOKEN || null;
    this.http =
      httpClient ??
      axios.create({
        baseURL: `${agentConfig.NETWATCH_SERVER_URL}${API_PREFIX}`,
        timeout: 10000,
        headers: {
          'Content-Type': 'application/json',
        },
      });
  }

  async register(iface: DetectedInterface | null): Promise<void> {
    const res = await this.http.post(
      '/agent/register',
      {
        agentId: agentConfig.NETWATCH_AGENT_ID,
        name: agentConfig.NETWATCH_AGENT_NAME,
        hostname: os.hostname(),
        platform: process.platform,
        version: '0.1.0',
        interfaceName: iface?.iface ?? null,
        localIp: iface?.ip4 ?? null,
        gatewayIp: iface?.defaultGateway ?? null,
        subnetCidr: iface?.subnetCidr ?? null,
      },
      {
        headers: {
          'x-agent-secret': agentConfig.AGENT_SHARED_SECRET,
        },
      }
    );

    this.token = res.data.data.token;
    agentLogger.info('Agent registered with NetWatch server', {
      agentId: agentConfig.NETWATCH_AGENT_ID,
      interfaceName: iface?.iface ?? null,
      localIp: iface?.ip4 ?? null,
    });
  }

  private async postAuthenticated<T>(
    endpoint: string,
    payload: unknown,
    ifaceForRecovery: DetectedInterface | null
  ): Promise<T> {
    if (!this.token) {
      await this.register(ifaceForRecovery);
    }

    try {
      const res = await this.http.post(endpoint, payload, {
        headers: {
          Authorization: `Bearer ${this.token}`,
        },
      });
      return res.data.data as T;
    } catch (err) {
      // Recover automatically if server rotated/invalidated token or restarted with a fresh DB
      if (isUnauthorizedError(err)) {
        agentLogger.warn('Agent token rejected (401); attempting re-registration', { endpoint });
        this.token = null;
        await this.register(ifaceForRecovery);
        const retryRes = await this.http.post(endpoint, payload, {
          headers: {
            Authorization: `Bearer ${this.token}`,
          },
        });
        return retryRes.data.data as T;
      }
      throw err;
    }
  }

  async sendHeartbeat(iface: DetectedInterface | null): Promise<void> {
    await this.postAuthenticated(
      '/agent/heartbeat',
      {
        agentId: agentConfig.NETWATCH_AGENT_ID,
        interfaceName: iface?.iface ?? null,
        localIp: iface?.ip4 ?? null,
        gatewayIp: iface?.defaultGateway ?? null,
        subnetCidr: iface?.subnetCidr ?? null,
        uptimeSec: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      iface
    );
  }

  async sendDiscovery(
    iface: DetectedInterface,
    devices: DiscoveredDevicePayload[]
  ): Promise<{ createdCount: number; updatedCount: number }> {
    return this.postAuthenticated(
      '/agent/discovery',
      {
        agentId: agentConfig.NETWATCH_AGENT_ID,
        subnetCidr: iface.subnetCidr ?? '',
        gatewayIp: iface.defaultGateway,
        devices,
        scannedAt: new Date().toISOString(),
      },
      iface
    );
  }

  async sendMetrics(metrics: MetricPayload[]): Promise<{ inserted: number }> {
    if (metrics.length === 0) return { inserted: 0 };
    return this.postAuthenticated(
      '/agent/metrics',
      {
        agentId: agentConfig.NETWATCH_AGENT_ID,
        metrics,
      },
      null
    );
  }
}
