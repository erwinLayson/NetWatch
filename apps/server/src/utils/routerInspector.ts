import { parseRouterBannerHint } from '@netwatch/shared';
import { checkTcpPort } from './network.utils.js';

export { parseRouterBannerHint };

export interface RouterHttpInspection {
  httpAdminReachable: boolean;
  httpsAdminReachable: boolean;
  latencyMs: number | null;
  detectedBanner: string | null;
  detectedModelHint: string | null;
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
      const extraHeaders = [
        res.headers.get('www-authenticate'),
        res.headers.get('x-powered-by'),
      ]
        .filter(Boolean)
        .join(' | ');
      const text = await res.text();
      const parsed = parseRouterBannerHint(serverHeader, text.slice(0, 16384), extraHeaders || null);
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
