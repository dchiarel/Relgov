import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, contactBills, contactParties, contacts, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import {
  getContact,
  listContactsForBill,
  listContactsForLegislator,
  listOpenContacts,
  setContactStatus,
  saveContact,
  updateContact,
} from "@/lib/data/contacts";
import type { ContactInput } from "@/lib/contacts/validate";

const TODAY = "2026-11-17";
let db: Db;
let ana: User;
let bia: User;
let bill1: string;
let bill2: string;
let leg1: string;
let leg2: string;

beforeEach(async () => {
  db = await createTestDb();
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "team" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  bia = { id: b.id, email: b.email, name: b.name, role: "team", mustChangePassword: false };
  const bs = await db
    .insert(bills)
    .values([
      { house: "alrs", type: "PL", number: 418, year: 2026 },
      { house: "camara", type: "PEC", number: 8, year: 2025 },
    ])
    .returning();
  [bill1, bill2] = bs.map((x) => x.id);
  const ls = await db
    .insert(legislators)
    .values([
      { house: "alrs", officialId: "1", name: "Dep. Fulano", party: "PX", state: "RS" },
      { house: "alrs", officialId: "2", name: "Dep. Beltrana", party: "PY", state: "RS" },
    ])
    .returning();
  [leg1, leg2] = ls.map((x) => x.id);
});

const input = (over: Partial<ContactInput> = {}): ContactInput => ({
  billIds: [bill1],
  parties: [{ legislatorId: leg1, viaAide: false }],
  date: TODAY,
  content: "Conversa sobre o PL.",
  ...over,
});

test("grava o registro com projetos e interlocutores na mesma transação", async () => {
  const r = await saveContact(
    db,
    ana,
    input({
      billIds: [bill1, bill2],
      parties: [
        { legislatorId: leg1, viaAide: true, aideName: "Carlos" },
        { otherName: "Secretária Maria", otherRole: "Secretária da Fazenda" },
      ],
    }),
    TODAY,
  );
  expect(r.ok).toBe(true);
  expect(await db.select().from(contacts)).toHaveLength(1);
  expect(await db.select().from(contactBills)).toHaveLength(2);
  expect(await db.select().from(contactParties)).toHaveLength(2);
});

test("o padrão é status concluído e autor do login", async () => {
  const r = await saveContact(db, ana, input(), TODAY);
  if (!r.ok) throw new Error("falhou");
  const c = await getContact(db, ana, r.id);
  expect(c).toMatchObject({ status: "done", authorId: ana.id, authorName: "Ana", contactDate: TODAY, content: "Conversa sobre o PL." });
});

test("registro inválido não grava nada", async () => {
  const r = await saveContact(db, ana, input({ billIds: [] }), TODAY);
  expect(r).toEqual({ ok: false, errors: { billIds: "Escolha ao menos um projeto." } });
  expect(await db.select().from(contacts)).toHaveLength(0);
});

test("projeto ou parlamentar inexistente não deixa registro pela metade", async () => {
  const ghost = "00000000-0000-4000-8000-000000000000";
  const r = await saveContact(db, ana, input({ billIds: [ghost] }), TODAY);
  expect(r.ok).toBe(false);
  expect(await db.select().from(contacts)).toHaveLength(0);
  const r2 = await saveContact(db, ana, input({ parties: [{ legislatorId: ghost, viaAide: false }] }), TODAY);
  expect(r2.ok).toBe(false);
  expect(await db.select().from(contacts)).toHaveLength(0);
  expect(await db.select().from(contactBills)).toHaveLength(0);
});

test("projeto e parlamentar repetidos no mesmo registro entram uma vez", async () => {
  const r = await saveContact(
    db,
    ana,
    input({ billIds: [bill1, bill1], parties: [{ legislatorId: leg1, viaAide: false }, { legislatorId: leg1, viaAide: true, aideName: "Carlos" }] }),
    TODAY,
  );
  expect(r.ok).toBe(true);
  expect(await db.select().from(contactBills)).toHaveLength(1);
  expect(await db.select().from(contactParties)).toHaveLength(1);
});

test("histórico do projeto: mais recentes primeiro, com interlocutores e marca de assessor", async () => {
  await saveContact(db, ana, input({ date: "2026-11-10", content: "Primeira" }), TODAY);
  await saveContact(
    db,
    bia,
    input({ date: "2026-11-15", content: "Segunda", parties: [{ legislatorId: leg2, viaAide: true, aideName: "Carlos" }] }),
    TODAY,
  );
  await saveContact(db, ana, input({ billIds: [bill2], content: "De outro projeto" }), TODAY);
  const list = await listContactsForBill(db, ana, bill1);
  expect(list.map((c) => c.content)).toEqual(["Segunda", "Primeira"]);
  expect(list[0]).toMatchObject({ authorName: "Bia", contactDate: "2026-11-15" });
  expect(list[0].parties).toEqual([{ id: expect.any(String), legislatorId: leg2, stakeholderId: null, name: "Dep. Beltrana", party: "PY", viaAide: true, aideName: "Carlos", role: null, result: null }]);
  expect(list[0].bills.map((b) => b.number)).toEqual([418]);
});

test("histórico do parlamentar e limite", async () => {
  await saveContact(db, ana, input({ date: "2026-11-10", content: "A" }), TODAY);
  await saveContact(db, ana, input({ date: "2026-11-11", content: "B" }), TODAY);
  await saveContact(db, ana, input({ date: "2026-11-12", content: "C", parties: [{ legislatorId: leg2, viaAide: false }] }), TODAY);
  expect((await listContactsForLegislator(db, ana, leg1)).map((c) => c.content)).toEqual(["B", "A"]);
  expect((await listContactsForBill(db, ana, bill1, 2)).map((c) => c.content)).toEqual(["C", "B"]);
});

test("o autor edita, e a edição guarda quem alterou e quando", async () => {
  const r = await saveContact(db, ana, input(), TODAY);
  if (!r.ok) throw new Error("falhou");
  const before = await getContact(db, ana, r.id);
  const up = await updateContact(db, ana, r.id, input({ content: "Texto corrigido", billIds: [bill2] }), TODAY);
  expect(up).toEqual({ ok: true, id: r.id });
  const after = await getContact(db, ana, r.id);
  expect(after).toMatchObject({ content: "Texto corrigido", updatedBy: ana.id });
  expect(after!.bills.map((b) => b.number)).toEqual([8]);
  expect(after!.updatedAt.getTime()).toBeGreaterThanOrEqual(before!.updatedAt.getTime());
  expect(after!.edited).toBe(true);
  expect(before!.edited).toBe(false);
});

test("outra pessoa não edita o registro alheio", async () => {
  const r = await saveContact(db, ana, input(), TODAY);
  if (!r.ok) throw new Error("falhou");
  const up = await updateContact(db, bia, r.id, input({ content: "Invasão" }), TODAY);
  expect(up).toEqual({ ok: false, errors: { _: "Só o autor pode editar este registro." } });
  expect((await getContact(db, ana, r.id))!.content).toBe("Conversa sobre o PL.");
});

test("editar registro inexistente", async () => {
  const up = await updateContact(db, ana, "00000000-0000-4000-8000-000000000000", input(), TODAY);
  expect(up).toEqual({ ok: false, errors: { _: "Registro não encontrado." } });
});

test("pendências: só os registros abertos do próprio autor", async () => {
  await saveContact(db, ana, input({ status: "open", nextAction: "Ligar para o relator", dueDate: "2026-11-20" }), TODAY);
  await saveContact(db, ana, input({ nextAction: "Já feito" }), TODAY);
  await saveContact(db, bia, input({ status: "open", nextAction: "Da Bia" }), TODAY);
  const mine = await listOpenContacts(db, ana);
  expect(mine.map((c) => c.nextAction)).toEqual(["Ligar para o relator"]);
  expect(mine[0].bills.map((b) => b.number)).toEqual([418]);
});

test("concluir pendência: só o autor consegue", async () => {
  const r = await saveContact(db, ana, input({ status: "open", nextAction: "Ligar" }), TODAY);
  if (!r.ok) throw new Error("falhou");
  expect(await setContactStatus(db, bia, r.id, "done")).toBe(false);
  expect((await getContact(db, ana, r.id))!.status).toBe("open");
  expect(await setContactStatus(db, ana, r.id, "done")).toBe(true);
  expect(await listOpenContacts(db, ana)).toEqual([]);
});
