import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { agendaItems, bills, legislators, users, votes } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { addManualAgendaItem } from "@/lib/data/agenda";
import { setBillPosition } from "@/lib/data/bills";
import {
  adherenceBoard,
  getVoting,
  legislatorAdherence,
  listUnrecordedVotes,
  listVotingsForBill,
  markNoVote,
  saveVoting,
  updateVoting,
} from "@/lib/data/votes";
import type { VotingInput } from "@/lib/votes/validate";

const TODAY = "2026-11-17";
let db: Db;
let ana: User;
let bia: User;
let bill: string;
let bill2: string;
let l1: string;
let l2: string;
let l3: string;

beforeEach(async () => {
  db = await createTestDb();
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "admin" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "admin", mustChangePassword: false };
  bia = { id: b.id, email: b.email, name: b.name, role: "team", mustChangePassword: false };
  const bs = await db
    .insert(bills)
    .values([
      { house: "alrs", type: "PL", number: 418, year: 2026, ownerId: b.id },
      { house: "alrs", type: "PL", number: 99, year: 2026 },
    ])
    .returning();
  [bill, bill2] = bs.map((x) => x.id);
  const ls = await db
    .insert(legislators)
    .values([
      { house: "alrs", officialId: "1", name: "Dep. Ana Lima", party: "PA", state: "RS" },
      { house: "alrs", officialId: "2", name: "Dep. Bruno Reis", party: "PB", state: "RS" },
      { house: "alrs", officialId: "3", name: "Dep. Carla Dias", party: "PA", state: "RS" },
    ])
    .returning();
  [l1, l2, l3] = ls.map((x) => x.id);
});

const input = (over: Partial<VotingInput> = {}): VotingInput => ({
  billId: bill,
  votedOn: "2026-11-16",
  body: "Comissão de Finanças",
  subject: "Parecer do relator",
  orientation: "sim",
  result: "aprovado",
  symbolic: false,
  votes: [
    { legislatorId: l1, vote: "sim" },
    { legislatorId: l2, vote: "nao" },
  ],
  ...over,
});

// ---------- posição ----------

test("define a posição e guarda quem e quando", async () => {
  expect(await setBillPosition(db, ana, bill, "contra")).toEqual({ ok: true });
  const [b] = await db.select().from(bills).where(eq(bills.id, bill));
  expect(b).toMatchObject({ position: "contra", positionUpdatedBy: ana.id });
  expect(b.positionUpdatedAt).not.toBeNull();
});

test("posição inválida é recusada; o padrão é sem posição", async () => {
  expect(await setBillPosition(db, ana, bill, "talvez" as never)).toEqual({ ok: false, error: "Posição inválida." });
  expect((await db.select().from(bills).where(eq(bills.id, bill)))[0].position).toBe("none");
});

// ---------- votações ----------

test("grava a votação com os votos", async () => {
  const r = await saveVoting(db, ana, input(), TODAY);
  if (!r.ok) throw new Error(JSON.stringify(r));
  const v = await getVoting(db, ana, r.id);
  expect(v).toMatchObject({ billId: bill, votedOn: "2026-11-16", body: "Comissão de Finanças", orientation: "sim", result: "aprovado", createdBy: ana.id });
  expect(v!.votes.map((x) => [x.name, x.vote])).toEqual([
    ["Dep. Ana Lima", "sim"],
    ["Dep. Bruno Reis", "nao"],
  ]);
});

test("parlamentar repetido fica com o último voto marcado", async () => {
  const r = await saveVoting(db, ana, input({ votes: [{ legislatorId: l1, vote: "sim" }, { legislatorId: l1, vote: "nao" }] }), TODAY);
  if (!r.ok) throw new Error("falhou");
  const vs = await db.select().from(votes);
  expect(vs).toHaveLength(1);
  expect(vs[0].vote).toBe("nao");
});

test("votação inválida não grava nada", async () => {
  expect(await saveVoting(db, ana, input({ body: "" }), TODAY)).toEqual({ ok: false, errors: { body: "Informe a comissão ou o plenário." } });
  expect(await listVotingsForBill(db, ana, bill)).toEqual([]);
});

test("parlamentar inexistente não deixa votação pela metade", async () => {
  const r = await saveVoting(db, ana, input({ votes: [{ legislatorId: "00000000-0000-4000-8000-000000000000", vote: "sim" }] }), TODAY);
  expect(r.ok).toBe(false);
  expect(await listVotingsForBill(db, ana, bill)).toEqual([]);
});

test("editar troca os votos e mantém o vínculo com a pauta", async () => {
  const item = await addManualAgendaItem(db, ana, { billId: bill, body: "CCJ", startsAt: "2026-11-17T09:00:00-03:00" }, TODAY);
  if (!item.ok) throw new Error("falhou");
  const r = await saveVoting(db, ana, input({ agendaItemId: item.id }), TODAY);
  if (!r.ok) throw new Error("falhou");
  expect(await updateVoting(db, bia, r.id, input({ result: "rejeitado", votes: [{ legislatorId: l3, vote: "abstencao" }] }), TODAY)).toEqual({ ok: true, id: r.id });
  const v = await getVoting(db, ana, r.id);
  expect(v).toMatchObject({ result: "rejeitado", agendaItemId: item.id, updatedBy: bia.id });
  expect(v!.votes.map((x) => x.name)).toEqual(["Dep. Carla Dias"]);
  expect(await db.select().from(votes)).toHaveLength(1);
});

test("um item de pauta só pode ter uma votação", async () => {
  const item = await addManualAgendaItem(db, ana, { billId: bill, body: "CCJ", startsAt: "2026-11-17T09:00:00-03:00" }, TODAY);
  if (!item.ok) throw new Error("falhou");
  expect((await saveVoting(db, ana, input({ agendaItemId: item.id }), TODAY)).ok).toBe(true);
  expect(await saveVoting(db, ana, input({ agendaItemId: item.id }), TODAY)).toEqual({
    ok: false,
    errors: { _: "Este item de pauta já tem uma votação registrada." },
  });
});

test("item de pauta de outro projeto é recusado", async () => {
  const item = await addManualAgendaItem(db, ana, { billId: bill2, body: "CCJ", startsAt: "2026-11-17T09:00:00-03:00" }, TODAY);
  if (!item.ok) throw new Error("falhou");
  expect(await saveVoting(db, ana, input({ agendaItemId: item.id }), TODAY)).toEqual({ ok: false, errors: { _: "Item de pauta não encontrado para este projeto." } });
});

test("votações do projeto, mais recentes primeiro", async () => {
  await saveVoting(db, ana, input({ votedOn: "2026-11-10", body: "CCJ" }), TODAY);
  await saveVoting(db, ana, input({ votedOn: "2026-11-15", body: "Plenário" }), TODAY);
  expect((await listVotingsForBill(db, ana, bill)).map((v) => v.body)).toEqual(["Plenário", "CCJ"]);
});

// ---------- pendência de votos ----------

async function agendaAt(billId: string, startsAt: string) {
  const r = await addManualAgendaItem(db, ana, { billId, body: "CCJ", startsAt }, "2026-11-01");
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.id;
}

test("abre pendência quando a data da pauta passa", async () => {
  const past = await agendaAt(bill, "2026-11-16T09:00:00-03:00");
  await agendaAt(bill, "2026-11-17T09:00:00-03:00"); // hoje: ainda não
  await agendaAt(bill, "2026-11-20T09:00:00-03:00"); // futuro
  const list = await listUnrecordedVotes(db, ana, TODAY);
  expect(list.map((i) => i.id)).toEqual([past]);
  expect(list[0]).toMatchObject({ billId: bill, billType: "PL", billNumber: 418, body: "CCJ" });
});

test("a pendência some com a votação ligada ou com 'não houve votação'", async () => {
  const a = await agendaAt(bill, "2026-11-14T09:00:00-03:00");
  const b = await agendaAt(bill, "2026-11-15T09:00:00-03:00");
  await saveVoting(db, ana, input({ agendaItemId: a }), TODAY);
  expect(await markNoVote(db, ana, b, "adiado")).toEqual({ ok: true });
  expect(await listUnrecordedVotes(db, ana, TODAY)).toEqual([]);
  const [row] = await db.select().from(agendaItems).where(eq(agendaItems.id, b));
  expect(row).toMatchObject({ noVoteReason: "adiado", noVoteBy: ana.id });
});

test("motivo inválido é recusado", async () => {
  const a = await agendaAt(bill, "2026-11-14T09:00:00-03:00");
  expect(await markNoVote(db, ana, a, "preguiça" as never)).toEqual({ ok: false, error: "Motivo inválido." });
});

test("item retirado ou de projeto não acompanhado não abre pendência", async () => {
  const a = await agendaAt(bill, "2026-11-14T09:00:00-03:00");
  await db.update(agendaItems).set({ status: "removed" }).where(eq(agendaItems.id, a));
  await agendaAt(bill2, "2026-11-14T09:00:00-03:00");
  await db.update(bills).set({ tracked: false }).where(eq(bills.id, bill2));
  expect(await listUnrecordedVotes(db, ana, TODAY)).toEqual([]);
});

test("filtro por responsável inclui projetos sem responsável", async () => {
  await agendaAt(bill, "2026-11-14T09:00:00-03:00"); // responsável: Bia
  await agendaAt(bill2, "2026-11-14T09:00:00-03:00"); // sem responsável
  expect((await listUnrecordedVotes(db, bia, TODAY, { ownerId: bia.id })).map((i) => i.billNumber).sort((x, y) => x - y)).toEqual([99, 418]);
  expect((await listUnrecordedVotes(db, ana, TODAY, { ownerId: ana.id })).map((i) => i.billNumber)).toEqual([99]);
});

// ---------- aderência ----------

test("aderência do parlamentar, com a lista das votações", async () => {
  await saveVoting(db, ana, input({ orientation: "sim", votes: [{ legislatorId: l1, vote: "sim" }] }), TODAY);
  await saveVoting(db, ana, input({ orientation: "nao", votes: [{ legislatorId: l1, vote: "sim" }] }), TODAY);
  await saveVoting(db, ana, input({ orientation: "liberado", votes: [{ legislatorId: l1, vote: "sim" }] }), TODAY);
  await saveVoting(db, ana, input({ orientation: "sim", votes: [{ legislatorId: l1, vote: "ausente" }] }), TODAY);
  const r = await legislatorAdherence(db, ana, l1);
  expect(r.summary).toEqual({ aligned: 1, counted: 2 });
  expect(r.votes).toHaveLength(4);
  expect(r.votes[0]).toMatchObject({ billType: "PL", billNumber: 418, body: "Comissão de Finanças" });
});

test("quadro geral: filtros por Casa e partido, ordenado pela aderência", async () => {
  await saveVoting(
    db,
    ana,
    input({
      orientation: "sim",
      votes: [
        { legislatorId: l1, vote: "sim" },
        { legislatorId: l2, vote: "nao" },
        { legislatorId: l3, vote: "sim" },
      ],
    }),
    TODAY,
  );
  await saveVoting(db, ana, input({ orientation: "sim", votes: [{ legislatorId: l3, vote: "nao" }] }), TODAY);
  const all = await adherenceBoard(db, ana, {});
  expect(all.map((r) => [r.name, r.aligned, r.counted])).toEqual([
    ["Dep. Ana Lima", 1, 1],
    ["Dep. Carla Dias", 1, 2],
    ["Dep. Bruno Reis", 0, 1],
  ]);
  expect((await adherenceBoard(db, ana, { party: "PA" })).map((r) => r.name)).toEqual(["Dep. Ana Lima", "Dep. Carla Dias"]);
  expect(await adherenceBoard(db, ana, { house: "camara" })).toEqual([]);
});

test("editar não muda o projeto da votação", async () => {
  const r = await saveVoting(db, ana, input(), TODAY);
  if (!r.ok) throw new Error("falhou");
  expect((await updateVoting(db, ana, r.id, input({ billId: bill2 }), TODAY)).ok).toBe(true);
  expect((await getVoting(db, ana, r.id))!.billId).toBe(bill);
});

test("pendências de um projeto só", async () => {
  const a = await agendaAt(bill, "2026-11-14T09:00:00-03:00");
  await agendaAt(bill2, "2026-11-14T09:00:00-03:00");
  expect((await listUnrecordedVotes(db, ana, TODAY, { billId: bill })).map((i) => i.id)).toEqual([a]);
});
