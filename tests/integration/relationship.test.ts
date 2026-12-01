import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { contactParties, contacts, legislators, stakeholders, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { filterRelationship, listRelationship } from "@/lib/data/relationship";

const TODAY = "2026-12-01";
let db: Db;
let ana: User;
let bia: User;

beforeEach(async () => {
  db = await createTestDb();
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "team" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false, canApprove: false };
  bia = { id: b.id, email: b.email, name: b.name, role: "team", mustChangePassword: false, canApprove: false };
});

let n = 0;
async function leg(house: string, name: string, state = "RS", active = true) {
  const [row] = await db.insert(legislators).values({ house, officialId: String(++n), name, party: "PX", state, active }).returning();
  return row.id;
}
async function stk(name: string, active = true) {
  const [row] = await db.insert(stakeholders).values({ name, role: "Secretário", organization: "Governo", active }).returning();
  return row.id;
}
async function contact(date: string, who: { legislatorId?: string; stakeholderId?: string }[], opts: { status?: string; author?: User } = {}) {
  const [c] = await db
    .insert(contacts)
    .values({ authorId: (opts.author ?? ana).id, contactDate: date, content: "conversa", status: opts.status ?? "done" })
    .returning();
  await db.insert(contactParties).values(who.map((w) => ({ contactId: c.id, ...w })));
}

test("quem entra: ALRS, federais e senadores do RS, outro estado só com contato, stakeholders ativos", async () => {
  await leg("alrs", "Dep. Estadual");
  await leg("camara", "Dep. Federal RS");
  await leg("senado", "Sen. RS");
  await leg("camara", "Dep. SP sem contato", "SP");
  const sp = await leg("camara", "Dep. SP com contato", "SP");
  const saiu = await leg("alrs", "Dep. Saiu", "RS", false);
  await stk("Sec. Ativo");
  const inativo = await stk("Sec. Inativo", false);
  await contact("2026-11-01", [{ legislatorId: sp }, { legislatorId: saiu }, { stakeholderId: inativo }]);

  const names = (await listRelationship(db, ana, TODAY)).map((p) => p.name).sort();
  expect(names).toEqual(["Dep. Estadual", "Dep. Federal RS", "Dep. SP com contato", "Sec. Ativo", "Sen. RS"]);
});

test("último contato concluído vale; aberto e cancelado não contam; autor do último", async () => {
  const d = await leg("alrs", "Dep. A");
  await contact("2026-06-01", [{ legislatorId: d }], { author: bia });
  await contact("2026-09-01", [{ legislatorId: d }], { author: ana });
  await contact("2026-11-20", [{ legislatorId: d }], { status: "open" });
  await contact("2026-11-25", [{ legislatorId: d }], { status: "cancelled" });

  const [p] = await listRelationship(db, ana, TODAY);
  expect(p).toMatchObject({ lastDate: "2026-09-01", lastBy: "Ana", days: 91, group: "alrs", href: `/parlamentares/${d}`, photo: true });
});

test("duas pessoas no mesmo contato recebem a data; contato de hoje é 0 dia", async () => {
  const d = await leg("alrs", "Dep. A");
  const s = await stk("Sec. B");
  await contact(TODAY, [{ legislatorId: d }, { stakeholderId: s }]);
  const list = await listRelationship(db, ana, TODAY);
  expect(list.map((p) => p.days)).toEqual([0, 0]);
  expect(list.find((p) => p.id === s)).toMatchObject({ group: "stakeholder", href: `/stakeholders/${s}`, photo: false, sub: "Secretário · Governo" });
});

test("ordem: mais frio primeiro, sem contato no fim por nome", async () => {
  const a = await leg("alrs", "Dep. Recente");
  const b = await leg("alrs", "Dep. Antigo");
  await leg("alrs", "Dep. Zeta");
  await stk("Sec. Alfa");
  await contact("2026-11-20", [{ legislatorId: a }]);
  await contact("2026-03-01", [{ legislatorId: b }]);
  const names = (await listRelationship(db, ana, TODAY)).map((p) => p.name);
  expect(names).toEqual(["Dep. Antigo", "Dep. Recente", "Dep. Zeta", "Sec. Alfa"]);
});

test("mesmo número de dias: ordem por nome", async () => {
  const b = await leg("alrs", "Dep. Bravo");
  const a = await leg("alrs", "Dep. Alfa");
  await contact("2026-10-01", [{ legislatorId: b }, { legislatorId: a }]);
  expect((await listRelationship(db, ana, TODAY)).map((p) => p.name)).toEqual(["Dep. Alfa", "Dep. Bravo"]);
});

test("filtro por grupo e busca sem acento", async () => {
  await leg("alrs", "Dep. João");
  await leg("senado", "Sen. Maria");
  await stk("Sec. José");
  const list = await listRelationship(db, ana, TODAY);
  expect(filterRelationship(list, { group: "senado" }).map((p) => p.name)).toEqual(["Sen. Maria"]);
  expect(filterRelationship(list, { q: "joao" }).map((p) => p.name)).toEqual(["Dep. João"]);
  expect(filterRelationship(list, { group: "stakeholder", q: "JOSE" }).map((p) => p.name)).toEqual(["Sec. José"]);
  expect(filterRelationship(list, {})).toHaveLength(3);
});
