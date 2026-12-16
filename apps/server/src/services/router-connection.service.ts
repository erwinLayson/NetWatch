import { eq } from 'drizzle-orm';
import {
  SOCKET_EVENTS,
  normalizeMacAddress,
  type RouterConnectionRequest,
  type RouterConnectionResult,
  type RouterStatus,
} from '@netwatch/shared';
import { createRouterAdapter } from '../adapters/adapterFactory.js';
import { MercusysMW301RAdapter } from '../adapters/mercusys-mw301r/mercusysMW301R.adapter.js';
import { Mw301rAuthError } from '../adapters/mercusys-mw301r/mw301r.auth.js';
import type { Mw301rCredentials, Mw301rTransport } from '../adapters/mercusys-mw301r/mw301r.types.js';
import type { RouterAdapter } from '../adapters/routerAdapter.interface.js';
import { db } from '../db/index.js';
import { auditLogs, routers } from '../db/schema/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import { clearServerSessionStore, serverSession } from '../session/sessionStore.js';
import { getSocketServer } from '../sockets/index.js';
import { processDiscoveryBatch } from './discovery.service.js';
import {
  decryptStoredCredentials,
  encryptRouterCredentials,
  resolveEffectiveCredentials,
  setEphemeralCredentials,
} from './router-credentials.service.js';
import { discoverRouterGateway, type DiscoveryProbeHooks } from './router-discovery.service.js';

export interface RouterConnectionHooks extends DiscoveryProbeHooks {
  createAdapter?: (
    routerRow: {
      id: number;
      name: string;
      brand: string | null;
      model: string | null;
      firmwareVersion?: string | null;
      ipAddress: string;
      macAddress: string | null;
      adapterType: string;
      httpPort: number | null;
      httpsPort: number | null;
    },
    credentials: Mw301rCredentials | null,
    transport?: Mw301rTransport
  ) => RouterAdapter;
}

async function recordConnectAudit(
  outcome: 'success' | 'failure' | 'unsupported',
  resourceId: string,
  details: Record<string, unknown>,
  requestIp?: string | null
) {
  await db.insert(auditLogs).values({
    userId: null,
    action: 'router.connect',
    resourceType: 'router',
    resourceId,
    outcome,
    detailsJson: JSON.stringify(details),
    ipAddress: requestIp ?? null,
  });
}

export async function connectToRouter(
  request: RouterConnectionRequest,
  requestIp?: string | null,
  hooks?: RouterConnectionHooks
): Promise<RouterConnectionResult> {
  const httpPort = request.httpPort ?? 80;
  const httpsPort = request.httpsPort ?? 443;

  const candidate = await discoverRouterGateway(
    {
      ipAddress: request.ipAddress,
      ssid: request.ssid ?? null,
      subnetCidr: request.subnetCidr ?? null,
      httpPort,
      httpsPort,
    },
    hooks
  );

  if (!candidate.isReachable) {
    await recordConnectAudit(
      'failure',
      request.ipAddress,
      { ipAddress: request.ipAddress, reason: 'ROUTER_UNREACHABLE' },
      requestIp
    );
    throw new AppError(
      502,
      'ROUTER_UNREACHABLE',
      candidate.limitationReason ||
        `Router at ${request.ipAddress} is unreachable on HTTP/HTTPS ports.`
    );
  }

  const targetAdapterType = request.adapterType || candidate.recommendedAdapter;
  const existingRow = await db.select().from(routers).get();
  const isSwitchingNetwork = Boolean(
    (serverSession.activeRouter && serverSession.activeRouter.ipAddress !== request.ipAddress) ||
      (serverSession.activeSsid && request.ssid && serverSession.activeSsid !== request.ssid)
  );

  if (isSwitchingNetwork) {
    clearServerSessionStore({ preserveAgents: true });
  }

  const normalizedMac = normalizeMacAddress(
    request.macAddress ?? candidate.macAddress ?? (isSwitchingNetwork ? null : existingRow?.macAddress ?? null)
  );

  let effectiveCreds: Mw301rCredentials | null = null;
  let authenticated = false;
  let discoveredDevicesCount = 0;

  if (targetAdapterType === 'mercusys-mw301r') {
    if (request.password && request.password.length > 0) {
      effectiveCreds = {
        username: request.username ?? '',
        password: request.password,
      };
    } else if (
      request.useSavedCredentials !== false &&
      existingRow &&
      existingRow.ipAddress === request.ipAddress
    ) {
      effectiveCreds = resolveEffectiveCredentials(existingRow.id, existingRow.encryptedCredentials);
    }

    if (!effectiveCreds?.password) {
      throw new AppError(
        400,
        'ROUTER_CREDENTIALS_REQUIRED',
        'Router administrator password is required to authenticate with MERCUSYS MW301R.'
      );
    }

    const rowForAdapter = {
      id: existingRow?.id ?? 1,
      name: candidate.detectedModel
        ? `${candidate.detectedBrand ?? 'MERCUSYS'} ${candidate.detectedModel}`
        : 'MERCUSYS MW301R',
      brand: candidate.detectedBrand ?? 'MERCUSYS',
      model: candidate.detectedModel ?? 'MW301R',
      firmwareVersion: candidate.detectedFirmware,
      ipAddress: request.ipAddress,
      macAddress: normalizedMac,
      adapterType: targetAdapterType,
      httpPort,
      httpsPort,
    };

    const adapter = hooks?.createAdapter
      ? hooks.createAdapter(rowForAdapter, effectiveCreds, hooks?.transport)
      : new MercusysMW301RAdapter({
          ...rowForAdapter,
          credentials: effectiveCreds,
          transport: hooks?.transport,
        });

    try {
      const devices = await adapter.getConnectedDevices();
      authenticated = true;

      if (devices.length > 0) {
        const ingested = await processDiscoveryBatch({
          agentId: 'router-adapter',
          replaceAll: true,
          devices: devices.map((d) => ({
            macAddress: d.macAddress ?? undefined,
            tempIdentifier: d.tempIdentifier ?? undefined,
            ipAddress: d.currentIp ?? undefined,
            hostname: d.hostname ?? undefined,
            manufacturer: d.manufacturer ?? undefined,
            deviceType: d.deviceType,
            status: d.status,
            discoveryMethod: 'router_dhcp' as const,
            seenAt: d.lastSeenAt,
          })),
        });
        discoveredDevicesCount = ingested.createdCount + ingested.updatedCount;
      }
    } catch (err) {
      if (err instanceof Mw301rAuthError) {
        const httpStatus =
          err.code === 'INVALID_PASSWORD'
            ? 401
            : err.code === 'CLIENT_LOCKED'
              ? 423
              : err.code === 'CLIENT_FULL'
                ? 409
                : 502;
        const appCode =
          err.code === 'INVALID_PASSWORD'
            ? 'INVALID_ROUTER_CREDENTIALS'
            : err.code === 'CLIENT_LOCKED'
              ? 'ROUTER_LOCKED'
              : err.code === 'CLIENT_FULL'
                ? 'ROUTER_SESSION_FULL'
                : 'ROUTER_AUTH_FAILED';

        await recordConnectAudit(
          'failure',
          request.ipAddress,
          { ipAddress: request.ipAddress, adapterType: targetAdapterType, errorCode: appCode },
          requestIp
        );
        throw new AppError(httpStatus, appCode, err.message);
      }

      await recordConnectAudit(
        'failure',
        request.ipAddress,
        { ipAddress: request.ipAddress, adapterType: targetAdapterType, errorCode: 'ROUTER_CONNECT_FAILED' },
        requestIp
      );
      throw new AppError(
        502,
        'ROUTER_CONNECT_FAILED',
        err instanceof Error ? err.message : 'Unable to authenticate with router.'
      );
    }
  }

  const shouldPersistCredentials = Boolean(request.saveCredentials && effectiveCreds?.password);
  const usingExistingSaved =
    !request.password &&
    request.useSavedCredentials !== false &&
    Boolean(
      existingRow &&
        existingRow.ipAddress === request.ipAddress &&
        decryptStoredCredentials(existingRow.encryptedCredentials)
    );

  const encryptedCredentials = shouldPersistCredentials
    ? encryptRouterCredentials(effectiveCreds!)
    : usingExistingSaved && request.saveCredentials !== false
      ? existingRow!.encryptedCredentials
      : null;

  const routerCapabilities = authenticated
    ? candidate.capabilities
    : await (hooks?.createAdapter
        ? hooks.createAdapter(
            {
              id: existingRow?.id ?? 1,
              name: 'Router',
              brand: candidate.detectedBrand,
              model: candidate.detectedModel,
              ipAddress: request.ipAddress,
              macAddress: normalizedMac,
              adapterType: targetAdapterType,
              httpPort,
              httpsPort,
            },
            null,
            hooks?.transport
          )
        : createRouterAdapter({
            id: existingRow?.id ?? 1,
            name: 'Router',
            brand: candidate.detectedBrand,
            model: candidate.detectedModel,
            firmwareVersion: candidate.detectedFirmware,
            ipAddress: request.ipAddress,
            macAddress: normalizedMac,
            adapterType: targetAdapterType,
            httpPort,
            httpsPort,
          })
      ).getCapabilities();

  const now = new Date().toISOString();
  const displayName = candidate.detectedModel
    ? `${candidate.detectedBrand ?? 'Router'} ${candidate.detectedModel}`.trim()
    : candidate.detectedBrand || 'Primary Gateway Router';

  // Persist only intentionally saved router management config/credentials in SQLite;
  // never persist temporary scan reachability, latency, or scanned SSIDs.
  let routerId = existingRow?.id ?? 1;
  if (encryptedCredentials) {
    const savedRow = db.transaction((tx) => {
      if (existingRow) {
        return tx
          .update(routers)
          .set({
            name: displayName,
            brand: candidate.detectedBrand ?? null,
            model: candidate.detectedModel,
            firmwareVersion: candidate.detectedFirmware,
            ipAddress: request.ipAddress,
            macAddress: normalizedMac,
            adapterType: targetAdapterType,
            httpPort,
            httpsPort,
            encryptedCredentials,
            capabilitiesJson: JSON.stringify(routerCapabilities),
            isReachable: false,
            httpAdminReachable: false,
            httpsAdminReachable: false,
            lastLatencyMs: null,
            lastCheckedAt: null,
            updatedAt: now,
          })
          .where(eq(routers.id, existingRow.id))
          .returning()
          .get();
      }
      return tx
        .insert(routers)
        .values({
          name: displayName,
          brand: candidate.detectedBrand,
          model: candidate.detectedModel,
          firmwareVersion: candidate.detectedFirmware,
          ipAddress: request.ipAddress,
          macAddress: normalizedMac,
          adapterType: targetAdapterType,
          httpPort,
          httpsPort,
          encryptedCredentials,
          capabilitiesJson: JSON.stringify(routerCapabilities),
          isReachable: false,
          httpAdminReachable: false,
          httpsAdminReachable: false,
          lastLatencyMs: null,
          lastCheckedAt: null,
        })
        .returning()
        .get();
    });
    routerId = savedRow.id;
  }

  serverSession.activeSsid = request.ssid ?? null;
  serverSession.activeRouter = {
    id: routerId,
    name: displayName,
    brand: candidate.detectedBrand ?? null,
    model: candidate.detectedModel,
    firmwareVersion: candidate.detectedFirmware,
    detectedBanner: candidate.detectedBanner,
    ipAddress: request.ipAddress,
    macAddress: normalizedMac,
    adapterType: targetAdapterType,
    httpPort,
    httpsPort,
    isReachable: true,
    httpAdminReachable: candidate.httpAdminReachable,
    httpsAdminReachable: candidate.httpsAdminReachable,
    lastLatencyMs: candidate.latencyMs,
    lastCheckedAt: now,
    capabilities: routerCapabilities,
    limitationReason: authenticated ? null : candidate.limitationReason,
    authenticated,
    updatedAt: now,
  };

  if (authenticated && effectiveCreds && !encryptedCredentials) {
    setEphemeralCredentials(routerId, effectiveCreds);
  } else {
    setEphemeralCredentials(routerId, null);
  }

  const credentialsSaved = Boolean(encryptedCredentials);
  const routerStatus: RouterStatus = {
    id: routerId,
    name: displayName,
    brand: candidate.detectedBrand ?? null,
    model: candidate.detectedModel,
    firmwareVersion: candidate.detectedFirmware,
    detectedBanner: candidate.detectedBanner,
    ipAddress: request.ipAddress,
    macAddress: normalizedMac,
    adapterType: targetAdapterType,
    httpPort,
    httpsPort,
    hasCredentials: Boolean(encryptedCredentials) || (authenticated && Boolean(effectiveCreds)),
    isReachable: true,
    httpAdminReachable: candidate.httpAdminReachable,
    httpsAdminReachable: candidate.httpsAdminReachable,
    latencyMs: candidate.latencyMs,
    lastCheckedAt: now,
    capabilities: routerCapabilities,
    limitationReason: authenticated ? null : candidate.limitationReason,
  };

  await recordConnectAudit(
    'success',
    String(routerId),
    {
      ipAddress: request.ipAddress,
      ssid: request.ssid ?? null,
      adapterType: targetAdapterType,
      authenticated,
      credentialsSaved,
      discoveredDevicesCount,
    },
    requestIp
  );

  getSocketServer()?.emit(SOCKET_EVENTS.ROUTER_STATUS, routerStatus);

  return {
    connected: true,
    authenticated,
    credentialsSaved,
    discoveredDevicesCount,
    routerStatus,
    message: authenticated
      ? `Connected and authenticated with ${displayName} (${discoveredDevicesCount} devices synced).`
      : candidate.limitationReason ||
        `Connected in passive monitoring mode (${request.ipAddress}). Automated router management is unavailable for this router.`,
  };
}

export async function forgetRouterCredentials(requestIp?: string | null): Promise<RouterStatus> {
  const row = await db.select().from(routers).get();
  const active = serverSession.activeRouter;
  if (!row && !active) {
    throw new AppError(404, 'ROUTER_NOT_CONFIGURED', 'No router is configured');
  }

  const targetId = active?.id ?? row!.id;
  setEphemeralCredentials(targetId, null);

  const adapterSource = active ?? row!;
  const adapter = createRouterAdapter(adapterSource, null);
  const caps = await adapter.getCapabilities();
  const now = new Date().toISOString();

  if (row) {
    db.update(routers)
      .set({
        encryptedCredentials: null,
        capabilitiesJson: JSON.stringify(caps),
        updatedAt: now,
      })
      .where(eq(routers.id, row.id))
      .run();
  }

  if (serverSession.activeRouter) {
    serverSession.activeRouter.authenticated = false;
    serverSession.activeRouter.capabilities = caps;
    serverSession.activeRouter.updatedAt = now;
  }

  await db.insert(auditLogs).values({
    userId: null,
    action: 'router.forget_credentials',
    resourceType: 'router',
    resourceId: String(targetId),
    outcome: 'success',
    detailsJson: JSON.stringify({ ipAddress: adapterSource.ipAddress }),
    ipAddress: requestIp ?? null,
  });

  return {
    id: targetId,
    name: adapterSource.name,
    brand: adapterSource.brand,
    model: adapterSource.model,
    firmwareVersion: adapterSource.firmwareVersion,
    ipAddress: adapterSource.ipAddress,
    macAddress: adapterSource.macAddress,
    adapterType: adapterSource.adapterType,
    httpPort: adapterSource.httpPort,
    httpsPort: adapterSource.httpsPort,
    hasCredentials: false,
    isReachable: active?.isReachable ?? false,
    httpAdminReachable: active?.httpAdminReachable ?? false,
    httpsAdminReachable: active?.httpsAdminReachable ?? false,
    latencyMs: active?.lastLatencyMs ?? null,
    lastCheckedAt: active?.lastCheckedAt ?? null,
    capabilities: caps,
  };
}
