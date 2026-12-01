/** Temperatura da relação: quanto tempo desde o último contato. Limites num lugar só. */

export const HEAT = { warmDays: 60, coldDays: 150 } as const;

export type HeatLevel = "quente" | "esfriando" | "frio" | "nunca";

// Azul da marca, cinza neutro e vermelho de perigo (mesmos tons do tema).
export const BLUE = "oklch(0.448 0.12 253.9)";
export const NEUTRAL = "oklch(0.72 0.012 254)";
export const RED = "oklch(0.505 0.17 27)";

const DAY = 24 * 60 * 60 * 1000;

/** Dias de `from` até `to`, as duas "AAAA-MM-DD". */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

export function heatLevel(days: number | null): HeatLevel {
  if (days === null) return "nunca";
  if (days <= HEAT.warmDays) return "quente";
  if (days <= HEAT.coldDays) return "esfriando";
  return "frio";
}

const mix = (a: string, b: string, t: number) => {
  const pct = Math.round((1 - t) * 100);
  if (pct >= 100) return a;
  if (pct <= 0) return b;
  return `color-mix(in oklch, ${a} ${pct}%, ${b})`;
};

/** Azul até 60 dias; daí passa pelo cinza até quase vermelho aos 150; vermelho pleno acima disso. Sem contato: cinza. */
export function heatColor(days: number | null): string {
  if (days === null) return NEUTRAL;
  const { warmDays, coldDays } = HEAT;
  if (days <= warmDays) return BLUE;
  if (days > coldDays) return RED;
  const t = (days - warmDays) / (coldDays - warmDays);
  return t <= 0.5 ? mix(BLUE, NEUTRAL, t * 2) : mix(NEUTRAL, RED, Math.min((t - 0.5) * 2, 0.99));
}

export function sinceLabel(days: number | null): string {
  if (days === null) return "sem contato";
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}

export const LEVEL_LABEL: Record<HeatLevel, string> = {
  quente: "Em dia",
  esfriando: "Esfriando",
  frio: "Frio",
  nunca: "Sem contato",
};
