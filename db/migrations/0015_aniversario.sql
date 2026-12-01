ALTER TABLE "stakeholders" ADD COLUMN "birth_day" smallint;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD COLUMN "birth_month" smallint;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD COLUMN "birth_year" smallint;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD CONSTRAINT "stakeholders_birth_check" CHECK (("stakeholders"."birth_day" is null and "stakeholders"."birth_month" is null and "stakeholders"."birth_year" is null) or ("stakeholders"."birth_day" between 1 and 31 and "stakeholders"."birth_month" between 1 and 12));