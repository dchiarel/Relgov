import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, cmsActions } from "@/db/schema";
import { fold, type CmsProject } from "@/lib/import/cms/projects";
import type { CmsAction } from "@/lib/import/cms/actions";
import { linkCmsRequests } from "@/lib/data/requests";

export type ActionsReport = { total: number; linked: number; unlinked: { label: string; count: number }[] };

/** Casa escrita no CMS → casa no RelGov, para ligar pelo número quando falta o código do CMS. */
const HOUSES: Record<string, string[]> = {
  "CAMARA DEPUTADOS": ["camara"],
  SENADO: ["senado"],
  "ASSEMBLEIA LEGISLATIVA": ["alrs"],
  CONGRESSO: ["camara", "senado"],
};

const BATCH = 500;
class DryRun extends Error {}

/**
 * Grava as ações do CMS antigo, ligadas aos projetos do RelGov. Substitui as que já estavam
 * (rodar de novo com exportações novas não duplica). Liga primeiro pelo código do projeto no CMS
 * (mesma casa, tipo, número e ano na exportação de projetos); sem ele, pela casa e numeração; por
 * fim, só pela numeração, quando um único projeto do CMS a tem.
 * A ação que não acha projeto fica guardada sem projeto e entra no relatório.
 */
export async function importCmsActions(db: Db, actions: CmsAction[], projects: CmsProject[], opts: { write: boolean }): Promise<ActionsReport> {
  const key = (house: string, type: string, number: number, year: number) => `${fold(house)}|${fold(type)}|${number}|${year}`;
  const cmsIdsByKey = new Map<string, string[]>();
  // Sem a casa: a exportação de projetos às vezes traz a casa vazia ou outra que a da ação.
  const cmsIdsByNumber = new Map<string, string[]>();
  for (const p of projects) {
    const k = key(p.houseText, p.type, p.number, p.year);
    cmsIdsByKey.set(k, [...(cmsIdsByKey.get(k) ?? []), p.cmsId]);
    const n = key("", p.type, p.number, p.year);
    cmsIdsByNumber.set(n, [...(cmsIdsByNumber.get(n) ?? []), p.cmsId]);
  }
  const billByCmsId = new Map(
    (await db.select({ id: bills.id, cmsId: bills.cmsId }).from(bills).where(isNotNull(bills.cmsId))).map((b) => [b.cmsId!, b.id]),
  );

  const found = new Map<string, string | null>();
  async function billFor(a: CmsAction): Promise<string | null> {
    const k = key(a.houseText, a.type, a.number, a.year);
    if (found.has(k)) return found.get(k)!;
    let id: string | null = null;
    for (const cmsId of cmsIdsByKey.get(k) ?? []) {
      id = billByCmsId.get(cmsId) ?? null;
      if (id) break;
    }
    if (!id) {
      const hits: string[] = [];
      for (const house of HOUSES[fold(a.houseText)] ?? []) {
        const [b] = await db
          .select({ id: bills.id })
          .from(bills)
          .where(and(eq(bills.house, house), eq(bills.type, a.type), eq(bills.number, a.number), eq(bills.year, a.year)));
        if (b) hits.push(b.id);
      }
      // Congresso achado nas duas casas: ambíguo, melhor não ligar.
      if (hits.length === 1) id = hits[0];
    }
    if (!id) {
      // Último recurso: o número, se só um projeto do CMS (de qualquer casa) o tem.
      const only = cmsIdsByNumber.get(key("", a.type, a.number, a.year)) ?? [];
      if (only.length === 1) id = billByCmsId.get(only[0]) ?? null;
    }
    found.set(k, id);
    return id;
  }

  const rows: (typeof cmsActions.$inferInsert)[] = [];
  const unlinked = new Map<string, number>();
  for (const a of actions) {
    const billId = await billFor(a);
    if (!billId) {
      const label = `${a.houseText} ${a.type} ${a.number}/${a.year}`;
      unlinked.set(label, (unlinked.get(label) ?? 0) + 1);
    }
    rows.push({
      billId,
      houseText: a.houseText,
      type: a.type,
      number: a.number,
      year: a.year,
      actionDate: a.date,
      description: a.description,
      officialKind: a.officialKind,
      officialName: a.officialName,
      committee: a.committee,
      pending: a.pending,
      yes: a.yes,
      no: a.no,
    });
  }

  try {
    await db.transaction(async (tx) => {
      await tx.delete(cmsActions);
      for (let i = 0; i < rows.length; i += BATCH) await tx.insert(cmsActions).values(rows.slice(i, i + BATCH));
      if (!opts.write) throw new DryRun();
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
  }
  if (opts.write) {
    await db.execute(sql`analyze cms_actions`);
    // Tipo de pedido e parlamentar de cada ação, para a taxa de pedidos atendidos.
    await linkCmsRequests(db);
  }

  return {
    total: rows.length,
    linked: rows.filter((r) => r.billId).length,
    unlinked: [...unlinked].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
}
