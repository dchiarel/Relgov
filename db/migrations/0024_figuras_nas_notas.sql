CREATE TABLE "note_figures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"size" integer NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "note_arguments" ADD COLUMN "figure_id" uuid;--> statement-breakpoint
ALTER TABLE "note_arguments" ADD COLUMN "figure_caption" text;--> statement-breakpoint
ALTER TABLE "note_arguments" ADD COLUMN "figure_position" text;--> statement-breakpoint
ALTER TABLE "note_figures" ADD CONSTRAINT "note_figures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_arguments" ADD CONSTRAINT "note_arguments_figure_id_note_figures_id_fk" FOREIGN KEY ("figure_id") REFERENCES "public"."note_figures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_arguments" ADD CONSTRAINT "note_arguments_figure_position_check" CHECK ("note_arguments"."figure_position" is null or "note_arguments"."figure_position" in ('antes','depois'));