import { eq } from 'drizzle-orm';
import type { NetworkOverview, RouterCapabilities, RouterStatus } from '@netwatch/shared';
import { db } from '../db/index.js';
import { agentInstances, networkConfigurations, routers } from '../db/schema/index.js';
import { serverSession } from '../session/sessionStore.js';
import { listNetworkEvents } from './event.service.js';

export async function getNetworkOverview(): Promise<NetworkOverview> {
  const [registeredAgents, savedRouterRow, recentEvents] = await Promise.all([
    db.select().from(agentInstances).all(),
    db.select().from(routers).get(),
    listNetworkEvents({ limit: 10 }),
  ]);

  const allDevices = serverSession.devices;
  const activeAgentsCount = registeredAgents.filter(
    (agent) => !agent.isRevoked && serverSession.agentRuntimeById.get(agent.id)?.status === 'online'
  ).length;

  const latestExternal = serverSession.networkMetrics
    .filter((m) => m.targetType === 'external_dns')
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))
    .slice(0, 5);

  const latestBandwidth =
    serverSession.networkMetrics
      .filter((m) => m.targetType === 'router_wan' || m.targetType === 'host_interface')
      .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0] ?? null;

  const onlineDevices = allDevices.filter((d) => d.status === 'online').length;
  const offlineDevices = allDevices.filter((d) => d.status === 'offline').length;
  const unknownDevices = allDevices.filter((d) => !d.isTrusted).length;

  const internetConnected =
    latestExternal.length > 0 ? latestExternal.some((m) => m.isReachable) : false;

  const reachableExternal = latestExternal.filter((m) => m.isReachable && m.latencyMs !== null);
  const averageLatencyMs =
    reachableExternal.length > 0
      ? Number(
          (
            reachableExternal.reduce((acc, m) => acc + (m.latencyMs ?? 0), 0) /
            reachableExternal.length
          ).toFixed(2)
        )
      : null;

  const packetLossPercent =
    latestExternal.length > 0
      ? Number(
          (
            latestExternal.reduce((acc, m) => acc + m.packetLossPercent, 0) /
            latestExternal.length
          ).toFixed(2)
        )
      : null;

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const metrics24h = serverSession.networkMetrics.filter((m) => m.measuredAt >= since24h);

  const uptimePercent24h =
    metrics24h.length > 0
      ? Number(
          ((metrics24h.filter((m) => m.isReachable).length / metrics24h.length) * 100).toFixed(2)
        )
      : null;

  let routerStatus: RouterStatus | null = null;
  if (serverSession.activeRouter) {
    const active = serverSession.activeRouter;
    routerStatus = {
      id: active.id,
      name: active.name,
      brand: active.brand,
      model: active.model,
      firmwareVersion: active.firmwareVersion,
      detectedBanner: active.detectedBanner,
      ipAddress: active.ipAddress,
      macAddress: active.macAddress,
      adapterType: active.adapterType,
      httpPort: active.httpPort,
      httpsPort: active.httpsPort,
      hasCredentials: Boolean(savedRouterRow?.encryptedCredentials),
      isReachable: active.isReachable,
      httpAdminReachable: active.httpAdminReachable,
      httpsAdminReachable: active.httpsAdminReachable,
      latencyMs: active.lastLatencyMs,
      lastCheckedAt: active.lastCheckedAt,
      capabilities: active.capabilities,
      limitationReason: active.limitationReason,
    };
  } else if (savedRouterRow) {
    routerStatus = {
      id: savedRouterRow.id,
      name: savedRouterRow.name,
      brand: savedRouterRow.brand,
      model: savedRouterRow.model,
      ipAddress: savedRouterRow.ipAddress,
      macAddress: savedRouterRow.macAddress,
      adapterType: savedRouterRow.adapterType,
      hasCredentials: Boolean(savedRouterRow.encryptedCredentials),
      isReachable: false,
      httpAdminReachable: false,
      httpsAdminReachable: false,
      latencyMs: null,
      lastCheckedAt: null,
      capabilities: JSON.parse(savedRouterRow.capabilitiesJson) as RouterCapabilities,
    };
  }

  return {
    internetConnected,
    routerStatus,
    agentConnected: activeAgentsCount > 0,
    activeAgentCount: activeAgentsCount,
    totalDevices: allDevices.length,
    onlineDevices,
    offlineDevices,
    unknownDevices,
    downloadRateBps: latestBandwidth?.rxRateBps ?? null,
    uploadRateBps: latestBandwidth?.txRateBps ?? null,
    bandwidthSource: latestBandwidth?.rxRateBps != null ? latestBandwidth.measurementSource : null,
    averageLatencyMs,
    packetLossPercent,
    uptimePercent24h,
    recentEvents,
  };
}

export async function getNetworkConfiguration() {
  return db.select().from(networkConfigurations).where(eq(networkConfigurations.isActive, true)).get();
}

export async function updateNetworkConfiguration(input: {
  name: string;
  ssid?: string | null;
  gatewayIp: string;
  subnetCidr: string;
  dnsServers: string[];
}) {
  const existing = await getNetworkConfiguration();
  const now = new Date().toISOString();

  if (existing) {
    return db
      .update(networkConfigurations)
      .set({
        name: input.name,
        ssid: null,
        gatewayIp: input.gatewayIp,
        subnetCidr: input.subnetCidr,
        dnsServersJson: JSON.stringify(input.dnsServers),
        updatedAt: now,
      })
      .where(eq(networkConfigurations.id, existing.id))
      .returning()
      .get();
  }

  return db
    .insert(networkConfigurations)
    .values({
      name: input.name,
      ssid: null,
      gatewayIp: input.gatewayIp,
      subnetCidr: input.subnetCidr,
      dnsServersJson: JSON.stringify(input.dnsServers),
      isActive: true,
    })
    .returning()
    .get();
}

export async function getNetworkMetrics(rangeHours = 24) {
  const since = new Date(Date.now() - rangeHours * 60 * 60 * 1000).toISOString();
  return serverSession.networkMetrics
    .filter((m) => m.measuredAt >= since)
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))
    .slice(0, 1000);
}
