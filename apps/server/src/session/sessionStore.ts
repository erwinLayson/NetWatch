import type {
  DeviceRuleRecord,
  DeviceStatus,
  DeviceType,
  DiscoveryMethod,
  EventSeverity,
  NetworkEventRecord,
  NetworkEventType,
  RouterCapabilities,
} from '@netwatch/shared';

export interface SessionDeviceRow {
  id: number;
  macAddress: string | null;
  tempIdentifier: string | null;
  currentIp: string | null;
  hostname: string | null;
  customName: string | null;
  manufacturer: string | null;
  model: string | null;
  deviceType: DeviceType;
  status: DeviceStatus;
  consecutiveFailures: number;
  isTrusted: boolean;
  isBlocked: boolean;
  discoveryMethod: DiscoveryMethod;
  notes: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionDeviceConnectionRow {
  id: number;
  deviceId: number;
  ipAddress: string | null;
  status: 'online' | 'offline';
  discoveryMethod: string;
  connectedAt: string;
  disconnectedAt: string | null;
}

export interface SessionMetricRow {
  id: number;
  target: string;
  targetType: 'gateway' | 'external_dns' | 'external_http' | 'host_interface' | 'router_wan';
  latencyMs: number | null;
  packetLossPercent: number;
  isReachable: boolean;
  rxBytes: number | null;
  txBytes: number | null;
  rxRateBps: number | null;
  txRateBps: number | null;
  measurementSource: string;
  measuredAt: string;
}

export interface SessionDeviceMetricRow {
  id: number;
  deviceId: number;
  latencyMs: number | null;
  packetLossPercent: number;
  isReachable: boolean;
  rxBytes: number | null;
  txBytes: number | null;
  rxRateBps: number | null;
  txRateBps: number | null;
  measuredAt: string;
}

export interface SessionAgentRuntime {
  interfaceName: string | null;
  interfaceIndex: number | null;
  localIp: string | null;
  gatewayIp: string | null;
  subnetCidr: string | null;
  status: 'online' | 'offline';
  lastHeartbeatAt: string | null;
  updatedAt: string;
}

export interface SessionAgentHeartbeatRow {
  id: number;
  agentInstanceId: number;
  interfaceName: string | null;
  localIp: string | null;
  gatewayIp: string | null;
  uptimeSec: number | null;
  receivedAt: string;
}

export interface SessionRouterRuntime {
  id: number;
  name: string;
  brand: string | null;
  model: string | null;
  firmwareVersion: string | null;
  detectedBanner: string | null;
  ipAddress: string;
  macAddress: string | null;
  adapterType: string;
  httpPort: number | null;
  httpsPort: number | null;
  isReachable: boolean;
  httpAdminReachable: boolean;
  httpsAdminReachable: boolean;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  capabilities: RouterCapabilities;
  limitationReason: string | null;
  authenticated: boolean;
  updatedAt: string;
}

export interface ServerSessionState {
  devices: SessionDeviceRow[];
  deviceConnections: SessionDeviceConnectionRow[];
  networkMetrics: SessionMetricRow[];
  deviceMetrics: SessionDeviceMetricRow[];
  networkEvents: NetworkEventRecord[];
  deviceRules: DeviceRuleRecord[];
  agentHeartbeats: SessionAgentHeartbeatRow[];
  agentRuntimeById: Map<number, SessionAgentRuntime>;
  activeRouter: SessionRouterRuntime | null;
  activeSsid: string | null;
  nextIds: {
    device: number;
    connection: number;
    metric: number;
    deviceMetric: number;
    event: number;
    rule: number;
    heartbeat: number;
  };
}

function createEmptySessionState(): ServerSessionState {
  return {
    devices: [],
    deviceConnections: [],
    networkMetrics: [],
    deviceMetrics: [],
    networkEvents: [],
    deviceRules: [],
    agentHeartbeats: [],
    agentRuntimeById: new Map(),
    activeRouter: null,
    activeSsid: null,
    nextIds: {
      device: 1,
      connection: 1,
      metric: 1,
      deviceMetric: 1,
      event: 1,
      rule: 1,
      heartbeat: 1,
    },
  };
}

export const serverSession: ServerSessionState = createEmptySessionState();

export function pushSessionNetworkEvent(input: {
  eventType: NetworkEventType;
  severity: EventSeverity;
  title: string;
  description?: string | null;
  deviceId?: number | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: string;
}): NetworkEventRecord {
  const event: NetworkEventRecord = {
    id: serverSession.nextIds.event++,
    eventType: input.eventType,
    severity: input.severity,
    title: input.title,
    description: input.description ?? null,
    deviceId: input.deviceId ?? null,
    metadata: input.metadata ?? null,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
  serverSession.networkEvents.unshift(event);
  if (serverSession.networkEvents.length > 500) {
    serverSession.networkEvents.length = 500;
  }
  return event;
}

/**
 * Reset all temporary scan, device, monitoring, and runtime state in server memory.
 */
export function clearServerSessionStore(options?: { preserveAgents?: boolean }): void {
  const empty = createEmptySessionState();
  serverSession.devices = empty.devices;
  serverSession.deviceConnections = empty.deviceConnections;
  serverSession.networkMetrics = empty.networkMetrics;
  serverSession.deviceMetrics = empty.deviceMetrics;
  serverSession.networkEvents = empty.networkEvents;
  serverSession.deviceRules = empty.deviceRules;
  serverSession.agentHeartbeats = empty.agentHeartbeats;
  if (!options?.preserveAgents) {
    serverSession.agentRuntimeById = empty.agentRuntimeById;
  }
  serverSession.activeRouter = null;
  serverSession.activeSsid = null;
  serverSession.nextIds = empty.nextIds;
}
