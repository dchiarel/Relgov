import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { setBillOwner, setBillPosition, trackBill, untrackBill } from "@/lib/data/bills";
import { markNoVote } from "@/lib/data/votes";

let db: Db;
let ana: User;
let billId: string;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  billId = (await db.insert(bills).values({ house: "alrs", type: "PL", number: 1, year: 2026 }).returning())[0].id;
});

// Valores forjados no formulário viram recusa, não erro de banco (página de erro 500).
test("identificadores malformados são recusados sem derrubar a página", async () => {
  expect(await markNoVote(db, ana, "nao-e-uuid", "adiado")).toEqual({ ok: false, error: "Item de pauta não encontrado." });
  expect(await setBillPosition(db, ana, "nao-e-uuid", "favor")).toEqual({ ok: false, error: "Projeto não encontrado." });
  await expect(setBillOwner(db, ana, billId, "nao-e-uuid")).resolves.toBeUndefined();
  await expect(setBillOwner(db, ana, "nao-e-uuid", null)).resolves.toBeUndefined();
  await expect(untrackBill(db, ana, "nao-e-uuid")).resolves.toBeUndefined();
  await expect(trackBill(db, ana, "nao-e-uuid")).resolves.toBeUndefined();
  expect((await db.select().from(bills))[0]).toMatchObject({ ownerId: null, tracked: true, position: "none" });
});
