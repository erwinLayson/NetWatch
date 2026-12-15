import { integer, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const agentInstances = sqliteTable(
  'agent_instances',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    agentId: text('agent_id').notNull().unique(),
    name: text('name').notNull(),
    hostname: text('hostname').notNull(),
    platform: text('platform').notNull(),
    version: text('version').notNull(),
    tokenHash: text('token_hash').notNull(),
    interfaceName: text('interface_name'),
    interfaceIndex: integer('interface_index'),
    localIp: text('local_ip'),
    gatewayIp: text('gateway_ip'),
    subnetCidr: text('subnet_cidr'),
    status: text('status', { enum: ['online', 'offline'] })
      .notNull()
      .default('offline'),
    isRevoked: integer('is_revoked', { mode: 'boolean' }).notNull().default(false),
    lastHeartbeatAt: text('last_heartbeat_at'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [index('idx_agent_instances_status').on(table.status)]
);

export const agentHeartbeats = sqliteTable(
  'agent_heartbeats',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    agentInstanceId: integer('agent_instance_id')
      .notNull()
      .references(() => agentInstances.id, { onDelete: 'cascade' }),
    interfaceName: text('interface_name'),
    localIp: text('local_ip'),
    gatewayIp: text('gateway_ip'),
    uptimeSec: integer('uptime_sec'),
    receivedAt: text('received_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [
    index('idx_agent_heartbeats_agent_received').on(table.agentInstanceId, table.receivedAt),
  ]
);
