CREATE TABLE "contact_bills" (
	"contact_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	CONSTRAINT "contact_bills_contact_id_bill_id_pk" PRIMARY KEY("contact_id","bill_id")
);
--> statement-breakpoint
CREATE TABLE "contact_parties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"legislator_id" uuid,
	"via_aide" boolean DEFAULT false NOT NULL,
	"aide_name" text,
	"other_name" text,
	"other_role" text,
	CONSTRAINT "contact_parties_who_check" CHECK ("contact_parties"."legislator_id" is not null or "contact_parties"."other_name" is not null)
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid NOT NULL,
	"contact_date" date NOT NULL,
	"content" text NOT NULL,
	"status" text DEFAULT 'done' NOT NULL,
	"result" text,
	"next_action" text,
	"due_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "contacts_status_check" CHECK ("contacts"."status" in ('open','done','cancelled'))
);
--> statement-breakpoint
ALTER TABLE "contact_bills" ADD CONSTRAINT "contact_bills_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_bills" ADD CONSTRAINT "contact_bills_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_parties" ADD CONSTRAINT "contact_parties_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_parties" ADD CONSTRAINT "contact_parties_legislator_id_legislators_id_fk" FOREIGN KEY ("legislator_id") REFERENCES "public"."legislators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;