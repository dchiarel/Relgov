CREATE TABLE "votes" (
	"voting_id" uuid NOT NULL,
	"legislator_id" uuid NOT NULL,
	"vote" text NOT NULL,
	CONSTRAINT "votes_voting_id_legislator_id_pk" PRIMARY KEY("voting_id","legislator_id"),
	CONSTRAINT "votes_vote_check" CHECK ("votes"."vote" in ('sim','nao','abstencao','ausente'))
);
--> statement-breakpoint
CREATE TABLE "votings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"agenda_item_id" uuid,
	"voted_on" date NOT NULL,
	"body" text NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"orientation" text NOT NULL,
	"result" text NOT NULL,
	"symbolic" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "votings_agenda_item_id_unique" UNIQUE("agenda_item_id"),
	CONSTRAINT "votings_orientation_check" CHECK ("votings"."orientation" in ('sim','nao','liberado')),
	CONSTRAINT "votings_result_check" CHECK ("votings"."result" in ('aprovado','rejeitado','sem_resultado'))
);
--> statement-breakpoint
ALTER TABLE "agenda_items" ADD COLUMN "no_vote_reason" text;--> statement-breakpoint
ALTER TABLE "agenda_items" ADD COLUMN "no_vote_by" uuid;--> statement-breakpoint
ALTER TABLE "agenda_items" ADD COLUMN "no_vote_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "position" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "position_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "position_updated_by" uuid;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_voting_id_votings_id_fk" FOREIGN KEY ("voting_id") REFERENCES "public"."votings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_legislator_id_legislators_id_fk" FOREIGN KEY ("legislator_id") REFERENCES "public"."legislators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votings" ADD CONSTRAINT "votings_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votings" ADD CONSTRAINT "votings_agenda_item_id_agenda_items_id_fk" FOREIGN KEY ("agenda_item_id") REFERENCES "public"."agenda_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votings" ADD CONSTRAINT "votings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votings" ADD CONSTRAINT "votings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_items" ADD CONSTRAINT "agenda_items_no_vote_by_users_id_fk" FOREIGN KEY ("no_vote_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_position_updated_by_users_id_fk" FOREIGN KEY ("position_updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_position_check" CHECK ("bills"."position" in ('favor','favor_reservas','contra','none'));