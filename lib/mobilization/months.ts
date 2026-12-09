const MONTH_NAMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const MONTHS_TIME_ZONE = "America/Sao_Paulo";

/** Ano e mês (1 a 12) de `d` no fuso de Porto Alegre. */
function localYearMonth(d: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: MONTHS_TIME_ZONE, year: "numeric", month: "numeric" }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { year: get("year"), month: get("month") };
}

/**
 * Os últimos `n` meses (o atual por último), com zero onde não houve confirmação.
 * `rows` vem como { month: "AAAA-MM", n } (mês em America/Sao_Paulo, como em mobilizationSummary).
 */
export function lastMonths(rows: { month: string; n: number }[], now: Date, n = 12): { month: string; label: string; n: number }[] {
  const by = new Map(rows.map((r) => [r.month, r.n]));
  const { year, month } = localYearMonth(now);
  const out: { month: string; label: string; n: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    out.push({ month: key, label: `${MONTH_NAMES[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`, n: by.get(key) ?? 0 });
  }
  return out;
}
