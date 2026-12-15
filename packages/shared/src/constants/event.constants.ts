export const NETWORK_EVENT_TYPES = [
  'device_discovered',
  'device_online',
  'device_offline',
  'internet_disconnected',
  'internet_restored',
  'router_unavailable',
  'router_restored',
  'agent_connected',
  'agent_disconnected',
  'management_operation',
  'unknown_device_detected',
] as const;
export type NetworkEventType = (typeof NETWORK_EVENT_TYPES)[number];

export const EVENT_SEVERITIES = ['info', 'warning', 'critical'] as const;
export type EventSeverity = (typeof EVENT_SEVERITIES)[number];
