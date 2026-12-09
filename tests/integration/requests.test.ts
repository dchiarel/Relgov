import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, cmsActions, legislators, stakeholders, users, votes, votings } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { saveContact, setRequestResult } from "@/lib/data/contacts";
import type { ContactInput } from "@/lib/contacts/validate";
import { linkCmsRequests, listAwaitingRequests, personRequestTally, requestStats, voteRequestSuggestions } from "@/lib/data/requests";
import { eq } from "drizzle-orm";

const TODAY = "2026-12-09";
const PERIOD = { from: "2026-01-01", to: "2026-12-31" };
let db: Db;
let ana: User;
let bill: string;
let fred: string;
let camara: string;
let sh: string;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  [{ id: bill }] = await db.insert(bills).values({ house: "alrs", type: "PL", number: 418, year: 2026 }).returning();
  const ls = await db
    .insert(legislators)
    .values([
      { house: "alrs", officialId: "1", name: "Frederico Antunes", party: "PP", state: "RS" },
      { house: "camara", officialId: "2", name: "Afonso Hamm", party: "PP", state: "RS" },
    ])
    .returning();
  [fred, camara] = ls.map((x) => x.id);
  [{ id: sh }] = await db.insert(stakeholders).values({ name: "Maria Prefeita", role: "Prefeita" }).returning();
});

/** Registro com pedido; `results` na ordem das pessoas. Devolve os ids das linhas de pessoa. */
async function pedido(kind: ContactInput["requestKind"], parties: ContactInput["parties"], date = "2026-06-01") {
  const r = await saveContact(db, ana, { billIds: [bill], parties, date, content: "Pedido.", requestKind: kind }, TODAY);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.id;
}

const cms = (over: Partial<typeof cmsActions.$inferInsert>) =>
  db.insert(cmsActions).values({ houseText: "ASSEMBLEIA LEGISLATIVA", type: "PL", number: 1, year: 2026, actionDate: "2026-05-01", description: "Solicitação de voto em plenário", ...over });

test("taxa soma registros e CMS no período", async () => {
  await pedido("voto_comissao", [{ legislatorId: fred, viaAide: false, result: "atendeu" }]);
  await pedido("voto_comissao", [{ legislatorId: camara, viaAide: false, result: "atendeu" }]);
  await pedido("vista", [{ legislatorId: fred, viaAide: false, result: "nao_atendeu" }]);
  await cms({ yes: 1 });
  await cms({ yes: 1, actionDate: "2025-05-01" });
  await linkCmsRequests(db);
  const s = await requestStats(db, ana, PERIOD);
  expect(s.total).toEqual({ yes: 3, no: 1, pending: 0 });
});

test("por tipo: cada tipo com suas contagens, sem tipos vazios", async () => {
  await pedido("voto_comissao", [{ legislatorId: fred, viaAide: false, result: "atendeu" }]);
  await pedido("vista", [{ legislatorId: fred, viaAide: false }]);
  await cms({ no: 2, description: "Solicitação de voto em plenário" });
  await linkCmsRequests(db);
  const s = await requestStats(db, ana, PERIOD);
  expect(s.byKind).toEqual([
    { kind: "voto_comissao", yes: 1, no: 0, pending: 0 },
    { kind: "voto_plenario", yes: 0, no: 2, pending: 0 },
    { kind: "vista", yes: 0, no: 0, pending: 1 },
  ]);
});

test("pessoa sem cadastro só na geral; filtro de Casa tira stakeholder e outro", async () => {
  await pedido("evento", [
    { legislatorId: fred, viaAide: false, result: "atendeu" },
    { stakeholderId: sh, viaAide: false, result: "atendeu" },
    { otherName: "Secretário X", otherRole: "", result: "nao_atendeu" },
  ]);
  const all = await requestStats(db, ana, PERIOD);
  expect(all.total).toEqual({ yes: 2, no: 1, pending: 0 });
  expect(all.byPerson.map((p) => p.name).sort()).toEqual(["Frederico Antunes", "Maria Prefeita"]);
  const alrs = await requestStats(db, ana, { ...PERIOD, house: "alrs" });
  expect(alrs.total).toEqual({ yes: 1, no: 0, pending: 0 });
  expect(alrs.byPerson.map((p) => p.name)).toEqual(["Frederico Antunes"]);
});

test("liga ação do CMS de um parlamentar só, pelo nome dobrado", async () => {
  await cms({ yes: 1, officialKind: "DEP E", officialName: "Dep. FREDERICO ANTUNES" });
  expect(await linkCmsRequests(db)).toEqual({ classified: 1, linked: 1 });
  const [row] = await db.select().from(cmsActions);
  expect(row.legislatorId).toBe(fred);
  expect(row.requestKind).toBe("voto_plenario");
  const s = await requestStats(db, ana, PERIOD);
  expect(s.byPerson).toEqual([expect.objectContaining({ legislatorId: fred, yes: 1, no: 0, pending: 0, fromCms: 1 })]);
  expect(await personRequestTally(db, ana, { legislatorId: fred })).toEqual({ yes: 1, no: 0, pending: 0 });
});

test("homônimos e ações com várias pessoas não são ligados, mas contam na geral", async () => {
  await db.insert(legislators).values({ house: "alrs", officialId: "9", name: "Frederico  Antunes", party: "PX", state: "RS" });
  await cms({ yes: 1, officialKind: "DEP E", officialName: "Frederico Antunes" });
  await cms({ yes: 20, no: 11, officialKind: "DEP E", officialName: "Afonso Hamm" });
  await cms({ yes: 1, officialKind: "DEP", officialName: "Frederico Antunes" });
  expect(await linkCmsRequests(db)).toEqual({ classified: 3, linked: 0 });
  const s = await requestStats(db, ana, PERIOD);
  expect(s.total).toEqual({ yes: 22, no: 11, pending: 0 });
  expect(s.byPerson).toEqual([]);
});

test("linkCmsRequests é idempotente", async () => {
  await cms({ yes: 1, officialKind: "DEP E", officialName: "Frederico Antunes" });
  await cms({ pending: 1, officialKind: "DEP", officialName: "Afonso Hamm", houseText: "CÂMARA DEPUTADOS" });
  const first = await linkCmsRequests(db);
  expect(first).toEqual({ classified: 2, linked: 2 });
  expect(await linkCmsRequests(db)).toEqual(first);
});

test("fila de aguardando, do mais antigo para o mais novo", async () => {
  const novo = await pedido("vista", [{ legislatorId: fred, viaAide: false }], "2026-08-01");
  await pedido("vista", [{ legislatorId: camara, viaAide: false }], "2026-03-01");
  await pedido("vista", [{ legislatorId: fred, viaAide: false, result: "atendeu" }], "2026-01-01");
  const fila = await listAwaitingRequests(db, ana);
  expect(fila.map((f) => f.personName)).toEqual(["Afonso Hamm", "Frederico Antunes"]);
  expect(fila[1]).toMatchObject({ contactId: novo, kind: "vista", billLabel: "PL 418/2026", authorName: "Ana", authorId: ana.id });
  expect(await setRequestResult(db, ana, fila[0].partyId, "atendeu")).toBe(true);
  expect((await listAwaitingRequests(db, ana)).length).toBe(1);
});

test("CMS sem parlamentar ligado entra no filtro de Casa pela casa da ação", async () => {
  await cms({ yes: 2, no: 1, houseText: "CÂMARA DEPUTADOS" });
  await cms({ yes: 5, houseText: "CÂMARA DE VEREADORES" });
  expect((await requestStats(db, ana, { ...PERIOD, house: "camara" })).total).toEqual({ yes: 2, no: 1, pending: 0 });
  expect((await requestStats(db, ana, PERIOD)).total).toEqual({ yes: 7, no: 1, pending: 0 });
  // Ações sem contagem não são pedidos.
  await db.update(cmsActions).set({ yes: 0, no: 0, pending: 0 }).where(eq(cmsActions.yes, 5));
  expect((await requestStats(db, ana, PERIOD)).total).toEqual({ yes: 2, no: 1, pending: 0 });
});

/** Votação do projeto com o voto do Frederico. */
async function votacao(votedOn: string, orientation: string, vote: string) {
  const [v] = await db.insert(votings).values({ billId: bill, votedOn, body: "CCJ", orientation, result: "aprovado" }).returning();
  await db.insert(votes).values({ votingId: v.id, legislatorId: fred, vote });
  return v.id;
}

test("sugestão: voto igual à orientação atendeu, contrário não atendeu, vale a mais recente", async () => {
  await pedido("voto_comissao", [{ legislatorId: fred, viaAide: false }], "2026-06-01");
  await votacao("2026-06-10", "sim", "nao");
  const last = await votacao("2026-06-20", "sim", "sim");
  const [s] = await voteRequestSuggestions(db, ana, bill);
  expect(s).toMatchObject({ suggestion: "atendeu", votingId: last, votedOn: "2026-06-20", vote: "sim", orientation: "sim", personName: "Frederico Antunes", kind: "voto_comissao", authorName: "Ana" });
});

test("sugestão: voto contrário à orientação não atendeu", async () => {
  await pedido("voto_plenario", [{ legislatorId: fred, viaAide: false }], "2026-06-01");
  await votacao("2026-06-10", "nao", "sim");
  expect((await voteRequestSuggestions(db, ana, bill)).map((s) => s.suggestion)).toEqual(["nao_atendeu"]);
});

test.each([
  ["voto antes do pedido", "2026-05-30", "sim", "sim"],
  ["abstenção", "2026-06-10", "sim", "abstencao"],
  ["ausente", "2026-06-10", "sim", "ausente"],
  ["orientação liberado", "2026-06-10", "liberado", "sim"],
])("sem sugestão: %s", async (_name, date, orientation, vote) => {
  await pedido("voto_comissao", [{ legislatorId: fred, viaAide: false }], "2026-06-01");
  await votacao(date, orientation, vote);
  expect(await voteRequestSuggestions(db, ana, bill)).toEqual([]);
});

test("sem sugestão para pedido já respondido ou que não é de voto", async () => {
  await pedido("voto_comissao", [{ legislatorId: fred, viaAide: false, result: "nao_atendeu" }], "2026-06-01");
  await pedido("vista", [{ legislatorId: fred, viaAide: false }], "2026-06-01");
  await votacao("2026-06-10", "sim", "sim");
  expect(await voteRequestSuggestions(db, ana, bill)).toEqual([]);
});

test("fila de aguardando respeita Casa, período e pessoa", async () => {
  await pedido("vista", [{ legislatorId: fred, viaAide: false }, { stakeholderId: sh, viaAide: false }, { otherName: "Fulano", otherRole: "" }], "2026-06-01");
  await pedido("vista", [{ legislatorId: camara, viaAide: false }], "2025-06-01");
  expect((await listAwaitingRequests(db, ana)).length).toBe(4);
  expect((await listAwaitingRequests(db, ana, { house: "alrs" })).map((f) => f.personName)).toEqual(["Frederico Antunes"]);
  expect((await listAwaitingRequests(db, ana, PERIOD)).map((f) => f.personName).sort()).toEqual(["Frederico Antunes", "Fulano", "Maria Prefeita"]);
  expect((await listAwaitingRequests(db, ana, { stakeholderId: sh })).map((f) => f.personName)).toEqual(["Maria Prefeita"]);
});

test("pendentes do CMS ficam separados e o filtro por pessoa vale para a taxa", async () => {
  await pedido("vista", [{ legislatorId: fred, viaAide: false }, { legislatorId: camara, viaAide: false, result: "atendeu" }]);
  await cms({ pending: 4 });
  const s = await requestStats(db, ana, PERIOD);
  expect(s.total.pending).toBe(5);
  expect(s.pendingFromCms).toBe(4);
  const p = await requestStats(db, ana, { ...PERIOD, legislatorId: camara });
  expect(p.total).toEqual({ yes: 1, no: 0, pending: 0 });
  expect(p.byPerson.map((x) => x.name)).toEqual(["Afonso Hamm"]);
});

test("registro cancelado não conta na taxa, na fila nem na sugestão", async () => {
  const r = await saveContact(
    db,
    ana,
    { billIds: [bill], parties: [{ legislatorId: fred, viaAide: false }], date: "2026-06-01", content: "Reunião desmarcada.", requestKind: "voto_comissao", status: "cancelled" },
    TODAY,
  );
  expect(r.ok).toBe(true);
  await votacao("2026-06-10", "sim", "sim");
  expect((await requestStats(db, ana, PERIOD)).total).toEqual({ yes: 0, no: 0, pending: 0 });
  expect(await listAwaitingRequests(db, ana)).toEqual([]);
  expect(await voteRequestSuggestions(db, ana, bill)).toEqual([]);
  expect(await personRequestTally(db, ana, { legislatorId: fred })).toEqual({ yes: 0, no: 0, pending: 0 });
});
