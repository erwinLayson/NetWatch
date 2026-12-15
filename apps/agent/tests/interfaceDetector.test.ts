import { describe, expect, it } from 'vitest';
import { selectActivePhysicalInterface } from '../src/discovery/interfaceDetector.js';
import type { RawNetworkInterface } from '../src/types/index.js';
import { ipAndMaskToCidr } from '../src/utils/subnet.utils.js';

describe('Agent Interface Detector', () => {
  it('computes CIDR subnet from IPv4 and netmask', () => {
    expect(ipAndMaskToCidr('192.168.0.101', '255.255.255.0')).toBe('192.168.0.0/24');
    expect(ipAndMaskToCidr('10.0.5.42', '255.255.0.0')).toBe('10.0.0.0/16');
  });

  it('ignores Hyper-V virtual and disconnected interfaces and selects active Wi-Fi', () => {
    const sample: RawNetworkInterface[] = [
      {
        iface: 'vEthernet (Default Switch)',
        ifaceName: 'Hyper-V Virtual Ethernet Adapter',
        ip4: '172.25.16.1',
        ip4subnet: '255.255.240.0',
        mac: '00:15:5d:01:02:03',
        operstate: 'up',
        type: 'wired',
        virtual: true,
      },
      {
        iface: 'Ethernet',
        ifaceName: 'Realtek PCIe GbE',
        ip4: '',
        ip4subnet: '',
        mac: 'aa:bb:cc:dd:ee:01',
        operstate: 'down',
        type: 'wired',
        virtual: false,
      },
      {
        iface: 'Wi-Fi',
        ifaceName: 'Intel(R) Wi-Fi 6 AX201 160MHz',
        ip4: '192.168.0.101',
        ip4subnet: '255.255.255.0',
        mac: 'aa:bb:cc:dd:ee:02',
        operstate: 'up',
        type: 'wireless',
        virtual: false,
        default: true,
      },
    ];

    const selected = selectActivePhysicalInterface(sample, '192.168.0.1');
    expect(selected).not.toBeNull();
    expect(selected?.iface).toBe('Wi-Fi');
    expect(selected?.ip4).toBe('192.168.0.101');
    expect(selected?.subnetCidr).toBe('192.168.0.0/24');
  });
});
