import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, contactParties, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { getContact, saveContact, setRequestResult, updateContact } from "@/lib/data/contacts";
import type { ContactInput } from "@/lib/contacts/validate";

const TODAY = "2026-12-09";
let db: Db;
let ana: User;
let bia: User;
let bill: string;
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
  [{ id: bill }] = await db.insert(bills).values({ house: "camara", type: "PEC", number: 8, year: 2025 }).returning();
  const ls = await db
    .insert(legislators)
    .values([
      { house: "camara", officialId: "1", name: "Fulano", party: "PX", state: "RS" },
      { house: "camara", officialId: "2", name: "Beltrana", party: "PY", state: "RS" },
    ])
    .returning();
  [leg1, leg2] = ls.map((x) => x.id);
});

const input = (over: Partial<ContactInput> = {}): ContactInput => ({
  billIds: [bill],
  parties: [
    { legislatorId: leg1, viaAide: false },
    { legislatorId: leg2, viaAide: true },
  ],
  date: TODAY,
  content: "Pedido de voto na CCJ.",
  ...over,
});

async function saved(over: Partial<ContactInput> = {}) {
  const r = await saveContact(db, ana, input(over), TODAY);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return (await getContact(db, ana, r.id))!;
}

test("registro com pedido grava aguardando para cada pessoa", async () => {
  const c = await saved({ requestKind: "voto_comissao" });
  expect(c.requestKind).toBe("voto_comissao");
  expect(c.parties.map((p) => p.result)).toEqual(["aguardando", "aguardando"]);
});

test("o resultado enviado pelo formulário é gravado", async () => {
  const c = await saved({ requestKind: "voto_comissao", parties: [{ legislatorId: leg1, viaAide: false, result: "atendeu" }] });
  expect(c.parties[0].result).toBe("atendeu");
});

test("registro sem pedido não tem resultado", async () => {
  const c = await saved({ parties: [{ legislatorId: leg1, viaAide: false, result: "atendeu" }] });
  expect(c.requestKind).toBeNull();
  expect(c.parties[0].result).toBeNull();
});

test("editar sem mudar o resultado mantém quem marcou e quando", async () => {
  const c = await saved({ requestKind: "voto_comissao" });
  const p1 = c.parties.find((p) => p.legislatorId === leg1)!;
  expect(await setRequestResult(db, ana, p1.id, "atendeu")).toBe(true);
  const [before] = await db.select().from(contactParties).where(eq(contactParties.id, p1.id));
  expect(before.requestResultBy).toBe(ana.id);
  await new Promise((r) => setTimeout(r, 20));
  const r = await updateContact(
    db,
    ana,
    c.id,
    input({ requestKind: "voto_comissao", content: "Texto novo.", parties: [{ legislatorId: leg1, viaAide: false, result: "atendeu" }, { legislatorId: leg2, viaAide: true, result: "aguardando" }] }),
    TODAY,
  );
  expect(r.ok).toBe(true);
  const [after] = await db.select().from(contactParties).where(eq(contactParties.legislatorId, leg1));
  expect(after.requestResult).toBe("atendeu");
  expect(after.requestResultAt?.getTime()).toBe(before.requestResultAt?.getTime());
  expect(after.requestResultBy).toBe(ana.id);
});

test("mudar o resultado na edição registra quem e quando", async () => {
  const c = await saved({ requestKind: "voto_comissao" });
  await updateContact(db, ana, c.id, input({ requestKind: "voto_comissao", parties: [{ legislatorId: leg1, viaAide: false, result: "nao_atendeu" }] }), TODAY);
  const [row] = await db.select().from(contactParties).where(eq(contactParties.legislatorId, leg1));
  expect(row.requestResult).toBe("nao_atendeu");
  expect(row.requestResultBy).toBe(ana.id);
  expect(row.requestResultAt).not.toBeNull();
});

test("tirar o pedido apaga os resultados", async () => {
  const c = await saved({ requestKind: "voto_comissao" });
  await updateContact(db, ana, c.id, input({ requestKind: "", parties: [{ legislatorId: leg1, viaAide: false, result: "atendeu" }] }), TODAY);
  const after = (await getContact(db, ana, c.id))!;
  expect(after.requestKind).toBeNull();
  expect(after.parties.map((p) => p.result)).toEqual([null]);
});

test("só o autor marca o resultado", async () => {
  const c = await saved({ requestKind: "voto_comissao" });
  expect(await setRequestResult(db, bia, c.parties[0].id, "atendeu")).toBe(false);
  expect((await getContact(db, ana, c.id))!.parties[0].result).toBe("aguardando");
});

test("sem pedido não há resultado para marcar", async () => {
  const c = await saved();
  expect(await setRequestResult(db, ana, c.parties[0].id, "atendeu")).toBe(false);
});

test("voltar a aguardando é permitido", async () => {
  const c = await saved({ requestKind: "vista" });
  await setRequestResult(db, ana, c.parties[0].id, "atendeu");
  expect(await setRequestResult(db, ana, c.parties[0].id, "aguardando")).toBe(true);
  expect((await getContact(db, ana, c.id))!.parties[0].result).toBe("aguardando");
});

test("tipo inválido é recusado", async () => {
  const r = await saveContact(db, ana, input({ requestKind: "x" as never }), TODAY);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.errors.requestKind).toBe("Tipo de pedido inválido.");
});

test("resultado inválido é recusado", async () => {
  const r = await saveContact(db, ana, input({ requestKind: "vista", parties: [{ legislatorId: leg1, viaAide: false, result: "sim" as never }] }), TODAY);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.errors.parties).toBe("Resultado do pedido inválido.");
});
