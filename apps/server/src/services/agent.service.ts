import { desc, eq } from 'drizzle-orm';
import { SOCKET_EVENTS, type AgentInstanceInfo } from '@netwatch/shared';
import { env } from '../config/env.js';
import { db } from '../db/index.js';
import { agentInstances, auditLogs } from '../db/schema/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import { serverSession } from '../session/sessionStore.js';
import { getSocketServer } from '../sockets/index.js';
import { generateSecureToken, hashToken } from '../utils/crypto.js';
import { processDiscoveryBatch, type DiscoveryBatchInput } from './discovery.service.js';
import { processMetricsBatch, type MetricInput } from './monitoring.service.js';
import { createNetworkEvent } from './event.service.js';

export async function registerAgent(
  sharedSecret: string | undefined,
  payload: {
    agentId: string;
    name: string;
    hostname: string;
    platform: string;
    version: string;
    interfaceName?: string | null;
    interfaceIndex?: number | null;
    localIp?: string | null;
    gatewayIp?: string | null;
    subnetCidr?: string | null;
  }
) {
  if (!sharedSecret || sharedSecret !== env.AGENT_SHARED_SECRET) {
    throw new AppError(401, 'INVALID_AGENT_SECRET', 'Invalid agent bootstrap secret');
  }

  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date().toISOString();

  const existing = await db
    .select()
    .from(agentInstances)
    .where(eq(agentInstances.agentId, payload.agentId))
    .get();

  let agentRecord;
  if (existing) {
    agentRecord = await db
      .update(agentInstances)
      .set({
        name: payload.name,
        hostname: payload.hostname,
        platform: payload.platform,
        version: payload.version,
        tokenHash,
        isRevoked: false,
        updatedAt: now,
      })
      .where(eq(agentInstances.id, existing.id))
      .returning()
      .get();
  } else {
    agentRecord = await db
      .insert(agentInstances)
      .values({
        agentId: payload.agentId,
        name: payload.name,
        hostname: payload.hostname,
        platform: payload.platform,
        version: payload.version,
        tokenHash,
        status: 'offline',
        isRevoked: false,
      })
      .returning()
      .get();
  }

  serverSession.agentRuntimeById.set(agentRecord.id, {
    interfaceName: payload.interfaceName ?? null,
    interfaceIndex: payload.interfaceIndex ?? null,
    localIp: payload.localIp ?? null,
    gatewayIp: payload.gatewayIp ?? null,
    subnetCidr: payload.subnetCidr ?? null,
    status: 'online',
    lastHeartbeatAt: now,
    updatedAt: now,
  });

  await createNetworkEvent({
    eventType: 'agent_connected',
    severity: 'info',
    title: `Monitoring agent connected (${payload.name})`,
    description: `Host ${payload.hostname} (${payload.platform}) registered.`,
    metadata: { agentId: payload.agentId, localIp: payload.localIp ?? null },
  });

  getSocketServer()?.emit(SOCKET_EVENTS.AGENT_CONNECTED, {
    agentId: agentRecord.agentId,
    name: agentRecord.name,
    localIp: payload.localIp ?? null,
    lastHeartbeatAt: now,
  });

  return {
    agent: {
      id: agentRecord.id,
      agentId: agentRecord.agentId,
      name: agentRecord.name,
      status: 'online',
    },
    token: rawToken,
  };
}

export async function recordAgentHeartbeat(
  agentDbId: number,
  payload: {
    agentId: string;
    interfaceName?: string | null;
    interfaceIndex?: number | null;
    localIp?: string | null;
    gatewayIp?: string | null;
    subnetCidr?: string | null;
    uptimeSec?: number;
  }
) {
  const now = new Date().toISOString();
  const prev = serverSession.agentRuntimeById.get(agentDbId);

  serverSession.agentRuntimeById.set(agentDbId, {
    interfaceName: payload.interfaceName ?? prev?.interfaceName ?? null,
    interfaceIndex: payload.interfaceIndex ?? prev?.interfaceIndex ?? null,
    localIp: payload.localIp ?? prev?.localIp ?? null,
    gatewayIp: payload.gatewayIp ?? prev?.gatewayIp ?? null,
    subnetCidr: payload.subnetCidr ?? prev?.subnetCidr ?? null,
    status: 'online',
    lastHeartbeatAt: now,
    updatedAt: now,
  });

  serverSession.agentHeartbeats.push({
    id: serverSession.nextIds.heartbeat++,
    agentInstanceId: agentDbId,
    interfaceName: payload.interfaceName ?? null,
    localIp: payload.localIp ?? null,
    gatewayIp: payload.gatewayIp ?? null,
    uptimeSec: payload.uptimeSec !== undefined ? Math.round(payload.uptimeSec) : null,
    receivedAt: now,
  });
  if (serverSession.agentHeartbeats.length > 2000) {
    serverSession.agentHeartbeats = serverSession.agentHeartbeats.slice(-2000);
  }

  return { receivedAt: now };
}

export async function ingestDiscoveryBatch(payload: DiscoveryBatchInput) {
  return processDiscoveryBatch(payload);
}

export async function ingestMetricsBatch(metrics: MetricInput[]) {
  return processMetricsBatch(metrics);
}

export async function listAgentInstances(): Promise<
  Array<AgentInstanceInfo & { isRevoked: boolean }>
> {
  const rows = await db
    .select({
      id: agentInstances.id,
      agentId: agentInstances.agentId,
      name: agentInstances.name,
      hostname: agentInstances.hostname,
      platform: agentInstances.platform,
      isRevoked: agentInstances.isRevoked,
      createdAt: agentInstances.createdAt,
    })
    .from(agentInstances)
    .orderBy(desc(agentInstances.updatedAt))
    .all();

  return rows.map((row) => {
    const runtime = serverSession.agentRuntimeById.get(row.id);
    return {
      id: row.id,
      agentId: row.agentId,
      name: row.name,
      hostname: row.hostname,
      platform: row.platform,
      interfaceName: runtime?.interfaceName ?? null,
      interfaceIndex: runtime?.interfaceIndex ?? null,
      localIp: runtime?.localIp ?? null,
      gatewayIp: runtime?.gatewayIp ?? null,
      subnetCidr: runtime?.subnetCidr ?? null,
      status: (row.isRevoked ? 'offline' : runtime?.status ?? 'offline') as 'online' | 'offline',
      isRevoked: row.isRevoked,
      lastHeartbeatAt: runtime?.lastHeartbeatAt ?? null,
      createdAt: row.createdAt,
    };
  });
}

export async function revokeAgentInstance(agentDbId: number, ipAddress?: string | null) {
  const existing = await db
    .select()
    .from(agentInstances)
    .where(eq(agentInstances.id, agentDbId))
    .get();

  if (!existing) {
    throw new AppError(404, 'AGENT_NOT_FOUND', 'Monitoring agent not found');
  }

  const now = new Date().toISOString();
  const runtime = serverSession.agentRuntimeById.get(agentDbId);
  if (runtime) {
    runtime.status = 'offline';
    runtime.updatedAt = now;
  }

  db.transaction((tx) => {
    tx.update(agentInstances)
      .set({ isRevoked: true, status: 'offline', updatedAt: now })
      .where(eq(agentInstances.id, agentDbId))
      .run();

    tx.insert(auditLogs)
      .values({
        userId: null,
        action: 'agent.revoke',
        resourceType: 'agent',
        resourceId: String(agentDbId),
        outcome: 'success',
        detailsJson: JSON.stringify({ agentId: existing.agentId, name: existing.name }),
        ipAddress: ipAddress ?? null,
      })
      .run();
  });

  return { id: existing.id, agentId: existing.agentId, isRevoked: true };
}
