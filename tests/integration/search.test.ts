import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { saveContact } from "@/lib/data/contacts";
import { globalSearch } from "@/lib/data/search";

let db: Db;
let ana: User;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  const [b] = await db.insert(bills).values({ house: "camara", type: "PEC", number: 8, year: 2025, summary: "Reduz a jornada de trabalho." }).returning();
  await db.insert(bills).values({ house: "alrs", type: "PL", number: 9, year: 2026, summary: "Outro assunto.", tracked: false });
  const [l] = await db.insert(legislators).values({ house: "alrs", officialId: "1", name: "Deputada Jornada Silva", party: "PX", state: "RS" }).returning();
  await saveContact(db, ana, { billIds: [b.id], parties: [{ legislatorId: l.id, viaAide: false }], date: "2026-11-10", content: "Conversa sobre a jornada no comércio.", status: "done" }, "2026-11-17");
});

test("uma busca acha projetos, parlamentares e registros", async () => {
  const r = await globalSearch(db, ana, "jornada");
  expect(r.bills.map((b) => b.label)).toEqual(["PEC 8/2025"]);
  expect(r.bills[0]).toMatchObject({ sub: "Reduz a jornada de trabalho.", origin: "Câmara" });
  expect(r.legislators.map((l) => [l.label, l.sub])).toEqual([["Deputada Jornada Silva", "PX · ALRS"]]);
  expect(r.contacts).toHaveLength(1);
  expect(r.contacts[0]).toMatchObject({ label: "10/11/2026 · PEC 8/2025", sub: "Conversa sobre a jornada no comércio." });
});

test("busca curta não procura nada; número acha o projeto", async () => {
  expect(await globalSearch(db, ana, "j")).toEqual({ bills: [], legislators: [], stakeholders: [], arguments: [], contacts: [] });
  expect((await globalSearch(db, ana, "PEC 8/2025")).bills.map((b) => b.label)).toEqual(["PEC 8/2025"]);
});
