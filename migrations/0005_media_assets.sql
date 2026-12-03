CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text,
	`field_update_id` text,
	`kind` text NOT NULL,
	`status` text DEFAULT 'uploading' NOT NULL,
	`role` text DEFAULT 'gallery' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`mime` text NOT NULL,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`width` integer,
	`height` integer,
	`main_key` text,
	`thumb_key` text,
	`poster_key` text,
	`upload_id` text,
	`upload_key` text,
	`alt_en` text DEFAULT '' NOT NULL,
	`alt_ar` text DEFAULT '' NOT NULL,
	`caption_en` text,
	`caption_ar` text,
	`privacy_confirmed` integer DEFAULT false NOT NULL,
	`privacy_confirmed_by` text,
	`privacy_confirmed_at` text,
	`sanitize_report` text DEFAULT '{}' NOT NULL,
	`created_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`field_update_id`) REFERENCES `field_updates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `media_project_idx` ON `media_assets` (`project_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `media_update_idx` ON `media_assets` (`field_update_id`,`sort_order`);