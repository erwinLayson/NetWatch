import { eq } from 'drizzle-orm';
import {
  classifyRouterDiscoveryCandidate,
  lookupManufacturer,
  type RouterDiscoveryCandidate,
} from '@netwatch/shared';
import { Mw301rClient } from '../adapters/mercusys-mw301r/mw301r.client.js';
import type { Mw301rDeviceInfo, Mw301rTransport } from '../adapters/mercusys-mw301r/mw301r.types.js';
import { db } from '../db/index.js';
import { networkConfigurations, routers } from '../db/schema/index.js';
import { serverSession } from '../session/sessionStore.js';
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
    ipAddress:
      serverSession.activeRouter?.ipAddress ||
      netConfig?.gatewayIp ||
      routerRow?.ipAddress ||
      '192.168.0.1',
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

  const [inspection, mw301rInfo, existingRouter] = await Promise.all([
    inspectHttp(targetIp, httpPort, httpsPort),
    readMw301rInfo(targetIp, httpPort),
    db.select().from(routers).where(eq(routers.ipAddress, targetIp)).get(),
  ]);

  const matchedDevice = serverSession.devices.find((d) => d.currentIp === targetIp);
  const activeSessionRouter =
    serverSession.activeRouter?.ipAddress === targetIp ? serverSession.activeRouter : null;

  const isReachable =
    Boolean(mw301rInfo) || inspection.httpAdminReachable || inspection.httpsAdminReachable;
  const httpAdminReachable = Boolean(mw301rInfo) || inspection.httpAdminReachable;
  const httpsAdminReachable = inspection.httpsAdminReachable;

  const gatewayMac =
    matchedDevice?.macAddress ??
    activeSessionRouter?.macAddress ??
    existingRouter?.macAddress ??
    null;

  const classification = classifyRouterDiscoveryCandidate({
    targetIp,
    httpPort,
    httpsPort,
    isReachable,
    detectedBanner: inspection.detectedBanner,
    detectedModelHint: inspection.detectedModelHint,
    gatewayMacVendor: lookupManufacturer(gatewayMac),
    mw301rInfo,
  });

  return {
    ipAddress: targetIp,
    macAddress: gatewayMac,
    subnetCidr: options.subnetCidr ?? fallback.subnetCidr,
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
    hasSavedCredentials: hasSavedCredentialsOnDisk(existingRouter?.encryptedCredentials ?? null),
    capabilities: classification.capabilities,
    limitationReason: classification.limitationReason,
  };
}
