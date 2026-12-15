import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  LocalNetworkInterface,
  WifiBand,
  WifiInterfaceInfo,
  WifiNetwork,
  WifiScanResult,
} from '@netwatch/shared';

const execFileAsync = promisify(execFile);

function stripMacFormat(raw: string): string | null {
  const cleaned = raw.trim().replace(/-/g, ':').toUpperCase();
  if (!/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(cleaned)) return null;
  if (cleaned === '00:00:00:00:00:00' || cleaned === 'FF:FF:FF:FF:FF:FF') return null;
  return cleaned;
}

function bandFromLabelOrChannel(bandRaw?: string | null, channel?: number | null): WifiBand {
  const b = (bandRaw ?? '').toLowerCase();
  if (b.includes('6')) return '6 GHz';
  if (b.includes('5')) return '5 GHz';
  if (b.includes('2.4')) return '2.4 GHz';
  if (channel && channel >= 32) return '5 GHz';
  if (channel && channel >= 1 && channel <= 14) return '2.4 GHz';
  return 'unknown';
}

function channelToFreqMhz(channel: number | null, band: WifiBand): number | null {
  if (channel === null) return null;
  if (band === '2.4 GHz') {
    if (channel === 14) return 2484;
    if (channel >= 1 && channel <= 13) return 2407 + channel * 5;
  }
  if (band === '5 GHz' && channel >= 32 && channel <= 177) {
    return 5000 + channel * 5;
  }
  if (band === '6 GHz' && channel >= 1 && channel <= 233) {
    return 5950 + channel * 5;
  }
  return null;
}

export function parseNetshWlanInterfaces(output: string): WifiInterfaceInfo[] {
  const blocks = output
    .split(/\r?\n\s*\r?\n/)
    .map((b) => b.trim())
    .filter((b) => b.includes(':') && /GUID\s*:/i.test(b));

  return blocks.map((block) => {
    const getField = (name: string): string | null => {
      const m = block.match(new RegExp(`^[ \\t]*${name}[ \\t]*:[ \\t]*([^\\r\\n]*)$`, 'im'));
      const val = m?.[1]?.trim();
      return val ? val : null;
    };

    const name = getField('Name') || 'Wi-Fi';
    const description = getField('Description') || name;
    const guid = getField('GUID') || '';
    const macAddress = getField('Physical address')
      ? stripMacFormat(getField('Physical address')!)
      : null;
    const rawState = (getField('State') || '').toLowerCase();
    const state: WifiInterfaceInfo['state'] =
      rawState === 'connected'
        ? 'connected'
        : rawState === 'disconnected'
          ? 'disconnected'
          : rawState.includes('associat') || rawState.includes('authenticat')
            ? 'associating'
            : 'unknown';

    const connectedSsid = getField('SSID');
    const connectedBssid = getField('AP BSSID') ? stripMacFormat(getField('AP BSSID')!) : null;
    const channelNum = getField('Channel') ? Number(getField('Channel')) : null;
    const channel = channelNum !== null && Number.isFinite(channelNum) ? channelNum : null;
    const band = bandFromLabelOrChannel(getField('Band'), channel);
    const sigStr = getField('Signal')?.replace('%', '');
    const signalPercent = sigStr && Number.isFinite(Number(sigStr)) ? Number(sigStr) : null;

    return {
      name,
      description,
      guid,
      macAddress,
      state,
      connectedSsid: connectedSsid || null,
      connectedBssid,
      band,
      channel,
      signalPercent,
      radioType: getField('Radio type'),
      authentication: getField('Authentication'),
      cipher: getField('Cipher'),
    };
  });
}

export function parseNetshWlanNetworks(
  output: string,
  interfaces: WifiInterfaceInfo[]
): WifiNetwork[] {
  const ifaceNameMatch = output.match(/^[ \t]*Interface name[ \t]*:[ \t]*([^\r\n]*)$/im);
  const ifaceName = ifaceNameMatch?.[1]?.trim() || interfaces[0]?.name || 'Wi-Fi';

  const connectedIface = interfaces.find((i) => i.state === 'connected') ?? null;
  const ssidSections = output
    .split(/(?=^[ \t]*SSID[ \t]+\d+[ \t]*:)/im)
    .filter((s) => /^[ \t]*SSID[ \t]+\d+[ \t]*:/im.test(s));

  const networks: WifiNetwork[] = [];

  for (const section of ssidSections) {
    const ssidHeader = section.match(/^[ \t]*SSID[ \t]+\d+[ \t]*:[ \t]*([^\r\n]*)$/im);
    const rawSsid = ssidHeader?.[1]?.trim() ?? '';
    const isHiddenSsid = rawSsid.length === 0;
    const ssid = isHiddenSsid ? '<Hidden Network>' : rawSsid;

    const authMatch = section.match(/^[ \t]*Authentication[ \t]*:[ \t]*([^\r\n]*)$/im);
    const encMatch = section.match(/^[ \t]*Encryption[ \t]*:[ \t]*([^\r\n]*)$/im);
    const security = authMatch?.[1]?.trim() || 'Unknown';
    const cipher = encMatch?.[1]?.trim() || null;

    const bssChunks = section.split(/(?=^[ \t]*BSSID[ \t]+\d+[ \t]*:)/im).slice(1);
    if (bssChunks.length === 0) {
      const isConnected =
        !isHiddenSsid &&
        connectedIface?.connectedSsid?.toLowerCase() === rawSsid.toLowerCase();
      networks.push({
        ssid,
        isHiddenSsid,
        bssid: isConnected ? (connectedIface?.connectedBssid ?? null) : null,
        bssidList:
          isConnected && connectedIface?.connectedBssid
            ? [connectedIface.connectedBssid]
            : [],
        signalPercent: isConnected ? (connectedIface?.signalPercent ?? null) : null,
        rssiDbm: null,
        security,
        cipher,
        radioType: isConnected ? (connectedIface?.radioType ?? null) : null,
        band: isConnected ? (connectedIface?.band ?? 'unknown') : 'unknown',
        frequencyMhz: null,
        channel: isConnected ? (connectedIface?.channel ?? null) : null,
        interfaceName: ifaceName,
        isConnected,
      });
      continue;
    }

    if (isHiddenSsid) {
      // Keep distinct hidden BSSIDs separate unless matching active connected AP BSSID
      for (const bssBlock of bssChunks) {
        const bssMacMatch = bssBlock.match(/^\s*BSSID\s+\d+\s*:\s*(.+)$/im);
        const bssid = bssMacMatch ? stripMacFormat(bssMacMatch[1]) : null;
        if (bssid && connectedIface?.connectedBssid === bssid) {
          continue;
        }
        const sigMatch = bssBlock.match(/^\s*Signal\s*:\s*(\d+)%/im);
        const signalPercent = sigMatch ? Number(sigMatch[1]) : null;
        const radioMatch = bssBlock.match(/^\s*Radio type\s*:\s*(.+)$/im);
        const bandMatch = bssBlock.match(/^\s*Band\s*:\s*(.+)$/im);
        const chMatch = bssBlock.match(/^\s*Channel\s*:\s*(\d+)/im);
        const channel = chMatch ? Number(chMatch[1]) : null;
        const band = bandFromLabelOrChannel(bandMatch?.[1], channel);

        networks.push({
          ssid,
          isHiddenSsid: true,
          bssid,
          bssidList: bssid ? [bssid] : [],
          signalPercent,
          rssiDbm: null,
          security,
          cipher,
          radioType: radioMatch?.[1]?.trim() ?? null,
          band,
          frequencyMhz: channelToFreqMhz(channel, band),
          channel,
          interfaceName: ifaceName,
          isConnected: false,
        });
      }
      continue;
    }

    const bssidList: string[] = [];
    let bestBssid: string | null = null;
    let bestSignal: number | null = null;
    let bestRadio: string | null = null;
    let bestBand: WifiBand = 'unknown';
    let bestChannel: number | null = null;

    for (const bssBlock of bssChunks) {
      const bssMacMatch = bssBlock.match(/^\s*BSSID\s+\d+\s*:\s*(.+)$/im);
      const bssid = bssMacMatch ? stripMacFormat(bssMacMatch[1]) : null;
      if (bssid && !bssidList.includes(bssid)) bssidList.push(bssid);

      const sigMatch = bssBlock.match(/^\s*Signal\s*:\s*(\d+)%/im);
      const sig = sigMatch ? Number(sigMatch[1]) : null;
      const radio = bssBlock.match(/^\s*Radio type\s*:\s*(.+)$/im)?.[1]?.trim() ?? null;
      const bandRaw = bssBlock.match(/^\s*Band\s*:\s*(.+)$/im)?.[1]?.trim() ?? null;
      const chMatch = bssBlock.match(/^\s*Channel\s*:\s*(\d+)/im);
      const ch = chMatch ? Number(chMatch[1]) : null;

      if (bestSignal === null || (sig !== null && sig > bestSignal)) {
        bestSignal = sig;
        bestBssid = bssid;
        bestRadio = radio;
        bestChannel = ch;
        bestBand = bandFromLabelOrChannel(bandRaw, ch);
      }
    }

    const isConnected =
      connectedIface?.connectedSsid?.toLowerCase() === rawSsid.toLowerCase() ||
      Boolean(connectedIface?.connectedBssid && bssidList.includes(connectedIface.connectedBssid));

    networks.push({
      ssid,
      isHiddenSsid: false,
      bssid: bestBssid,
      bssidList,
      signalPercent: bestSignal,
      rssiDbm: null,
      security,
      cipher,
      radioType: bestRadio,
      band: bestBand,
      frequencyMhz: channelToFreqMhz(bestChannel, bestBand),
      channel: bestChannel,
      interfaceName: ifaceName,
      isConnected,
    });
  }

  // Merge duplicate SSID entries (e.g. if connected AP also appeared without BSSIDs)
  const deduped = new Map<string, WifiNetwork>();
  for (const net of networks) {
    const key = net.isHiddenSsid ? `hidden:${net.bssid ?? Math.random()}` : `ssid:${net.ssid}`;
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, net);
    } else {
      if (net.isConnected) existing.isConnected = true;
      for (const b of net.bssidList) {
        if (!existing.bssidList.includes(b)) existing.bssidList.push(b);
      }
      if (!existing.bssid && net.bssid) existing.bssid = net.bssid;
      if ((net.signalPercent ?? -1) > (existing.signalPercent ?? -1)) {
        existing.signalPercent = net.signalPercent;
        existing.band = net.band;
        existing.channel = net.channel;
        existing.frequencyMhz = net.frequencyMhz;
      }
    }
  }

  if (connectedIface?.connectedSsid) {
    const key = `ssid:${connectedIface.connectedSsid}`;
    if (!deduped.has(key)) {
      deduped.set(key, {
        ssid: connectedIface.connectedSsid,
        isHiddenSsid: false,
        bssid: connectedIface.connectedBssid,
        bssidList: connectedIface.connectedBssid ? [connectedIface.connectedBssid] : [],
        signalPercent: connectedIface.signalPercent,
        rssiDbm: null,
        security: connectedIface.authentication || 'Unknown',
        cipher: connectedIface.cipher,
        radioType: connectedIface.radioType,
        band: connectedIface.band ?? 'unknown',
        frequencyMhz: channelToFreqMhz(connectedIface.channel, connectedIface.band ?? 'unknown'),
        channel: connectedIface.channel,
        interfaceName: connectedIface.name,
        isConnected: true,
      });
    }
  }

  return Array.from(deduped.values()).sort((a, b) => {
    if (a.isConnected !== b.isConnected) return a.isConnected ? -1 : 1;
    return (b.signalPercent ?? 0) - (a.signalPercent ?? 0);
  });
}

export async function scanWindowsWifiFromServer(): Promise<WifiScanResult> {
  const scannedAt = new Date().toISOString();
  if (process.platform !== 'win32') {
    return {
      status: 'unsupported_environment',
      errorMessage: 'Windows WLAN scanning is only available on Windows hosts.',
      scannedAt,
      source: 'web_fallback',
      interfaces: [],
      networks: [],
      connectedNetwork: null,
    };
  }

  try {
    const [ifacesRes, networksRes] = await Promise.all([
      execFileAsync('netsh', ['wlan', 'show', 'interfaces'], { timeout: 6000 }),
      execFileAsync('netsh', ['wlan', 'show', 'networks', 'mode=bssid'], { timeout: 6000 }),
    ]);

    const interfaces = parseNetshWlanInterfaces(ifacesRes.stdout);
    const networks = parseNetshWlanNetworks(networksRes.stdout, interfaces);
    const connectedNetwork = networks.find((n) => n.isConnected) ?? null;

    return {
      status: 'ok',
      errorMessage: null,
      scannedAt,
      source: 'web_fallback',
      interfaces,
      networks,
      connectedNetwork,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    const isPerm = lower.includes('location') || lower.includes('access is denied') || lower.includes('elevation');
    return {
      status: isPerm ? 'permission_denied' : 'error',
      errorMessage: isPerm
        ? 'Windows Location permission is required to scan nearby WiFi networks.'
        : 'Unable to query Windows WLAN interfaces from backend host.',
      scannedAt,
      source: 'web_fallback',
      interfaces: [],
      networks: [],
      connectedNetwork: null,
    };
  }
}

export async function detectWindowsLocalInterfacesFromServer(): Promise<LocalNetworkInterface[]> {
  if (process.platform !== 'win32') return [];
  try {
    const ps =
      'Get-NetIPConfiguration | Select-Object InterfaceAlias,InterfaceDescription,@{n="IPv4";e={($_.IPv4Address | Select-Object -First 1 -ExpandProperty IPAddress)}},@{n="Prefix";e={($_.IPv4Address | Select-Object -First 1 -ExpandProperty PrefixLength)}},@{n="Gateway";e={($_.IPv4DefaultGateway | Select-Object -First 1 -ExpandProperty NextHop)}},@{n="DNS";e={($_.DNSServer | Where-Object {$_.AddressFamily -eq 2} | Select-Object -ExpandProperty ServerAddresses)}} | ConvertTo-Json -Compress';
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { timeout: 6000 }
    );
    const parsed = JSON.parse(stdout || '[]') as unknown;
    const rows = Array.isArray(parsed) ? parsed : [parsed];

    return rows
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r) => {
        const name = String(r.InterfaceAlias ?? '');
        const description = String(r.InterfaceDescription ?? name);
        const ipv4 = typeof r.IPv4 === 'string' ? r.IPv4 : null;
        const prefix = typeof r.Prefix === 'number' ? r.Prefix : null;
        const gateway = typeof r.Gateway === 'string' ? r.Gateway : null;
        const dns = Array.isArray(r.DNS)
          ? (r.DNS.filter((x) => typeof x === 'string') as string[])
          : typeof r.DNS === 'string'
            ? [r.DNS]
            : [];
        const isVirtual = /vethernet|hyper-v|vmware|virtual|loopback|wi-fi direct|bluetooth|tap|wintun/i.test(
          `${name} ${description}`
        );
        const isWireless = /wi-?fi|wireless/i.test(`${name} ${description}`);

        let subnetCidr: string | null = null;
        if (ipv4 && prefix !== null) {
          const octets = ipv4.split('.').map(Number);
          if (octets.length === 4) {
            const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
            const ipNum =
              ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
            const netNum = (ipNum & mask) >>> 0;
            subnetCidr = `${(netNum >>> 24) & 255}.${(netNum >>> 16) & 255}.${(netNum >>> 8) & 255}.${netNum & 255}/${prefix}`;
          }
        }

        return {
          name,
          description,
          interfaceType: isWireless ? ('wifi' as const) : ('ethernet' as const),
          macAddress: null,
          ipv4Address: ipv4,
          prefixLength: prefix,
          subnetMask: null,
          subnetCidr,
          gatewayIp: gateway,
          dnsServers: dns,
          isUp: Boolean(ipv4 && !ipv4.startsWith('169.254.')),
          isWireless,
          isVirtual,
        };
      })
      .sort((a, b) => {
        if (a.isVirtual !== b.isVirtual) return a.isVirtual ? 1 : -1;
        if (Boolean(a.gatewayIp) !== Boolean(b.gatewayIp)) return a.gatewayIp ? -1 : 1;
        if (a.isWireless !== b.isWireless) return a.isWireless ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  } catch {
    return [];
  }
}
