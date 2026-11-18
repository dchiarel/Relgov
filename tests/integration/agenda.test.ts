import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { agendaItems, bills, collectorRuns, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { addManualAgendaItem, collectAgenda, lastCollectorRuns, listUpcomingAgenda, removeManualAgendaItem } from "@/lib/data/agenda";
import type { AgendaEntry, House, Source, SourceResult } from "@/lib/sources";

const TODAY = "2026-11-17";
let db: Db;
let ana: User;
let billId: string;

const src = (agenda: SourceResult<AgendaEntry[]>): Source => ({
  fetchBill: async () => ({ ok: false, error: "n/a" }),
  fetchLegislators: async () => ({ ok: false, error: "n/a" }),
  fetchAgenda: async () => agenda,
});
const empty = src({ ok: true, data: [] });
const sources = (over: Partial<Record<House, Source>>) => ({ alrs: empty, camara: empty, senado: empty, ...over });
const entry = (over: Partial<AgendaEntry> = {}): AgendaEntry => ({
  house: "camara",
  ref: { type: "PL", number: 1, year: 2026 },
  body: "Comissão de Finanças e Tributação",
  startsAt: "2026-11-19T09:00:00-03:00",
  rapporteur: "Dep. Relatora",
  sourceKey: "camara:77:PL-1-2026",
  ...over,
});

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2026, summary: "Ementa" }).returning();
  billId = b.id;
});

test("a coleta grava o item de projeto acompanhado", async () => {
  const r = await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  expect(r).toMatchObject({ added: 1, changed: 0, removed: 0, failures: [] });
  const [item] = await db.select().from(agendaItems);
  expect(item).toMatchObject({
    house: "camara",
    billId,
    body: "Comissão de Finanças e Tributação",
    rapporteur: "Dep. Relatora",
    source: "auto",
    sourceKey: "camara:77:PL-1-2026",
    status: "scheduled",
    notifiedSignature: null,
  });
  expect(item.startsAt.toISOString()).toBe("2026-11-19T12:00:00.000Z");
});

test("coletar de novo o mesmo item não duplica nem altera", async () => {
  const s = sources({ camara: src({ ok: true, data: [entry()] }) });
  await collectAgenda(db, s, TODAY);
  const r = await collectAgenda(db, s, "2026-11-18");
  expect(r).toMatchObject({ added: 0, changed: 0, removed: 0 });
  expect(await db.select().from(agendaItems)).toHaveLength(1);
});

test("mudança de data atualiza o item e a assinatura", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const [before] = await db.select().from(agendaItems);
  const r = await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry({ startsAt: "2026-11-20T10:00:00-03:00" })] }) }), TODAY);
  expect(r).toMatchObject({ added: 0, changed: 1 });
  const [after] = await db.select().from(agendaItems);
  expect(after.id).toBe(before.id);
  expect(after.signature).not.toBe(before.signature);
  expect(after.startsAt.toISOString()).toBe("2026-11-20T13:00:00.000Z");
});

test("item que sumiu da fonte fica como retirado; se voltar, volta a agendado", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  expect(await collectAgenda(db, sources({}), TODAY)).toMatchObject({ removed: 1 });
  expect((await db.select().from(agendaItems))[0].status).toBe("removed");
  expect(await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY)).toMatchObject({ added: 1 });
  expect((await db.select().from(agendaItems))[0].status).toBe("scheduled");
});

test("falha de uma Casa não retira os itens dela e fica registrada", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const r = await collectAgenda(db, sources({ camara: src({ ok: false, error: "HTTP 503" }) }), TODAY);
  expect(r.failures).toEqual([{ house: "camara", error: "HTTP 503" }]);
  expect((await db.select().from(agendaItems))[0].status).toBe("scheduled");
  const runs = await lastCollectorRuns(db, ana);
  expect(runs.camara).toMatchObject({ ok: false, message: "HTTP 503" });
  expect(runs.senado).toMatchObject({ ok: true });
  expect(await db.select().from(collectorRuns)).toHaveLength(6);
});

test("item passado não é retirado pela coleta de hoje", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry({ startsAt: "2026-11-17T09:00:00-03:00" })] }) }), TODAY);
  await collectAgenda(db, sources({}), "2026-11-18");
  expect((await db.select().from(agendaItems))[0].status).toBe("scheduled");
});

test("item lançado à mão: aparece na lista e nunca é retirado pela coleta", async () => {
  const r = await addManualAgendaItem(db, ana, { billId, body: "Comissão de Finanças (ALRS)", startsAt: "2026-11-19T09:00:00-03:00", rapporteur: "" }, TODAY);
  expect(r.ok).toBe(true);
  await collectAgenda(db, sources({}), TODAY);
  const [item] = await db.select().from(agendaItems);
  expect(item).toMatchObject({ source: "manual", status: "scheduled", createdBy: ana.id, rapporteur: null, house: "camara" });
  const list = await listUpcomingAgenda(db, ana, TODAY);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ billId, billNumber: 1, billType: "PL", body: "Comissão de Finanças (ALRS)", source: "manual" });
});

test("lançamento manual inválido é recusado", async () => {
  expect(await addManualAgendaItem(db, ana, { billId, body: " ", startsAt: "2026-11-19T09:00:00-03:00" }, TODAY)).toEqual({
    ok: false,
    errors: { body: "Informe onde: comissão, plenário, audiência ou reunião." },
  });
  expect(await addManualAgendaItem(db, ana, { billId, body: "CCJ", startsAt: "ontem" }, TODAY)).toEqual({ ok: false, errors: { startsAt: "Data e hora inválidas." } });
  expect(await addManualAgendaItem(db, ana, { billId, body: "CCJ", startsAt: "2026-11-16T09:00:00-03:00" }, TODAY)).toEqual({
    ok: false,
    errors: { startsAt: "A data já passou." },
  });
  expect(await addManualAgendaItem(db, ana, { billId: "00000000-0000-4000-8000-000000000000", body: "CCJ", startsAt: "2026-11-19T09:00:00-03:00" }, TODAY)).toEqual({
    ok: false,
    errors: { billId: "Projeto não encontrado." },
  });
  expect(await db.select().from(agendaItems)).toHaveLength(0);
});

test("retirar item manual marca como retirado; item automático não pode ser retirado à mão", async () => {
  const r = await addManualAgendaItem(db, ana, { billId, body: "CCJ", startsAt: "2026-11-19T09:00:00-03:00" }, TODAY);
  if (!r.ok) throw new Error("falhou");
  expect(await removeManualAgendaItem(db, ana, r.id)).toBe(true);
  expect((await db.select().from(agendaItems))[0].status).toBe("removed");

  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const auto = (await db.select().from(agendaItems)).find((i) => i.source === "auto")!;
  expect(await removeManualAgendaItem(db, ana, auto.id)).toBe(false);
});

test("a lista traz os próximos 14 dias em ordem, e os retirados só por 2 dias", async () => {
  await collectAgenda(
    db,
    sources({
      camara: src({
        ok: true,
        data: [
          entry({ sourceKey: "camara:1:PL-1-2026", startsAt: "2026-11-25T09:00:00-03:00" }),
          entry({ sourceKey: "camara:2:PL-1-2026", startsAt: "2026-11-18T09:00:00-03:00" }),
          entry({ sourceKey: "camara:3:PL-1-2026", startsAt: "2026-12-20T09:00:00-03:00" }),
        ],
      }),
    }),
    TODAY,
  );
  expect((await listUpcomingAgenda(db, ana, TODAY)).map((i) => i.sourceKey)).toEqual(["camara:2:PL-1-2026", "camara:1:PL-1-2026"]);

  // retira o do dia 18
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry({ sourceKey: "camara:1:PL-1-2026", startsAt: "2026-11-25T09:00:00-03:00" })] }) }), TODAY);
  const comRetirado = await listUpcomingAgenda(db, ana, TODAY);
  expect(comRetirado.map((i) => [i.sourceKey, i.status])).toEqual([
    ["camara:2:PL-1-2026", "removed"],
    ["camara:1:PL-1-2026", "scheduled"],
  ]);
  expect((await listUpcomingAgenda(db, ana, "2026-11-21")).map((i) => i.sourceKey)).toEqual(["camara:1:PL-1-2026"]);
});

test("projeto que deixou de ser acompanhado sai da tela Em pauta", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  await db.update(bills).set({ tracked: false });
  expect(await listUpcomingAgenda(db, ana, TODAY)).toEqual([]);
});
