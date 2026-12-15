import { describe, expect, it } from 'vitest';
import {
  classifyRouterDiscoveryCandidate,
  connectRouterSchema,
  deriveMw301rSessionId,
  discoverRouterSchema,
  enumerateSubnetHosts,
  isIpInSubnet,
  lookupManufacturer,
  normalizeMacAddress,
  parseRouterBannerHint,
  tpEncrypt,
} from '../src/index.js';

describe('shared utilities and schemas', () => {
  it('normalizes MAC addresses across formats', () => {
    expect(normalizeMacAddress('00-eb-d8-ba-3f-96')).toBe('00:EB:D8:BA:3F:96');
    expect(normalizeMacAddress('00eb.d8ba.3f96')).toBe('00:EB:D8:BA:3F:96');
    expect(normalizeMacAddress('FF:FF:FF:FF:FF:FF')).toBeNull();
    expect(normalizeMacAddress('00:00:00:00:00:00')).toBeNull();
    expect(normalizeMacAddress('invalid')).toBeNull();
  });

  it('validates router discovery and connection payloads', () => {
    expect(
      discoverRouterSchema.safeParse({
        ipAddress: '192.168.0.1',
        ssid: 'Adjong PrivateWifi',
        isConnectedWifiGateway: true,
      }).success
    ).toBe(true);
    expect(discoverRouterSchema.safeParse({ ipAddress: 'not-an-ip' }).success).toBe(false);

    expect(
      connectRouterSchema.safeParse({
        ipAddress: '192.168.0.1',
        adapterType: 'mercusys-mw301r',
        password: 'secret-router-password',
        saveCredentials: true,
      }).success
    ).toBe(true);
    expect(connectRouterSchema.safeParse({ ipAddress: '999.0.0.1' }).success).toBe(false);
  });

  it('enumerates subnet hosts, matches CIDRs, looks up OUIs, and classifies router banners', () => {
    const hosts = enumerateSubnetHosts('192.168.0.0/24', 10);
    expect(hosts).toHaveLength(10);
    expect(hosts[0]).toBe('192.168.0.1');
    expect(isIpInSubnet('192.168.0.55', '192.168.0.0/24')).toBe(true);
    expect(isIpInSubnet('10.0.0.5', '192.168.0.0/24')).toBe(false);

    expect(lookupManufacturer('00:EB:D8:BA:3F:96')).toBe('Mercusys / Mercury');
    expect(lookupManufacturer('28:6A:B8:11:22:33')).toBe('Samsung');

    const banner = parseRouterBannerHint('uhttpd', '<title>MERCUSYS MW301R</title>');
    expect(banner.detectedModelHint).toBe('MW301R');

    const classified = classifyRouterDiscoveryCandidate({
      targetIp: '192.168.0.1',
      httpPort: 80,
      httpsPort: 443,
      isReachable: true,
      detectedBanner: banner.detectedBanner,
      detectedModelHint: banner.detectedModelHint,
      mw301rInfo: null,
    });
    expect(classified.recommendedAdapter).toBe('mercusys-mw301r');
    expect(classified.supportsManagement).toBe(true);

    expect(tpEncrypt('admin123').length).toBeGreaterThan(8);
    expect(deriveMw301rSessionId('admin123', 'key1', 'abcdef0123456789').length).toBeGreaterThan(8);
  });
});
