import type { NetworkEventRecord } from './event.types.js';
import type { RouterStatus } from './router.types.js';

export interface NetworkOverview {
  internetConnected: boolean;
  routerStatus: RouterStatus | null;
  agentConnected: boolean;
  activeAgentCount: number;
  totalDevices: number;
  onlineDevices: number;
  offlineDevices: number;
  unknownDevices: number;
  downloadRateBps: number | null;
  uploadRateBps: number | null;
  bandwidthSource: string | null;
  averageLatencyMs: number | null;
  packetLossPercent: number | null;
  uptimePercent24h: number | null;
  recentEvents: NetworkEventRecord[];
}
