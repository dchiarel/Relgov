import { and, asc, desc, eq, gte, lt, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, bills, collectorRuns } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { signature } from "@/lib/agenda/diff";
import { AGENDA_WINDOW_DAYS, runAgendaCollection, type AgendaRunResult } from "@/lib/agenda/run";
import { addDays } from "@/lib/dates";
import { HOUSES, type House, type Source } from "@/lib/sources/types";

/** Meia-noite de Brasília do dia dado, como instante. */
const startOfDay = (isoDate: string) => new Date(`${isoDate}T00:00:00-03:00`);

/**
 * Coleta e grava a pauta. Chamada só pela rota de cron: não recebe usuário.
 * Os itens lançados à mão ficam fora do que a coleta pode retirar.
 */
export async function collectAgenda(db: Db, sources: Record<House, Source>, today: string): Promise<AgendaRunResult> {
  return runAgendaCollection({
    sources,
    today,
    loadTracked: async () =>
      (await db.select().from(bills).where(and(eq(bills.tracked, true), ne(bills.house, "manual")))).map((b) => ({
        id: b.id,
        house: b.house as House,
        type: b.type,
        number: b.number,
        year: b.year,
      })),
    loadExisting: async () =>
      // Só itens de projetos ainda acompanhados: deixar de acompanhar não pode parecer retirada de pauta.
      (
        await db
          .select({ i: agendaItems })
          .from(agendaItems)
          .innerJoin(bills, eq(bills.id, agendaItems.billId))
          .where(and(eq(agendaItems.source, "auto"), eq(bills.tracked, true), gte(agendaItems.startsAt, startOfDay(today))))
      ).map(({ i }) => ({ house: i.house as House, sourceKey: i.sourceKey, signature: i.signature, status: i.status as "scheduled" | "removed" })),
    upsert: (item) => {
      const values = {
        house: item.house,
        billId: item.billId,
        body: item.body,
        startsAt: new Date(item.startsAt),
        rapporteur: item.rapporteur ?? null,
        signature: item.signature,
        status: "scheduled",
        removedOn: null,
      };
      return db
        .insert(agendaItems)
        .values({ ...values, source: "auto", sourceKey: item.sourceKey })
        .onConflictDoUpdate({ target: agendaItems.sourceKey, set: values });
    },
    markRemoved: (sourceKey) =>
      db.update(agendaItems).set({ status: "removed", removedOn: today }).where(eq(agendaItems.sourceKey, sourceKey)),
    logRun: (house, ok, message) => db.insert(collectorRuns).values({ house, ok, message }),
  });
}

export type ManualAgendaInput = { billId: string; body: string; startsAt: string; rapporteur?: string };

export async function addManualAgendaItem(
  db: Db,
  user: User,
  input: ManualAgendaInput,
  today: string,
): Promise<{ ok: true; id: string } | { ok: false; errors: Record<string, string> }> {
  const body = input.body.trim();
  if (!body) return { ok: false, errors: { body: "Informe onde: comissão, plenário, audiência ou reunião." } };
  const when = new Date(input.startsAt);
  if (Number.isNaN(when.getTime())) return { ok: false, errors: { startsAt: "Data e hora inválidas." } };
  if (when < startOfDay(today)) return { ok: false, errors: { startsAt: "A data já passou." } };
  const [bill] = await db.select().from(bills).where(eq(bills.id, input.billId));
  if (!bill) return { ok: false, errors: { billId: "Projeto não encontrado." } };

  const id = crypto.randomUUID();
  await db.insert(agendaItems).values({
    id,
    house: bill.house,
    billId: bill.id,
    body,
    startsAt: when,
    rapporteur: input.rapporteur?.trim() || null,
    source: "manual",
    sourceKey: `manual:${id}`,
    signature: signature({ startsAt: when.toISOString(), body }),
    createdBy: user.id,
  });
  return { ok: true, id };
}

/** Só itens lançados à mão podem ser retirados à mão; os automáticos seguem a fonte oficial. */
export async function removeManualAgendaItem(db: Db, _user: User, id: string, today?: string): Promise<boolean> {
  const rows = await db
    .update(agendaItems)
    .set({ status: "removed", removedOn: today ?? sql`(now() at time zone 'America/Sao_Paulo')::date` })
    .where(and(eq(agendaItems.id, id), eq(agendaItems.source, "manual"), eq(agendaItems.status, "scheduled")))
    .returning({ id: agendaItems.id });
  return rows.length > 0;
}

export type AgendaRow = {
  id: string;
  house: string;
  billId: string;
  billType: string;
  billNumber: number;
  billYear: number;
  billSummary: string;
  body: string;
  startsAt: Date;
  rapporteur: string | null;
  source: string;
  sourceKey: string;
  status: string;
};

const agendaSelect = (db: Db) =>
  db
    .select({
      id: agendaItems.id,
      house: agendaItems.house,
      billId: agendaItems.billId,
      billType: bills.type,
      billNumber: bills.number,
      billYear: bills.year,
      billSummary: bills.summary,
      body: agendaItems.body,
      startsAt: agendaItems.startsAt,
      rapporteur: agendaItems.rapporteur,
      source: agendaItems.source,
      sourceKey: agendaItems.sourceKey,
      status: agendaItems.status,
    })
    .from(agendaItems)
    .innerJoin(bills, eq(bills.id, agendaItems.billId));

/** Tela "Em pauta": próximos 14 dias; os retirados continuam visíveis por 2 dias depois da retirada. */
export async function listUpcomingAgenda(db: Db, _user: User, today: string, opts: { ownerId?: string } = {}): Promise<AgendaRow[]> {
  const conds = [
    eq(bills.tracked, true),
    gte(agendaItems.startsAt, startOfDay(today)),
    lt(agendaItems.startsAt, startOfDay(addDays(today, AGENDA_WINDOW_DAYS + 1))),
    or(eq(agendaItems.status, "scheduled"), gte(agendaItems.removedOn, addDays(today, -2)))!,
  ];
  if (opts.ownerId) conds.push(eq(bills.ownerId, opts.ownerId));
  return agendaSelect(db)
    .where(and(...conds))
    .orderBy(asc(agendaItems.startsAt), asc(agendaItems.sourceKey));
}

export type RunInfo = { ok: boolean; message: string; ranAt: Date } | null;

/** O resultado da última coleta de cada Casa, para a tela dizer se pode confiar no silêncio. */
export async function lastCollectorRuns(db: Db, _user: User | null): Promise<Record<House, RunInfo>> {
  const out = { alrs: null, camara: null, senado: null } as Record<House, RunInfo>;
  for (const house of HOUSES) {
    const [row] = await db.select().from(collectorRuns).where(eq(collectorRuns.house, house)).orderBy(desc(collectorRuns.ranAt), desc(collectorRuns.id)).limit(1);
    if (row) out[house] = { ok: row.ok, message: row.message, ranAt: row.ranAt };
  }
  return out;
}
