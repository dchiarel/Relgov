import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { agendaItems, bills, reminders, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { createReminder, deleteReminder, dismissReminder, listMyReminders, listMyRemindersForBill } from "@/lib/data/reminders";
import { getTimeline } from "@/lib/data/timeline";
import { todayInSaoPaulo, addDays } from "@/lib/dates";

let db: Db;
let ana: User;
let bia: User;
let billId: string;
const NOW = new Date();
const TODAY = todayInSaoPaulo(NOW);
const IN3 = addDays(TODAY, 3);
const IN20 = addDays(TODAY, 20);
const u = (r: { id: string; email: string; name: string }): User => ({ id: r.id, email: r.email, name: r.name, role: "team", mustChangePassword: false });

beforeEach(async () => {
  db = await createTestDb();
  const rows = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "team" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  [ana, bia] = rows.map(u);
  [{ id: billId }] = await db.insert(bills).values({ house: "camara", type: "PL", number: 10, year: 2025 }).returning();
});

const base = { text: "Audiência pública na CDEICS", advance: "1d" as const };

test("valida data passada, texto e pauta sem hora", async () => {
  const past = await createReminder(db, ana, { ...base, billId, eventDate: addDays(TODAY, -1) }, TODAY, NOW);
  expect(past).toEqual({ ok: false, errors: { eventDate: "A data já passou." } });
  const noText = await createReminder(db, ana, { ...base, text: " ", billId, eventDate: IN3 }, TODAY, NOW);
  expect(noText.ok).toBe(false);
  const noTime = await createReminder(db, ana, { ...base, billId, eventDate: IN3, toAgenda: { body: "Comissão" } }, TODAY, NOW);
  expect(noTime).toEqual({ ok: false, errors: { eventTime: "Informe a hora para incluir na pauta." } });
  const badTime = await createReminder(db, ana, { ...base, billId, eventDate: IN3, eventTime: "25:00" }, TODAY, NOW);
  expect(badTime.ok).toBe(false);
  expect(await db.select().from(reminders)).toHaveLength(0);
});

test("com pauta cria o item junto e não duplica na linha do tempo", async () => {
  const r = await createReminder(db, ana, { ...base, billId, eventDate: IN3, eventTime: "14:00", toAgenda: { body: "Audiência pública na CDEICS" } }, TODAY, NOW);
  expect(r.ok).toBe(true);
  const [item] = await db.select().from(agendaItems);
  expect(item).toMatchObject({ billId, source: "manual", body: "Audiência pública na CDEICS" });
  const [rem] = await db.select().from(reminders);
  expect(rem.agendaItemId).toBe(item.id);
  const tl = await getTimeline(db, ana, billId);
  expect(tl.filter((e) => e.kind === "lembrete")).toHaveLength(0);
  expect(tl.filter((e) => e.kind === "pauta")).toHaveLength(1);
});

test("só o dono vê, dispensa e apaga", async () => {
  const r = await createReminder(db, ana, { ...base, billId, eventDate: IN3 }, TODAY, NOW);
  if (!r.ok) throw new Error();
  await createReminder(db, ana, { ...base, text: "Votação", billId, eventDate: IN20 }, TODAY, NOW);
  expect((await listMyRemindersForBill(db, ana, billId, TODAY)).map((x) => x.text)).toEqual(["Audiência pública na CDEICS", "Votação"]);
  expect(await listMyRemindersForBill(db, bia, billId, TODAY)).toEqual([]);
  expect((await listMyReminders(db, ana, TODAY, NOW)).map((x) => x.text)).toEqual(["Audiência pública na CDEICS"]); // próximos 7 dias
  expect(await listMyReminders(db, bia, TODAY, NOW)).toEqual([]);

  const tlAna = await getTimeline(db, ana, billId);
  expect(tlAna.filter((e) => e.kind === "lembrete").map((e) => e.title)).toEqual(["Lembrete: Votação", "Lembrete: Audiência pública na CDEICS"]);
  expect((await getTimeline(db, bia, billId)).filter((e) => e.kind === "lembrete")).toHaveLength(0);

  expect(await dismissReminder(db, bia, r.id)).toBe(false);
  expect(await deleteReminder(db, bia, r.id)).toBe(false);
  expect(await dismissReminder(db, ana, r.id)).toBe(true);
  expect((await listMyRemindersForBill(db, ana, billId, TODAY)).map((x) => x.text)).toEqual(["Votação"]);
  expect(await deleteReminder(db, ana, r.id)).toBe(true);
  expect(await db.select().from(reminders)).toHaveLength(1);
});

test("antecedência que já passou fica vencida na hora", async () => {
  const r = await createReminder(db, ana, { ...base, billId, eventDate: TODAY, advance: "7d" }, TODAY, NOW);
  expect(r).toMatchObject({ ok: true, immediate: true });
  const mine = await listMyReminders(db, ana, TODAY, NOW);
  expect(mine[0].due).toBe(true);
});
