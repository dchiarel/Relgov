ALTER TABLE "cms_actions" ADD COLUMN "request_kind" text;--> statement-breakpoint
ALTER TABLE "cms_actions" ADD COLUMN "legislator_id" uuid;--> statement-breakpoint
ALTER TABLE "contact_parties" ADD COLUMN "request_result" text;--> statement-breakpoint
ALTER TABLE "contact_parties" ADD COLUMN "request_result_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact_parties" ADD COLUMN "request_result_by" uuid;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "request_kind" text;--> statement-breakpoint
ALTER TABLE "cms_actions" ADD CONSTRAINT "cms_actions_legislator_id_legislators_id_fk" FOREIGN KEY ("legislator_id") REFERENCES "public"."legislators"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_parties" ADD CONSTRAINT "contact_parties_request_result_by_users_id_fk" FOREIGN KEY ("request_result_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cms_actions_legislator" ON "cms_actions" USING btree ("legislator_id");--> statement-breakpoint
ALTER TABLE "contact_parties" ADD CONSTRAINT "contact_parties_request_result_check" CHECK ("contact_parties"."request_result" is null or "contact_parties"."request_result" in ('aguardando','atendeu','nao_atendeu'));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_request_kind_check" CHECK ("contacts"."request_kind" is null or "contacts"."request_kind" in ('voto_comissao','voto_plenario','parecer','vista','relatoria','emenda','tramitacao','pauta','evento','outro'));