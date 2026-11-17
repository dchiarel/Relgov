const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

/** A data de hoje em Brasília, como "AAAA-MM-DD". O servidor roda em UTC; a equipe, não. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  return fmt.format(now);
}

/** Aceita só "AAAA-MM-DD" de um dia que existe. */
export function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

/** Soma dias a uma data "AAAA-MM-DD". */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
