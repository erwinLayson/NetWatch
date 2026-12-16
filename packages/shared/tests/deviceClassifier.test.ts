import { describe, expect, it } from 'vitest';
import {
  classifyNetworkDevice,
  classifyRouterDiscoveryCandidate,
  isLocallyAdministeredMac,
  lookupManufacturer,
  parseRouterBannerHint,
} from '../src/index.js';

describe('Upgraded Device Type, Brand & Model Classification', () => {
  it('resolves expanded IEEE OUI brands and detects locally-administered randomized MACs', () => {
    expect(lookupManufacturer('04:92:26:AA:BB:CC')).toBe('ASUS');
    expect(lookupManufacturer('74:83:C2:11:22:33')).toBe('Ubiquiti');
    expect(lookupManufacturer('E4:8D:8C:44:55:66')).toBe('MikroTik');
    expect(lookupManufacturer('38:29:5A:12:34:56')).toBe('OPPO');
    expect(lookupManufacturer('00:1B:A9:AA:BB:CC')).toBe('Brother');

    expect(isLocallyAdministeredMac('DA:A1:19:01:02:03')).toBe(true);
    expect(isLocallyAdministeredMac('00:EB:D8:BA:3F:96')).toBe(false);
  });

  it('classifies brand, model, and deviceType across SSDP, ports, and hostname signals', () => {
    // 1. SSDP smart TV / streaming box
    expect(
      classifyNetworkDevice({
        ipAddress: '192.168.0.45',
        ssdpManufacturer: 'Google Inc.',
        ssdpModelName: 'Chromecast HD',
        ssdpDeviceType: 'urn:dial-multiscreen-org:device:dial:1',
        openPorts: [8008, 8009],
      })
    ).toEqual({
      manufacturer: 'Google Inc.',
      model: 'Chromecast HD',
      deviceType: 'tv',
    });

    // 2. Printer via IPP/RAW ports and hostname
    expect(
      classifyNetworkDevice({
        ipAddress: '192.168.0.60',
        macAddress: '00:26:AB:11:22:33',
        hostname: 'EPSON-L3250.local',
        openPorts: [9100, 631],
      })
    ).toEqual({
      manufacturer: 'Epson',
      model: 'EPSON-L3250',
      deviceType: 'printer',
    });

    // 3. iPhone via hostname + Apple lockdownd port 62078
    expect(
      classifyNetworkDevice({
        ipAddress: '192.168.0.112',
        macAddress: 'DA:11:22:33:44:55', // randomized MAC
        hostname: 'iPhone 15 Pro',
        openPorts: [62078],
      })
    ).toEqual({
      manufacturer: 'Apple',
      model: 'iPhone 15 Pro',
      deviceType: 'mobile',
    });

    // 4. Randomized MAC with no hostname defaults safely to mobile
    expect(
      classifyNetworkDevice({
        ipAddress: '192.168.0.118',
        macAddress: 'F2:AA:BB:CC:DD:EE',
      })
    ).toEqual({
      manufacturer: null,
      model: null,
      deviceType: 'mobile',
    });

    // 5. Gateway always resolves to router
    expect(
      classifyNetworkDevice({
        ipAddress: '192.168.0.1',
        macAddress: '50:C7:BF:01:02:03',
        hostname: 'Archer_C6',
        isGateway: true,
      })
    ).toEqual({
      manufacturer: 'TP-Link',
      model: 'Archer_C6'.replace(/_/g, ' '),
      deviceType: 'router',
    });
  });

  it('fingerprints multiple router brands and models from HTTP/SSDP metadata', () => {
    const asusBanner = parseRouterBannerHint('httpd/2.0', '<title>ASUS Wireless Router RT-AX55</title>');
    expect(asusBanner.detectedModelHint).toBe('RT-AX55');
    const asus = classifyRouterDiscoveryCandidate({
      targetIp: '192.168.50.1',
      httpPort: 80,
      httpsPort: 443,
      isReachable: true,
      detectedBanner: asusBanner.detectedBanner,
      detectedModelHint: asusBanner.detectedModelHint,
      mw301rInfo: null,
    });
    expect(asus.detectedBrand).toBe('ASUS');
    expect(asus.detectedModel).toBe('RT-AX55');

    const mikrotik = classifyRouterDiscoveryCandidate({
      targetIp: '192.168.88.1',
      httpPort: 80,
      httpsPort: 443,
      isReachable: true,
      detectedBanner: 'MikroTik WebFig',
      detectedModelHint: null,
      mw301rInfo: null,
    });
    expect(mikrotik.detectedBrand).toBe('MikroTik');

    const upnpFallback = classifyRouterDiscoveryCandidate({
      targetIp: '192.168.1.1',
      httpPort: 80,
      httpsPort: 443,
      isReachable: true,
      detectedBanner: null,
      detectedModelHint: null,
      ssdpManufacturer: 'Huawei',
      ssdpModelName: 'EG8145V5',
      mw301rInfo: null,
    });
    expect(upnpFallback.detectedBrand).toBe('Huawei');
    expect(upnpFallback.detectedModel).toBe('EG8145V5');
  });
});
