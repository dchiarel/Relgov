import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { addTrackedBill, importBills, listBills, refreshPendingBills, setBillOwner } from "@/lib/data/bills";
import type { House, Source, SourceBill, SourceResult } from "@/lib/sources";

let db: Db;
let ana: User;
let bia: User;

const found = (house: House, type: string, number: number, year: number): SourceResult<SourceBill> => ({
  ok: true,
  data: { house, type, number, year, officialId: "oficial-1", summary: "Ementa oficial", author: "Dep. Fulano" },
});
const sourceWith = (result: SourceResult<SourceBill>) => {
  const calls: unknown[] = [];
  const lookup = (): Source => ({
    fetchBill: async (ref) => {
      calls.push(ref);
      return result;
    },
    fetchLegislators: async () => ({ ok: false, error: "n/a" }),
    fetchAgenda: async () => ({ ok: false, error: "n/a" }),
  });
  return Object.assign(lookup, { calls });
};

beforeEach(async () => {
  db = await createTestDb();
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "admin" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "admin", mustChangePassword: false };
  bia = { id: b.id, email: b.email, name: b.name, role: "team", mustChangePassword: false };
});

test("acompanha um projeto com os dados da fonte oficial", async () => {
  const src = sourceWith(found("alrs", "PL", 418, 2026));
  const r = await addTrackedBill(db, ana, src, { house: "alrs", refText: "pl 418-2026", ownerId: bia.id });
  expect(r.ok).toBe(true);
  const [row] = await db.select().from(bills);
  expect(row).toMatchObject({
    house: "alrs",
    type: "PL",
    number: 418,
    year: 2026,
    officialId: "oficial-1",
    summary: "Ementa oficial",
    author: "Dep. Fulano",
    ownerId: bia.id,
    tracked: true,
    createdBy: ana.id,
  });
});

test("texto ilegível é recusado sem consultar a fonte", async () => {
  const src = sourceWith(found("alrs", "PL", 1, 2026));
  const r = await addTrackedBill(db, ana, src, { house: "alrs", refText: "o projeto do turismo" });
  expect(r).toEqual({ ok: false, error: "Não entendi o projeto. Use o formato PL 418/2026." });
  expect(src.calls).toHaveLength(0);
  expect(await db.select().from(bills)).toHaveLength(0);
});

test("fonte indisponível: grava mesmo assim, com ementa pendente", async () => {
  const src = sourceWith({ ok: false, error: "HTTP 503" });
  const r = await addTrackedBill(db, ana, src, { house: "senado", refText: "PL 660/2023" });
  expect(r.ok).toBe(true);
  const [row] = await db.select().from(bills);
  expect(row).toMatchObject({ summary: "", officialId: null, tracked: true });
});

test("projeto inexistente na fonte é recusado", async () => {
  const src = sourceWith({ ok: false, error: "Projeto não encontrado na fonte oficial." });
  const r = await addTrackedBill(db, ana, src, { house: "camara", refText: "PL 999999/2025" });
  expect(r).toEqual({ ok: false, error: "Projeto não encontrado na fonte oficial." });
  expect(await db.select().from(bills)).toHaveLength(0);
});

test("projeto já cadastrado devolve o mesmo id e volta a ser acompanhado", async () => {
  const src = sourceWith(found("alrs", "PL", 418, 2026));
  const first = await addTrackedBill(db, ana, src, { house: "alrs", refText: "PL 418/2026" });
  if (!first.ok) throw new Error("falhou");
  await db.update(bills).set({ tracked: false }).where(eq(bills.id, first.billId));
  const second = await addTrackedBill(db, bia, src, { house: "alrs", refText: "PL 418/2026" });
  expect(second).toEqual({ ok: true, billId: first.billId });
  const all = await db.select().from(bills);
  expect(all).toHaveLength(1);
  expect(all[0].tracked).toBe(true);
});

test("o mesmo número em Casas diferentes são projetos diferentes", async () => {
  await addTrackedBill(db, ana, sourceWith(found("alrs", "PL", 1, 2026)), { house: "alrs", refText: "PL 1/2026" });
  await addTrackedBill(db, ana, sourceWith(found("camara", "PL", 1, 2026)), { house: "camara", refText: "PL 1/2026" });
  expect(await db.select().from(bills)).toHaveLength(2);
});

test("lista com busca por número e por ementa, e filtro de responsável", async () => {
  await addTrackedBill(db, ana, sourceWith(found("alrs", "PL", 418, 2026)), { house: "alrs", refText: "PL 418/2026", ownerId: ana.id });
  await addTrackedBill(db, ana, sourceWith({ ok: true, data: { house: "camara", type: "PEC", number: 8, year: 2025, officialId: "x", summary: "Jornada de trabalho", author: "" } }), {
    house: "camara",
    refText: "PEC 8/2025",
    ownerId: bia.id,
  });
  expect((await listBills(db, ana, {})).map((b) => b.number).sort((x, y) => x - y)).toEqual([8, 418]);
  expect((await listBills(db, ana, { q: "418" })).map((b) => b.number)).toEqual([418]);
  expect((await listBills(db, ana, { q: "jornada" })).map((b) => b.number)).toEqual([8]);
  expect((await listBills(db, ana, { q: "PEC 8/2025" })).map((b) => b.number)).toEqual([8]);
  expect((await listBills(db, bia, { mine: true })).map((b) => b.number)).toEqual([8]);
  expect((await listBills(db, bia, { mine: true }))[0].ownerName).toBe("Bia");
});

test("troca e remove o responsável", async () => {
  const r = await addTrackedBill(db, ana, sourceWith(found("alrs", "PL", 418, 2026)), { house: "alrs", refText: "PL 418/2026" });
  if (!r.ok) throw new Error("falhou");
  await setBillOwner(db, ana, r.billId, bia.id);
  expect((await db.select().from(bills))[0].ownerId).toBe(bia.id);
  await setBillOwner(db, ana, r.billId, null);
  expect((await db.select().from(bills))[0].ownerId).toBeNull();
});

test("importação: grava sem consultar a fonte, liga o responsável pelo e-mail e relata o que não achou", async () => {
  const report = await importBills(db, ana, [
    { house: "alrs", type: "PL", number: 1, year: 2026, ownerEmail: "bia@x.org" },
    { house: "alrs", type: "PL", number: 2, year: 2026, ownerEmail: "ninguem@x.org" },
  ]);
  expect(report).toEqual({ imported: 2, unknownOwners: ["ninguem@x.org"] });
  const all = (await db.select().from(bills)).sort((a, b) => a.number - b.number);
  expect(all.map((b) => b.ownerId)).toEqual([bia.id, null]);
  expect(all.map((b) => b.officialId)).toEqual([null, null]);
});

test("importação repetida não duplica nem apaga o que já existe", async () => {
  await addTrackedBill(db, ana, sourceWith(found("alrs", "PL", 1, 2026)), { house: "alrs", refText: "PL 1/2026", ownerId: ana.id });
  const report = await importBills(db, ana, [{ house: "alrs", type: "PL", number: 1, year: 2026 }]);
  expect(report.imported).toBe(1);
  const all = await db.select().from(bills);
  expect(all).toHaveLength(1);
  expect(all[0]).toMatchObject({ summary: "Ementa oficial", ownerId: ana.id });
});

test("ementas pendentes são preenchidas depois, até o limite por execução", async () => {
  await importBills(db, ana, [
    { house: "alrs", type: "PL", number: 1, year: 2026 },
    { house: "alrs", type: "PL", number: 2, year: 2026 },
    { house: "alrs", type: "PL", number: 3, year: 2026 },
  ]);
  const src = sourceWith(found("alrs", "PL", 0, 2026));
  expect(await refreshPendingBills(db, src, 2)).toEqual({ updated: 2, failed: 0, notFound: 0 });
  expect((await db.select().from(bills)).filter((b) => b.officialId === "oficial-1")).toHaveLength(2);
  expect(await refreshPendingBills(db, src, 2)).toEqual({ updated: 1, failed: 0, notFound: 0 });
  expect(await refreshPendingBills(db, src, 2)).toEqual({ updated: 0, failed: 0, notFound: 0 });
});

test("falha da fonte ao preencher pendentes é contada e não altera o projeto", async () => {
  await importBills(db, ana, [{ house: "alrs", type: "PL", number: 1, year: 2026 }]);
  expect(await refreshPendingBills(db, sourceWith({ ok: false, error: "HTTP 503" }), 5)).toEqual({ updated: 0, failed: 1, notFound: 0 });
  expect((await db.select().from(bills))[0].officialId).toBeNull();
});

test("projeto da planilha que a fonte não encontra fica marcado e sai da fila de tentativas", async () => {
  await importBills(db, ana, [{ house: "alrs", type: "PL", number: 481, year: 2026 }]);
  const src = sourceWith({ ok: false, error: "Projeto não encontrado na fonte oficial." });
  expect(await refreshPendingBills(db, src, 5)).toEqual({ updated: 0, failed: 0, notFound: 1 });
  const [row] = await db.select().from(bills);
  expect(row.notFoundAt).not.toBeNull();
  expect(await refreshPendingBills(db, src, 5)).toEqual({ updated: 0, failed: 0, notFound: 0 });
  expect(src.calls).toHaveLength(1);
  const [listed] = await listBills(db, ana, {});
  expect(listed.notFoundAt).not.toBeNull();
});
