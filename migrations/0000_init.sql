CREATE TABLE `admin_users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT 'viewer' NOT NULL,
	`password_hash` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`failed_logins` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`last_login_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admin_users_email_uq` ON `admin_users` (`email`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text NOT NULL,
	`actor_id` text,
	`actor_email` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`diff` text DEFAULT '{}' NOT NULL,
	`ip_hash` text,
	`user_agent` text,
	`prev_hash` text NOT NULL,
	`hash` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_entity_idx` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `audit_hash_uq` ON `audit_log` (`hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `audit_prev_hash_uq` ON `audit_log` (`prev_hash`);--> statement-breakpoint
CREATE TABLE `crypto_networks` (
	`id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`receiving_address` text,
	`memo` text,
	`min_confirmations` integer DEFAULT 1 NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `crypto_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`intent_id` text,
	`network_id` text NOT NULL,
	`asset` text NOT NULL,
	`amount` text,
	`tx_hash` text NOT NULL,
	`to_address` text NOT NULL,
	`pillar_id` text,
	`project_id` text,
	`status` text DEFAULT 'submitted' NOT NULL,
	`confirmations` integer,
	`verification_note` text,
	`verified_at` text,
	`verified_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`intent_id`) REFERENCES `donation_intents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pillar_id`) REFERENCES `pillars`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crypto_tx_network_hash_uq` ON `crypto_transactions` (`network_id`,`tx_hash`);--> statement-breakpoint
CREATE INDEX `crypto_tx_status_idx` ON `crypto_transactions` (`status`);--> statement-breakpoint
CREATE TABLE `donation_intents` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text NOT NULL,
	`frequency` text DEFAULT 'one_time' NOT NULL,
	`amount_cents` integer,
	`currency` text DEFAULT 'USD' NOT NULL,
	`pillar_id` text,
	`project_id` text,
	`status` text DEFAULT 'created' NOT NULL,
	`stripe_session_id` text,
	`ip_hash` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`pillar_id`) REFERENCES `pillars`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `donation_intents_stripe_uq` ON `donation_intents` (`stripe_session_id`);--> statement-breakpoint
CREATE TABLE `field_updates` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`kind` text DEFAULT 'dispatch' NOT NULL,
	`project_id` text,
	`pillar_id` text,
	`title_en` text NOT NULL,
	`title_ar` text NOT NULL,
	`body_en` text NOT NULL,
	`body_ar` text NOT NULL,
	`region` text DEFAULT 'undisclosed' NOT NULL,
	`event_date` text NOT NULL,
	`beneficiaries_count` integer,
	`items_summary_en` text,
	`items_summary_ar` text,
	`pii_flags` text DEFAULT '[]' NOT NULL,
	`pii_reviewed` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`created_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pillar_id`) REFERENCES `pillars`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `field_updates_slug_uq` ON `field_updates` (`slug`);--> statement-breakpoint
CREATE INDEX `field_updates_pub_idx` ON `field_updates` (`status`,`published_at`);--> statement-breakpoint
CREATE TABLE `financial_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`title_en` text NOT NULL,
	`title_ar` text NOT NULL,
	`summary_en` text DEFAULT '' NOT NULL,
	`summary_ar` text DEFAULT '' NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`total_received_cents` integer DEFAULT 0 NOT NULL,
	`total_spent_cents` integer DEFAULT 0 NOT NULL,
	`program_spent_cents` integer DEFAULT 0 NOT NULL,
	`admin_spent_cents` integer DEFAULT 0 NOT NULL,
	`fundraising_spent_cents` integer DEFAULT 0 NOT NULL,
	`document_url` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `financial_reports_slug_uq` ON `financial_reports` (`slug`);--> statement-breakpoint
CREATE TABLE `organization_status` (
	`id` integer PRIMARY KEY NOT NULL,
	`legal_name` text NOT NULL,
	`legal_form` text NOT NULL,
	`jurisdiction` text NOT NULL,
	`wyoming_id` text NOT NULL,
	`filed_at` text NOT NULL,
	`ein_status` text DEFAULT 'applied' NOT NULL,
	`ein_applied_at` text,
	`ein_issued_at` text,
	`ein_public` text,
	`exempt_status` text DEFAULT 'in_preparation' NOT NULL,
	`irs_determination_at` text,
	`bank_account_open` integer DEFAULT false NOT NULL,
	`bank_account_opened_at` text,
	`donations_enabled` integer DEFAULT false NOT NULL,
	`donations_enabled_at` text,
	`dual_signature_threshold_cents` integer DEFAULT 100000 NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `pillars` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`sort_order` integer NOT NULL,
	`is_flagship` integer DEFAULT false NOT NULL,
	`icon` text NOT NULL,
	`title_en` text NOT NULL,
	`title_ar` text NOT NULL,
	`summary_en` text NOT NULL,
	`summary_ar` text NOT NULL,
	`body_en` text DEFAULT '' NOT NULL,
	`body_ar` text DEFAULT '' NOT NULL,
	`published` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pillars_slug_uq` ON `pillars` (`slug`);--> statement-breakpoint
CREATE TABLE `project_milestones` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`title_en` text NOT NULL,
	`title_ar` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`target_date` text,
	`completed_at` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `milestones_project_idx` ON `project_milestones` (`project_id`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`pillar_id` text NOT NULL,
	`title_en` text NOT NULL,
	`title_ar` text NOT NULL,
	`summary_en` text NOT NULL,
	`summary_ar` text NOT NULL,
	`objectives_en` text DEFAULT '[]' NOT NULL,
	`objectives_ar` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`region` text DEFAULT 'undisclosed' NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`funding_goal_cents` integer DEFAULT 0 NOT NULL,
	`funding_allocated_cents` integer DEFAULT 0 NOT NULL,
	`funding_spent_cents` integer DEFAULT 0 NOT NULL,
	`start_date` text,
	`end_date` text,
	`verified` integer DEFAULT false NOT NULL,
	`verified_at` text,
	`verification_note_en` text,
	`verification_note_ar` text,
	`published` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pillar_id`) REFERENCES `pillars`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_slug_uq` ON `projects` (`slug`);--> statement-breakpoint
CREATE INDEX `projects_pillar_idx` ON `projects` (`pillar_id`);--> statement-breakpoint
CREATE TABLE `waitlist_subscribers` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`email_hash` text NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`interests` text DEFAULT '[]' NOT NULL,
	`consent_version` text NOT NULL,
	`consented_at` text NOT NULL,
	`status` text DEFAULT 'subscribed' NOT NULL,
	`unsubscribe_token_hash` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`unsubscribed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `waitlist_email_hash_uq` ON `waitlist_subscribers` (`email_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `waitlist_unsub_uq` ON `waitlist_subscribers` (`unsubscribe_token_hash`);