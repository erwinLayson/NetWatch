import type {
  ManagementResult,
  NetworkDevice,
  RouterCapabilities,
  RouterStatus,
  TrafficStatistics,
} from '@netwatch/shared';
import type { RouterAdapter } from './routerAdapter.interface.js';

export class GenericSnmpAdapter implements RouterAdapter {
  constructor(
    private readonly config: {
      id?: number;
      name: string;
      brand: string | null;
      model: string | null;
      ipAddress: string;
      macAddress: string | null;
      snmpConfigured?: boolean;
    }
  ) {}

  async getCapabilities(): Promise<RouterCapabilities> {
    const enabled = Boolean(this.config.snmpConfigured);
    return {
      deviceDiscovery: enabled,
      dhcpClients: false,
      snmp: enabled,
      bandwidthMonitoring: enabled,
      perDeviceBandwidth: false,
      deviceBlocking: false,
      deviceUnblocking: false,
    };
  }

  async getStatus(): Promise<RouterStatus> {
    return {
      id: this.config.id,
      name: this.config.name,
      brand: this.config.brand,
      model: this.config.model,
      ipAddress: this.config.ipAddress,
      macAddress: this.config.macAddress,
      adapterType: 'snmp',
      isReachable: false,
      httpAdminReachable: false,
      httpsAdminReachable: false,
      latencyMs: null,
      lastCheckedAt: new Date().toISOString(),
      capabilities: await this.getCapabilities(),
      limitationReason: this.config.snmpConfigured
        ? 'SNMP polling is handled by the local monitoring agent.'
        : 'SNMP community/v3 credentials are not configured or verified on this router.',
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
      message: 'SNMP adapter is read-only and does not support device blocking.',
    };
  }

  async unblockDevice(_macAddress: string): Promise<ManagementResult> {
    return {
      success: false,
      supported: false,
      routerVerified: false,
      message: 'SNMP adapter is read-only and does not support device unblocking.',
    };
  }
}
