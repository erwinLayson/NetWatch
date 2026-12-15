import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MONITORING_INTERVALS } from '@netwatch/shared';
import { env } from '../config/env.js';
import { getDatabase, closeDatabase } from './index.js';
import {
  applicationSettings,
  networkConfigurations,
  routers,
  users,
} from './schema/index.js';
import { logger } from '../utils/logger.js';

export async function seedDatabase() {
  const { db } = getDatabase();

  // 1. Seed default administrator user if not present
  const existingAdmin = await db
    .select()
    .from(users)
    .where(eq(users.email, env.ADMIN_EMAIL))
    .get();

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
    await db.insert(users).values({
      email: env.ADMIN_EMAIL,
      passwordHash,
      name: env.ADMIN_NAME,
      role: 'admin',
      isActive: true,
    });
    logger.info('Seeded default administrator user', { email: env.ADMIN_EMAIL });
  }

  // 2. Seed initial router record (non-assumed capabilities)
  let router = await db.select().from(routers).get();
  if (!router) {
    const defaultCapabilities = {
      deviceDiscovery: false,
      dhcpClients: false,
      snmp: false,
      bandwidthMonitoring: false,
      perDeviceBandwidth: false,
      deviceBlocking: false,
      deviceUnblocking: false,
    };

    const inserted = await db
      .insert(routers)
      .values({
        name: 'Primary Gateway Router',
        brand: 'Mercury / Mercusys (unverified)',
        model: null,
        ipAddress: '192.168.0.1',
        macAddress: '00:EB:D8:BA:3F:96',
        adapterType: 'generic',
        httpPort: 80,
        httpsPort: null,
        capabilitiesJson: JSON.stringify(defaultCapabilities),
        isReachable: false,
        httpAdminReachable: false,
        httpsAdminReachable: false,
      })
      .returning()
      .get();
    router = inserted;
    logger.info('Seeded initial router configuration', { ipAddress: '192.168.0.1' });
  }

  // 3. Seed default network configuration
  const existingNetwork = await db.select().from(networkConfigurations).get();
  if (!existingNetwork) {
    await db.insert(networkConfigurations).values({
      name: 'Primary WiFi LAN',
      ssid: 'Adjong PrivateWifi 2',
      gatewayIp: '192.168.0.1',
      subnetCidr: '192.168.0.0/24',
      dnsServersJson: JSON.stringify(['8.8.8.8', '1.1.1.1']),
      routerId: router.id,
      isActive: true,
    });
    logger.info('Seeded initial network configuration');
  }

  // 4. Seed monitoring settings
  const existingMonitoring = await db
    .select()
    .from(applicationSettings)
    .where(eq(applicationSettings.key, 'monitoring'))
    .get();

  if (!existingMonitoring) {
    await db.insert(applicationSettings).values({
      key: 'monitoring',
      valueJson: JSON.stringify({
        ...DEFAULT_MONITORING_INTERVALS,
        externalTargets: ['1.1.1.1', '8.8.8.8'],
        retentionDays: 30,
      }),
      description: 'Monitoring intervals, external targets, and data retention policy',
    });
    logger.info('Seeded default monitoring settings');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seedDatabase()
    .then(() => {
      logger.info('Database seed complete');
    })
    .catch((err) => {
      logger.error('Database seed failed', { error: String(err) });
      process.exitCode = 1;
    })
    .finally(() => {
      closeDatabase();
    });
}
