import { describe, expect, it } from 'vitest';
import {
  parseNetshWlanInterfaces,
  parseNetshWlanNetworks,
} from '../src/services/windowsWifiFallback.service.js';

describe('Windows netsh WLAN browser-mode fallback parser', () => {
  it('parses connected interface details, nearby SSIDs, and distinct hidden BSSIDs', () => {
    const ifaceOutput = `
There is 1 interface on the system:

    Name                   : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201 160MHz
    GUID                   : 51622971-6361-42fb-a94d-6b5bf12374d0
    Physical address       : e8:f4:08:ce:5c:4d
    State                  : connected
    SSID                   : Adjong PrivateWifi
    AP BSSID               : 00:eb:d8:ba:3f:96
    Band                   : 2.4 GHz
    Channel                : 10
    Radio type             : 802.11n
    Authentication         : WPA2-Personal
    Cipher                 : CCMP
    Signal                 : 86%
`;

    const netOutput = `
Interface name : Wi-Fi
There are 3 networks currently visible.

SSID 1 :
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : 00:eb:d8:ba:3f:96
         Signal             : 86%
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 10
    BSSID 2                 : 58:d9:d5:45:a5:e0
         Signal             : 40%
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 1

SSID 2 : Adjong PrivateWifi
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP

SSID 3 : Neighbor5G
    Network type            : Infrastructure
    Authentication          : WPA3-Personal
    Encryption              : CCMP
    BSSID 1                 : aa:bb:cc:dd:ee:01
         Signal             : 64%
         Radio type         : 802.11ax
         Band               : 5 GHz
         Channel            : 36
`;

    const ifaces = parseNetshWlanInterfaces(ifaceOutput);
    expect(ifaces).toHaveLength(1);
    expect(ifaces[0].connectedSsid).toBe('Adjong PrivateWifi');

    const networks = parseNetshWlanNetworks(netOutput, ifaces);
    expect(networks).toHaveLength(3);
    expect(networks[0].ssid).toBe('Adjong PrivateWifi');
    expect(networks[0].isConnected).toBe(true);

    expect(networks[1].ssid).toBe('Neighbor5G');
    expect(networks[1].band).toBe('5 GHz');

    expect(networks[2].ssid).toBe('<Hidden Network>');
    expect(networks[2].isHiddenSsid).toBe(true);
    expect(networks[2].bssid).toBe('58:D9:D5:45:A5:E0');
  });
});
