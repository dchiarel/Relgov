import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, contactBills, contacts, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { billOptions, pickerData, searchBillOptions } from "@/lib/data/pickers";

let db: Db;
let ana: User;
beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
});

let n = 0;
async function bill(o: Partial<typeof bills.$inferInsert> = {}) {
  const [b] = await db
    .insert(bills)
    .values({ house: "camara", type: "PL", number: ++n, year: 2025, summary: `Ementa ${n}`, history: [{ at: "2025-01-01", body: "x".repeat(5000), title: "t", text: "t" }], ...o })
    .returning();
  return b;
}

test("a tela leva só as sugestões (recentes e os da pessoa) e os pedidos, não todos os projetos", async () => {
  const mine = await bill({ ownerId: ana.id });
  const recent = await bill();
  const asked = await bill();
  for (let i = 0; i < 30; i++) await bill();
  const [c] = await db.insert(contacts).values({ authorId: ana.id, contactDate: "2026-12-01", content: "x" }).returning();
  await db.insert(contactBills).values({ contactId: c.id, billId: recent.id });

  const data = await pickerData(db, ana, [asked.id]);
  expect(data.bills.map((b) => b.id).sort()).toEqual([mine.id, recent.id, asked.id].sort());
  expect(data.suggestedBillIds).toEqual([recent.id, mine.id]);
  expect(data.hasBills).toBe(true);
  expect(data.bills.find((b) => b.id === mine.id)).toEqual({ id: mine.id, label: `PL ${mine.number}/2025 · Câmara`, sub: `Ementa ${mine.number}` });
});

test("sem projeto acompanhado, a tela sabe que está vazia", async () => {
  await bill({ tracked: false });
  expect((await pickerData(db, ana)).hasBills).toBe(false);
});

test("busca no servidor: palavras da ementa em qualquer ordem, sem diferenciar acento nem maiúscula", async () => {
  const a = await bill({ summary: "Altera a contribuição sobre a folha de pagamento" });
  await bill({ summary: "Trata de folha de pagamento" });
  await bill({ summary: "Contribuição de melhoria" });
  const r = await searchBillOptions(db, ana, "FOLHA contribuicao");
  expect(r.map((x) => x.id)).toEqual([a.id]);
});

test("busca por número, por referência completa e pelo apelido", async () => {
  const a = await bill({ number: 418, year: 2026, nickname: "Escala 6x1" });
  await bill({ number: 4180, year: 2026 });
  expect((await searchBillOptions(db, ana, "pl 418/2026")).map((x) => x.id)).toEqual([a.id]);
  expect((await searchBillOptions(db, ana, "418")).map((x) => x.id)).toContain(a.id);
  expect((await searchBillOptions(db, ana, "escala")).map((x) => x.id)).toEqual([a.id]);
});

test("busca traz no máximo 8, só acompanhados, e ignora curingas digitados", async () => {
  for (let i = 0; i < 12; i++) await bill({ summary: "Reforma tributária" });
  await bill({ summary: "Reforma tributária", tracked: false });
  expect(await searchBillOptions(db, ana, "reforma")).toHaveLength(8);
  expect(await searchBillOptions(db, ana, "%")).toEqual([]);
  expect(await searchBillOptions(db, ana, " ")).toEqual([]);
});

test("rótulos dos projetos já escolhidos (para mostrar ao reabrir um formulário)", async () => {
  const a = await bill();
  const off = await bill({ tracked: false });
  expect((await billOptions(db, [a.id, off.id, "nao-e-uuid"])).map((x) => x.id).sort()).toEqual([a.id, off.id].sort());
});
