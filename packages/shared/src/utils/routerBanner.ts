import type { RouterCapabilities } from '../types/router.types.js';

export const UNSUPPORTED_ROUTER_CAPABILITIES: RouterCapabilities = {
  deviceDiscovery: false,
  dhcpClients: false,
  snmp: false,
  bandwidthMonitoring: false,
  perDeviceBandwidth: false,
  deviceBlocking: false,
  deviceUnblocking: false,
};

export interface RouterBannerInfo {
  detectedBanner: string | null;
  detectedModelHint: string | null;
}

export function parseRouterBannerHint(
  serverHeader: string | null,
  htmlBody: string | null
): RouterBannerInfo {
  const titleMatch = htmlBody?.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : null;

  const parts = [serverHeader?.trim(), title].filter(Boolean);
  const detectedBanner = parts.length > 0 ? parts.join(' | ') : null;

  const combined = `${serverHeader ?? ''} ${htmlBody ?? ''}`;
  const modelMatch = combined.match(/\b(MW\d{3,4}[A-Z0-9-]*|MR\d{2,3}[A-Z0-9-]*|AC\d{3,4}|AX\d{3,4})\b/i);
  const detectedModelHint = modelMatch ? modelMatch[1].toUpperCase() : null;

  return { detectedBanner, detectedModelHint };
}

export interface RouterClassificationInput {
  targetIp: string;
  httpPort: number;
  httpsPort: number;
  isReachable: boolean;
  detectedBanner: string | null;
  detectedModelHint: string | null;
  mw301rInfo: {
    fullName: string | null;
    manufacturer: string | null;
    modelName: string | null;
    hardwareVersion: string | null;
    firmwareVersion: string | null;
  } | null;
}

export interface RouterClassificationResult {
  detectedBrand: string | null;
  detectedModel: string | null;
  detectedFirmware: string | null;
  detectedHardware: string | null;
  detectedBanner: string | null;
  recommendedAdapter: string;
  supportsManagement: boolean;
  requiresCredentials: boolean;
  capabilities: RouterCapabilities;
  limitationReason: string | null;
}

export function classifyRouterDiscoveryCandidate(
  input: RouterClassificationInput
): RouterClassificationResult {
  const {
    targetIp,
    httpPort,
    httpsPort,
    isReachable,
    detectedBanner: rawBanner,
    detectedModelHint,
    mw301rInfo,
  } = input;

  let detectedBrand: string | null = null;
  let detectedModel: string | null = null;
  let detectedFirmware: string | null = null;
  let detectedHardware: string | null = null;
  const detectedBanner =
    mw301rInfo?.fullName && mw301rInfo.hardwareVersion
      ? `${mw301rInfo.fullName} (${mw301rInfo.hardwareVersion})`
      : rawBanner;

  let recommendedAdapter = 'generic';
  let supportsManagement = false;
  let requiresCredentials = false;
  let capabilities: RouterCapabilities = { ...UNSUPPORTED_ROUTER_CAPABILITIES };
  let limitationReason: string | null = null;

  const bannerUpper = `${mw301rInfo?.manufacturer ?? ''} ${mw301rInfo?.modelName ?? ''} ${rawBanner ?? ''} ${detectedModelHint ?? ''}`.toUpperCase();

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
    detectedModel = detectedModelHint ?? null;
    recommendedAdapter = 'mercusys';
    limitationReason =
      'Router web page matched Mercury/Mercusys, but its exact model management API is not yet verified. Monitoring will run in passive LAN mode without automated device blocking.';
  } else if (bannerUpper.includes('TP-LINK') || bannerUpper.includes('ARCHER')) {
    detectedBrand = 'TP-Link';
    detectedModel = detectedModelHint ?? null;
    recommendedAdapter = 'generic';
    limitationReason =
      'TP-Link router web interface is reachable, but this model does not expose a verified NetWatch management adapter yet. Passive LAN monitoring remains supported.';
  } else {
    recommendedAdapter = 'generic';
    detectedModel = detectedModelHint ?? null;
    limitationReason =
      'Router web interface responded, but no supported router management adapter matched automatically. Automated blocking is disabled.';
  }

  return {
    detectedBrand,
    detectedModel,
    detectedFirmware,
    detectedHardware,
    detectedBanner,
    recommendedAdapter,
    supportsManagement,
    requiresCredentials,
    capabilities,
    limitationReason,
  };
}
