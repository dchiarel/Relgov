import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, bills, legislators, users, votes, votings } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { adherence } from "@/lib/votes/adherence";
import { NO_VOTE_REASONS, type NoVoteReason, type Orientation, type Result, type Vote } from "@/lib/votes/position";
import { validateVoting, type VotingInput } from "@/lib/votes/validate";
import type { House } from "@/lib/sources/types";
import { isUuid } from "@/lib/ids";

type SaveResult = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

const startOfDay = (isoDate: string) => new Date(`${isoDate}T00:00:00-03:00`);

/** O último voto marcado para cada parlamentar vale. */
function dedupeVotes(list: VotingInput["votes"]) {
  const map = new Map<string, Vote>();
  for (const v of list) map.set(v.legislatorId, v.vote);
  return [...map.entries()].map(([legislatorId, vote]) => ({ legislatorId, vote }));
}

async function checkAgendaItem(db: Db, input: VotingInput, ignoreVotingId?: string): Promise<string | null> {
  if (!input.agendaItemId) return null;
  const [item] = await db
    .select({ id: agendaItems.id })
    .from(agendaItems)
    .where(and(eq(agendaItems.id, input.agendaItemId), eq(agendaItems.billId, input.billId)));
  if (!item) return "Item de pauta não encontrado para este projeto.";
  const [taken] = await db.select({ id: votings.id }).from(votings).where(eq(votings.agendaItemId, input.agendaItemId));
  if (taken && taken.id !== ignoreVotingId) return "Este item de pauta já tem uma votação registrada.";
  return null;
}

/** Os votos têm de ser de parlamentares da Casa do projeto; projeto manual não tem parlamentares. */
async function checkVoteHouses(db: Db, input: VotingInput): Promise<string | null> {
  if (input.votes.length === 0) return null;
  const [bill] = await db.select({ house: bills.house }).from(bills).where(eq(bills.id, input.billId));
  if (!bill) return "Projeto não encontrado.";
  if (bill.house === "manual") return "Projeto manual não tem parlamentares: registre só o resultado.";
  const ids = [...new Set(input.votes.map((v) => v.legislatorId))];
  const rows = await db.select({ house: legislators.house }).from(legislators).where(inArray(legislators.id, ids));
  if (rows.length !== ids.length || rows.some((r) => r.house !== bill.house)) return "Há parlamentar de outra Casa entre os votos.";
  return null;
}

function fields(input: VotingInput) {
  return {
    billId: input.billId,
    agendaItemId: input.agendaItemId || null,
    votedOn: input.votedOn,
    body: input.body.trim(),
    subject: input.subject.trim(),
    orientation: input.orientation,
    result: input.result,
    symbolic: input.symbolic,
  };
}

const LINK_ERROR = { ok: false as const, errors: { _: "Projeto ou parlamentar não encontrado. Atualize a página e tente de novo." } };

export async function saveVoting(db: Db, user: User, input: VotingInput, today: string): Promise<SaveResult> {
  const valid = validateVoting(input, today);
  if (!valid.ok) return valid;
  const voteProblem = await checkVoteHouses(db, input);
  if (voteProblem) return { ok: false, errors: { votes: voteProblem } };
  const agendaProblem = await checkAgendaItem(db, input);
  if (agendaProblem) return { ok: false, errors: { _: agendaProblem } };
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(votings)
        .values({ ...fields(input), createdBy: user.id, updatedBy: user.id })
        .returning({ id: votings.id });
      const list = dedupeVotes(input.votes);
      if (list.length) await tx.insert(votes).values(list.map((v) => ({ votingId: row.id, ...v })));
      return { ok: true as const, id: row.id };
    });
  } catch (err) {
    console.error("Falha ao gravar a votação:", err);
    return LINK_ERROR;
  }
}

/** Qualquer pessoa da equipe edita uma votação: ela registra um fato público, não uma opinião pessoal. */
export async function updateVoting(db: Db, user: User, id: string, rawInput: VotingInput, today: string): Promise<SaveResult> {
  const [existing] = await db.select({ id: votings.id, billId: votings.billId }).from(votings).where(eq(votings.id, id));
  if (!existing) return { ok: false, errors: { _: "Votação não encontrada." } };
  // O projeto de uma votação não muda na edição, seja qual for o valor enviado.
  const input = { ...rawInput, billId: existing.billId };
  const valid = validateVoting(input, today);
  if (!valid.ok) return valid;
  const voteProblem = await checkVoteHouses(db, input);
  if (voteProblem) return { ok: false, errors: { votes: voteProblem } };
  const agendaProblem = await checkAgendaItem(db, input, id);
  if (agendaProblem) return { ok: false, errors: { _: agendaProblem } };
  // Sem agendaItemId na edição, o vínculo com o item de pauta é mantido.
  const all = fields(input);
  const changes = input.agendaItemId === undefined ? { ...all, agendaItemId: undefined } : all;
  try {
    return await db.transaction(async (tx) => {
      await tx
        .update(votings)
        .set({ ...changes, updatedBy: user.id, updatedAt: sql`now()` })
        .where(eq(votings.id, id));
      await tx.delete(votes).where(eq(votes.votingId, id));
      const list = dedupeVotes(input.votes);
      if (list.length) await tx.insert(votes).values(list.map((v) => ({ votingId: id, ...v })));
      return { ok: true as const, id };
    });
  } catch (err) {
    console.error("Falha ao atualizar a votação:", err);
    return LINK_ERROR;
  }
}

export type VotingView = {
  id: string;
  billId: string;
  agendaItemId: string | null;
  votedOn: string;
  body: string;
  subject: string;
  orientation: Orientation;
  result: Result;
  symbolic: boolean;
  createdBy: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
  updatedAt: Date;
  votes: { legislatorId: string; name: string; party: string; house: string; vote: Vote }[];
  summary: { aligned: number; counted: number };
};

async function loadVotings(db: Db, ids: string[]): Promise<VotingView[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ v: votings, editor: users.name })
    .from(votings)
    .leftJoin(users, eq(users.id, votings.updatedBy))
    .where(inArray(votings.id, ids));
  const voteRows = await db
    .select({ votingId: votes.votingId, legislatorId: votes.legislatorId, vote: votes.vote, name: legislators.name, party: legislators.party, house: legislators.house })
    .from(votes)
    .innerJoin(legislators, eq(legislators.id, votes.legislatorId))
    .where(inArray(votes.votingId, ids))
    .orderBy(asc(legislators.name));
  const byId = new Map<string, VotingView>();
  for (const { v, editor } of rows) {
    byId.set(v.id, {
      id: v.id,
      billId: v.billId,
      agendaItemId: v.agendaItemId,
      votedOn: v.votedOn,
      body: v.body,
      subject: v.subject,
      orientation: v.orientation as Orientation,
      result: v.result as Result,
      symbolic: v.symbolic,
      createdBy: v.createdBy,
      updatedBy: v.updatedBy,
      updatedByName: editor,
      updatedAt: v.updatedAt,
      votes: [],
      summary: { aligned: 0, counted: 0 },
    });
  }
  for (const { votingId, ...r } of voteRows) byId.get(votingId)?.votes.push({ ...r, vote: r.vote as Vote });
  for (const v of byId.values()) v.summary = adherence(v.votes.map((x) => ({ orientation: v.orientation, vote: x.vote, symbolic: v.symbolic })));
  return ids.map((id) => byId.get(id)).filter((v): v is VotingView => !!v);
}

export async function getVoting(db: Db, _user: User, id: string): Promise<VotingView | null> {
  return (await loadVotings(db, [id]))[0] ?? null;
}

export async function listVotingsForBill(db: Db, _user: User, billId: string): Promise<VotingView[]> {
  const rows = await db
    .select({ id: votings.id })
    .from(votings)
    .where(eq(votings.billId, billId))
    .orderBy(desc(votings.votedOn), desc(votings.createdAt));
  return loadVotings(
    db,
    rows.map((r) => r.id),
  );
}

export type UnrecordedItem = {
  id: string;
  billId: string;
  billType: string;
  billNumber: number;
  billYear: number;
  house: string;
  body: string;
  startsAt: Date;
};

/**
 * Pendências "votos não registrados": itens de pauta de projetos acompanhados cuja data já passou,
 * ainda agendados, sem votação ligada e sem "não houve votação".
 * Com ownerId: os do responsável e os dos projetos sem responsável.
 */
export async function listUnrecordedVotes(
  db: Db,
  _user: User | null,
  today: string,
  opts: { ownerId?: string; billId?: string } = {},
): Promise<UnrecordedItem[]> {
  const conds = [
    eq(bills.tracked, true),
    // Projetos manuais (MAN) ficam fora da pendência de votos e do lembrete.
    ne(bills.house, "manual"),
    eq(agendaItems.status, "scheduled"),
    lt(agendaItems.startsAt, startOfDay(today)),
    isNull(agendaItems.noVoteReason),
    isNull(votings.id),
  ];
  if (opts.ownerId) conds.push(or(eq(bills.ownerId, opts.ownerId), isNull(bills.ownerId))!);
  if (opts.billId) conds.push(eq(bills.id, opts.billId));
  return db
    .select({
      id: agendaItems.id,
      billId: bills.id,
      billType: bills.type,
      billNumber: bills.number,
      billYear: bills.year,
      house: agendaItems.house,
      body: agendaItems.body,
      startsAt: agendaItems.startsAt,
    })
    .from(agendaItems)
    .innerJoin(bills, eq(bills.id, agendaItems.billId))
    .leftJoin(votings, eq(votings.agendaItemId, agendaItems.id))
    .where(and(...conds))
    .orderBy(asc(agendaItems.startsAt));
}

/** Pendências agrupadas por destinatário, para o lembrete semanal. Chamada só pelo cron. */
export async function listUnrecordedVotesWithOwners(db: Db, today: string) {
  const items = await listUnrecordedVotes(db, null, today);
  if (items.length === 0) return [];
  const owners = await db
    .select({ billId: bills.id, ownerEmail: users.email })
    .from(bills)
    .leftJoin(users, eq(users.id, bills.ownerId))
    .where(
      inArray(
        bills.id,
        items.map((i) => i.billId),
      ),
    );
  const ownerOf = new Map(owners.map((o) => [o.billId, o.ownerEmail]));
  return items.map((i) => ({ ...i, ownerEmail: ownerOf.get(i.billId) ?? null }));
}

export async function markNoVote(db: Db, user: User, agendaItemId: string, reason: NoVoteReason): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(agendaItemId)) return { ok: false, error: "Item de pauta não encontrado." };
  if (!NO_VOTE_REASONS.includes(reason)) return { ok: false, error: "Motivo inválido." };
  await db.update(agendaItems).set({ noVoteReason: reason, noVoteBy: user.id, noVoteAt: new Date() }).where(eq(agendaItems.id, agendaItemId));
  return { ok: true };
}

export async function getAgendaItemForVoting(db: Db, _user: User, id: string) {
  const [row] = await db
    .select({ id: agendaItems.id, billId: agendaItems.billId, body: agendaItems.body, startsAt: agendaItems.startsAt })
    .from(agendaItems)
    .where(eq(agendaItems.id, id));
  return row ?? null;
}

export type LegislatorVote = {
  votingId: string;
  billId: string;
  billType: string;
  billNumber: number;
  billYear: number;
  votedOn: string;
  body: string;
  subject: string;
  orientation: Orientation;
  symbolic: boolean;
  vote: Vote;
};

/** Aderência de um parlamentar, com as votações em que ele tem voto registrado. */
export async function legislatorAdherence(db: Db, _user: User, legislatorId: string) {
  const rows = await db
    .select({
      votingId: votings.id,
      billId: bills.id,
      billType: bills.type,
      billNumber: bills.number,
      billYear: bills.year,
      votedOn: votings.votedOn,
      body: votings.body,
      subject: votings.subject,
      orientation: votings.orientation,
      symbolic: votings.symbolic,
      vote: votes.vote,
    })
    .from(votes)
    .innerJoin(votings, eq(votings.id, votes.votingId))
    .innerJoin(bills, eq(bills.id, votings.billId))
    .where(eq(votes.legislatorId, legislatorId))
    .orderBy(desc(votings.votedOn), desc(votings.createdAt));
  const list = rows.map((r) => ({ ...r, orientation: r.orientation as Orientation, vote: r.vote as Vote })) satisfies LegislatorVote[];
  return { summary: adherence(list), votes: list };
}

export type BoardRow = { legislatorId: string; name: string; party: string; state: string; house: string; aligned: number; counted: number };

/**
 * Quadro geral: só parlamentares com ao menos um voto que entra na conta.
 * Ordem: maior aderência primeiro; empate, mais votações contadas; depois nome.
 */
export async function adherenceBoard(db: Db, _user: User, opts: { house?: House; party?: string }): Promise<BoardRow[]> {
  const conds = [];
  if (opts.house) conds.push(eq(legislators.house, opts.house));
  if (opts.party) conds.push(eq(legislators.party, opts.party));
  const rows = await db
    .select({
      legislatorId: legislators.id,
      name: legislators.name,
      party: legislators.party,
      state: legislators.state,
      house: legislators.house,
      orientation: votings.orientation,
      symbolic: votings.symbolic,
      vote: votes.vote,
    })
    .from(votes)
    .innerJoin(votings, eq(votings.id, votes.votingId))
    .innerJoin(legislators, eq(legislators.id, votes.legislatorId))
    .where(conds.length ? and(...conds) : undefined);
  const byLeg = new Map<string, { info: Omit<BoardRow, "aligned" | "counted">; rows: { orientation: Orientation; vote: Vote; symbolic: boolean }[] }>();
  for (const r of rows) {
    const entry = byLeg.get(r.legislatorId) ?? { info: { legislatorId: r.legislatorId, name: r.name, party: r.party, state: r.state, house: r.house }, rows: [] };
    entry.rows.push({ orientation: r.orientation as Orientation, vote: r.vote as Vote, symbolic: r.symbolic });
    byLeg.set(r.legislatorId, entry);
  }
  return [...byLeg.values()]
    .map(({ info, rows: list }) => ({ ...info, ...adherence(list) }))
    .filter((r) => r.counted > 0)
    .sort((a, b) => b.aligned / b.counted - a.aligned / a.counted || b.counted - a.counted || a.name.localeCompare(b.name, "pt-BR"));
}

/** Partidos com voto registrado, para o filtro do quadro geral. */
export async function boardParties(db: Db, _user: User): Promise<string[]> {
  const rows = await db
    .selectDistinct({ party: legislators.party })
    .from(votes)
    .innerJoin(legislators, eq(legislators.id, votes.legislatorId))
    .orderBy(asc(legislators.party));
  return rows.map((r) => r.party).filter(Boolean);
}
