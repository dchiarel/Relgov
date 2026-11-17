CREATE TABLE "bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"house" text NOT NULL,
	"type" text NOT NULL,
	"number" integer NOT NULL,
	"year" integer NOT NULL,
	"official_id" text,
	"summary" text DEFAULT '' NOT NULL,
	"author" text DEFAULT '' NOT NULL,
	"owner_id" uuid,
	"tracked" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bills_house_type_number_year" UNIQUE("house","type","number","year"),
	CONSTRAINT "bills_house_check" CHECK ("bills"."house" in ('alrs','camara','senado'))
);
--> statement-breakpoint
CREATE TABLE "legislators" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"house" text NOT NULL,
	"official_id" text NOT NULL,
	"name" text NOT NULL,
	"party" text DEFAULT '' NOT NULL,
	"state" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "legislators_house_official_id" UNIQUE("house","official_id"),
	CONSTRAINT "legislators_house_check" CHECK ("legislators"."house" in ('alrs','camara','senado'))
);
--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;