const MONTH_NAMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Os últimos `n` meses (o atual por último), com zero onde não houve confirmação.
 * `rows` vem como { month: "AAAA-MM", n } (mês em UTC, como em mobilizationSummary).
 */
export function lastMonths(rows: { month: string; n: number }[], now: Date, n = 12): { month: string; label: string; n: number }[] {
  const by = new Map(rows.map((r) => [r.month, r.n]));
  const out: { month: string; label: string; n: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    out.push({ month, label: `${MONTH_NAMES[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`, n: by.get(month) ?? 0 });
  }
  return out;
}
