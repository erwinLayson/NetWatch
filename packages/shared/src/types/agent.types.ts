export interface AgentInstanceInfo {
  id: number;
  agentId: string;
  name: string;
  hostname: string;
  platform: string;
  interfaceName: string | null;
  interfaceIndex: number | null;
  localIp: string | null;
  gatewayIp: string | null;
  subnetCidr: string | null;
  status: 'online' | 'offline';
  lastHeartbeatAt: string | null;
  createdAt: string;
}
