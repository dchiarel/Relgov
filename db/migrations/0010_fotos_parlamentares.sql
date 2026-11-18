CREATE TABLE "legislator_photos" (
	"legislator_id" uuid PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"source_url" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "legislators" ADD COLUMN "photo_url" text;--> statement-breakpoint
ALTER TABLE "legislators" ADD COLUMN "email" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "legislators" ADD COLUMN "committees" jsonb;--> statement-breakpoint
ALTER TABLE "legislators" ADD COLUMN "committees_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "legislator_photos" ADD CONSTRAINT "legislator_photos_legislator_id_legislators_id_fk" FOREIGN KEY ("legislator_id") REFERENCES "public"."legislators"("id") ON DELETE cascade ON UPDATE no action;