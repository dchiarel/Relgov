import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, companies, users } from "@/db/schema";
import { createSession } from "@/lib/auth/session";
import { upsertCompany } from "@/lib/data/mobilization/companies";

let db: Db;
let cookie = "";
vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) }));

const { GET } = await import("@/app/(app)/mobilizacao/empresas/representa/route");

beforeEach(async () => {
  db = await createTestDb();
  cookie = "";
});

async function login(role: "admin" | "team", mustChangePassword = false) {
  const email = `${role}${mustChangePassword ? "-nova" : ""}@x.org`;
  await db.insert(allowedEmails).values({ email, role });
  const [u] = await db.insert(users).values({ email, name: "P", role, mustChangePassword }).returning();
  cookie = await createSession(db, u.id, new Date());
}

test("sem sessão: 401", async () => {
  expect((await GET()).status).toBe(401);
});

test("senha provisória: 401", async () => {
  await login("admin", true);
  expect((await GET()).status).toBe(401);
});

test("equipe sem ser administrador: 403", async () => {
  await login("team");
  expect((await GET()).status).toBe(403);
});

test("administrador baixa a planilha das empresas pendentes", async () => {
  await login("admin");
  await upsertCompany(db, { cnpj: "11222333000181", legalName: "Robô Ltda", origin: "whatsapp" });
  await db.update(companies).set({ pendingRepresentaSync: true });
  const r = await GET();
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/csv");
  expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="empresas-para-o-representa-\d{4}-\d{2}-\d{2}\.csv"/);
  expect(await r.text()).toContain("Robô Ltda");
});
