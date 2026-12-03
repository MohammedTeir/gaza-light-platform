CREATE TABLE `board_members` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`location` text,
	`note` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`published` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `organization_status` ADD `phone_display` text DEFAULT '+1 (307) 288-2389' NOT NULL;--> statement-breakpoint
ALTER TABLE `organization_status` ADD `phone_tel` text DEFAULT '+13072882389' NOT NULL;--> statement-breakpoint
ALTER TABLE `organization_status` ADD `email_general` text DEFAULT 'contact@gazalight.org' NOT NULL;--> statement-breakpoint
ALTER TABLE `organization_status` ADD `email_president` text DEFAULT 'orren@gazalight.org' NOT NULL;--> statement-breakpoint
ALTER TABLE `organization_status` ADD `mailing_address` text DEFAULT 'PO Box 67, Kinnear, WY 82516, USA' NOT NULL;--> statement-breakpoint
-- Seed the board from the vetting packet (Nov 29, 2026). Kenneth Baker has no published location.
INSERT OR IGNORE INTO `board_members` (`id`, `name`, `role`, `location`, `note`, `sort_order`) VALUES
  ('brd_janis', 'Orren P. Janis Sr.', 'President & Registered Agent', 'Riverton, Wyoming, USA', NULL, 1),
  ('brd_abudaqqa', 'Khdair K. K. Abudaqqa', 'Vice President and Founder', 'Khan Younis, Gaza', NULL, 2),
  ('brd_coy', 'Travis Coy', 'Secretary', 'Lander, Wyoming, USA', NULL, 3),
  ('brd_baker', 'Kenneth Baker', 'Treasurer and second authorized signer', NULL, 'Agreed November 26, 2026', 4);
