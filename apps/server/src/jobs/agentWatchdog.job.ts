import { DEFAULT_MONITORING_INTERVALS, SOCKET_EVENTS } from '@netwatch/shared';
import { db } from '../db/index.js';
import { agentInstances } from '../db/schema/index.js';
import { pushSessionNetworkEvent, serverSession } from '../session/sessionStore.js';
import { getSocketServer } from '../sockets/index.js';
import { getMonitoringSettings } from '../services/settings.service.js';
import { logger } from '../utils/logger.js';

export async function checkStaleAgents(nowMs = Date.now()) {
  const settings = await getMonitoringSettings();
  const heartbeatIntervalSec: number =
    settings.heartbeatIntervalSec ?? DEFAULT_MONITORING_INTERVALS.heartbeatIntervalSec;

  // Mark agent offline if no heartbeat received for > 2.5x heartbeat interval (min 40s)
  const staleThresholdMs = Math.max(heartbeatIntervalSec * 2.5 * 1000, 40_000);
  const cutoffIso = new Date(nowMs - staleThresholdMs).toISOString();

  const registeredAgents = await db.select().from(agentInstances).all();
  const staleAgents = registeredAgents.filter((agent) => {
    const runtime = serverSession.agentRuntimeById.get(agent.id);
    return (
      runtime &&
      runtime.status === 'online' &&
      runtime.lastHeartbeatAt !== null &&
      runtime.lastHeartbeatAt < cutoffIso
    );
  });

  if (staleAgents.length === 0) return 0;

  const nowIso = new Date(nowMs).toISOString();
  for (const agent of staleAgents) {
    const runtime = serverSession.agentRuntimeById.get(agent.id);
    if (!runtime) continue;
    runtime.status = 'offline';
    runtime.updatedAt = nowIso;

    pushSessionNetworkEvent({
      eventType: 'agent_disconnected',
      severity: 'warning',
      title: `Monitoring agent disconnected (${agent.name})`,
      description: `No heartbeat received from ${agent.hostname} since ${runtime.lastHeartbeatAt}.`,
      metadata: { agentId: agent.agentId },
    });
  }

  const io = getSocketServer();
  if (io) {
    for (const agent of staleAgents) {
      const runtime = serverSession.agentRuntimeById.get(agent.id);
      io.emit(SOCKET_EVENTS.AGENT_DISCONNECTED, {
        agentId: agent.agentId,
        name: agent.name,
        lastHeartbeatAt: runtime?.lastHeartbeatAt ?? null,
      });
    }
  }

  logger.warn('Marked stale monitoring agents offline', {
    count: staleAgents.length,
    agentIds: staleAgents.map((a) => a.agentId),
  });

  return staleAgents.length;
}

export function startAgentWatchdogJob(intervalMs = 15_000): NodeJS.Timeout {
  return setInterval(() => {
    void checkStaleAgents().catch((err) => {
      logger.error('Agent watchdog check failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, intervalMs);
}
