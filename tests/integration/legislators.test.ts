import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { legislators } from "@/db/schema";
import { syncAllLegislators, syncLegislators } from "@/lib/data/legislators";
import type { House, Source, SourceLegislator } from "@/lib/sources";

const dep = (officialId: string, name: string, party = "PX"): SourceLegislator => ({
  house: "alrs",
  officialId,
  name,
  party,
  state: "RS",
});
const rows = async (db: Db) =>
  (await db.select().from(legislators)).sort((a, b) => a.officialId.localeCompare(b.officialId));

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

test("insere os parlamentares da fonte", async () => {
  await syncLegislators(db, "alrs", [dep("1", "Ana"), dep("2", "Bia")]);
  expect((await rows(db)).map((r) => [r.officialId, r.name, r.active])).toEqual([
    ["1", "Ana", true],
    ["2", "Bia", true],
  ]);
});

test("atualiza nome e partido sem trocar o id interno", async () => {
  await syncLegislators(db, "alrs", [dep("1", "Ana", "PX")]);
  const before = (await rows(db))[0];
  await syncLegislators(db, "alrs", [dep("1", "Ana Paula", "PY")]);
  const after = (await rows(db))[0];
  expect(after).toMatchObject({ id: before.id, name: "Ana Paula", party: "PY" });
});

test("quem saiu da lista fica inativo, e volta a ativo se reaparecer", async () => {
  await syncLegislators(db, "alrs", [dep("1", "Ana"), dep("2", "Bia")]);
  await syncLegislators(db, "alrs", [dep("1", "Ana")]);
  expect((await rows(db)).map((r) => r.active)).toEqual([true, false]);
  await syncLegislators(db, "alrs", [dep("1", "Ana"), dep("2", "Bia")]);
  expect((await rows(db)).map((r) => r.active)).toEqual([true, true]);
});

test("lista vazia não desativa ninguém", async () => {
  await syncLegislators(db, "alrs", [dep("1", "Ana")]);
  await syncLegislators(db, "alrs", []);
  expect((await rows(db))[0].active).toBe(true);
});

test("o mesmo identificador em Casas diferentes são pessoas diferentes", async () => {
  await syncLegislators(db, "alrs", [dep("1", "Ana")]);
  await syncLegislators(db, "senado", [{ house: "senado", officialId: "1", name: "Caio", party: "PZ", state: "SP" }]);
  expect(await rows(db)).toHaveLength(2);
});

test("Casa que falhou não desativa ninguém e as outras seguem", async () => {
  await syncLegislators(db, "senado", [{ house: "senado", officialId: "9", name: "Caio", party: "PZ", state: "SP" }]);
  const source = (house: House, result: Awaited<ReturnType<Source["fetchLegislators"]>>): Source => ({
    fetchBill: async () => ({ ok: false, error: "n/a" }),
    fetchAgenda: async () => ({ ok: false, error: "n/a" }),
    fetchLegislators: async () => result,
  });
  const report = await syncAllLegislators(db, {
    alrs: source("alrs", { ok: true, data: [dep("1", "Ana")] }),
    camara: source("camara", { ok: true, data: [] }),
    senado: source("senado", { ok: false, error: "HTTP 503" }),
  });
  expect(report).toEqual([
    { house: "alrs", ok: true, count: 1 },
    { house: "camara", ok: true, count: 0 },
    { house: "senado", ok: false, error: "HTTP 503" },
  ]);
  const all = await rows(db);
  expect(all.find((r) => r.house === "senado")?.active).toBe(true);
  expect(all.find((r) => r.house === "alrs")?.name).toBe("Ana");
});
