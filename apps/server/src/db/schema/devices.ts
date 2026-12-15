import { integer, sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { users } from './users.js';

export const devices = sqliteTable(
  'devices',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    macAddress: text('mac_address'),
    tempIdentifier: text('temp_identifier'),
    currentIp: text('current_ip'),
    hostname: text('hostname'),
    customName: text('custom_name'),
    manufacturer: text('manufacturer'),
    deviceType: text('device_type').notNull().default('unknown'),
    status: text('status', { enum: ['online', 'unreachable', 'offline', 'unknown'] })
      .notNull()
      .default('unknown'),
    isTrusted: integer('is_trusted', { mode: 'boolean' }).notNull().default(false),
    isBlocked: integer('is_blocked', { mode: 'boolean' }).notNull().default(false),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    discoveryMethod: text('discovery_method').notNull().default('arp'),
    notes: text('notes'),
    firstSeenAt: text('first_seen_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    lastSeenAt: text('last_seen_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [
    uniqueIndex('uq_devices_mac').on(table.macAddress),
    uniqueIndex('uq_devices_temp_id').on(table.tempIdentifier),
    index('idx_devices_status').on(table.status),
    index('idx_devices_current_ip').on(table.currentIp),
    index('idx_devices_last_seen').on(table.lastSeenAt),
  ]
);

export const deviceConnections = sqliteTable(
  'device_connections',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    deviceId: integer('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    ipAddress: text('ip_address'),
    status: text('status', { enum: ['online', 'unreachable', 'offline', 'unknown'] }).notNull(),
    discoveryMethod: text('discovery_method').notNull(),
    connectedAt: text('connected_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    disconnectedAt: text('disconnected_at'),
  },
  (table) => [
    index('idx_device_connections_device_id').on(table.deviceId),
    index('idx_device_connections_connected_at').on(table.connectedAt),
  ]
);

export const deviceRules = sqliteTable(
  'device_rules',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    deviceId: integer('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    ruleType: text('rule_type', { enum: ['allow', 'block'] }).notNull(),
    status: text('status', { enum: ['active', 'pending', 'failed', 'unsupported', 'revoked'] })
      .notNull()
      .default('pending'),
    reason: text('reason'),
    routerVerified: integer('router_verified', { mode: 'boolean' }).notNull().default(false),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [
    index('idx_device_rules_device_id').on(table.deviceId),
    index('idx_device_rules_type_status').on(table.ruleType, table.status),
  ]
);
