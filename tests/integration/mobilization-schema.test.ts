import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { eq } from "drizzle-orm";
import { bills, billInterests, companies, consents, companyPeople, deliveries, dispatches, users } from "@/db/schema";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

test("empresa: CNPJ é único", async () => {
  const base = { cnpj: "11222333000181", legalName: "Empresa A", origin: "manual" };
  const [c] = await db.insert(companies).values(base).returning();
  expect(c.status).toBe("nao_confirmado");
  expect(c.pendingRepresentaSync).toBe(false);
  await expect(db.insert(companies).values({ ...base, legalName: "Empresa B" })).rejects.toThrow();
});

test("interesse em projeto: relevância fora de 1 a 5 é recusada", async () => {
  const [c] = await db.insert(companies).values({ cnpj: "11222333000181", legalName: "A", origin: "manual" }).returning();
  const [b] = await db
    .insert(bills)
    .values({ house: "camara", type: "PL", number: 1, year: 2026 })
    .returning();
  await expect(db.insert(billInterests).values({ companyId: c.id, billId: b.id, following: true, relevance: 6, source: "manual" })).rejects.toThrow();
  await db.insert(billInterests).values({ companyId: c.id, billId: b.id, following: true, relevance: 5, source: "manual" });
});

test("envio: (disparo, pessoa, canal) é único", async () => {
  const [u] = await db.insert(users).values({ email: "a@x.org", name: "A", role: "team" }).returning();
  const [c] = await db.insert(companies).values({ cnpj: "11222333000181", legalName: "A", origin: "manual" }).returning();
  const [p] = await db.insert(companyPeople).values({ companyId: c.id, name: "Pessoa", origin: "manual" }).returning();
  const [d] = await db
    .insert(dispatches)
    .values({ channels: ["email"], audience: {}, body: "oi", createdBy: u.id, counts: {} })
    .returning();
  const row = { dispatchId: d.id, personId: p.id, companyId: c.id, channel: "email", token: "t1" };
  await db.insert(deliveries).values(row);
  await expect(db.insert(deliveries).values({ ...row, token: "t2" })).rejects.toThrow();
});

test("empresa com pessoa e consentimento não pode ser apagada (restrict)", async () => {
  const [c] = await db.insert(companies).values({ cnpj: "11222333000181", legalName: "A", origin: "manual" }).returning();
  const [p] = await db.insert(companyPeople).values({ companyId: c.id, name: "Pessoa", origin: "manual" }).returning();
  await db.insert(consents).values({ personId: p.id, channel: "email", granted: true, source: "manual", textVersion: "v1" });
  await expect(db.delete(companies).where(eq(companies.id, c.id))).rejects.toThrow();
  await expect(db.delete(companyPeople).where(eq(companyPeople.id, p.id))).rejects.toThrow();
});
