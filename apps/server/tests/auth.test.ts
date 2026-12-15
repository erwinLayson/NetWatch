import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDbDir = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const osMod = await import('node:os');
  const dir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'netwatch-server-test-'));
  process.env.DATABASE_PATH = pathMod.join(dir, 'test.db');
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.AGENT_SHARED_SECRET = 'test-agent-shared-secret';
  process.env.ADMIN_EMAIL = 'admin@netwatch.local';
  process.env.ADMIN_PASSWORD = 'ChangeMe123!';
  return dir;
});

import { env } from '../src/config/env.js';
import { closeDatabase } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { getUserProfile, loginUser } from '../src/services/auth.service.js';
import { recordAgentHeartbeat, registerAgent } from '../src/services/agent.service.js';
import { getRouterCapabilities } from '../src/services/router.service.js';
import { getNetworkOverview } from '../src/services/network.service.js';

describe('NetWatch Server Phase 1 Services & Database', () => {
  beforeAll(async () => {
    runMigrations();
    await seedDatabase();
  });

  afterAll(() => {
    closeDatabase();
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  it('authenticates seeded admin user and retrieves profile', async () => {
    const result = await loginUser('admin@netwatch.local', 'ChangeMe123!', '127.0.0.1');
    expect(result.token).toBeTypeOf('string');
    expect(result.user.email).toBe('admin@netwatch.local');

    const profile = await getUserProfile(result.user.id);
    expect(profile.role).toBe('admin');
  });

  it('rejects invalid credentials', async () => {
    await expect(loginUser('admin@netwatch.local', 'wrong-password')).rejects.toThrow(
      'Invalid email or password'
    );
  });

  it('registers an agent and records authenticated heartbeats', async () => {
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
