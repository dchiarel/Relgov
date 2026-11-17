import { addDays } from "@/lib/dates";
import { HOUSES, type AgendaEntry, type House, type Source } from "@/lib/sources/types";
import { diffAgenda, signature } from "./diff";
import { matchAgenda, type MatchedEntry, type TrackedBill } from "./match";

export const AGENDA_WINDOW_DAYS = 14;

export type ExistingItem = { house: House; sourceKey: string; signature: string; status: "scheduled" | "removed" };
export type UpsertItem = MatchedEntry & { signature: string };

export type AgendaDeps = {
  sources: Record<House, Source>;
  loadTracked: () => Promise<TrackedBill[]>;
  /** Só os itens coletados automaticamente (os manuais nunca são retirados pela coleta), de hoje em diante. */
  loadExisting: () => Promise<ExistingItem[]>;
  /** Grava ou atualiza pelo sourceKey e deixa o item como agendado. */
  upsert: (item: UpsertItem) => Promise<unknown>;
  markRemoved: (sourceKey: string) => Promise<unknown>;
  logRun: (house: House, ok: boolean, message: string) => Promise<unknown>;
  today: string;
};

export type AgendaRunResult = { added: number; changed: number; removed: number; failures: { house: House; error: string }[] };

/**
 * Lê as pautas das três Casas, cruza com os projetos acompanhados e atualiza o banco.
 * Não envia nada: os avisos saem depois, a partir do que ficou gravado (lib/agenda/notify).
 */
export async function runAgendaCollection(deps: AgendaDeps): Promise<AgendaRunResult> {
  const from = deps.today;
  const to = addDays(deps.today, AGENDA_WINDOW_DAYS);
  const tracked = await deps.loadTracked();
  const existing = await deps.loadExisting();

  const collected: House[] = [];
  const failures: AgendaRunResult["failures"] = [];
  const matched: MatchedEntry[] = [];

  for (const house of HOUSES) {
    let entries: AgendaEntry[];
    try {
      const r = await deps.sources[house].fetchAgenda(from, to);
      if (!r.ok) throw new Error(r.error);
      entries = r.data;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      failures.push({ house, error });
      await deps.logRun(house, false, error);
      continue;
    }
    const mine = matchAgenda(entries, tracked);
    matched.push(...mine);
    collected.push(house);
    await deps.logRun(house, true, `${mine.length} item(ns) de projetos acompanhados`);
  }

  const incoming = new Map(matched.map((m) => [m.sourceKey, { ...m, signature: signature(m) }]));
  const houseByKey = new Map(existing.map((e) => [e.sourceKey, e.house]));
  const diff = diffAgenda(existing, [...incoming.values()], collected, (key) => houseByKey.get(key)!);

  for (const key of [...diff.added, ...diff.changed]) await deps.upsert(incoming.get(key)!);
  for (const key of diff.removed) await deps.markRemoved(key);

  return { added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length, failures };
}
