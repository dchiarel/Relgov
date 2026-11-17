CREATE TABLE "agenda_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"house" text NOT NULL,
	"bill_id" uuid NOT NULL,
	"body" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"rapporteur" text,
	"source" text NOT NULL,
	"source_key" text NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"signature" text NOT NULL,
	"notified_signature" text,
	"removed_on" date,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agenda_items_source_key_unique" UNIQUE("source_key"),
	CONSTRAINT "agenda_items_house_check" CHECK ("agenda_items"."house" in ('alrs','camara','senado')),
	CONSTRAINT "agenda_items_source_check" CHECK ("agenda_items"."source" in ('auto','manual')),
	CONSTRAINT "agenda_items_status_check" CHECK ("agenda_items"."status" in ('scheduled','removed'))
);
--> statement-breakpoint
CREATE TABLE "collector_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"house" text NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ok" boolean NOT NULL,
	"message" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agenda_items" ADD CONSTRAINT "agenda_items_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_items" ADD CONSTRAINT "agenda_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;