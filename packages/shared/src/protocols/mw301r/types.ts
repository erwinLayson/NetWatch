export const MW301R_HTTP_CODE = {
  INSTRUCT: 0,
  WRITE: 1,
  READ: 2,
  AUTH: 7,
  LOGOUT: 11,
} as const;

export const MW301R_DATA_BLOCK = {
  DEVICE: 0,
  DHCPS_LEASE: 9,
  STATION_CONTROL_TABLE: 12,
  STATION_TABLE: 13,
  ACCESS_CONTROL_SWITCH: 58,
  ACCESS_CONTROL_WHITE_LIST: 72,
  ACCESS_CONTROL_BLACK_LIST: 73,
} as const;

export const MW301R_CLIENT_STATE = {
  FULL: 0,
  LOCKED: 1,
  TIMEOUT: 2,
  PASSWORD_ERROR: 3,
  NORMAL: 4,
  INVALID: 5,
  PASSWORD_ILLEGAL: 6,
} as const;

export interface Mw301rCredentials {
  username?: string;
  password: string;
}

export interface Mw301rHttpResponse {
  status: number;
  text: string;
}

export interface Mw301rTransport {
  post(url: string, body: string, headers: Record<string, string>): Promise<Mw301rHttpResponse>;
}

export interface Mw301rAdapterConfig {
  id?: number;
  name: string;
  brand: string | null;
  model: string | null;
  firmwareVersion?: string | null;
  ipAddress: string;
  macAddress: string | null;
  httpPort?: number | null;
  httpsPort?: number | null;
  credentials?: Mw301rCredentials | null;
  transport?: Mw301rTransport;
}

export interface Mw301rAuthChallenge {
  clientState: number;
  failedAttempts: number;
  key1: string;
  key2: string;
}

export interface Mw301rDeviceInfo {
  fullName: string | null;
  manufacturer: string | null;
  modelName: string | null;
  modelVersion: string | null;
  hardwareVersion: string | null;
  firmwareVersion: string | null;
}

export interface Mw301rConnectedStation {
  ip: string | null;
  mac: string;
  name: string | null;
  online: boolean;
  blocked: boolean;
  devType: string | null;
}

export interface Mw301rDhcpLease {
  ip: string | null;
  mac: string;
  hostName: string | null;
  state: number;
  expiresSec: number | null;
}

export type Mw301rAclMode = 'blacklist' | 'whitelist';

export interface Mw301rAclEntry {
  name: string;
  mac: string;
  devType: string | null;
}

export interface Mw301rAccessControlState {
  enabled: boolean;
  mode: Mw301rAclMode;
  blackList: Mw301rAclEntry[];
  whiteList: Mw301rAclEntry[];
}
