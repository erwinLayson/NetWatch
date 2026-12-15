export interface RouterCapabilities {
  deviceDiscovery: boolean;
  dhcpClients: boolean;
  snmp: boolean;
  bandwidthMonitoring: boolean;
  perDeviceBandwidth: boolean;
  deviceBlocking: boolean;
  deviceUnblocking: boolean;
}

export interface RouterStatus {
  id?: number;
  name: string;
  brand: string | null;
  model: string | null;
  firmwareVersion?: string | null;
  detectedBanner?: string | null;
  ipAddress: string;
  macAddress: string | null;
  adapterType: string;
  httpPort?: number | null;
  httpsPort?: number | null;
  hasCredentials?: boolean;
  isReachable: boolean;
  httpAdminReachable: boolean;
  httpsAdminReachable: boolean;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  capabilities: RouterCapabilities;
  limitationReason?: string | null;
}

export interface ManagementResult {
  success: boolean;
  supported: boolean;
  message: string;
  routerVerified: boolean;
  details?: Record<string, unknown>;
}

export interface TrafficStatistics {
  source: string;
  coverage: 'router_wan' | 'router_lan' | 'host_interface' | 'unavailable';
  rxBytes: number;
  txBytes: number;
  rxRateBps: number | null;
  txRateBps: number | null;
  measuredAt: string;
}

export interface AuditLogRecord {
  id: number;
  userId: number | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'success' | 'failure' | 'unsupported';
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface DeviceRuleRecord {
  id: number;
  deviceId: number;
  ruleType: 'allow' | 'block';
  status: 'active' | 'pending' | 'failed' | 'unsupported' | 'revoked';
  reason: string | null;
  routerVerified: boolean;
  createdByUserId: number | null;
  createdAt: string;
  updatedAt: string;
}
