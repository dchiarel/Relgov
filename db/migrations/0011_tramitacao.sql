ALTER TABLE "bills" ADD COLUMN "history" jsonb;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "status_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "history_at" timestamp with time zone;