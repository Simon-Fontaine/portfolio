CREATE TABLE `activities` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`legacy_id` integer,
	`contact_id` integer,
	`date` text NOT NULL,
	`date_precision` text DEFAULT 'day' NOT NULL,
	`date_uncertain` integer DEFAULT false NOT NULL,
	`kind` text DEFAULT 'other' NOT NULL,
	`organisation` text NOT NULL,
	`title` text NOT NULL,
	`detail` text,
	`outcome` text,
	`verify` text,
	`converted_application_id` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`deleted_at` text,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`converted_application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `activities_legacy_id_idx` ON `activities` (`legacy_id`);--> statement-breakpoint
CREATE INDEX `activities_date_idx` ON `activities` (`date`);--> statement-breakpoint
CREATE TABLE `applications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`legacy_id` integer,
	`company_id` integer NOT NULL,
	`contact_id` integer,
	`date` text NOT NULL,
	`date_precision` text DEFAULT 'day' NOT NULL,
	`date_uncertain` integer DEFAULT false NOT NULL,
	`position` text DEFAULT '' NOT NULL,
	`location` text,
	`kind` text DEFAULT 'offer' NOT NULL,
	`language` text DEFAULT 'fr' NOT NULL,
	`channel` text,
	`offer_url` text,
	`reference` text,
	`offer_text` text,
	`offer_snapshot_html_path` text,
	`offer_snapshot_html_sha256` text,
	`offer_snapshot_pdf_path` text,
	`offer_snapshot_pdf_sha256` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`status_manual_override` integer DEFAULT false NOT NULL,
	`next_action_at` text,
	`next_action_precision` text,
	`next_action_uncertain` integer DEFAULT false NOT NULL,
	`next_action_note` text,
	`notes` text,
	`verify` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`deleted_at` text,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `applications_legacy_id_idx` ON `applications` (`legacy_id`);--> statement-breakpoint
CREATE INDEX `applications_company_id_idx` ON `applications` (`company_id`);--> statement-breakpoint
CREATE INDEX `applications_status_idx` ON `applications` (`status`);--> statement-breakpoint
CREATE INDEX `applications_date_idx` ON `applications` (`date`);--> statement-breakpoint
CREATE TABLE `companies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`aliases_json` text DEFAULT '[]' NOT NULL,
	`website` text,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `companies_normalized_name_idx` ON `companies` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`company_id` integer,
	`name` text NOT NULL,
	`role` text,
	`email` text,
	`phone` text,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `contacts_company_id_idx` ON `contacts` (`company_id`);--> statement-breakpoint
CREATE TABLE `documents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`application_id` integer,
	`kind` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`lang` text DEFAULT 'fr' NOT NULL,
	`title` text NOT NULL,
	`slug` text,
	`content_json` text NOT NULL,
	`frozen_profile_json` text,
	`locked` integer DEFAULT false NOT NULL,
	`provenance` text DEFAULT 'reconstructed' NOT NULL,
	`provenance_source` text,
	`provenance_note` text,
	`sent_at` text,
	`pdf_rel_path` text,
	`pdf_sha256` text,
	`pdf_size_bytes` integer,
	`original_file_mtime` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `documents_application_id_idx` ON `documents` (`application_id`);--> statement-breakpoint
CREATE INDEX `documents_slug_idx` ON `documents` (`slug`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`application_id` integer NOT NULL,
	`contact_id` integer,
	`date` text NOT NULL,
	`date_precision` text DEFAULT 'day' NOT NULL,
	`date_uncertain` integer DEFAULT false NOT NULL,
	`time` text,
	`location` text,
	`kind` text NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `events_application_id_idx` ON `events` (`application_id`);--> statement-breakpoint
CREATE INDEX `events_date_idx` ON `events` (`date`);--> statement-breakpoint
CREATE TABLE `evidence` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`application_id` integer,
	`activity_id` integer,
	`label` text NOT NULL,
	`original_filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`file_rel_path` text NOT NULL,
	`file_sha256` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`created_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`activity_id`) REFERENCES `activities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `evidence_application_id_idx` ON `evidence` (`application_id`);--> statement-breakpoint
CREATE INDEX `evidence_activity_id_idx` ON `evidence` (`activity_id`);--> statement-breakpoint
CREATE TABLE `sent_attachments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`application_id` integer NOT NULL,
	`document_id` integer,
	`label` text NOT NULL,
	`kind` text NOT NULL,
	`file_rel_path` text,
	`file_sha256` text,
	`size_bytes` integer,
	`original_file_mtime` text,
	`provenance` text DEFAULT 'reconstructed' NOT NULL,
	`provenance_source` text,
	`provenance_note` text,
	`sent_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `sent_attachments_app_id_idx` ON `sent_attachments` (`application_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`owner_name` text DEFAULT 'Simon Fontaine' NOT NULL,
	`owner_intro` text DEFAULT '' NOT NULL,
	`owner_since` text,
	`stale_after_days` integer DEFAULT 21 NOT NULL,
	`default_language` text DEFAULT 'fr' NOT NULL,
	`backup_mirror_dir` text,
	`last_backup_at` text,
	`last_mirror_backup_at` text,
	`updated_at` text NOT NULL
);
