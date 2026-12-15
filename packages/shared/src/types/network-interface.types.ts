export interface LocalNetworkInterface {
  name: string;
  description: string;
  interfaceType: 'wifi' | 'ethernet' | 'other';
  macAddress: string | null;
  ipv4Address: string | null;
  prefixLength: number | null;
  subnetMask: string | null;
  subnetCidr: string | null;
  gatewayIp: string | null;
  dnsServers: string[];
  isUp: boolean;
  isWireless: boolean;
  isVirtual: boolean;
}
