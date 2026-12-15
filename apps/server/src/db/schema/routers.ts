import { integer, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const routers = sqliteTable(
  'routers',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    brand: text('brand'),
    model: text('model'),
    firmwareVersion: text('firmware_version'),
    ipAddress: text('ip_address').notNull(),
    macAddress: text('mac_address'),
    adapterType: text('adapter_type').notNull().default('generic'),
    httpPort: integer('http_port').default(80),
    httpsPort: integer('https_port'),
    encryptedCredentials: text('encrypted_credentials'),
    capabilitiesJson: text('capabilities_json').notNull(),
    isReachable: integer('is_reachable', { mode: 'boolean' }).notNull().default(false),
    httpAdminReachable: integer('http_admin_reachable', { mode: 'boolean' })
      .notNull()
      .default(false),
    httpsAdminReachable: integer('https_admin_reachable', { mode: 'boolean' })
      .notNull()
      .default(false),
    lastLatencyMs: integer('last_latency_ms'),
    lastCheckedAt: text('last_checked_at'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [index('idx_routers_ip').on(table.ipAddress)]
);

export const networkConfigurations = sqliteTable(
  'network_configurations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().default('Primary LAN'),
    ssid: text('ssid'),
    gatewayIp: text('gateway_ip').notNull(),
    subnetCidr: text('subnet_cidr').notNull(),
    dnsServersJson: text('dns_servers_json').notNull().default('["8.8.8.8","1.1.1.1"]'),
    routerId: integer('router_id').references(() => routers.id, { onDelete: 'set null' }),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [index('idx_network_configs_active').on(table.isActive)]
);
