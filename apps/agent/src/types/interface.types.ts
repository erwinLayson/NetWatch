export interface DetectedInterface {
  name: string;
  iface: string;
  type: string;
  ip4: string;
  ip4subnet: string;
  mac: string;
  operstate: string;
  virtual: boolean;
  defaultGateway: string | null;
  subnetCidr: string | null;
}

export interface RawNetworkInterface {
  iface: string;
  ifaceName: string;
  ip4: string;
  ip4subnet: string;
  mac: string;
  operstate: string;
  type: string;
  virtual: boolean;
  default?: boolean;
}
