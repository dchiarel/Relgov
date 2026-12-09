CREATE TABLE "bill_interest_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"following" boolean NOT NULL,
	"stance" text,
	"relevance" smallint,
	"source" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_interest_events_stance_check" CHECK ("bill_interest_events"."stance" is null or "bill_interest_events"."stance" in ('apoia','nao_apoia')),
	CONSTRAINT "bill_interest_events_relevance_check" CHECK ("bill_interest_events"."relevance" is null or "bill_interest_events"."relevance" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "bill_interests" (
	"company_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"following" boolean DEFAULT false NOT NULL,
	"stance" text,
	"relevance" smallint,
	"source" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_interests_company_id_bill_id_pk" PRIMARY KEY("company_id","bill_id"),
	CONSTRAINT "bill_interests_stance_check" CHECK ("bill_interests"."stance" is null or "bill_interests"."stance" in ('apoia','nao_apoia')),
	CONSTRAINT "bill_interests_relevance_check" CHECK ("bill_interests"."relevance" is null or "bill_interests"."relevance" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cnpj" text NOT NULL,
	"legal_name" text NOT NULL,
	"trade_name" text,
	"city" text,
	"uf" text,
	"cnae" text,
	"status" text DEFAULT 'nao_confirmado' NOT NULL,
	"origin" text NOT NULL,
	"representa_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"pending_representa_sync" boolean DEFAULT false NOT NULL,
	CONSTRAINT "companies_cnpj_unique" UNIQUE("cnpj"),
	CONSTRAINT "companies_representa_id_unique" UNIQUE("representa_id"),
	CONSTRAINT "companies_cnpj_check" CHECK ("companies"."cnpj" ~ '^[0-9]{14}$'),
	CONSTRAINT "companies_status_check" CHECK ("companies"."status" in ('nao_confirmado','em_conferencia','confirmado','descadastrado')),
	CONSTRAINT "companies_origin_check" CHECK ("companies"."origin" in ('representa','whatsapp','manual','demonstracao'))
);
--> statement-breakpoint
CREATE TABLE "company_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role" text,
	"email" text,
	"phone" text,
	"origin" text NOT NULL,
	"representa_user_id" text,
	"invalid_email" boolean DEFAULT false NOT NULL,
	"invalid_phone" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_people_representa_user_id_unique" UNIQUE("representa_user_id"),
	CONSTRAINT "company_people_origin_check" CHECK ("company_people"."origin" in ('representa','whatsapp','manual','demonstracao'))
);
--> statement-breakpoint
CREATE TABLE "company_topics" (
	"company_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	CONSTRAINT "company_topics_company_id_topic_id_pk" PRIMARY KEY("company_id","topic_id")
);
--> statement-breakpoint
CREATE TABLE "consent_texts" (
	"version" text PRIMARY KEY NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"granted" boolean NOT NULL,
	"source" text NOT NULL,
	"text_version" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consents_channel_check" CHECK ("consents"."channel" in ('whatsapp','email','push')),
	CONSTRAINT "consents_source_check" CHECK ("consents"."source" in ('robo','representa','manual','descadastro'))
);
--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"token" text NOT NULL,
	"status" text DEFAULT 'na_fila' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"provider_id" text,
	"error" text,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"clicked_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	CONSTRAINT "deliveries_token_unique" UNIQUE("token"),
	CONSTRAINT "deliveries_dispatch_person_channel" UNIQUE("dispatch_id","person_id","channel"),
	CONSTRAINT "deliveries_channel_check" CHECK ("deliveries"."channel" in ('whatsapp','email','push')),
	CONSTRAINT "deliveries_status_check" CHECK ("deliveries"."status" in ('na_fila','enviado','entregue','lido','falhou','cancelado'))
);
--> statement-breakpoint
CREATE TABLE "dispatches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid,
	"template_id" uuid,
	"channels" text[] NOT NULL,
	"audience" jsonb NOT NULL,
	"subject" text,
	"body" text NOT NULL,
	"status" text DEFAULT 'rascunho' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_by" uuid,
	"sent_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "dispatches_status_check" CHECK ("dispatches"."status" in ('rascunho','na_fila','enviando','concluido','cancelado'))
);
--> statement-breakpoint
CREATE TABLE "message_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"channels" text[] NOT NULL,
	"subject" text,
	"body" text NOT NULL,
	"wa_name" text,
	"wa_language" text,
	"wa_status" text,
	"wa_params" jsonb,
	"created_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	CONSTRAINT "message_templates_kind_check" CHECK ("message_templates"."kind" in ('livre','whatsapp')),
	CONSTRAINT "message_templates_wa_status_check" CHECK ("message_templates"."wa_status" is null or "message_templates"."wa_status" in ('aprovado','em_analise','recusado'))
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "topics_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "wa_conversations" (
	"phone" text PRIMARY KEY NOT NULL,
	"step" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"window_until" timestamp with time zone NOT NULL,
	"failed_tries" integer DEFAULT 0 NOT NULL,
	"needs_human" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wa_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"direction" text NOT NULL,
	"wa_message_id" text,
	"body" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_messages_wa_message_id_unique" UNIQUE("wa_message_id"),
	CONSTRAINT "wa_messages_direction_check" CHECK ("wa_messages"."direction" in ('in','out'))
);
--> statement-breakpoint
ALTER TABLE "bill_interest_events" ADD CONSTRAINT "bill_interest_events_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_interest_events" ADD CONSTRAINT "bill_interest_events_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_interests" ADD CONSTRAINT "bill_interests_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_interests" ADD CONSTRAINT "bill_interests_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_people" ADD CONSTRAINT "company_people_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_topics" ADD CONSTRAINT "company_topics_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_topics" ADD CONSTRAINT "company_topics_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_person_id_company_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."company_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_dispatch_id_dispatches_id_fk" FOREIGN KEY ("dispatch_id") REFERENCES "public"."dispatches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_person_id_company_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."company_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_template_id_message_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."message_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_interest_events_company_bill" ON "bill_interest_events" USING btree ("company_id","bill_id","at");--> statement-breakpoint
CREATE INDEX "bill_interests_bill" ON "bill_interests" USING btree ("bill_id");--> statement-breakpoint
CREATE INDEX "company_people_company" ON "company_people" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "consents_person_channel_at" ON "consents" USING btree ("person_id","channel","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "deliveries_status_next" ON "deliveries" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "deliveries_provider" ON "deliveries" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "dispatches_bill" ON "dispatches" USING btree ("bill_id");--> statement-breakpoint
CREATE INDEX "wa_messages_phone_at" ON "wa_messages" USING btree ("phone","at");