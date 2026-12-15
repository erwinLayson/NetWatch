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

/**
 * Adapter for Mercury / Mercusys routers.
 * Per NetWatch policy, management capabilities remain disabled until the exact router
 * model, firmware, and a verified management interface are confirmed.
 */
export class MercusysAdapter implements RouterAdapter {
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
      hasVerifiedApi?: boolean;
    }
  ) {}

  async getCapabilities(): Promise<RouterCapabilities> {
    // Only verified models/APIs may advertise capabilities; never assume MAC filtering from HTTP port 80.
    return { ...UNSUPPORTED_CAPABILITIES };
  }

  async getStatus(): Promise<RouterStatus> {
    const inspection = await inspectRouterHttpEndpoint(
      this.config.ipAddress,
      this.config.httpPort ?? 80,
      this.config.httpsPort ?? 443
    );

    return {
      id: this.config.id,
      name: this.config.name,
      brand: this.config.brand ?? 'Mercury / Mercusys',
      model: this.config.model ?? inspection.detectedModelHint,
      firmwareVersion: this.config.firmwareVersion ?? null,
      detectedBanner: inspection.detectedBanner,
      ipAddress: this.config.ipAddress,
      macAddress: this.config.macAddress,
      adapterType: 'mercusys',
      httpPort: this.config.httpPort ?? 80,
      httpsPort: this.config.httpsPort ?? 443,
      isReachable: inspection.httpAdminReachable || inspection.httpsAdminReachable,
      httpAdminReachable: inspection.httpAdminReachable,
      httpsAdminReachable: inspection.httpsAdminReachable,
      latencyMs: inspection.latencyMs,
      lastCheckedAt: new Date().toISOString(),
      capabilities: await this.getCapabilities(),
      limitationReason: this.config.model
        ? `Mercusys/Mercury (${this.config.model}) HTTP admin reachability verified, but automated DHCP/MAC filtering API is not yet verified for this firmware.`
        : 'Mercury/Mercusys exact model and firmware management API have not been verified yet. Passive reachability and LAN agent monitoring remain active.',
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
        'MercusysAdapter blocking is disabled until the exact router model and supported management API are verified.',
    };
  }

  async unblockDevice(_macAddress: string): Promise<ManagementResult> {
    return {
      success: false,
      supported: false,
      routerVerified: false,
      message:
        'MercusysAdapter unblocking is disabled until the exact router model and supported management API are verified.',
    };
  }
}
