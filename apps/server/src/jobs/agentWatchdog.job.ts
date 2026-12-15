import { and, eq, lt } from 'drizzle-orm';
import { DEFAULT_MONITORING_INTERVALS, SOCKET_EVENTS } from '@netwatch/shared';
import { db } from '../db/index.js';
import { agentInstances, networkEvents } from '../db/schema/index.js';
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

  const staleAgents = await db
    .select()
    .from(agentInstances)
    .where(and(eq(agentInstances.status, 'online'), lt(agentInstances.lastHeartbeatAt, cutoffIso)))
    .all();

  if (staleAgents.length === 0) return 0;

  const nowIso = new Date(nowMs).toISOString();
  db.transaction((tx) => {
    for (const agent of staleAgents) {
      tx.update(agentInstances)
        .set({ status: 'offline', updatedAt: nowIso })
        .where(eq(agentInstances.id, agent.id))
        .run();

      tx.insert(networkEvents)
        .values({
          eventType: 'agent_disconnected',
          severity: 'warning',
          title: `Monitoring agent disconnected (${agent.name})`,
          description: `No heartbeat received from ${agent.hostname} since ${agent.lastHeartbeatAt}.`,
          metadataJson: JSON.stringify({ agentId: agent.agentId }),
        })
        .run();
    }
  });

  const io = getSocketServer();
  if (io) {
    for (const agent of staleAgents) {
      io.emit(SOCKET_EVENTS.AGENT_DISCONNECTED, {
        agentId: agent.agentId,
        name: agent.name,
        lastHeartbeatAt: agent.lastHeartbeatAt,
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
