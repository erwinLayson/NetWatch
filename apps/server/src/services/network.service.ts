import { desc, eq, gte, inArray } from 'drizzle-orm';
import type { NetworkOverview, RouterCapabilities, RouterStatus } from '@netwatch/shared';
import { db } from '../db/index.js';
import {
  agentInstances,
  devices,
  networkConfigurations,
  networkMetrics,
  routers,
} from '../db/schema/index.js';
import { listNetworkEvents } from './event.service.js';

export async function getNetworkOverview(): Promise<NetworkOverview> {
  const [allDevices, activeAgents, routerRow, recentEvents, latestExternal, latestBandwidth] =
    await Promise.all([
      db.select().from(devices).all(),
      db.select().from(agentInstances).where(eq(agentInstances.status, 'online')).all(),
      db.select().from(routers).get(),
      listNetworkEvents({ limit: 10 }),
      db
        .select()
        .from(networkMetrics)
        .where(eq(networkMetrics.targetType, 'external_dns'))
        .orderBy(desc(networkMetrics.measuredAt))
        .limit(5)
        .all(),
      db
        .select()
        .from(networkMetrics)
        .where(inArray(networkMetrics.targetType, ['router_wan', 'host_interface']))
        .orderBy(desc(networkMetrics.measuredAt))
        .limit(1)
        .get(),
    ]);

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
  const metrics24h = await db
    .select({ isReachable: networkMetrics.isReachable })
    .from(networkMetrics)
    .where(gte(networkMetrics.measuredAt, since24h))
    .all();

  const uptimePercent24h =
    metrics24h.length > 0
      ? Number(
          (
            (metrics24h.filter((m) => m.isReachable).length / metrics24h.length) *
            100
          ).toFixed(2)
        )
      : null;

  let routerStatus: RouterStatus | null = null;
  if (routerRow) {
    routerStatus = {
      id: routerRow.id,
      name: routerRow.name,
      brand: routerRow.brand,
      model: routerRow.model,
      ipAddress: routerRow.ipAddress,
      macAddress: routerRow.macAddress,
      adapterType: routerRow.adapterType,
      isReachable: routerRow.isReachable,
      httpAdminReachable: routerRow.httpAdminReachable,
      httpsAdminReachable: routerRow.httpsAdminReachable,
      latencyMs: routerRow.lastLatencyMs,
      lastCheckedAt: routerRow.lastCheckedAt,
      capabilities: JSON.parse(routerRow.capabilitiesJson) as RouterCapabilities,
    };
  }

  return {
    internetConnected,
    routerStatus,
    agentConnected: activeAgents.length > 0,
    activeAgentCount: activeAgents.length,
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
        ssid: input.ssid ?? null,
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
      ssid: input.ssid ?? null,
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
  return db
    .select()
    .from(networkMetrics)
    .where(gte(networkMetrics.measuredAt, since))
    .orderBy(desc(networkMetrics.measuredAt))
    .limit(1000)
    .all();
}
