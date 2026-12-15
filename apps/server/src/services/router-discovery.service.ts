import { eq } from 'drizzle-orm';
import type { RouterCapabilities, RouterDiscoveryCandidate } from '@netwatch/shared';
import { Mw301rClient } from '../adapters/mercusys-mw301r/mw301r.client.js';
import type { Mw301rDeviceInfo, Mw301rTransport } from '../adapters/mercusys-mw301r/mw301r.types.js';
import { UNSUPPORTED_CAPABILITIES } from '../adapters/unsupportedRouter.adapter.js';
import { db } from '../db/index.js';
import { devices, networkConfigurations, routers } from '../db/schema/index.js';
import { inspectRouterHttpEndpoint, type RouterHttpInspection } from '../utils/routerInspector.js';
import { hasSavedCredentialsOnDisk } from './router-credentials.service.js';

export interface DiscoveryProbeHooks {
  inspectHttp?: (
    ipAddress: string,
    httpPort: number,
    httpsPort: number
  ) => Promise<RouterHttpInspection>;
  readMw301rInfo?: (ipAddress: string, httpPort: number) => Promise<Mw301rDeviceInfo | null>;
  transport?: Mw301rTransport;
}

export async function resolveDefaultGatewayCandidate(): Promise<{
  ipAddress: string;
  subnetCidr: string | null;
}> {
  const [netConfig, routerRow] = await Promise.all([
    db.select().from(networkConfigurations).where(eq(networkConfigurations.isActive, true)).get(),
    db.select().from(routers).get(),
  ]);

  return {
    ipAddress: netConfig?.gatewayIp || routerRow?.ipAddress || '192.168.0.1',
    subnetCidr: netConfig?.subnetCidr ?? null,
  };
}

export async function discoverRouterGateway(
  options: {
    ipAddress?: string;
    ssid?: string | null;
    subnetCidr?: string | null;
    interfaceName?: string | null;
    isConnectedWifiGateway?: boolean;
    httpPort?: number;
    httpsPort?: number;
  } = {},
  hooks?: DiscoveryProbeHooks
): Promise<RouterDiscoveryCandidate> {
  const fallback = await resolveDefaultGatewayCandidate();
  const targetIp = options.ipAddress?.trim() || fallback.ipAddress;
  const httpPort = options.httpPort ?? 80;
  const httpsPort = options.httpsPort ?? 443;

  const inspectHttp = hooks?.inspectHttp ?? inspectRouterHttpEndpoint;
  const readMw301rInfo =
    hooks?.readMw301rInfo ??
    ((ip: string, port: number) =>
      new Mw301rClient(ip, port, hooks?.transport).readPublicDeviceInfo());

  const [inspection, mw301rInfo, matchedDevice, existingRouter] = await Promise.all([
    inspectHttp(targetIp, httpPort, httpsPort),
    readMw301rInfo(targetIp, httpPort),
    db.select().from(devices).where(eq(devices.currentIp, targetIp)).get(),
    db.select().from(routers).where(eq(routers.ipAddress, targetIp)).get(),
  ]);

  const isReachable =
    Boolean(mw301rInfo) || inspection.httpAdminReachable || inspection.httpsAdminReachable;
  const httpAdminReachable = Boolean(mw301rInfo) || inspection.httpAdminReachable;
  const httpsAdminReachable = inspection.httpsAdminReachable;

  let detectedBrand: string | null = null;
  let detectedModel: string | null = null;
  let detectedFirmware: string | null = null;
  let detectedHardware: string | null = null;
  const detectedBanner =
    mw301rInfo?.fullName && mw301rInfo.hardwareVersion
      ? `${mw301rInfo.fullName} (${mw301rInfo.hardwareVersion})`
      : inspection.detectedBanner;

  let recommendedAdapter = 'generic';
  let supportsManagement = false;
  let requiresCredentials = false;
  let capabilities: RouterCapabilities = { ...UNSUPPORTED_CAPABILITIES };
  let limitationReason: string | null = null;

  const bannerUpper = `${mw301rInfo?.manufacturer ?? ''} ${mw301rInfo?.modelName ?? ''} ${inspection.detectedBanner ?? ''} ${inspection.detectedModelHint ?? ''}`.toUpperCase();

  if (
    mw301rInfo &&
    (mw301rInfo.modelName?.toUpperCase().includes('MW301R') ||
      mw301rInfo.manufacturer?.toUpperCase().includes('MERCUSYS'))
  ) {
    detectedBrand = mw301rInfo.manufacturer ?? 'MERCUSYS';
    detectedModel = mw301rInfo.modelName ?? 'MW301R';
    detectedFirmware = mw301rInfo.firmwareVersion ?? null;
    detectedHardware = mw301rInfo.hardwareVersion ?? null;
    recommendedAdapter = 'mercusys-mw301r';
    supportsManagement = true;
    requiresCredentials = true;
    capabilities = {
      deviceDiscovery: true,
      dhcpClients: true,
      snmp: false,
      bandwidthMonitoring: false,
      perDeviceBandwidth: false,
      deviceBlocking: true,
      deviceUnblocking: true,
    };
  } else if (!isReachable) {
    limitationReason = `Router administration ports (${httpPort}/${httpsPort}) did not respond at ${targetIp}. Verify that you are connected to this router or enter a valid router IP manually.`;
  } else if (bannerUpper.includes('MW301R')) {
    detectedBrand = 'MERCUSYS';
    detectedModel = 'MW301R';
    recommendedAdapter = 'mercusys-mw301r';
    supportsManagement = true;
    requiresCredentials = true;
    capabilities = {
      deviceDiscovery: true,
      dhcpClients: true,
      snmp: false,
      bandwidthMonitoring: false,
      perDeviceBandwidth: false,
      deviceBlocking: true,
      deviceUnblocking: true,
    };
  } else if (bannerUpper.includes('MERCUSYS') || bannerUpper.includes('MERCURY')) {
    detectedBrand = 'MERCUSYS / Mercury';
    detectedModel = inspection.detectedModelHint ?? null;
    recommendedAdapter = 'mercusys';
    limitationReason =
      'Router web page matched Mercury/Mercusys, but its exact model management API is not yet verified. Monitoring will run in passive LAN mode without automated device blocking.';
  } else if (bannerUpper.includes('TP-LINK') || bannerUpper.includes('ARCHER')) {
    detectedBrand = 'TP-Link';
    detectedModel = inspection.detectedModelHint ?? null;
    recommendedAdapter = 'generic';
    limitationReason =
      'TP-Link router web interface is reachable, but this model does not expose a verified NetWatch management adapter yet. Passive LAN agent monitoring remains supported.';
  } else {
    recommendedAdapter = 'generic';
    detectedModel = inspection.detectedModelHint ?? null;
    limitationReason =
      'Router web interface responded, but no supported router management adapter matched automatically. Automated blocking is disabled.';
  }

  return {
    ipAddress: targetIp,
    macAddress: matchedDevice?.macAddress ?? existingRouter?.macAddress ?? null,
    subnetCidr: options.subnetCidr ?? fallback.subnetCidr,
    interfaceName: options.interfaceName ?? null,
    ssid: options.ssid ?? null,
    isConnectedWifiGateway: options.isConnectedWifiGateway ?? true,
    isReachable,
    httpAdminReachable,
    httpsAdminReachable,
    latencyMs: inspection.latencyMs,
    detectedBrand,
    detectedModel,
    detectedFirmware,
    detectedHardware,
    detectedBanner,
    recommendedAdapter,
    supportsManagement,
    requiresCredentials,
    hasSavedCredentials: hasSavedCredentialsOnDisk(existingRouter?.encryptedCredentials ?? null),
    capabilities,
    limitationReason,
  };
}
