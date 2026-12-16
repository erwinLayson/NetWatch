import { describe, expect, it } from 'vitest';
import { parseArpOutput } from '../src/discovery/arpScanner.js';
import { lookupManufacturer } from '../src/discovery/ouiLookup.js';
import { parseWindowsPingResult } from '../src/discovery/pingProbe.js';
import { parseSsdpDescriptorXml } from '../src/discovery/ssdpScanner.js';
import { enumerateSubnetHosts, isIpInSubnet } from '../src/utils/subnetHosts.utils.js';

describe('Agent LAN Discovery Utilities', () => {
  it('parses Windows arp -a output and isolates the active physical interface', () => {
    const sampleArp = `
Interface: 192.168.0.101 --- 0x7
  Internet Address      Physical Address      Type
  192.168.0.1           00-eb-d8-ba-3f-96     dynamic
  192.168.0.105         a4-83-e7-12-34-56     dynamic
  192.168.0.255         ff-ff-ff-ff-ff-ff     static
  224.0.0.22            01-00-5e-00-00-16     static

Interface: 172.25.16.1 --- 0x12
  Internet Address      Physical Address      Type
  172.25.16.2           00-15-5d-aa-bb-cc     dynamic
`;

    const entries = parseArpOutput(sampleArp, '192.168.0.101');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      ipAddress: '192.168.0.1',
      macAddress: '00:EB:D8:BA:3F:96',
      type: 'dynamic',
    });
    expect(entries[1]).toEqual({
      ipAddress: '192.168.0.105',
      macAddress: 'A4:83:E7:12:34:56',
      type: 'dynamic',
    });
  });

  it('parses Windows ping output accurately', () => {
    const okOutput = `Reply from 192.168.0.1: bytes=32 time=3ms TTL=64`;
    const failOutput = `Request timed out.`;

    expect(parseWindowsPingResult(okOutput)).toEqual({ reachable: true, latencyMs: 3 });
    expect(parseWindowsPingResult(failOutput)).toEqual({ reachable: false, latencyMs: null });
  });

  it('enumerates bounded subnet hosts and checks subnet membership', () => {
    const hosts = enumerateSubnetHosts('192.168.0.0/24');
    expect(hosts).toHaveLength(254);
    expect(hosts[0]).toBe('192.168.0.1');
    expect(hosts[253]).toBe('192.168.0.254');

    const capped = enumerateSubnetHosts('10.0.0.0/16', 100);
    expect(capped).toHaveLength(100);

    expect(isIpInSubnet('192.168.0.101', '192.168.0.0/24')).toBe(true);
    expect(isIpInSubnet('172.25.16.2', '192.168.0.0/24')).toBe(false);
  });

  it('looks up known OUI manufacturers and returns null for unknown', () => {
    expect(lookupManufacturer('00:EB:D8:BA:3F:96')).toBe('Mercusys / Mercury');
    expect(lookupManufacturer('02:00:00:00:00:01')).toBeNull();
  });

  it('extracts manufacturer and model metadata from UPnP/SSDP XML descriptors', () => {
    const xml = `
      <root>
        <device>
          <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
          <friendlyName>Living Room TV</friendlyName>
          <manufacturer>LG Electronics</manufacturer>
          <modelName>OLED55C3</modelName>
          <modelNumber>C3</modelNumber>
        </device>
      </root>
    `;
    expect(parseSsdpDescriptorXml(xml)).toEqual({
      friendlyName: 'Living Room TV',
      manufacturer: 'LG Electronics',
      modelName: 'OLED55C3',
      modelNumber: 'C3',
      deviceType: 'urn:schemas-upnp-org:device:MediaRenderer:1',
    });
  });
});
