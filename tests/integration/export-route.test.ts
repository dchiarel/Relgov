import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, users } from "@/db/schema";
import { createSession } from "@/lib/auth/session";

let db: Db;
let cookie = "";
vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) }));

const { GET } = await import("@/app/(app)/exportar/[name]/route");
const call = () => GET(new Request("http://x/exportar/registros"), { params: Promise.resolve({ name: "registros" }) });

beforeEach(async () => {
  db = await createTestDb();
});

async function person(mustChangePassword: boolean) {
  const email = mustChangePassword ? "nova@x.org" : "ana@x.org";
  await db.insert(allowedEmails).values({ email, role: "team" });
  const [u] = await db.insert(users).values({ email, name: "P", role: "team", mustChangePassword }).returning();
  cookie = await createSession(db, u.id, new Date());
}

test("sem sessão: 401", async () => {
  cookie = "";
  expect((await call()).status).toBe(401);
});

test("com senha provisória ainda não trocada: 401, como nas telas", async () => {
  await person(true);
  expect((await call()).status).toBe(401);
});

test("pessoa ativa baixa a planilha", async () => {
  await person(false);
  const r = await call();
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/csv");
});
