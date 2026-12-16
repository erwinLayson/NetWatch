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

const MODEL_EXTRACT_REGEX =
  /\b(MW\d{3,4}[A-Z0-9-]*|MR\d{2,4}[A-Z0-9-]*|Halo[\s-]?[A-Z0-9-]+|Archer[\s-]?[A-Z0-9-]+|Deco[\s-]?[A-Z0-9-]+|TL-[A-Z]{2,3}\d{3,4}[A-Z0-9-]*|RT-A[CX]\d+[A-Z0-9-]*|GT-[A-Z0-9-]+|ZenWiFi[\s-]?[A-Z0-9-]+|RAX\d{2,4}[A-Z0-9-]*|R\d{4}[A-Z0-9-]*|DIR-\d{3,4}[A-Z0-9-]*|HG\d{4}[A-Z0-9-]*|EG\d{4}[A-Z0-9-]*|F6\d{2}[A-Z0-9-]*|ZXHN[\s-]?[A-Z0-9-]+|AN\d{4}[A-Z0-9-]*|GL-[A-Z0-9-]+|RG-EW\d+[A-Z0-9-]*|EA\d{4}[A-Z0-9-]*|AX\d{3,4}|AC\d{3,4})\b/i;

export function parseRouterBannerHint(
  serverHeader: string | null,
  htmlBody: string | null,
  extraHeaders?: string | null
): RouterBannerInfo {
  const titleMatch = htmlBody?.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : null;

  const metaProductMatch = htmlBody?.match(
    /<meta[^>]+(?:name|property)=["'](?:application-name|generator|description)["'][^>]+content=["']([^"']{1,120})["']/i
  );
  const metaProduct = metaProductMatch ? metaProductMatch[1].trim() : null;

  const parts = [serverHeader?.trim(), title, metaProduct].filter(Boolean);
  const detectedBanner = parts.length > 0 ? Array.from(new Set(parts)).join(' | ') : null;

  const combined = `${serverHeader ?? ''} ${extraHeaders ?? ''} ${htmlBody ?? ''}`;
  const modelMatch = combined.match(MODEL_EXTRACT_REGEX);
  const detectedModelHint = modelMatch ? modelMatch[1].replace(/\s+/g, ' ').toUpperCase() : null;

  return { detectedBanner, detectedModelHint };
}

export interface RouterClassificationInput {
  targetIp: string;
  httpPort: number;
  httpsPort: number;
  isReachable: boolean;
  detectedBanner: string | null;
  detectedModelHint: string | null;
  ssdpManufacturer?: string | null;
  ssdpModelName?: string | null;
  ssdpModelNumber?: string | null;
  gatewayMacVendor?: string | null;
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

interface RouterBrandSignature {
  match: RegExp;
  brand: string;
  adapter: string;
  modelExtract?: RegExp;
}

const PASSIVE_ROUTER_BRAND_SIGNATURES: RouterBrandSignature[] = [
  {
    match: /\b(MERCUSYS|MERCURY|HALO)\b/i,
    brand: 'MERCUSYS / Mercury',
    adapter: 'mercusys',
    modelExtract: /\b(MW\d{3,4}[A-Z0-9-]*|MR\d{2,4}[A-Z0-9-]*|HALO[\s-]?[A-Z0-9-]+)\b/i,
  },
  {
    match: /\b(TP-?LINK|TPLINKLOGIN|ARCHER|DECO|OMADA|TL-WR|TL-ER)\b/i,
    brand: 'TP-Link',
    adapter: 'generic',
    modelExtract: /\b(Archer[\s-]?[A-Z0-9-]+|Deco[\s-]?[A-Z0-9-]+|TL-[A-Z0-9-]+)\b/i,
  },
  {
    match: /\b(ASUS|ASUSWRT|ZENWIFI|RT-A[CX]\d+|GT-[A-Z0-9]+)\b/i,
    brand: 'ASUS',
    adapter: 'generic',
    modelExtract: /\b(RT-A[CX]\d+[A-Z0-9-]*|GT-[A-Z0-9-]+|ZenWiFi[\s-]?[A-Z0-9-]+)\b/i,
  },
  {
    match: /\b(NETGEAR|ORBI|NIGHTHAWK|CURRENTSETTING|RAX\d+)\b/i,
    brand: 'Netgear',
    adapter: 'generic',
    modelExtract: /\b(RAX\d{2,4}[A-Z0-9-]*|R\d{4}[A-Z0-9-]*|Orbi[\s-]?[A-Z0-9-]+)\b/i,
  },
  {
    match: /\b(D-?LINK|DLINK|DIR-\d+|COVR)\b/i,
    brand: 'D-Link',
    adapter: 'generic',
    modelExtract: /\b(DIR-\d{3,4}[A-Z0-9-]*|COVR-[A-Z0-9-]+)\b/i,
  },
  {
    match: /\b(TENDA|GOFORM\/GETINDEX)\b/i,
    brand: 'Tenda',
    adapter: 'generic',
  },
  {
    match: /\b(HUAWEI|HG\d{4}|EG\d{4}|WS\d{4})\b/i,
    brand: 'Huawei',
    adapter: 'generic',
    modelExtract: /\b([HE]G\d{4}[A-Z0-9-]*|WS\d{4}[A-Z0-9-]*)\b/i,
  },
  {
    match: /\b(ZTE|ZXHN|F6\d{2}[A-Z]?)\b/i,
    brand: 'ZTE',
    adapter: 'generic',
    modelExtract: /\b(ZXHN[\s-]?[A-Z0-9-]+|F6\d{2}[A-Z0-9-]*)\b/i,
  },
  {
    match: /\b(FIBERHOME|AN\d{4})\b/i,
    brand: 'FiberHome',
    adapter: 'generic',
    modelExtract: /\b(AN\d{4}[A-Z0-9-]*|HG\d{4}[A-Z0-9-]*)\b/i,
  },
  {
    match: /\b(MIKROTIK|ROUTEROS|WEBFIG)\b/i,
    brand: 'MikroTik',
    adapter: 'generic',
  },
  {
    match: /\b(UBIQUITI|UBNT|UNIFI|EDGEOS|AIROS)\b/i,
    brand: 'Ubiquiti',
    adapter: 'generic',
  },
  {
    match: /\b(LINKSYS|VELOP|EA\d{4})\b/i,
    brand: 'Linksys',
    adapter: 'generic',
    modelExtract: /\b(EA\d{4}[A-Z0-9-]*|Velop[\s-]?[A-Z0-9-]+)\b/i,
  },
  {
    match: /\b(GL\.?INET|GL-[A-Z0-9-]+)\b/i,
    brand: 'GL.iNet',
    adapter: 'generic',
    modelExtract: /\b(GL-[A-Z0-9-]+)\b/i,
  },
  {
    match: /\b(OPENWRT|LUCI)\b/i,
    brand: 'OpenWrt',
    adapter: 'generic',
  },
  {
    match: /\b(MIWIFI|XIAOMI|REDMI)\b/i,
    brand: 'Xiaomi',
    adapter: 'generic',
  },
  {
    match: /\b(RUIJIE|REYEE|RG-EW)\b/i,
    brand: 'Ruijie / Reyee',
    adapter: 'generic',
    modelExtract: /\b(RG-EW\d+[A-Z0-9-]*)\b/i,
  },
];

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
    ssdpManufacturer,
    ssdpModelName,
    ssdpModelNumber,
    gatewayMacVendor,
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

  const combinedText = [
    mw301rInfo?.manufacturer,
    mw301rInfo?.modelName,
    ssdpManufacturer,
    ssdpModelName,
    ssdpModelNumber,
    rawBanner,
    detectedModelHint,
  ]
    .filter(Boolean)
    .join(' ');
  const bannerUpper = combinedText.toUpperCase();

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
    detectedBrand = ssdpManufacturer?.trim() || gatewayMacVendor?.trim() || null;
    detectedModel = ssdpModelName?.trim() || ssdpModelNumber?.trim() || null;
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
  } else {
    const sig = PASSIVE_ROUTER_BRAND_SIGNATURES.find((item) => item.match.test(combinedText));
    if (sig) {
      detectedBrand = ssdpManufacturer?.trim() || sig.brand;
      const extracted = sig.modelExtract ? combinedText.match(sig.modelExtract)?.[1] : null;
      detectedModel =
        ssdpModelName?.trim() ||
        ssdpModelNumber?.trim() ||
        extracted?.toUpperCase() ||
        detectedModelHint ||
        null;
      recommendedAdapter = sig.adapter;
      limitationReason =
        sig.adapter === 'mercusys'
          ? 'Router web page matched Mercury/Mercusys, but its exact model management API is not yet verified. Monitoring will run in passive LAN mode without automated device blocking.'
          : `${detectedBrand} router detected, but this model does not have a verified NetWatch management adapter yet. Passive LAN monitoring remains supported.`;
    } else {
      detectedBrand = ssdpManufacturer?.trim() || gatewayMacVendor?.trim() || null;
      detectedModel =
        ssdpModelName?.trim() || ssdpModelNumber?.trim() || detectedModelHint || null;
      recommendedAdapter = 'generic';
      limitationReason =
        'Router web interface responded, but no supported router management adapter matched automatically. Automated blocking is disabled.';
    }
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
