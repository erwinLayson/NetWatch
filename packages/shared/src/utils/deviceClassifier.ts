import type { DeviceType } from '../constants/device.constants.js';
import { isLocallyAdministeredMac, lookupManufacturer } from './oui.js';

export interface DeviceClassificationInput {
  ipAddress?: string | null;
  macAddress?: string | null;
  hostname?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  deviceType?: DeviceType | null;
  openPorts?: number[];
  ssdpServer?: string | null;
  ssdpManufacturer?: string | null;
  ssdpModelName?: string | null;
  ssdpModelNumber?: string | null;
  ssdpDeviceType?: string | null;
  mdnsServices?: string[];
  isGateway?: boolean;
  isMobileSelf?: boolean;
}

export interface DeviceClassificationResult {
  manufacturer: string | null;
  model: string | null;
  deviceType: DeviceType;
}

interface HostnameBrandRule {
  pattern: RegExp;
  manufacturer: string;
  deviceType?: DeviceType;
  modelExtract?: RegExp;
}

const HOSTNAME_RULES: HostnameBrandRule[] = [
  // Routers / APs
  {
    pattern: /\b(mw\d{3,4}[a-z0-9-]*|mercusys|halo)\b/i,
    manufacturer: 'MERCUSYS',
    deviceType: 'router',
    modelExtract: /\b(MW\d{3,4}[A-Z0-9-]*|Halo-[A-Z0-9-]+)\b/i,
  },
  {
    pattern: /\b(tp-?link|archer|deco|omada|tl-wr\d+|tl-er\d+)\b/i,
    manufacturer: 'TP-Link',
    deviceType: 'router',
    modelExtract: /\b(Archer[-_\s]?[A-Z0-9-]+|Deco[-_\s]?[A-Z0-9-]+|TL-[A-Z0-9-]+)\b/i,
  },
  {
    pattern: /\b(rt-a[cx]\d+|zenwifi|asuswrt)\b/i,
    manufacturer: 'ASUS',
    deviceType: 'router',
    modelExtract: /\b(RT-A[CX]\d+[A-Z0-9-]*|ZenWiFi[-_\s]?[A-Z0-9-]+)\b/i,
  },
  {
    pattern: /\b(mikrotik|routeros|rb\d{3,4}|hap)\b/i,
    manufacturer: 'MikroTik',
    deviceType: 'router',
    modelExtract: /\b(RB\d{3,4}[A-Z0-9-]*|hAP[-_\s]?[A-Z0-9-]+)\b/i,
  },
  {
    pattern: /\b(openwrt|gl-mt\d+|gl-ar\d+|gl-ax\d+|glinet)\b/i,
    manufacturer: 'GL.iNet / OpenWrt',
    deviceType: 'router',
    modelExtract: /\b(GL-[A-Z0-9-]+)\b/i,
  },
  // Apple devices
  {
    pattern: /\b(iphone)\b/i,
    manufacturer: 'Apple',
    deviceType: 'mobile',
    modelExtract: /\b(iPhone(?:\s?\d{1,2}(?:,\d+)?(?:\s?(?:Pro|Plus|Max|mini))*))\b/i,
  },
  {
    pattern: /\b(ipad)\b/i,
    manufacturer: 'Apple',
    deviceType: 'tablet',
    modelExtract: /\b(iPad(?:\s?(?:Pro|Air|mini|\d+(?:,\d+)?))*)\b/i,
  },
  {
    pattern: /\b(macbook|macbookpro|macbookair)\b/i,
    manufacturer: 'Apple',
    deviceType: 'laptop',
    modelExtract: /\b(MacBook(?:\s?(?:Pro|Air))?)\b/i,
  },
  {
    pattern: /\b(imac|mac-mini|macmini|mac-studio|macpro)\b/i,
    manufacturer: 'Apple',
    deviceType: 'desktop',
    modelExtract: /\b(iMac|Mac[\s-]?Mini|Mac[\s-]?Studio|Mac[\s-]?Pro)\b/i,
  },
  {
    pattern: /\b(appletv|apple-tv)\b/i,
    manufacturer: 'Apple',
    deviceType: 'tv',
    modelExtract: /\b(Apple[\s-]?TV)\b/i,
  },
  // Samsung / Android OEMs
  {
    pattern: /\b(galaxy-?tab|sm-t\d+|sm-x\d+)\b/i,
    manufacturer: 'Samsung',
    deviceType: 'tablet',
    modelExtract: /\b(Galaxy[\s-]?Tab[\s-]?[A-Z0-9-]+|SM-[TX]\d+[A-Z0-9]*)\b/i,
  },
  {
    pattern: /\b(galaxy|sm-[a-z]\d{3,4}|samsung)\b/i,
    manufacturer: 'Samsung',
    deviceType: 'mobile',
    modelExtract: /\b(Galaxy[\s-]?[A-Z]\d{1,3}[A-Z0-9-]*|SM-[A-Z]\d{3,4}[A-Z0-9]*)\b/i,
  },
  {
    pattern: /\b(pixel-?\d[a-z]*)\b/i,
    manufacturer: 'Google',
    deviceType: 'mobile',
    modelExtract: /\b(Pixel[\s-]?\d[a-z]*(?:\s?Pro)?)\b/i,
  },
  {
    pattern: /\b(chromecast)\b/i,
    manufacturer: 'Google',
    deviceType: 'tv',
    modelExtract: /\b(Chromecast)\b/i,
  },
  {
    pattern: /\b(redmi|poco|mi-?\d+|xiaomi)\b/i,
    manufacturer: 'Xiaomi',
    deviceType: 'mobile',
    modelExtract: /\b(Redmi[\s-]?(?:Note[\s-]?)?\d+[A-Z0-9-]*|POCO[\s-]?[A-Z]\d+[A-Z0-9-]*)\b/i,
  },
  {
    pattern: /\b(oneplus)\b/i,
    manufacturer: 'OnePlus',
    deviceType: 'mobile',
    modelExtract: /\b(OnePlus[\s-]?\d+[A-Z0-9-]*)\b/i,
  },
  {
    pattern: /\b(oppo|cph\d{4}|realme|rmx\d{4})\b/i,
    manufacturer: 'OPPO / Realme',
    deviceType: 'mobile',
    modelExtract: /\b(CPH\d{4}|RMX\d{4})\b/i,
  },
  {
    pattern: /\b(vivo|v\d{4})\b/i,
    manufacturer: 'Vivo',
    deviceType: 'mobile',
    modelExtract: /\b(V\d{4}[A-Z]?)\b/i,
  },
  // TV / Media
  {
    pattern: /\b(bravia|sony-tv)\b/i,
    manufacturer: 'Sony',
    deviceType: 'tv',
    modelExtract: /\b(BRAVIA[\s-]?[A-Z0-9-]*)\b/i,
  },
  {
    pattern: /\b(roku)\b/i,
    manufacturer: 'Roku',
    deviceType: 'tv',
    modelExtract: /\b(Roku[\s-]?[A-Z0-9-]*)\b/i,
  },
  {
    pattern: /\b(webos|lg-tv)\b/i,
    manufacturer: 'LG Electronics',
    deviceType: 'tv',
  },
  {
    pattern: /\b(firetv|fire-tv|echo)\b/i,
    manufacturer: 'Amazon',
    deviceType: 'tv',
    modelExtract: /\b(Fire[\s-]?TV|Echo[\s-]?[A-Z0-9-]*)\b/i,
  },
  // Printers
  {
    pattern: /\b(epson)\b/i,
    manufacturer: 'Epson',
    deviceType: 'printer',
    modelExtract: /\b(EPSON[-_\s]?[A-Z0-9-]+)\b/i,
  },
  {
    pattern: /\b(brother|brw[0-9a-f]+)\b/i,
    manufacturer: 'Brother',
    deviceType: 'printer',
    modelExtract: /\b(MFC-[A-Z0-9-]+|HL-[A-Z0-9-]+|DCP-[A-Z0-9-]+)\b/i,
  },
  {
    pattern: /\b(laserjet|deskjet|officejet|hp-?print)\b/i,
    manufacturer: 'HP',
    deviceType: 'printer',
    modelExtract: /\b((?:LaserJet|DeskJet|OfficeJet)[-_\s]?[A-Z0-9-]+)\b/i,
  },
  {
    pattern: /\b(canon|pixma)\b/i,
    manufacturer: 'Canon',
    deviceType: 'printer',
    modelExtract: /\b(PIXMA[-_\s]?[A-Z0-9-]+)\b/i,
  },
  // PCs / Servers / IoT
  {
    pattern: /\b(thinkpad|ideapad|yoga|legion)\b/i,
    manufacturer: 'Lenovo',
    deviceType: 'laptop',
    modelExtract: /\b(ThinkPad[-_\s]?[A-Z0-9-]*|IdeaPad[-_\s]?[A-Z0-9-]*)\b/i,
  },
  {
    pattern: /\b(zenbook|vivobook|rog|tuf)\b/i,
    manufacturer: 'ASUS',
    deviceType: 'laptop',
    modelExtract: /\b(ZenBook[-_\s]?[A-Z0-9-]*|VivoBook[-_\s]?[A-Z0-9-]*)\b/i,
  },
  {
    pattern: /\b(surface)\b/i,
    manufacturer: 'Microsoft',
    deviceType: 'laptop',
    modelExtract: /\b(Surface[-_\s]?[A-Z0-9-]*)\b/i,
  },
  {
    pattern: /\b(synology|diskstation)\b/i,
    manufacturer: 'Synology',
    deviceType: 'server',
    modelExtract: /\b(DS\d{3,4}[A-Z0-9+]*|RS\d{3,4}[A-Z0-9+]*)\b/i,
  },
  {
    pattern: /\b(raspberrypi)\b/i,
    manufacturer: 'Raspberry Pi',
    deviceType: 'server',
  },
  {
    pattern: /\b(esp[-_\s][0-9a-f]+|tasmota|shelly|tuya|tapo)\b/i,
    manufacturer: 'Espressif / IoT',
    deviceType: 'iot',
    modelExtract: /\b(Shelly[-_\s]?[A-Z0-9-]+|Tapo[-_\s]?[A-Z0-9-]+|ESP[-_\s][A-Z0-9]+)\b/i,
  },
];

const VENDOR_DEFAULT_TYPE: Array<[RegExp, DeviceType]> = [
  [/espressif|shelly|philips hue|hikvision|dahua/i, 'iot'],
  [/roku/i, 'tv'],
  [/epson|brother|canon/i, 'printer'],
  [/vmware|hyper-v|virtualbox|qemu|synology|raspberry pi/i, 'server'],
  [/mercusys|tp-link|ubiquiti|mikrotik|netgear|d-link|linksys|tenda|fiberhome|ruijie|gl\.inet/i, 'router'],
];

function cleanLabel(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (/^unknown$/i.test(trimmed) || /^generic$/i.test(trimmed)) return null;
  return trimmed;
}

function inferTypeFromText(text: string): DeviceType | null {
  if (/\b(gateway|router|internetgatewaydevice)\b/i.test(text)) return 'router';
  if (/\b(printer|laserjet|inkjet|scanner|_ipp\.|_printer\.|_pdl-datastream)\b/i.test(text)) {
    return 'printer';
  }
  if (/\b(mediarenderer|smarttv|androidtv|television|\btv\b|_googlecast\.|_airplay\.)\b/i.test(text)) {
    return 'tv';
  }
  if (/\b(ipad|tablet|tab-)\b/i.test(text)) return 'tablet';
  if (/\b(laptop|notebook|macbook|thinkpad|surface|book)\b/i.test(text)) return 'laptop';
  if (/\b(iphone|android|phone|mobile|huawei|vivo|oppo|redmi|xiaomi)\b/i.test(text)) return 'mobile';
  if (/\b(desktop|workstation|imac|pc-)\b/i.test(text)) return 'desktop';
  if (/\b(nas|server|homelab|proxmox|truenas|synology)\b/i.test(text)) return 'server';
  if (/\b(cam|camera|sensor|bulb|plug|switch|thermostat|iot|_hap\.|_matter\.)\b/i.test(text)) {
    return 'iot';
  }
  return null;
}

function inferTypeFromPorts(openPorts: number[], combinedText: string): DeviceType | null {
  const portSet = new Set(openPorts);
  if (portSet.has(62078)) {
    if (/\bipad\b/i.test(combinedText)) return 'tablet';
    return 'mobile';
  }
  if (portSet.has(9100) || portSet.has(631) || portSet.has(515)) return 'printer';
  if (portSet.has(8008) || portSet.has(8009) || portSet.has(8060)) return 'tv';
  if (portSet.has(5555)) {
    return /\btv|shield|fire|bravia\b/i.test(combinedText) ? 'tv' : 'mobile';
  }
  if (portSet.has(3389)) {
    return /\blaptop|book|thinkpad\b/i.test(combinedText) ? 'laptop' : 'desktop';
  }
  if (portSet.has(445)) {
    return /\bnas|server|synology\b/i.test(combinedText) ? 'server' : 'desktop';
  }
  if (portSet.has(22) && !portSet.has(80) && !portSet.has(443)) {
    return 'server';
  }
  return null;
}

/**
 * Combines gateway flags, UPnP/SSDP descriptors, mDNS services, open TCP ports,
 * hostname heuristics, and expanded IEEE OUI vendor lookup into unified
 * brand (`manufacturer`), `model`, and `deviceType` classification.
 */
export function classifyNetworkDevice(
  input: DeviceClassificationInput
): DeviceClassificationResult {
  const rawCombined = [
    input.hostname,
    input.ssdpServer,
    input.ssdpManufacturer,
    input.ssdpModelName,
    input.ssdpModelNumber,
    input.ssdpDeviceType,
    ...(input.mdnsServices ?? []),
  ]
    .filter(Boolean)
    .join(' ');
  const combinedSignals = rawCombined.replace(/[_]+/g, ' ');

  const ouiVendor = lookupManufacturer(input.macAddress);
  let matchedRule: HostnameBrandRule | null = null;
  if (combinedSignals) {
    for (const rule of HOSTNAME_RULES) {
      if (rule.pattern.test(combinedSignals)) {
        matchedRule = rule;
        break;
      }
    }
  }

  // Manufacturer precedence: SSDP > explicit caller value > hostname brand match > IEEE OUI > randomized indicator
  let manufacturer =
    cleanLabel(input.ssdpManufacturer) ??
    cleanLabel(input.manufacturer) ??
    matchedRule?.manufacturer ??
    ouiVendor ??
    null;

  // Model precedence: SSDP model name/number > explicit model > hostname pattern
  let model = cleanLabel(input.ssdpModelName) ?? cleanLabel(input.model) ?? null;
  if (!model && cleanLabel(input.ssdpModelNumber)) {
    model = cleanLabel(input.ssdpModelNumber);
  }
  if (!model && matchedRule?.modelExtract && combinedSignals) {
    const m = combinedSignals.match(matchedRule.modelExtract);
    if (m?.[1]) {
      model = m[1].replace(/[_]+/g, ' ').trim();
    }
  }

  // DeviceType precedence: gateway -> explicit non-unknown -> SSDP/mDNS -> matched rule -> ports -> text -> vendor -> mobile self
  let deviceType: DeviceType = 'unknown';
  if (input.isGateway) {
    deviceType = 'router';
  } else if (input.deviceType && input.deviceType !== 'unknown') {
    deviceType = input.deviceType;
  } else {
    const ssdpOrMdnsText = [
      input.ssdpDeviceType,
      input.ssdpModelName,
      ...(input.mdnsServices ?? []),
    ]
      .filter(Boolean)
      .join(' ');

    const fromSsdp = ssdpOrMdnsText ? inferTypeFromText(ssdpOrMdnsText) : null;
    const fromPorts =
      input.openPorts && input.openPorts.length > 0
        ? inferTypeFromPorts(input.openPorts, combinedSignals)
        : null;
    const fromText = combinedSignals ? inferTypeFromText(combinedSignals) : null;

    if (fromSsdp) {
      deviceType = fromSsdp;
    } else if (matchedRule?.deviceType) {
      deviceType = matchedRule.deviceType;
    } else if (fromPorts) {
      deviceType = fromPorts;
    } else if (fromText) {
      deviceType = fromText;
    } else if (manufacturer) {
      const matchedVendorType = VENDOR_DEFAULT_TYPE.find(([re]) => re.test(manufacturer!));
      if (matchedVendorType) {
        deviceType = matchedVendorType[1];
      } else if (isLocallyAdministeredMac(input.macAddress)) {
        // Modern phones/tablets frequently randomize MAC addresses on WiFi LANs
        deviceType = 'mobile';
      }
    } else if (input.isMobileSelf) {
      deviceType = 'mobile';
    } else if (isLocallyAdministeredMac(input.macAddress)) {
      deviceType = 'mobile';
    }
  }

  return {
    manufacturer,
    model,
    deviceType,
  };
}
