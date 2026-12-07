import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, cmsActions, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { importCmsActions } from "@/lib/data/cms-actions-import";
import { groupProjects } from "@/lib/import/cms/projects";
import type { CmsAction } from "@/lib/import/cms/actions";
import { getTimeline } from "@/lib/data/timeline";

let db: Db;
let ana: User;
beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
});

const project = (o: Record<string, string>) =>
  groupProjects([{ ID_PROJETO: "P1", TIPO: "PL", NUMERO: "10", ANO: "2025", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "CONGRESSO", EMENTA: "x", ...o }])[0];

const action = (o: Partial<CmsAction> = {}): CmsAction => ({
  houseText: "CONGRESSO",
  type: "PL",
  number: 10,
  year: 2025,
  date: "2025-03-04",
  description: "Solicitação de voto em plenário",
  officialKind: "DEP",
  officialName: "Fulano de Tal",
  committee: "",
  pending: 0,
  yes: 1,
  no: 0,
  ...o,
});

async function bill(o: Partial<typeof bills.$inferInsert>) {
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 10, year: 2025, ...o }).returning();
  return b;
}

test("liga a ação ao projeto pelo código do CMS (casa CONGRESSO resolvida para a Câmara na importação)", async () => {
  const b = await bill({ cmsId: "P1" });
  const r = await importCmsActions(db, [action()], [project({})], { write: true });
  expect(r).toMatchObject({ total: 1, linked: 1, unlinked: [] });
  const [row] = await db.select().from(cmsActions);
  expect(row).toMatchObject({ billId: b.id, houseText: "CONGRESSO", actionDate: "2025-03-04", officialName: "Fulano de Tal", yes: 1 });
});

test("sem código do CMS, liga pela casa, tipo, número e ano", async () => {
  const b = await bill({ house: "alrs", number: 7 });
  await importCmsActions(db, [action({ houseText: "ASSEMBLEIA LEGISLATIVA", number: 7 })], [], { write: true });
  expect((await db.select().from(cmsActions))[0].billId).toBe(b.id);
});

test("casa diferente na exportação de projetos (ou vazia): liga pelo número, se só um projeto do CMS tem esse número", async () => {
  const b = await bill({ cmsId: "P1", house: "manual", type: "MAN", number: 3, year: 2026, manualKind: "infraestrutura" });
  await bill({ cmsId: "P2", house: "senado", number: 20 });
  await bill({ cmsId: "P3", house: "alrs", number: 20 });
  const projects = [
    project({ TIPO: "INFRAESTRUTURA", NUMERO: "126", ANO: "2026", "CASA LEGISLATIVA": "" }),
    project({ ID_PROJETO: "P2", NUMERO: "20", "CASA LEGISLATIVA": "" }),
    project({ ID_PROJETO: "P3", NUMERO: "20", "CASA LEGISLATIVA": "" }),
  ];
  const r = await importCmsActions(
    db,
    [action({ houseText: "ASSEMBLEIA LEGISLATIVA", type: "INFRAESTRUTURA", number: 126, year: 2026 }), action({ houseText: "CÂMARA DEPUTADOS", number: 20 })],
    projects,
    { write: true },
  );
  expect(r.linked).toBe(1);
  expect((await db.select().from(cmsActions)).map((a) => a.billId)).toEqual([b.id, null]);
});

test("ação de projeto que não está no RelGov fica guardada, sem projeto, e vai para o relatório", async () => {
  const r = await importCmsActions(db, [action({ type: "EVENTOS/REUNIÕES", number: 1 })], [], { write: true });
  expect(r.linked).toBe(0);
  expect(r.unlinked).toEqual([{ label: "CONGRESSO EVENTOS/REUNIÕES 1/2025", count: 1 }]);
  expect((await db.select().from(cmsActions))[0].billId).toBeNull();
});

test("importar de novo substitui (não duplica); simulação não grava nada", async () => {
  await bill({ cmsId: "P1" });
  await importCmsActions(db, [action(), action({ date: "2025-04-01" })], [project({})], { write: true });
  await importCmsActions(db, [action()], [project({})], { write: true });
  expect(await db.select().from(cmsActions)).toHaveLength(1);
  const sim = await importCmsActions(db, [action(), action(), action()], [project({})], { write: false });
  expect(sim.total).toBe(3);
  expect(await db.select().from(cmsActions)).toHaveLength(1);
});

test("as ações aparecem na linha do tempo do projeto, com parlamentar, comissão e resultado", async () => {
  const b = await bill({ cmsId: "P1" });
  await importCmsActions(db, [action({ committee: "CCJC", yes: 3, no: 1 }), action({ officialName: "", officialKind: "", description: "Enviado para a Assec", yes: 0 })], [project({})], { write: true });
  const events = (await getTimeline(db, ana, b.id)).filter((e) => e.kind === "cms");
  expect(events).toHaveLength(2);
  expect(events).toContainEqual({ kind: "cms", at: "2025-03-04T12:00:00-03:00", title: "Ação com DEP Fulano de Tal", body: "CCJC", text: "Solicitação de voto em plenário\nResultado: 3 sim, 1 não" });
  expect(events).toContainEqual({ kind: "cms", at: "2025-03-04T12:00:00-03:00", title: "Ação registrada no CMS antigo", text: "Enviado para a Assec" });
});
