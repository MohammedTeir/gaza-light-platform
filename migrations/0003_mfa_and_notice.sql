ALTER TABLE `admin_users` ADD `totp_secret_enc` text;--> statement-breakpoint
ALTER TABLE `admin_users` ADD `totp_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `admin_users` ADD `recovery_codes` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `admin_users` ADD `session_version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `organization_status` ADD `donations_notice_started_at` text;--> statement-breakpoint
ALTER TABLE `waitlist_subscribers` ADD `notified_at` text;