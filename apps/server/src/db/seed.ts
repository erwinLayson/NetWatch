import { eq } from 'drizzle-orm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MONITORING_INTERVALS } from '@netwatch/shared';
import { getDatabase, closeDatabase } from './index.js';
import {
  applicationSettings,
  networkConfigurations,
  routers,
} from './schema/index.js';
import { logger } from '../utils/logger.js';

export async function seedDatabase() {
  const { db } = getDatabase();

  // 1. Seed initial router record without assuming management capabilities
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
        brand: 'Unidentified Router',
        model: null,
        ipAddress: '192.168.0.1',
        macAddress: null,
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
    logger.info('Seeded initial placeholder router record');
  }

  // 2. Seed default network configuration if empty
  const existingNetwork = await db.select().from(networkConfigurations).get();
  if (!existingNetwork) {
    await db.insert(networkConfigurations).values({
      name: 'Primary WiFi LAN',
      ssid: null,
      gatewayIp: router.ipAddress,
      subnetCidr: '192.168.0.0/24',
      dnsServersJson: JSON.stringify(['8.8.8.8', '1.1.1.1']),
      routerId: router.id,
      isActive: true,
    });
    logger.info('Seeded initial network configuration');
  }

  // 3. Seed monitoring settings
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
