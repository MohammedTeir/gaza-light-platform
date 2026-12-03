-- Waitlist rows that chose Arabic now receive the English notice.
UPDATE `waitlist_subscribers` SET `locale` = 'en' WHERE `locale` <> 'en';--> statement-breakpoint
ALTER TABLE `field_updates` DROP COLUMN `title_ar`;--> statement-breakpoint
ALTER TABLE `field_updates` DROP COLUMN `body_ar`;--> statement-breakpoint
ALTER TABLE `field_updates` DROP COLUMN `items_summary_ar`;--> statement-breakpoint
ALTER TABLE `financial_reports` DROP COLUMN `title_ar`;--> statement-breakpoint
ALTER TABLE `financial_reports` DROP COLUMN `summary_ar`;--> statement-breakpoint
ALTER TABLE `media_assets` DROP COLUMN `alt_ar`;--> statement-breakpoint
ALTER TABLE `media_assets` DROP COLUMN `caption_ar`;--> statement-breakpoint
ALTER TABLE `pillars` DROP COLUMN `title_ar`;--> statement-breakpoint
ALTER TABLE `pillars` DROP COLUMN `summary_ar`;--> statement-breakpoint
ALTER TABLE `pillars` DROP COLUMN `body_ar`;--> statement-breakpoint
ALTER TABLE `project_milestones` DROP COLUMN `title_ar`;--> statement-breakpoint
ALTER TABLE `projects` DROP COLUMN `title_ar`;--> statement-breakpoint
ALTER TABLE `projects` DROP COLUMN `summary_ar`;--> statement-breakpoint
ALTER TABLE `projects` DROP COLUMN `objectives_ar`;--> statement-breakpoint
ALTER TABLE `projects` DROP COLUMN `verification_note_ar`;