import { and, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, bills, cmsActions, noteVersions, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { isUuid } from "@/lib/ids";
import { listContactsForBill, type ContactView } from "@/lib/data/contacts";
import { listVotingsForBill, type VotingView } from "@/lib/data/votes";
import type { BillHistory, House, Source } from "@/lib/sources";
import { RESULT_LABEL, type Result } from "@/lib/votes/position";
import { listMyRemindersForBill } from "@/lib/data/reminders";
import { todayInSaoPaulo } from "@/lib/dates";

const HISTORY_TTL_MS = 20 * 3600_000;

/** Lê a tramitação na fonte e guarda no projeto. Se a fonte falhar, o que havia fica. */
export async function refreshHistory(
  db: Db,
  _user: User | null,
  billId: string,
  lookup: (house: House) => Source,
  now: Date = new Date(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(billId)) return { ok: false, error: "Projeto não encontrado." };
  const [b] = await db.select().from(bills).where(eq(bills.id, billId));
  if (!b) return { ok: false, error: "Projeto não encontrado." };
  if (b.house === "manual") return { ok: false, error: "Projeto manual não tem tramitação oficial." };
  const source = lookup(b.house as House);
  if (!source.fetchHistory) return { ok: false, error: "Esta Casa não publica a tramitação." };
  if (!b.officialId && b.house !== "alrs") return { ok: false, error: "O projeto ainda não tem identificador oficial." };
  await db.update(bills).set({ historyCheckedAt: now }).where(eq(bills.id, billId));
  const r = await source.fetchHistory({ type: b.type, number: b.number, year: b.year }, b.officialId ?? "");
  if (!r.ok) return r;
  // Resposta "vazia" num tropeço da fonte não pode apagar o que já foi lido.
  if (r.data.events.length === 0 && (b.history?.length ?? 0) > 0) return { ok: false, error: "A fonte devolveu a tramitação vazia; a anterior foi mantida." };
  await save(db, billId, { status: r.data.status || b.statusText, events: r.data.events.slice(0, MAX_EVENTS) }, now);
  return { ok: true };
}

/** Projetos muito antigos têm centenas de andamentos: guarda os mais recentes. */
const MAX_EVENTS = 300;

async function save(db: Db, billId: string, h: BillHistory, now: Date) {
  await db.update(bills).set({ history: h.events, statusText: h.status, historyAt: now }).where(eq(bills.id, billId));
}

/**
 * Chamada pela rotina diária: atualiza a tramitação dos projetos acompanhados com leitura de mais
 * de 20 horas (os manuais não têm tramitação oficial). `limit` evita uma rotina longa demais.
 * Ordem: primeiro os que têm pauta marcada (de ontem em diante), depois os que têm responsável,
 * depois a última tentativa mais antiga (nunca lidos antes). Lê `concurrency` projetos ao mesmo
 * tempo: um de cada vez, a fila de ~2.300 projetos levava um mês para dar a volta.
 */
export async function refreshStaleHistories(
  db: Db,
  lookup: (house: House) => Source,
  now: Date,
  limit = 60,
  /** Instante (Date.now()) em que a rotina deve parar, para caber no tempo da execução. */
  deadline = Number.POSITIVE_INFINITY,
  concurrency = 4,
): Promise<{ updated: number; failed: number }> {
  const inAgenda = sql`exists (select 1 from ${agendaItems} where ${agendaItems.billId} = ${bills.id} and ${agendaItems.status} = 'scheduled' and ${agendaItems.startsAt} >= ${new Date(now.getTime() - 24 * 3600_000)})`;
  const stale = await db
    .select({ id: bills.id })
    .from(bills)
    .where(and(eq(bills.tracked, true), ne(bills.house, "manual"), or(isNull(bills.historyCheckedAt), lt(bills.historyCheckedAt, new Date(now.getTime() - HISTORY_TTL_MS)))))
    .orderBy(sql`${inAgenda} desc`, sql`${bills.ownerId} is null`, sql`${bills.historyCheckedAt} asc nulls first`, bills.id)
    .limit(limit);
  let updated = 0;
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < stale.length && Date.now() <= deadline) {
      const b = stale[next++];
      try {
        const r = await refreshHistory(db, null, b.id, lookup, now);
        if (r.ok) updated++;
        else failed++;
      } catch {
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, stale.length)) }, worker));
  return { updated, failed };
}

export type TimelineKind = "tramitacao" | "pauta" | "contato" | "votacao" | "nota" | "lembrete" | "cms";
export type TimelineEvent = { kind: TimelineKind; at: string; title: string; body?: string; text?: string; by?: string; href?: string };

/** Data sem hora ("2026-11-11") vira meio-dia de Brasília, para ordenar junto com os instantes. */
const noonOf = (date: string) => `${date}T12:00:00-03:00`;

/** Tudo o que aconteceu com o projeto, do mais recente ao mais antigo. */
const MAX_TEXT = 600;
const clip = (t: string | undefined) => (t && t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT).trimEnd()}…` : t);

export async function getTimeline(
  db: Db,
  user: User,
  billId: string,
  /** Contatos e votações que a página já carregou, para não buscar de novo. */
  preloaded?: { contacts?: ContactView[]; votings?: VotingView[] },
): Promise<TimelineEvent[]> {
  if (!isUuid(billId)) return [];
  const [b] = await db.select().from(bills).where(eq(bills.id, billId));
  if (!b) return [];
  const events: TimelineEvent[] = [];

  for (const h of b.history ?? []) events.push({ kind: "tramitacao", at: h.at, title: h.title, body: h.body || undefined, text: clip(h.text) || undefined });

  const [agenda, contactList, votingList] = await Promise.all([
    db.select().from(agendaItems).where(eq(agendaItems.billId, billId)),
    preloaded?.contacts ?? listContactsForBill(db, user, billId, 200),
    preloaded?.votings ?? listVotingsForBill(db, user, billId),
  ]);
  for (const a of agenda) {
    events.push({
      kind: "pauta",
      at: a.startsAt.toISOString(),
      title: `${a.status === "removed" ? "Saiu da pauta" : "Em pauta"}: ${a.body}`,
      text: a.rapporteur ? `Relator: ${a.rapporteur}` : undefined,
    });
  }

  for (const c of contactList) {
    const who = c.parties.map((p) => p.name).filter(Boolean);
    events.push({
      kind: "contato",
      at: noonOf(c.contactDate),
      title: who.length ? `Contato com ${who.join(" e ")}` : "Contato registrado",
      text: clip(c.content),
      by: c.authorName,
      href: `/projetos/${billId}#historico`,
    });
  }

  for (const v of votingList) {
    events.push({
      kind: "votacao",
      at: noonOf(v.votedOn),
      title: `Votação em ${v.body}: ${RESULT_LABEL[v.result as Result].toLowerCase()}`,
      text: v.subject || undefined,
      href: `/projetos/${billId}#votacoes`,
    });
  }

  // Ações registradas no CMS antigo (importadas): o histórico de antes do RelGov.
  for (const a of await db.select().from(cmsActions).where(eq(cmsActions.billId, billId))) {
    const who = [a.officialKind, a.officialName].filter(Boolean).join(" ");
    const result = [a.yes && `${a.yes} sim`, a.no && `${a.no} não`, a.pending && `${a.pending} pendente${a.pending > 1 ? "s" : ""}`].filter(Boolean).join(", ");
    const text = [clip(a.description), result && `Resultado: ${result}`].filter(Boolean).join("\n");
    events.push({
      kind: "cms",
      at: noonOf(a.actionDate),
      title: a.officialName ? `Ação com ${who}` : "Ação registrada no CMS antigo",
      ...(a.committee ? { body: a.committee } : {}),
      ...(text ? { text } : {}),
    });
  }

  const notes = await db
    .select({ n: noteVersions, approver: users.name })
    .from(noteVersions)
    .leftJoin(users, eq(users.id, noteVersions.approvedBy))
    .where(and(eq(noteVersions.billId, billId), inArray(noteVersions.status, ["approved", "superseded"])));
  for (const { n, approver } of notes) {
    if (!n.approvedAt) continue;
    events.push({
      kind: "nota",
      at: n.approvedAt.toISOString(),
      title: `${n.source === "cms" ? "Nota técnica importada do CMS" : "Nota técnica aprovada"}: ${n.shortName}${n.version > 1 ? ` (versão ${n.version})` : ""}`,
      by: approver ?? undefined,
      href: `/projetos/${billId}/nota`,
    });
  }

  // Lembretes pessoais: só do próprio usuário, futuros, e sem item de pauta (esse já aparece como "Em pauta").
  const mine = await listMyRemindersForBill(db, user, billId, todayInSaoPaulo());
  for (const r of mine) {
    if (r.agendaItemId) continue;
    events.push({
      kind: "lembrete",
      at: r.eventTime ? `${r.eventDate}T${r.eventTime}:00-03:00` : noonOf(r.eventDate),
      title: `Lembrete: ${r.text}`,
      text: "Só você vê este lembrete.",
    });
  }

  return events.sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
}
