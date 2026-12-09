import { and, asc, between, desc, eq, gte, inArray, isNotNull, lte, ne, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, cmsActions, contactBills, contactParties, contacts, legislators, stakeholders, users, votes, votings } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import type { House } from "@/lib/sources/types";
import { fold } from "@/lib/import/cms/projects";
import { billLabel } from "@/lib/labels";
import { classifyCmsDescription, isRequestKind, REQUEST_KINDS, type RequestKind } from "@/lib/requests/kinds";

export type Tally = { yes: number; no: number; pending: number };
export type PersonTally = { legislatorId: string | null; stakeholderId: string | null; name: string; house: string | null; party: string | null } & Tally & { fromCms: number };
/** `pendingFromCms`: parte de `total.pending` que veio do CMS antigo (não dá para responder no RelGov). */
export type RequestStats = { total: Tally; pendingFromCms: number; byKind: ({ kind: RequestKind } & Tally)[]; byPerson: PersonTally[] };
/** Filtro por pessoa (página Pedidos aberta a partir do cartão da pessoa). */
export type PersonFilter = { legislatorId?: string; stakeholderId?: string };

/** Casa da ação do CMS → Casa no RelGov (para o filtro, quando a ação não tem parlamentar ligado). */
const HOUSE_BY_TEXT: Record<string, House> = { "CAMARA DEPUTADOS": "camara", SENADO: "senado", "ASSEMBLEIA LEGISLATIVA": "alrs" };
/** Tipo do parlamentar no CMS → Casa. */
const HOUSE_BY_KIND: Record<string, House> = { DEP: "camara", SEN: "senado", "DEP E": "alrs" };
const PREFIX = /^(DEP\.?|DEPUTAD[OA]|SEN\.?|SENADOR[A]?)\s+/;
const nameKey = (s: string) => fold(s).replace(PREFIX, "").trim();

const hasCounts = sql`${cmsActions.yes} + ${cmsActions.no} + ${cmsActions.pending} > 0`;
/** Reunião cancelada: o pedido não chegou a ser feito. */
const notCancelled = ne(contacts.status, "cancelled");
const empty = (): Tally => ({ yes: 0, no: 0, pending: 0 });

/**
 * Classifica as ações do CMS antigo pelo tipo de pedido e liga ao parlamentar quando a ação é de uma
 * pessoa só e o nome casa com exatamente um parlamentar da Casa. Idempotente.
 */
export async function linkCmsRequests(db: Db): Promise<{ classified: number; linked: number }> {
  const rows = await db
    .select({ id: cmsActions.id, description: cmsActions.description, kind: cmsActions.officialKind, name: cmsActions.officialName, yes: cmsActions.yes, no: cmsActions.no, pending: cmsActions.pending })
    .from(cmsActions)
    .where(hasCounts);
  const byName = new Map<string, string[]>();
  for (const l of await db.select({ id: legislators.id, house: legislators.house, name: legislators.name }).from(legislators)) {
    const k = `${l.house}|${nameKey(l.name)}`;
    byName.set(k, [...(byName.get(k) ?? []), l.id]);
  }
  // Agrupa por (tipo, parlamentar) para gravar com poucos updates.
  const groups = new Map<string, string[]>();
  let linked = 0;
  for (const r of rows) {
    const house = HOUSE_BY_KIND[fold(r.kind)];
    const ids = house && r.name.trim() && r.yes + r.no + r.pending === 1 ? (byName.get(`${house}|${nameKey(r.name)}`) ?? []) : [];
    const legislatorId = ids.length === 1 ? ids[0] : "";
    if (legislatorId) linked++;
    const g = `${classifyCmsDescription(r.description)}|${legislatorId}`;
    groups.set(g, [...(groups.get(g) ?? []), r.id]);
  }
  await db.transaction(async (tx) => {
    for (const [g, ids] of groups) {
      const [kind, legislatorId] = g.split("|");
      for (let i = 0; i < ids.length; i += 500)
        await tx
          .update(cmsActions)
          .set({ requestKind: kind, legislatorId: legislatorId || null })
          .where(inArray(cmsActions.id, ids.slice(i, i + 500)));
    }
  });
  return { classified: rows.length, linked };
}

type Row = { kind: RequestKind; result: Tally; person: Omit<PersonTally, keyof Tally | "fromCms"> | null; house: string | null; fromCms: boolean };
const matchesPerson = (p: { legislatorId: string | null; stakeholderId: string | null } | null, f: PersonFilter) =>
  (!f.legislatorId || p?.legislatorId === f.legislatorId) && (!f.stakeholderId || p?.stakeholderId === f.stakeholderId);

async function contactRows(db: Db, where: ReturnType<typeof and>): Promise<Row[]> {
  const rows = await db
    .select({
      kind: contacts.requestKind,
      result: contactParties.requestResult,
      legislatorId: contactParties.legislatorId,
      stakeholderId: contactParties.stakeholderId,
      legName: legislators.name,
      legHouse: legislators.house,
      legParty: legislators.party,
      shName: stakeholders.name,
    })
    .from(contactParties)
    .innerJoin(contacts, eq(contacts.id, contactParties.contactId))
    .leftJoin(legislators, eq(legislators.id, contactParties.legislatorId))
    .leftJoin(stakeholders, eq(stakeholders.id, contactParties.stakeholderId))
    .where(and(isNotNull(contacts.requestKind), notCancelled, isNotNull(contactParties.requestResult), where));
  return rows.map((r) => ({
    kind: r.kind as RequestKind,
    result: { yes: r.result === "atendeu" ? 1 : 0, no: r.result === "nao_atendeu" ? 1 : 0, pending: r.result === "aguardando" ? 1 : 0 },
    person: r.legislatorId
      ? { legislatorId: r.legislatorId, stakeholderId: null, name: r.legName ?? "", house: r.legHouse, party: r.legParty || null }
      : r.stakeholderId
        ? { legislatorId: null, stakeholderId: r.stakeholderId, name: r.shName ?? "", house: null, party: null }
        : null,
    house: r.legHouse,
    fromCms: false,
  }));
}

async function cmsRows(db: Db, where: ReturnType<typeof and>): Promise<Row[]> {
  const rows = await db
    .select({
      kind: cmsActions.requestKind,
      description: cmsActions.description,
      houseText: cmsActions.houseText,
      yes: cmsActions.yes,
      no: cmsActions.no,
      pending: cmsActions.pending,
      legislatorId: cmsActions.legislatorId,
      legName: legislators.name,
      legHouse: legislators.house,
      legParty: legislators.party,
    })
    .from(cmsActions)
    .leftJoin(legislators, eq(legislators.id, cmsActions.legislatorId))
    .where(and(hasCounts, where));
  return rows.map((r) => ({
    // Sem a classificação gravada (linkCmsRequests não rodou), classifica na hora.
    kind: isRequestKind(r.kind) ? r.kind : classifyCmsDescription(r.description),
    result: { yes: r.yes, no: r.no, pending: r.pending },
    person: r.legislatorId ? { legislatorId: r.legislatorId, stakeholderId: null, name: r.legName ?? "", house: r.legHouse, party: r.legParty || null } : null,
    house: r.legHouse ?? HOUSE_BY_TEXT[fold(r.houseText)] ?? null,
    fromCms: true,
  }));
}

const add = (t: Tally, r: Tally) => {
  t.yes += r.yes;
  t.no += r.no;
  t.pending += r.pending;
};

/**
 * Taxa de pedidos no período: registros (data do contato) mais o histórico do CMS (data da ação).
 * Com `house`, só pedidos a parlamentares daquela Casa (stakeholders e outros ficam de fora).
 */
export async function requestStats(db: Db, _user: User, opts: { from: string; to: string; house?: House } & PersonFilter): Promise<RequestStats> {
  const rows = [
    ...(await contactRows(db, and(between(contacts.contactDate, opts.from, opts.to)))),
    ...(await cmsRows(db, and(between(cmsActions.actionDate, opts.from, opts.to)))),
  ].filter((r) => (!opts.house || r.house === opts.house) && matchesPerson(r.person, opts));

  const total = empty();
  let pendingFromCms = 0;
  const kinds = new Map<RequestKind, Tally>();
  const people = new Map<string, PersonTally>();
  for (const r of rows) {
    add(total, r.result);
    if (r.fromCms) pendingFromCms += r.result.pending;
    if (!kinds.has(r.kind)) kinds.set(r.kind, empty());
    add(kinds.get(r.kind)!, r.result);
    if (r.person) {
      const k = r.person.legislatorId ? `l:${r.person.legislatorId}` : `s:${r.person.stakeholderId}`;
      if (!people.has(k)) people.set(k, { ...r.person, ...empty(), fromCms: 0 });
      const p = people.get(k)!;
      add(p, r.result);
      if (r.fromCms) p.fromCms += r.result.yes + r.result.no + r.result.pending;
    }
  }
  return {
    total,
    pendingFromCms,
    byKind: REQUEST_KINDS.filter((k) => kinds.has(k)).map((kind) => ({ kind, ...kinds.get(kind)! })),
    byPerson: [...people.values()].sort((a, b) => b.yes + b.no - (a.yes + a.no) || a.name.localeCompare(b.name, "pt-BR")),
  };
}

/** Pedidos de uma pessoa em todo o período: registros mais o CMS ligado a ela. */
export async function personRequestTally(db: Db, _user: User, who: { legislatorId: string } | { stakeholderId: string }): Promise<Tally> {
  const rows =
    "legislatorId" in who
      ? [...(await contactRows(db, and(eq(contactParties.legislatorId, who.legislatorId)))), ...(await cmsRows(db, and(eq(cmsActions.legislatorId, who.legislatorId))))]
      : await contactRows(db, and(eq(contactParties.stakeholderId, who.stakeholderId)));
  const t = empty();
  for (const r of rows) add(t, r.result);
  return t;
}

export type AwaitingRequest = {
  partyId: string;
  contactId: string;
  contactDate: string;
  kind: RequestKind;
  personName: string;
  billId: string | null;
  billLabel: string | null;
  authorId: string;
  authorName: string;
};

/**
 * Pessoas com pedido aguardando resposta, do registro mais antigo para o mais novo. Os filtros seguem os
 * da página Pedidos: com `house`, só parlamentares daquela Casa.
 */
export async function listAwaitingRequests(
  db: Db,
  _user: User,
  opts: { limit?: number; house?: House; from?: string; to?: string } & PersonFilter = {},
): Promise<AwaitingRequest[]> {
  const rows = await db
    .select({
      partyId: contactParties.id,
      contactId: contacts.id,
      contactDate: contacts.contactDate,
      kind: contacts.requestKind,
      legName: legislators.name,
      shName: stakeholders.name,
      otherName: contactParties.otherName,
      authorId: contacts.authorId,
      authorName: users.name,
    })
    .from(contactParties)
    .innerJoin(contacts, eq(contacts.id, contactParties.contactId))
    .innerJoin(users, eq(users.id, contacts.authorId))
    .leftJoin(legislators, eq(legislators.id, contactParties.legislatorId))
    .leftJoin(stakeholders, eq(stakeholders.id, contactParties.stakeholderId))
    .where(
      and(
        isNotNull(contacts.requestKind),
        notCancelled,
        eq(contactParties.requestResult, "aguardando"),
        opts.house ? eq(legislators.house, opts.house) : undefined,
        opts.from ? gte(contacts.contactDate, opts.from) : undefined,
        opts.to ? lte(contacts.contactDate, opts.to) : undefined,
        opts.legislatorId ? eq(contactParties.legislatorId, opts.legislatorId) : undefined,
        opts.stakeholderId ? eq(contactParties.stakeholderId, opts.stakeholderId) : undefined,
      ),
    )
    .orderBy(asc(contacts.contactDate), asc(contacts.createdAt), asc(contactParties.id))
    .limit(opts.limit ?? 100);
  const ids = [...new Set(rows.map((r) => r.contactId))];
  const firstBill = new Map<string, { id: string; label: string }>();
  if (ids.length)
    for (const b of await db
      .select({ contactId: contactBills.contactId, id: bills.id, type: bills.type, number: bills.number, year: bills.year })
      .from(contactBills)
      .innerJoin(bills, eq(bills.id, contactBills.billId))
      .where(inArray(contactBills.contactId, ids)))
      if (!firstBill.has(b.contactId)) firstBill.set(b.contactId, { id: b.id, label: billLabel(b) });
  return rows.map((r) => ({
    partyId: r.partyId,
    contactId: r.contactId,
    contactDate: r.contactDate,
    kind: r.kind as RequestKind,
    personName: r.legName ?? r.shName ?? r.otherName ?? "",
    billId: firstBill.get(r.contactId)?.id ?? null,
    billLabel: firstBill.get(r.contactId)?.label ?? null,
    authorId: r.authorId,
    authorName: r.authorName,
  }));
}

export type VoteSuggestion = {
  partyId: string;
  contactId: string;
  contactDate: string;
  personName: string;
  legislatorId: string;
  kind: RequestKind;
  authorId: string;
  authorName: string;
  suggestion: "atendeu" | "nao_atendeu";
  votingId: string;
  votedOn: string;
  vote: "sim" | "nao";
  orientation: "sim" | "nao";
};

/**
 * Pedidos de voto aguardando resposta neste projeto que já têm votação registrada: o voto do
 * parlamentar (Sim ou Não) na votação mais recente desde o pedido, com orientação Sim ou Não,
 * sugere o resultado. Abstenção, ausência, orientação liberada e votos de antes do pedido não sugerem nada.
 */
export async function voteRequestSuggestions(db: Db, _user: User, billId: string): Promise<VoteSuggestion[]> {
  const open = await db
    .select({
      partyId: contactParties.id,
      contactId: contacts.id,
      contactDate: contacts.contactDate,
      legislatorId: contactParties.legislatorId,
      personName: legislators.name,
      kind: contacts.requestKind,
      authorId: contacts.authorId,
      authorName: users.name,
    })
    .from(contactParties)
    .innerJoin(contacts, eq(contacts.id, contactParties.contactId))
    .innerJoin(contactBills, and(eq(contactBills.contactId, contacts.id), eq(contactBills.billId, billId)))
    .innerJoin(legislators, eq(legislators.id, contactParties.legislatorId))
    .innerJoin(users, eq(users.id, contacts.authorId))
    .where(and(inArray(contacts.requestKind, ["voto_comissao", "voto_plenario"]), notCancelled, eq(contactParties.requestResult, "aguardando")))
    .orderBy(asc(contacts.contactDate), asc(contactParties.id));
  const out: VoteSuggestion[] = [];
  for (const p of open) {
    const [v] = await db
      .select({ votingId: votings.id, votedOn: votings.votedOn, orientation: votings.orientation, vote: votes.vote })
      .from(votes)
      .innerJoin(votings, eq(votings.id, votes.votingId))
      .where(
        and(
          eq(votings.billId, billId),
          eq(votes.legislatorId, p.legislatorId!),
          gte(votings.votedOn, p.contactDate),
          inArray(votings.orientation, ["sim", "nao"]),
          inArray(votes.vote, ["sim", "nao"]),
        ),
      )
      .orderBy(desc(votings.votedOn), desc(votings.createdAt))
      .limit(1);
    if (!v) continue;
    const vote = v.vote as "sim" | "nao";
    const orientation = v.orientation as "sim" | "nao";
    out.push({ ...p, legislatorId: p.legislatorId!, kind: p.kind as RequestKind, votingId: v.votingId, votedOn: v.votedOn, vote, orientation, suggestion: vote === orientation ? "atendeu" : "nao_atendeu" });
  }
  return out;
}
