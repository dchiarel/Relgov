/** Aniversários: dia e mês, com ano opcional. */

export type Birth = { birthDay: number | null; birthMonth: number | null; birthYear: number | null };

export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const BIRTHDAY_WINDOW = 30;

const DAY = 24 * 60 * 60 * 1000;
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const utc = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`);

/** Data do aniversário no ano `y` (29/02 em ano comum vira 28/02). */
function inYear(y: number, month: number, day: number) {
  return iso(y, month, month === 2 && day === 29 && !isLeap(y) ? 28 : day);
}

/** Quem faz aniversário de hoje até daqui a `window` dias, do mais próximo ao mais distante. */
export function upcomingBirthdays<T extends Birth & { name: string }>(people: T[], today: string, window = BIRTHDAY_WINDOW) {
  const year = Number(today.slice(0, 4));
  const out: (T & { date: string; inDays: number; turning: number | null })[] = [];
  for (const p of people) {
    if (!p.birthDay || !p.birthMonth) continue;
    let date = inYear(year, p.birthMonth, p.birthDay);
    if (date < today) date = inYear(year + 1, p.birthMonth, p.birthDay);
    const inDays = Math.round((utc(date) - utc(today)) / DAY);
    if (inDays > window) continue;
    out.push({ ...p, date, inDays, turning: p.birthYear ? Number(date.slice(0, 4)) - p.birthYear : null });
  }
  return out.sort((a, b) => a.inDays - b.inDays || a.name.localeCompare(b.name, "pt-BR"));
}

export function inDaysLabel(days: number): string {
  if (days <= 0) return "hoje";
  if (days === 1) return "amanhã";
  return `em ${days} dias`;
}

/** "5 de março" ou "5 de março de 1971"; vazio sem data. */
export function birthdayLabel(b: Birth): string {
  if (!b.birthDay || !b.birthMonth) return "";
  const base = `${b.birthDay} de ${MONTHS[b.birthMonth - 1]}`;
  return b.birthYear ? `${base} de ${b.birthYear}` : base;
}

/** Checa dia, mês e ano (texto do formulário). Devolve a mensagem de erro ou os números. */
export function parseBirth(
  input: { birthDay?: string; birthMonth?: string; birthYear?: string },
  today: string,
): { ok: true; value: Birth } | { ok: false; error: string } {
  const d = (input.birthDay ?? "").trim();
  const m = (input.birthMonth ?? "").trim();
  const y = (input.birthYear ?? "").trim();
  if (!d && !m && !y) return { ok: true, value: { birthDay: null, birthMonth: null, birthYear: null } };
  if (!d || !m) return { ok: false, error: "Informe o dia e o mês do aniversário (o ano é opcional)." };
  const day = Number(d);
  const month = Number(m);
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12 || day < 1) return { ok: false, error: "Data de nascimento inválida." };
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (day > max) return { ok: false, error: "Esse dia não existe nesse mês." };
  let year: number | null = null;
  if (y) {
    year = Number(y);
    const thisYear = Number(today.slice(0, 4));
    if (!Number.isInteger(year) || year < 1900 || year > thisYear) return { ok: false, error: `Ano inválido (de 1900 a ${thisYear}).` };
    if (month === 2 && day === 29 && !isLeap(year)) return { ok: false, error: `${year} não teve 29 de fevereiro.` };
    if (iso(year, month, day) > today) return { ok: false, error: "A data de nascimento está no futuro." };
  }
  return { ok: true, value: { birthDay: day, birthMonth: month, birthYear: year } };
}
