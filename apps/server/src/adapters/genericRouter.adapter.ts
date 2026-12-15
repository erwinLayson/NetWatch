import type {
  ManagementResult,
  NetworkDevice,
  RouterCapabilities,
  RouterStatus,
  TrafficStatistics,
} from '@netwatch/shared';
import { inspectRouterHttpEndpoint } from '../utils/routerInspector.js';
import type { RouterAdapter } from './routerAdapter.interface.js';
import { UNSUPPORTED_CAPABILITIES } from './unsupportedRouter.adapter.js';

export class GenericRouterAdapter implements RouterAdapter {
  constructor(
    private readonly config: {
      id?: number;
      name: string;
      brand: string | null;
      model: string | null;
      firmwareVersion?: string | null;
      ipAddress: string;
      macAddress: string | null;
      httpPort?: number | null;
      httpsPort?: number | null;
    }
  ) {}

  async getCapabilities(): Promise<RouterCapabilities> {
    return { ...UNSUPPORTED_CAPABILITIES };
  }

  async getStatus(): Promise<RouterStatus> {
    const httpPort = this.config.httpPort ?? 80;
    const httpsPort = this.config.httpsPort ?? 443;
    const inspection = await inspectRouterHttpEndpoint(this.config.ipAddress, httpPort, httpsPort);

    return {
      id: this.config.id,
      name: this.config.name,
      brand: this.config.brand,
      model: this.config.model ?? inspection.detectedModelHint,
      firmwareVersion: this.config.firmwareVersion ?? null,
      detectedBanner: inspection.detectedBanner,
      ipAddress: this.config.ipAddress,
      macAddress: this.config.macAddress,
      adapterType: 'generic',
      httpPort,
      httpsPort,
      isReachable: inspection.httpAdminReachable || inspection.httpsAdminReachable,
      httpAdminReachable: inspection.httpAdminReachable,
      httpsAdminReachable: inspection.httpsAdminReachable,
      latencyMs: inspection.latencyMs,
      lastCheckedAt: new Date().toISOString(),
      capabilities: await this.getCapabilities(),
      limitationReason:
        'Generic router adapter only verifies gateway/admin port reachability. Router-specific API, DHCP lease export, and MAC filtering are not verified.',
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
      message:
        'Device blocking is not supported by GenericRouterAdapter. Verify router model and management API first.',
    };
  }

  async unblockDevice(_macAddress: string): Promise<ManagementResult> {
    return {
      success: false,
      supported: false,
      routerVerified: false,
      message:
        'Device unblocking is not supported by GenericRouterAdapter. Verify router model and management API first.',
    };
  }
}
