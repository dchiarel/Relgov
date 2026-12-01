ALTER TABLE "bills" ADD COLUMN "cms_id" text;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "nickname" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "note_versions" ADD COLUMN "source" text DEFAULT 'relgov' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_cms_id_unique" UNIQUE("cms_id");--> statement-breakpoint
ALTER TABLE "note_versions" ADD CONSTRAINT "note_versions_source_check" CHECK ("note_versions"."source" in ('relgov','cms'));