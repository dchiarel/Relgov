import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, contactParties, contacts, legislators, notifications, reminders, stakeholders, users } from "@/db/schema";

let db: Db;
let userId: string;
let contactId: string;
let legId: string;
let stkId: string;
let billId: string;

beforeEach(async () => {
  db = await createTestDb();
  [{ id: userId }] = await db.insert(users).values({ email: "a@x.org", name: "Ana", role: "team" }).returning();
  [{ id: contactId }] = await db.insert(contacts).values({ authorId: userId, contactDate: "2026-11-30", content: "x" }).returning();
  [{ id: legId }] = await db.insert(legislators).values({ house: "camara", officialId: "1", name: "Dep", party: "P", state: "RS" }).returning();
  [{ id: stkId }] = await db.insert(stakeholders).values({ name: "Fulano", role: "Secretário da Fazenda" }).returning();
  [{ id: billId }] = await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2026 }).returning();
});

test("parte do registro: exatamente um entre parlamentar, stakeholder e outra pessoa", async () => {
  await expect(db.insert(contactParties).values({ contactId, legislatorId: legId, stakeholderId: stkId })).rejects.toThrow();
  await expect(db.insert(contactParties).values({ contactId })).rejects.toThrow();
  await db.insert(contactParties).values({ contactId, stakeholderId: stkId, viaAide: true });
  await db.insert(contactParties).values({ contactId, legislatorId: legId });
  await db.insert(contactParties).values({ contactId, otherName: "Alguém" });
});

test("um só aviso por lembrete", async () => {
  const [r] = await db
    .insert(reminders)
    .values({ userId, billId, text: "x", eventDate: "2026-12-10", advance: "1d", notifyAt: new Date("2026-12-09T11:00:00Z") })
    .returning();
  await db.insert(notifications).values({ userId, kind: "reminder", reminderId: r.id, billId });
  await expect(db.insert(notifications).values({ userId, kind: "reminder", reminderId: r.id, billId })).rejects.toThrow();
});
