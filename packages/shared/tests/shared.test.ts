import { describe, expect, it } from 'vitest';
import {
  connectRouterSchema,
  discoverRouterSchema,
  normalizeMacAddress,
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
});
