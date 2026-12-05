CREATE INDEX "agenda_items_bill" ON "agenda_items" USING btree ("bill_id");--> statement-breakpoint
CREATE INDEX "agenda_items_starts_at" ON "agenda_items" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "contact_bills_bill" ON "contact_bills" USING btree ("bill_id");--> statement-breakpoint
CREATE INDEX "contact_parties_contact" ON "contact_parties" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "contact_parties_legislator" ON "contact_parties" USING btree ("legislator_id");--> statement-breakpoint
CREATE INDEX "contact_parties_stakeholder" ON "contact_parties" USING btree ("stakeholder_id");--> statement-breakpoint
CREATE INDEX "contacts_author_created" ON "contacts" USING btree ("author_id","created_at");--> statement-breakpoint
CREATE INDEX "contacts_contact_date" ON "contacts" USING btree ("contact_date");--> statement-breakpoint
CREATE INDEX "note_arguments_version_ord" ON "note_arguments" USING btree ("version_id","ord");--> statement-breakpoint
CREATE INDEX "votes_legislator" ON "votes" USING btree ("legislator_id");--> statement-breakpoint
CREATE INDEX "votings_bill" ON "votings" USING btree ("bill_id");