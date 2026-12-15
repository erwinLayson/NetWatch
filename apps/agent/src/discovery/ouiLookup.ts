const OUI_PREFIX_MAP: Record<string, string> = {
  '00:EB:D8': 'Mercusys / Mercury',
  '00:1A:2B': 'Cisco / Linksys',
  '00:50:56': 'VMware',
  '00:15:5D': 'Microsoft Hyper-V',
  '08:00:27': 'Oracle VirtualBox',
  'B8:27:EB': 'Raspberry Pi Foundation',
  'DC:A6:32': 'Raspberry Pi Trading',
  'E4:5F:01': 'Raspberry Pi Trading',
  '24:0A:C4': 'Espressif',
  '30:AE:A4': 'Espressif',
  'A4:CF:12': 'Espressif',
  '50:C7:BF': 'TP-Link',
  'C0:25:E9': 'TP-Link',
  'EC:08:6B': 'TP-Link',
  'F4:F2:6D': 'TP-Link',
  '00:1B:63': 'Apple',
  '3C:06:30': 'Apple',
  'A4:83:E7': 'Apple',
  'F0:18:98': 'Apple',
  '00:17:C8': 'Intel',
  '3C:97:0E': 'Intel',
  '8C:8D:28': 'Intel',
  'D8:F8:83': 'Intel',
  '28:6A:B8': 'Samsung',
  '84:25:DB': 'Samsung',
  'CC:07:AB': 'Samsung',
  'F4:F5:D8': 'Google',
  '54:60:09': 'Google',
  'FC:A6:67': 'Amazon',
  '74:C2:46': 'Amazon',
  '64:CC:2E': 'Xiaomi',
  '78:11:DC': 'Xiaomi',
};

export function lookupManufacturer(macAddress: string | null | undefined): string | null {
  if (!macAddress) return null;
  const prefix = macAddress.toUpperCase().slice(0, 8);
  return OUI_PREFIX_MAP[prefix] ?? null;
}
