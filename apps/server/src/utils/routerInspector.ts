import { checkTcpPort } from './network.utils.js';

export interface RouterHttpInspection {
  httpAdminReachable: boolean;
  httpsAdminReachable: boolean;
  latencyMs: number | null;
  detectedBanner: string | null;
  detectedModelHint: string | null;
}

export function parseRouterBannerHint(
  serverHeader: string | null,
  htmlBody: string | null
): { detectedBanner: string | null; detectedModelHint: string | null } {
  const titleMatch = htmlBody?.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : null;

  const parts = [serverHeader?.trim(), title].filter(Boolean);
  const detectedBanner = parts.length > 0 ? parts.join(' | ') : null;

  const combined = `${serverHeader ?? ''} ${htmlBody ?? ''}`;
  const modelMatch = combined.match(/\b(MW\d{3,4}[A-Z0-9-]*|MR\d{2,3}[A-Z0-9-]*|AC\d{3,4}|AX\d{3,4})\b/i);
  const detectedModelHint = modelMatch ? modelMatch[1].toUpperCase() : null;

  return { detectedBanner, detectedModelHint };
}

/**
 * Performs a passive, read-only reachability and HTTP landing-page title/Server header check.
 * Never submits credentials, probes undocumented endpoints, or attempts auth bypass.
 */
export async function inspectRouterHttpEndpoint(
  ipAddress: string,
  httpPort = 80,
  httpsPort = 443
): Promise<RouterHttpInspection> {
  const [httpCheck, httpsCheck] = await Promise.all([
    checkTcpPort(ipAddress, httpPort, 2000),
    checkTcpPort(ipAddress, httpsPort, 2000),
  ]);

  let detectedBanner: string | null = null;
  let detectedModelHint: string | null = null;

  if (httpCheck.open) {
    try {
      const url = httpPort === 80 ? `http://${ipAddress}/` : `http://${ipAddress}:${httpPort}/`;
      const res = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(2000),
      });
      const serverHeader = res.headers.get('server');
      const text = await res.text();
      const parsed = parseRouterBannerHint(serverHeader, text.slice(0, 8192));
      detectedBanner = parsed.detectedBanner;
      detectedModelHint = parsed.detectedModelHint;
    } catch {
      // Router may close raw HTTP or require TLS/custom headers; reachability remains accurate
    }
  }

  return {
    httpAdminReachable: httpCheck.open,
    httpsAdminReachable: httpsCheck.open,
    latencyMs: httpCheck.latencyMs ?? httpsCheck.latencyMs,
    detectedBanner,
    detectedModelHint,
  };
}
