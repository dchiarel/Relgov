import { and, asc, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, bills, noteVersions, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { isUuid } from "@/lib/ids";
import { listContactsForBill } from "@/lib/data/contacts";
import { listVotingsForBill } from "@/lib/data/votes";
import type { BillHistory, House, Source } from "@/lib/sources";
import { RESULT_LABEL, type Result } from "@/lib/votes/position";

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
  const r = await source.fetchHistory({ type: b.type, number: b.number, year: b.year }, b.officialId ?? "");
  if (!r.ok) return r;
  await save(db, billId, r.data, now);
  return { ok: true };
}

async function save(db: Db, billId: string, h: BillHistory, now: Date) {
  await db.update(bills).set({ history: h.events, statusText: h.status, historyAt: now }).where(eq(bills.id, billId));
}

/**
 * Chamada pela rotina diária: atualiza a tramitação dos projetos acompanhados com leitura de mais
 * de 20 horas (os manuais não têm tramitação oficial). `limit` evita uma rotina longa demais.
 */
export async function refreshStaleHistories(db: Db, lookup: (house: House) => Source, now: Date, limit = 60): Promise<{ updated: number; failed: number }> {
  const stale = await db
    .select({ id: bills.id })
    .from(bills)
    .where(and(eq(bills.tracked, true), ne(bills.house, "manual"), or(isNull(bills.historyAt), lt(bills.historyAt, new Date(now.getTime() - HISTORY_TTL_MS)))))
    .orderBy(asc(bills.historyAt))
    .limit(limit);
  let updated = 0;
  let failed = 0;
  for (const b of stale) {
    const r = await refreshHistory(db, null, b.id, lookup, now);
    if (r.ok) updated++;
    else failed++;
  }
  return { updated, failed };
}

export type TimelineKind = "tramitacao" | "pauta" | "contato" | "votacao" | "nota";
export type TimelineEvent = { kind: TimelineKind; at: string; title: string; body?: string; text?: string; by?: string; href?: string };

/** Data sem hora ("2026-11-11") vira meio-dia de Brasília, para ordenar junto com os instantes. */
const noonOf = (date: string) => `${date}T12:00:00-03:00`;

/** Tudo o que aconteceu com o projeto, do mais recente ao mais antigo. */
export async function getTimeline(db: Db, user: User, billId: string): Promise<TimelineEvent[]> {
  if (!isUuid(billId)) return [];
  const [b] = await db.select().from(bills).where(eq(bills.id, billId));
  if (!b) return [];
  const events: TimelineEvent[] = [];

  for (const h of b.history ?? []) events.push({ kind: "tramitacao", at: h.at, title: h.title, body: h.body || undefined, text: h.text || undefined });

  const agenda = await db.select().from(agendaItems).where(eq(agendaItems.billId, billId));
  for (const a of agenda) {
    events.push({
      kind: "pauta",
      at: a.startsAt.toISOString(),
      title: `${a.status === "removed" ? "Saiu da pauta" : "Em pauta"}: ${a.body}`,
      text: a.rapporteur ? `Relator: ${a.rapporteur}` : undefined,
    });
  }

  for (const c of await listContactsForBill(db, user, billId, 200)) {
    const who = c.parties.map((p) => p.name).filter(Boolean);
    events.push({
      kind: "contato",
      at: noonOf(c.contactDate),
      title: who.length ? `Contato com ${who.join(" e ")}` : "Contato registrado",
      text: c.content,
      by: c.authorName,
      href: `/projetos/${billId}#historico`,
    });
  }

  for (const v of await listVotingsForBill(db, user, billId)) {
    events.push({
      kind: "votacao",
      at: noonOf(v.votedOn),
      title: `Votação em ${v.body}: ${RESULT_LABEL[v.result as Result].toLowerCase()}`,
      text: v.subject || undefined,
      href: `/projetos/${billId}#votacoes`,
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
      title: `Nota técnica aprovada: ${n.shortName}${n.version > 1 ? ` (versão ${n.version})` : ""}`,
      by: approver ?? undefined,
      href: `/projetos/${billId}/nota`,
    });
  }

  return events.sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
}
