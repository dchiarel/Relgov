ALTER TABLE "agenda_items" DROP CONSTRAINT "agenda_items_house_check";--> statement-breakpoint
ALTER TABLE "bills" DROP CONSTRAINT "bills_house_check";--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "manual_kind" text;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "manual_sphere" text;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN "place" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "agenda_items" ADD CONSTRAINT "agenda_items_house_check" CHECK ("agenda_items"."house" in ('alrs','camara','senado','manual'));--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_manual_kind_check" CHECK (("bills"."house" = 'manual') = ("bills"."manual_kind" is not null) and ("bills"."manual_kind" is null or "bills"."manual_kind" in ('infraestrutura','executivo','camara_municipal')));--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_manual_sphere_check" CHECK (("bills"."manual_kind" = 'executivo') = ("bills"."manual_sphere" is not null) and ("bills"."manual_sphere" is null or "bills"."manual_sphere" in ('municipal','estadual','federal')));--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_house_check" CHECK ("bills"."house" in ('alrs','camara','senado','manual'));