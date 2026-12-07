CREATE TABLE "cms_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid,
	"house_text" text NOT NULL,
	"type" text NOT NULL,
	"number" integer NOT NULL,
	"year" integer NOT NULL,
	"action_date" date NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"official_kind" text DEFAULT '' NOT NULL,
	"official_name" text DEFAULT '' NOT NULL,
	"committee" text DEFAULT '' NOT NULL,
	"pending" integer DEFAULT 0 NOT NULL,
	"yes" integer DEFAULT 0 NOT NULL,
	"no" integer DEFAULT 0 NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cms_actions" ADD CONSTRAINT "cms_actions_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cms_actions_bill" ON "cms_actions" USING btree ("bill_id");