import fs from 'node:fs';
import type { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-server-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  process.env.AGENT_SHARED_SECRET = 'test-agent-shared-secret';
  return dir;
});

import { env } from '../src/config/env.js';
import { closeDatabase } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { requireAgentAuth } from '../src/middlewares/auth.js';
import { apiRouter } from '../src/routes/index.js';
import { recordAgentHeartbeat, registerAgent } from '../src/services/agent.service.js';
import { getRouterCapabilities } from '../src/services/router.service.js';
import { getNetworkOverview } from '../src/services/network.service.js';

describe('NetWatch Local-First Server & Agent Authentication', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('removes /auth mount and allows immediate overview service access without user account login', async () => {
    const mountedPaths = apiRouter.stack
      .map((layer) => String(layer.regexp))
      .join(' ');
    expect(mountedPaths).not.toContain('auth');

    const overview = await getNetworkOverview();
    expect(overview.totalDevices).toBe(0);
    expect(overview.routerStatus).not.toBeNull();
  });

  it('registers an agent with shared secret and enforces requireAgentAuth middleware', async () => {
    const registered = await registerAgent(env.AGENT_SHARED_SECRET, {
      agentId: 'win-agent-1',
      name: 'Primary Windows Agent',
      hostname: 'DESKTOP-TEST',
      platform: 'win32',
      version: '0.1.0',
      interfaceName: 'Wi-Fi',
      localIp: '192.168.0.101',
      gatewayIp: '192.168.0.1',
      subnetCidr: '192.168.0.0/24',
    });

    expect(registered.token).toBeTypeOf('string');
    expect(registered.agent.status).toBe('online');

    // Invalid bearer token should pass an AppError(401) to next()
    const invalidNext = vi.fn();
    await requireAgentAuth(
      { headers: { authorization: 'Bearer invalid-agent-token' } } as Request,
      {} as Response,
      invalidNext as NextFunction
    );
    expect(invalidNext).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 401, code: 'AGENT_INVALID_TOKEN' })
    );

    // Valid registered token populates req.agent
    const validReq = { headers: { authorization: `Bearer ${registered.token}` } } as Request;
    const validNext = vi.fn();
    await requireAgentAuth(validReq, {} as Response, validNext as NextFunction);
    expect(validNext).toHaveBeenCalledWith();
    expect(validReq.agent?.agentId).toBe('win-agent-1');

    const hb = await recordAgentHeartbeat(registered.agent.id, {
      agentId: 'win-agent-1',
      interfaceName: 'Wi-Fi',
      localIp: '192.168.0.101',
      uptimeSec: 120,
    });
    expect(hb.receivedAt).toBeTypeOf('string');

    const overview = await getNetworkOverview();
    expect(overview.agentConnected).toBe(true);
    expect(overview.activeAgentCount).toBe(1);
  });

  it('reports router capabilities accurately without assuming unsupported features', async () => {
    const caps = await getRouterCapabilities();
    expect(caps.deviceBlocking).toBe(false);
    expect(caps.snmp).toBe(false);
    expect(caps.dhcpClients).toBe(false);
  });
});
