import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { listBills } from "@/lib/data/bills";
import { globalSearch } from "@/lib/data/search";

let db: Db;
let ana: User;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
});

test("o nome curto do projeto entra na busca da lista e na busca rápida", async () => {
  await db.insert(bills).values({ house: "camara", type: "PEC", number: 8, year: 2025, nickname: "Escala 6x1", summary: "Altera a jornada." });
  expect((await listBills(db, ana, { q: "6x1" })).map((b) => b.nickname)).toEqual(["Escala 6x1"]);
  expect((await globalSearch(db, ana, "escala")).bills.map((b) => b.label)).toEqual(["PEC 8/2025"]);
});

test("o código do CMS é único", async () => {
  await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2025, cmsId: "ABC" });
  await expect(db.insert(bills).values({ house: "camara", type: "PL", number: 2, year: 2025, cmsId: "ABC" })).rejects.toThrow();
});
