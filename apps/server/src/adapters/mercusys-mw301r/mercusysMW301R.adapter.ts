import {
  normalizeMacAddress,
  type ManagementResult,
  type NetworkDevice,
  type RouterCapabilities,
  type RouterStatus,
  type TrafficStatistics,
} from '@netwatch/shared';
import { inspectRouterHttpEndpoint } from '../../utils/routerInspector.js';
import type { RouterAdapter } from '../routerAdapter.interface.js';
import { blockMacOnMw301r, unblockMacOnMw301r } from './mw301r.accessControl.js';
import { Mw301rAuthError } from './mw301r.auth.js';
import { Mw301rClient } from './mw301r.client.js';
import { fetchMw301rConnectedDevices } from './mw301r.devices.js';
import type { Mw301rAdapterConfig } from './mw301r.types.js';

export class MercusysMW301RAdapter implements RouterAdapter {
  private readonly client: Mw301rClient;

  constructor(private readonly config: Mw301rAdapterConfig) {
    this.client = new Mw301rClient(
      config.ipAddress,
      config.httpPort ?? 80,
      config.transport
    );
  }

  private hasCredentials(): boolean {
    return Boolean(this.config.credentials?.password);
  }

  async getCapabilities(): Promise<RouterCapabilities> {
    const authConfigured = this.hasCredentials();
    return {
      deviceDiscovery: authConfigured,
      dhcpClients: authConfigured,
      snmp: false,
      bandwidthMonitoring: false,
      perDeviceBandwidth: false,
      deviceBlocking: authConfigured,
      deviceUnblocking: authConfigured,
    };
  }

  async getStatus(): Promise<RouterStatus> {
    const httpPort = this.config.httpPort ?? 80;
    const httpsPort = this.config.httpsPort ?? 443;

    const [inspection, publicInfo] = await Promise.all([
      inspectRouterHttpEndpoint(this.config.ipAddress, httpPort, httpsPort),
      this.client.readPublicDeviceInfo(),
    ]);

    const capabilities = await this.getCapabilities();
    const isReachable =
      Boolean(publicInfo) || inspection.httpAdminReachable || inspection.httpsAdminReachable;

    const detectedModel =
      publicInfo?.modelName ?? this.config.model ?? inspection.detectedModelHint ?? 'MW301R';
    const detectedBrand = publicInfo?.manufacturer ?? this.config.brand ?? 'MERCUSYS';
    const detectedFirmware = publicInfo?.firmwareVersion ?? this.config.firmwareVersion ?? null;

    let limitationReason: string | null = null;
    if (!this.hasCredentials()) {
      limitationReason =
        'MERCUSYS MW301R detected, but router admin password is not configured. Add the router password in Settings to enable connected device retrieval and Access Control blocking.';
    } else if (!isReachable) {
      limitationReason = `MERCUSYS MW301R at ${this.config.ipAddress}:${httpPort} is currently unreachable.`;
    }

    return {
      id: this.config.id,
      name: this.config.name,
      brand: detectedBrand,
      model: detectedModel,
      firmwareVersion: detectedFirmware,
      detectedBanner:
        publicInfo?.fullName && publicInfo.hardwareVersion
          ? `${publicInfo.fullName} (${publicInfo.hardwareVersion})`
          : inspection.detectedBanner,
      ipAddress: this.config.ipAddress,
      macAddress: this.config.macAddress,
      adapterType: 'mercusys-mw301r',
      httpPort,
      httpsPort,
      hasCredentials: this.hasCredentials(),
      isReachable,
      httpAdminReachable: Boolean(publicInfo) || inspection.httpAdminReachable,
      httpsAdminReachable: inspection.httpsAdminReachable,
      latencyMs: inspection.latencyMs,
      lastCheckedAt: new Date().toISOString(),
      capabilities,
      limitationReason,
    };
  }

  async getConnectedDevices(): Promise<NetworkDevice[]> {
    const password = this.config.credentials?.password;
    if (!password) return [];

    return this.client.withAuthenticatedSession(password, (sessionId) =>
      fetchMw301rConnectedDevices(this.client, sessionId)
    );
  }

  async getTrafficStatistics(): Promise<TrafficStatistics | null> {
    // MW301R does not expose SNMP or verified whole-network WAN byte counters
    return null;
  }

  private async runAccessControlAction(
    action: 'block' | 'unblock',
    macAddress: string
  ): Promise<ManagementResult> {
    const normalizedMac = normalizeMacAddress(macAddress);
    if (!normalizedMac) {
      return {
        success: false,
        supported: true,
        routerVerified: false,
        message: 'Invalid MAC address format.',
      };
    }

    const password = this.config.credentials?.password;
    if (!password) {
      return {
        success: false,
        supported: false,
        routerVerified: false,
        message:
          'Router admin password is not configured. Configure MW301R credentials in Settings before blocking or unblocking devices.',
      };
    }

    try {
      return await this.client.withAuthenticatedSession(password, async (sessionId) => {
        // Resolve friendly name from router station table when available (never fail if empty)
        let friendlyName: string | null = null;
        try {
          const devices = await fetchMw301rConnectedDevices(this.client, sessionId);
          const match = devices.find((d) => d.macAddress === normalizedMac);
          friendlyName = match?.hostname ?? null;
        } catch {
          friendlyName = null;
        }

        return action === 'block'
          ? blockMacOnMw301r(this.client, sessionId, normalizedMac, friendlyName)
          : unblockMacOnMw301r(this.client, sessionId, normalizedMac, friendlyName);
      });
    } catch (err) {
      if (err instanceof Mw301rAuthError) {
        return {
          success: false,
          supported: true,
          routerVerified: false,
          message: err.message,
          details: { errorCode: err.code },
        };
      }
      return {
        success: false,
        supported: true,
        routerVerified: false,
        message: err instanceof Error ? err.message : 'MW301R communication failure.',
      };
    }
  }

  async blockDevice(macAddress: string): Promise<ManagementResult> {
    return this.runAccessControlAction('block', macAddress);
  }

  async unblockDevice(macAddress: string): Promise<ManagementResult> {
    return this.runAccessControlAction('unblock', macAddress);
  }
}
