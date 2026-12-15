import { desc, eq } from 'drizzle-orm';
import { SOCKET_EVENTS, type AgentInstanceInfo } from '@netwatch/shared';
import { env } from '../config/env.js';
import { db } from '../db/index.js';
import {
  agentHeartbeats,
  agentInstances,
  auditLogs,
} from '../db/schema/index.js';
import { AppError } from '../middlewares/errorHandler.js';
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
        interfaceName: payload.interfaceName ?? existing.interfaceName,
        interfaceIndex: payload.interfaceIndex ?? existing.interfaceIndex,
        localIp: payload.localIp ?? existing.localIp,
        gatewayIp: payload.gatewayIp ?? existing.gatewayIp,
        subnetCidr: payload.subnetCidr ?? existing.subnetCidr,
        status: 'online',
        isRevoked: false,
        lastHeartbeatAt: now,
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
        interfaceName: payload.interfaceName ?? null,
        interfaceIndex: payload.interfaceIndex ?? null,
        localIp: payload.localIp ?? null,
        gatewayIp: payload.gatewayIp ?? null,
        subnetCidr: payload.subnetCidr ?? null,
        status: 'online',
        isRevoked: false,
        lastHeartbeatAt: now,
      })
      .returning()
      .get();
  }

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
    localIp: agentRecord.localIp,
    lastHeartbeatAt: now,
  });

  return {
    agent: {
      id: agentRecord.id,
      agentId: agentRecord.agentId,
      name: agentRecord.name,
      status: agentRecord.status,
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

  db.transaction((tx) => {
    tx.update(agentInstances)
      .set({
        interfaceName: payload.interfaceName ?? undefined,
        interfaceIndex: payload.interfaceIndex ?? undefined,
        localIp: payload.localIp ?? undefined,
        gatewayIp: payload.gatewayIp ?? undefined,
        subnetCidr: payload.subnetCidr ?? undefined,
        status: 'online',
        lastHeartbeatAt: now,
        updatedAt: now,
      })
      .where(eq(agentInstances.id, agentDbId))
      .run();

    tx.insert(agentHeartbeats)
      .values({
        agentInstanceId: agentDbId,
        interfaceName: payload.interfaceName ?? null,
        localIp: payload.localIp ?? null,
        gatewayIp: payload.gatewayIp ?? null,
        uptimeSec: payload.uptimeSec !== undefined ? Math.round(payload.uptimeSec) : null,
        receivedAt: now,
      })
      .run();
  });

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
      interfaceName: agentInstances.interfaceName,
      interfaceIndex: agentInstances.interfaceIndex,
      localIp: agentInstances.localIp,
      gatewayIp: agentInstances.gatewayIp,
      subnetCidr: agentInstances.subnetCidr,
      status: agentInstances.status,
      isRevoked: agentInstances.isRevoked,
      lastHeartbeatAt: agentInstances.lastHeartbeatAt,
      createdAt: agentInstances.createdAt,
    })
    .from(agentInstances)
    .orderBy(desc(agentInstances.updatedAt))
    .all();

  return rows;
}

export async function revokeAgentInstance(agentDbId: number, userId: number, ipAddress?: string) {
  const existing = await db
    .select()
    .from(agentInstances)
    .where(eq(agentInstances.id, agentDbId))
    .get();

  if (!existing) {
    throw new AppError(404, 'AGENT_NOT_FOUND', 'Monitoring agent not found');
  }

  const now = new Date().toISOString();
  db.transaction((tx) => {
    tx.update(agentInstances)
      .set({ isRevoked: true, status: 'offline', updatedAt: now })
      .where(eq(agentInstances.id, agentDbId))
      .run();

    tx.insert(auditLogs)
      .values({
        userId,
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
