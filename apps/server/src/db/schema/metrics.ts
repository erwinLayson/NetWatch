import { integer, real, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { devices } from './devices.js';

export const networkMetrics = sqliteTable(
  'network_metrics',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    target: text('target').notNull(),
    targetType: text('target_type', {
      enum: ['gateway', 'external_dns', 'external_http', 'host_interface', 'router_wan'],
    }).notNull(),
    latencyMs: real('latency_ms'),
    packetLossPercent: real('packet_loss_percent').notNull().default(0),
    isReachable: integer('is_reachable', { mode: 'boolean' }).notNull(),
    rxBytes: integer('rx_bytes'),
    txBytes: integer('tx_bytes'),
    rxRateBps: real('rx_rate_bps'),
    txRateBps: real('tx_rate_bps'),
    measurementSource: text('measurement_source').notNull(),
    measuredAt: text('measured_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [
    index('idx_network_metrics_measured_at').on(table.measuredAt),
    index('idx_network_metrics_target_type').on(table.targetType, table.measuredAt),
  ]
);

export const deviceMetrics = sqliteTable(
  'device_metrics',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    deviceId: integer('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    latencyMs: real('latency_ms'),
    isReachable: integer('is_reachable', { mode: 'boolean' }).notNull(),
    rxBytes: integer('rx_bytes'),
    txBytes: integer('tx_bytes'),
    rxRateBps: real('rx_rate_bps'),
    txRateBps: real('tx_rate_bps'),
    measurementSource: text('measurement_source').notNull(),
    measuredAt: text('measured_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (table) => [
    index('idx_device_metrics_device_measured').on(table.deviceId, table.measuredAt),
  ]
);
