import type { AgendaEntry, House } from "@/lib/sources/types";

export type TrackedBill = { id: string; house: House; type: string; number: number; year: number };
export type MatchedEntry = AgendaEntry & { billId: string };

const key = (house: string, type: string, number: number, year: number) => `${house}|${type.toUpperCase()}|${number}|${year}`;

/** Fica só com os itens de pauta que são de projetos acompanhados, na mesma Casa. */
export function matchAgenda(entries: AgendaEntry[], tracked: TrackedBill[]): MatchedEntry[] {
  const byKey = new Map(tracked.map((b) => [key(b.house, b.type, b.number, b.year), b.id]));
  const out: MatchedEntry[] = [];
  for (const e of entries) {
    const billId = byKey.get(key(e.house, e.ref.type, e.ref.number, e.ref.year));
    if (billId) out.push({ ...e, billId });
  }
  return out;
}
