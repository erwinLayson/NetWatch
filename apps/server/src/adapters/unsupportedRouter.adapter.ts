import type {
  ManagementResult,
  NetworkDevice,
  RouterCapabilities,
  RouterStatus,
  TrafficStatistics,
} from '@netwatch/shared';
import type { RouterAdapter } from './routerAdapter.interface.js';

export const UNSUPPORTED_CAPABILITIES: RouterCapabilities = {
  deviceDiscovery: false,
  dhcpClients: false,
  snmp: false,
  bandwidthMonitoring: false,
  perDeviceBandwidth: false,
  deviceBlocking: false,
  deviceUnblocking: false,
};

export class UnsupportedRouterAdapter implements RouterAdapter {
  constructor(
    private readonly config: {
      name: string;
      ipAddress: string;
      macAddress: string | null;
      brand?: string | null;
      model?: string | null;
      reason?: string;
    }
  ) {}

  async getCapabilities(): Promise<RouterCapabilities> {
    return { ...UNSUPPORTED_CAPABILITIES };
  }

  async getStatus(): Promise<RouterStatus> {
    return {
      name: this.config.name,
      brand: this.config.brand ?? null,
      model: this.config.model ?? null,
      ipAddress: this.config.ipAddress,
      macAddress: this.config.macAddress,
      adapterType: 'unsupported',
      isReachable: false,
      httpAdminReachable: false,
      httpsAdminReachable: false,
      latencyMs: null,
      lastCheckedAt: new Date().toISOString(),
      capabilities: await this.getCapabilities(),
      limitationReason:
        this.config.reason ??
        'Router model and management API are not yet verified. Generic LAN monitoring remains active.',
    };
  }

  async getConnectedDevices(): Promise<NetworkDevice[]> {
    return [];
  }

  async getTrafficStatistics(): Promise<TrafficStatistics | null> {
    return null;
  }

  async blockDevice(_macAddress: string): Promise<ManagementResult> {
    return {
      success: false,
      supported: false,
      routerVerified: false,
      message: 'Device blocking is unavailable: router management API is unsupported or unverified.',
    };
  }

  async unblockDevice(_macAddress: string): Promise<ManagementResult> {
    return {
      success: false,
      supported: false,
      routerVerified: false,
      message:
        'Device unblocking is unavailable: router management API is unsupported or unverified.',
    };
  }
}
