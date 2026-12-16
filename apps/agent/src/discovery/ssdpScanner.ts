import dgram from 'node:dgram';
import net from 'node:net';

export interface SsdpHostMetadata {
  friendlyName: string | null;
  manufacturer: string | null;
  modelName: string | null;
  modelNumber: string | null;
  deviceType: string | null;
}

function isPrivateLanIpv4(ip: string): boolean {
  if (net.isIPv4(ip) === false) return false;
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  return false;
}

function extractXmlTag(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]{1,140}?)</${tag}>`, 'i');
  const match = xml.match(re);
  const value = match?.[1]?.trim();
  return value ? value.replace(/\s+/g, ' ') : null;
}

export function parseSsdpDescriptorXml(xml: string): SsdpHostMetadata {
  return {
    friendlyName: extractXmlTag(xml, 'friendlyName'),
    manufacturer: extractXmlTag(xml, 'manufacturer'),
    modelName: extractXmlTag(xml, 'modelName'),
    modelNumber: extractXmlTag(xml, 'modelNumber'),
    deviceType: extractXmlTag(xml, 'deviceType'),
  };
}

/**
 * Runs a bounded multicast SSDP M-SEARCH on the local LAN and fetches UPnP XML descriptors
 * strictly from validated private LAN IPv4 addresses.
 */
export async function discoverSsdpLanMetadata(timeoutMs = 600): Promise<Map<string, SsdpHostMetadata>> {
  const locations = new Map<string, string>();

  await new Promise<void>((resolve) => {
    const socket = dgram.createSocket('udp4');
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        socket.close();
      } catch {
        // Ignore close errors
      }
      resolve();
    };

    const timer = setTimeout(finish, timeoutMs);

    socket.on('error', () => {
      clearTimeout(timer);
      finish();
    });

    socket.on('message', (msg, rinfo) => {
      if (!isPrivateLanIpv4(rinfo.address)) return;
      const text = msg.toString('utf8');
      for (const line of text.split(/\r?\n/)) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim().toLowerCase();
        if (key === 'location') {
          const rawLoc = line.slice(colonIdx + 1).trim();
          if (rawLoc && !locations.has(rinfo.address)) {
            locations.set(rinfo.address, rawLoc);
          }
        }
      }
    });

    socket.bind(0, () => {
      try {
        const payload = Buffer.from(
          [
            'M-SEARCH * HTTP/1.1',
            'HOST: 239.255.255.250:1900',
            'MAN: "ssdp:discover"',
            'MX: 1',
            'ST: ssdp:all',
            '',
            '',
          ].join('\r\n')
        );
        socket.send(payload, 1900, '239.255.255.250');
      } catch {
        clearTimeout(timer);
        finish();
      }
    });
  });

  const results = new Map<string, SsdpHostMetadata>();
  await Promise.all(
    Array.from(locations.entries()).map(async ([ip, locationUrl]) => {
      try {
        const parsed = new URL(locationUrl);
        if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !isPrivateLanIpv4(parsed.hostname)) {
          return;
        }
        const res = await fetch(parsed.toString(), {
          method: 'GET',
          signal: AbortSignal.timeout(800),
        });
        if (!res.ok) return;
        const xml = await res.text();
        const meta = parseSsdpDescriptorXml(xml);
        if (meta.manufacturer || meta.modelName || meta.modelNumber || meta.friendlyName) {
          results.set(parsed.hostname || ip, meta);
        }
      } catch {
        // Ignore unresponsive UPnP descriptor URLs
      }
    })
  );

  return results;
}
