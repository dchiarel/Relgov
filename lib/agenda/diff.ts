import type { House } from "@/lib/sources/types";

/** O que, mudando, justifica um novo aviso: quando e onde. */
export function signature(e: { startsAt: string; body: string }): string {
  return `${new Date(e.startsAt).toISOString()}|${e.body.trim()}`;
}

export type Known = { sourceKey: string; signature: string; status: "scheduled" | "removed" };
export type Incoming = { sourceKey: string; signature: string };

/**
 * Compara o que o banco já conhece com o que a coleta trouxe.
 * Só as Casas coletadas com sucesso podem ter itens retirados:
 * a ausência de um item numa Casa que falhou não significa nada.
 */
export function diffAgenda(
  existing: Known[],
  incoming: Incoming[],
  collectedHouses: House[],
  houseOf: (sourceKey: string) => House,
): { added: string[]; changed: string[]; removed: string[] } {
  const known = new Map(existing.map((e) => [e.sourceKey, e]));
  const seen = new Set(incoming.map((i) => i.sourceKey));
  const added: string[] = [];
  const changed: string[] = [];
  for (const i of incoming) {
    const k = known.get(i.sourceKey);
    if (!k || k.status === "removed") added.push(i.sourceKey);
    else if (k.signature !== i.signature) changed.push(i.sourceKey);
  }
  const removed = existing
    .filter((e) => e.status === "scheduled" && !seen.has(e.sourceKey) && collectedHouses.includes(houseOf(e.sourceKey)))
    .map((e) => e.sourceKey);
  return { added, changed, removed };
}
