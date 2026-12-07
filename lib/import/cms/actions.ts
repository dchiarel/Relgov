/**
 * Exportação "Por Ação" do CMS antigo (tela Projetos & Ações, botão XLS): uma linha por ação.
 * A coluna Casa sai sempre vazia, por isso a casa vem de fora: cada arquivo é exportado com o
 * filtro de uma casa. Os três "Resultado" são contagens (de parlamentares), não marcações.
 */
export type CmsAction = {
  houseText: string;
  type: string;
  number: number;
  year: number;
  /** AAAA-MM-DD */
  date: string;
  description: string;
  officialKind: string;
  officialName: string;
  committee: string;
  pending: number;
  yes: number;
  no: number;
};

const COLUMNS = ["Tipo", "Número", "Ano", "Data Ação", "Descrição", "Tipo Parlamentar", "Ação Parlamentar", "Ação Comissão", "Resultado Pendente", "Resultado Sim", "Resultado Não"] as const;

export function parseActions(rows: string[][], houseText: string): { actions: CmsAction[]; problems: string[] } {
  const [header, ...body] = rows;
  const at = Object.fromEntries(COLUMNS.map((c) => [c, header?.findIndex((h) => h.trim() === c) ?? -1])) as Record<(typeof COLUMNS)[number], number>;
  const missing = COLUMNS.filter((c) => at[c] < 0);
  if (missing.length) throw new Error(`Cabeçalho da planilha diferente do esperado: faltam ${missing.join(", ")}.`);

  const actions: CmsAction[] = [];
  const problems: string[] = [];
  body.forEach((r, i) => {
    const get = (c: (typeof COLUMNS)[number]) => (r[at[c]] ?? "").trim();
    const line = i + 2;
    const type = get("Tipo").toUpperCase();
    const number = Number(get("Número"));
    const year = Number(get("Ano"));
    if (!Number.isInteger(number) || !Number.isInteger(year) || get("Número") === "" || get("Ano") === "") {
      problems.push(`linha ${line}: número ou ano inválido (${type} ${get("Número")}/${get("Ano")})`);
      return;
    }
    const date = isoDate(get("Data Ação"));
    if (!date) {
      problems.push(`linha ${line}: data inválida (${get("Data Ação")})`);
      return;
    }
    const count = (c: (typeof COLUMNS)[number]) => {
      const n = Number(get(c) || "0");
      return Number.isInteger(n) && n >= 0 ? n : 0;
    };
    actions.push({
      houseText,
      type,
      number,
      year,
      date,
      description: get("Descrição"),
      officialKind: get("Tipo Parlamentar"),
      officialName: get("Ação Parlamentar"),
      committee: get("Ação Comissão"),
      pending: count("Resultado Pendente"),
      yes: count("Resultado Sim"),
      no: count("Resultado Não"),
    });
  });
  return { actions, problems };
}

/** "05/07/2023" → "2023-07-05"; datas que não existem (31/02) dão null. */
function isoDate(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const [, d, mo, y] = m;
  const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (dt.getUTCFullYear() !== Number(y) || dt.getUTCMonth() !== Number(mo) - 1 || dt.getUTCDate() !== Number(d)) return null;
  return `${y}-${mo}-${d}`;
}
