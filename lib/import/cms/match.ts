import { NOT_FOUND, type House, type SourceBill, type SourceResult } from "@/lib/sources";
import { fold, type CmsProject } from "./projects";

/** Pessoa da equipe cujo nome inteiro (cada palavra) está no nome do assessor no CMS. Só vale se for uma única pessoa. */
export function matchAssessor(name: string, team: { id: string; name: string }[]): string | null {
  const words = new Set(fold(name).split(" ").filter(Boolean));
  if (!words.size) return null;
  const hits = team.filter((u) => {
    const own = fold(u.name).split(" ").filter(Boolean);
    return own.length > 0 && own.every((w) => words.has(w));
  });
  return hits.length === 1 ? hits[0].id : null;
}

export type Resolved =
  | { ok: true; house: House; officialId: string; summary: string; author: string }
  | { ok: false; reason: "não encontrado" | "ambíguo" | "fonte indisponível" };

export function housesFor(houseText: string): House[] {
  return fold(houseText) === "CONGRESSO" ? ["camara", "senado"] : ["camara", "senado", "alrs"];
}

/** Abaixo disto, as ementas tratam de assuntos diferentes. */
const DIFFERENT = 0.15;
/** A partir disto, as ementas oficiais da Câmara e do Senado são do mesmo projeto. */
const SAME_BILL = 0.5;

const words = (s: string) => new Set(fold(s).split(/[^A-Z0-9]+/).filter((w) => w.length >= 4));

function similarity(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

/** Descobre a Casa de um projeto do CMS sem Casa definida, consultando as fontes oficiais. */
export async function resolveHouse(
  p: CmsProject,
  houses: House[],
  fetchBill: (house: House, ref: { type: string; number: number; year: number }) => Promise<SourceResult<SourceBill>>,
  /** Instante (ISO) do último andamento do projeto na Casa, ou null. Desempata Câmara × Senado. */
  lastActivity?: (bill: SourceBill) => Promise<string | null>,
): Promise<Resolved> {
  const ref = { type: p.type.toUpperCase(), number: p.number, year: p.year };
  const found: SourceBill[] = [];
  let unavailable = false;
  for (const h of houses) {
    const r = await fetchBill(h, ref);
    if (r.ok) found.push(r.data);
    else if (r.error !== NOT_FOUND) unavailable = true;
  }
  // Com uma Casa fora do ar, nem o achado na outra é certo (o projeto pode existir nas duas).
  if (unavailable) return { ok: false, reason: "fonte indisponível" };
  const pick = (b: SourceBill): Resolved => ({ ok: true, house: b.house, officialId: b.officialId, summary: b.summary, author: b.author });
  if (found.length === 1) return pick(found[0]);
  if (found.length > 1) {
    const same = await sameBillInBothHouses(found, lastActivity);
    if (same) return pick(same);
    if (!p.summary.trim()) return { ok: false, reason: "ambíguo" };
    // Ementa oficial claramente diferente da do CMS descarta a Casa. A ALRS às vezes não informa
    // ementa: nesse caso a Casa fica, e é escolhida se for a única que sobrar.
    const kept = found.filter((b) => !b.summary.trim() || similarity(p.summary, b.summary) >= DIFFERENT);
    if (kept.length === 1) return pick(kept[0]);
    if (kept.length === 0) return { ok: false, reason: "ambíguo" };
    const scored = kept.map((b) => ({ b, s: similarity(p.summary, b.summary) })).sort((x, y) => y.s - x.s);
    return scored[0].s - scored[1].s < 0.05 ? { ok: false, reason: "ambíguo" } : pick(scored[0].b);
  }
  return { ok: false, reason: "não encontrado" };
}

/**
 * Desde 2019 o projeto federal mantém a numeração ao passar de uma Casa para a outra, e a medida
 * provisória aparece nas duas. Achado na Câmara e no Senado com a mesma ementa, é um projeto só:
 * fica na Casa onde andou por último, que é onde ele está.
 */
async function sameBillInBothHouses(found: SourceBill[], lastActivity?: (bill: SourceBill) => Promise<string | null>): Promise<SourceBill | null> {
  if (!lastActivity || found.length !== 2) return null;
  const houses = new Set(found.map((b) => b.house));
  if (!houses.has("camara") || !houses.has("senado")) return null;
  const [a, b] = found;
  if (!a.summary.trim() || !b.summary.trim() || similarity(a.summary, b.summary) < SAME_BILL) return null;
  const dated = await Promise.all(found.map(async (bill) => ({ bill, at: Date.parse((await lastActivity(bill)) ?? "") })));
  const known = dated.filter((d) => !Number.isNaN(d.at)).sort((x, y) => y.at - x.at);
  return known[0]?.bill ?? null;
}
