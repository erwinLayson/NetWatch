CREATE TABLE `agent_heartbeats` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_instance_id` integer NOT NULL,
	`interface_name` text,
	`local_ip` text,
	`gateway_ip` text,
	`uptime_sec` integer,
	`received_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`agent_instance_id`) REFERENCES `agent_instances`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_agent_heartbeats_agent_received` ON `agent_heartbeats` (`agent_instance_id`,`received_at`);--> statement-breakpoint
CREATE TABLE `agent_instances` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`agent_id` text NOT NULL,
	`name` text NOT NULL,
	`hostname` text NOT NULL,
	`platform` text NOT NULL,
	`version` text NOT NULL,
	`token_hash` text NOT NULL,
	`interface_name` text,
	`interface_index` integer,
	`local_ip` text,
	`gateway_ip` text,
	`subnet_cidr` text,
	`status` text DEFAULT 'offline' NOT NULL,
	`is_revoked` integer DEFAULT false NOT NULL,
	`last_heartbeat_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_instances_agent_id_unique` ON `agent_instances` (`agent_id`);--> statement-breakpoint
CREATE INDEX `idx_agent_instances_status` ON `agent_instances` (`status`);--> statement-breakpoint
CREATE TABLE `device_connections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`device_id` integer NOT NULL,
	`ip_address` text,
	`status` text NOT NULL,
	`discovery_method` text NOT NULL,
	`connected_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`disconnected_at` text,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_device_connections_device_id` ON `device_connections` (`device_id`);--> statement-breakpoint
CREATE INDEX `idx_device_connections_connected_at` ON `device_connections` (`connected_at`);--> statement-breakpoint
CREATE TABLE `device_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`device_id` integer NOT NULL,
	`rule_type` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`reason` text,
	`router_verified` integer DEFAULT false NOT NULL,
	`created_by_user_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_device_rules_device_id` ON `device_rules` (`device_id`);--> statement-breakpoint
CREATE INDEX `idx_device_rules_type_status` ON `device_rules` (`rule_type`,`status`);--> statement-breakpoint
CREATE TABLE `devices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`mac_address` text,
	`temp_identifier` text,
	`current_ip` text,
	`hostname` text,
	`custom_name` text,
	`manufacturer` text,
	`device_type` text DEFAULT 'unknown' NOT NULL,
	`status` text DEFAULT 'unknown' NOT NULL,
	`is_trusted` integer DEFAULT false NOT NULL,
	`is_blocked` integer DEFAULT false NOT NULL,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`discovery_method` text DEFAULT 'arp' NOT NULL,
	`notes` text,
	`first_seen_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`last_seen_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_devices_mac` ON `devices` (`mac_address`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_devices_temp_id` ON `devices` (`temp_identifier`);--> statement-breakpoint
CREATE INDEX `idx_devices_status` ON `devices` (`status`);--> statement-breakpoint
CREATE INDEX `idx_devices_current_ip` ON `devices` (`current_ip`);--> statement-breakpoint
CREATE INDEX `idx_devices_last_seen` ON `devices` (`last_seen_at`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`action` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text,
	`outcome` text NOT NULL,
	`details_json` text,
	`ip_address` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_audit_logs_created_at` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_logs_action` ON `audit_logs` (`action`);--> statement-breakpoint
CREATE TABLE `network_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`event_type` text NOT NULL,
	`severity` text DEFAULT 'info' NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`device_id` integer,
	`metadata_json` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_network_events_type` ON `network_events` (`event_type`);--> statement-breakpoint
CREATE INDEX `idx_network_events_created_at` ON `network_events` (`created_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT 'admin' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`last_login_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `idx_users_email` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `network_configurations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text DEFAULT 'Primary LAN' NOT NULL,
	`ssid` text,
	`gateway_ip` text NOT NULL,
	`subnet_cidr` text NOT NULL,
	`dns_servers_json` text DEFAULT '["8.8.8.8","1.1.1.1"]' NOT NULL,
	`router_id` integer,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`router_id`) REFERENCES `routers`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_network_configs_active` ON `network_configurations` (`is_active`);--> statement-breakpoint
CREATE TABLE `routers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`model` text,
	`firmware_version` text,
	`ip_address` text NOT NULL,
	`mac_address` text,
	`adapter_type` text DEFAULT 'generic' NOT NULL,
	`http_port` integer DEFAULT 80,
	`https_port` integer,
	`encrypted_credentials` text,
	`capabilities_json` text NOT NULL,
	`is_reachable` integer DEFAULT false NOT NULL,
	`http_admin_reachable` integer DEFAULT false NOT NULL,
	`https_admin_reachable` integer DEFAULT false NOT NULL,
	`last_latency_ms` integer,
	`last_checked_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_routers_ip` ON `routers` (`ip_address`);--> statement-breakpoint
CREATE TABLE `device_metrics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`device_id` integer NOT NULL,
	`latency_ms` real,
	`is_reachable` integer NOT NULL,
	`rx_bytes` integer,
	`tx_bytes` integer,
	`rx_rate_bps` real,
	`tx_rate_bps` real,
	`measurement_source` text NOT NULL,
	`measured_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_device_metrics_device_measured` ON `device_metrics` (`device_id`,`measured_at`);--> statement-breakpoint
CREATE TABLE `network_metrics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`target` text NOT NULL,
	`target_type` text NOT NULL,
	`latency_ms` real,
	`packet_loss_percent` real DEFAULT 0 NOT NULL,
	`is_reachable` integer NOT NULL,
	`rx_bytes` integer,
	`tx_bytes` integer,
	`rx_rate_bps` real,
	`tx_rate_bps` real,
	`measurement_source` text NOT NULL,
	`measured_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_network_metrics_measured_at` ON `network_metrics` (`measured_at`);--> statement-breakpoint
CREATE INDEX `idx_network_metrics_target_type` ON `network_metrics` (`target_type`,`measured_at`);--> statement-breakpoint
CREATE TABLE `application_settings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`value_json` text NOT NULL,
	`description` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `application_settings_key_unique` ON `application_settings` (`key`);