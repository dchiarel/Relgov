import { and, eq, notInArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { legislators } from "@/db/schema";
import { HOUSES, type House, type Source, type SourceLegislator } from "@/lib/sources";

/**
 * Espelha a lista oficial de uma Casa: insere, atualiza e marca como inativo quem saiu.
 * Uma lista vazia é tratada como falha da fonte e não desativa ninguém.
 */
export async function syncLegislators(db: Db, house: House, list: SourceLegislator[]): Promise<number> {
  if (list.length === 0) return 0;
  await db
    .insert(legislators)
    .values(list.map((l) => ({ house, officialId: l.officialId, name: l.name, party: l.party, state: l.state, active: true })))
    .onConflictDoUpdate({
      target: [legislators.house, legislators.officialId],
      set: { name: sql`excluded.name`, party: sql`excluded.party`, state: sql`excluded.state`, active: true },
    });
  await db
    .update(legislators)
    .set({ active: false })
    .where(
      and(
        eq(legislators.house, house),
        notInArray(
          legislators.officialId,
          list.map((l) => l.officialId),
        ),
      ),
    );
  return list.length;
}

export type LegislatorSyncReport = ({ house: House; ok: true; count: number } | { house: House; ok: false; error: string })[];

/** Chamada só pela rota de cron. A falha de uma Casa não afeta as outras. */
export async function syncAllLegislators(db: Db, sources: Record<House, Source>): Promise<LegislatorSyncReport> {
  const report: LegislatorSyncReport = [];
  for (const house of HOUSES) {
    const r = await sources[house].fetchLegislators();
    if (!r.ok) {
      report.push({ house, ok: false, error: r.error });
      continue;
    }
    report.push({ house, ok: true, count: await syncLegislators(db, house, r.data) });
  }
  return report;
}
