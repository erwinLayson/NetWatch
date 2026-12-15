export const SOCKET_EVENTS = {
  DEVICE_DISCOVERED: 'device:discovered',
  DEVICE_ONLINE: 'device:online',
  DEVICE_OFFLINE: 'device:offline',
  NETWORK_METRICS: 'network:metrics',
  NETWORK_DISCONNECTED: 'network:disconnected',
  NETWORK_RESTORED: 'network:restored',
  ROUTER_STATUS: 'router:status',
  AGENT_CONNECTED: 'agent:connected',
  AGENT_DISCONNECTED: 'agent:disconnected',
  MANAGEMENT_COMPLETED: 'management:completed',
  MANAGEMENT_FAILED: 'management:failed',
} as const;
