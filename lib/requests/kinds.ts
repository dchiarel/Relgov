/** Pedidos feitos a parlamentares e stakeholders, e o resultado de cada um. Sem dependências do servidor. */

export const REQUEST_KINDS = ["voto_comissao", "voto_plenario", "parecer", "vista", "relatoria", "emenda", "tramitacao", "pauta", "evento", "outro"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  voto_comissao: "Voto em comissão",
  voto_plenario: "Voto em plenário",
  parecer: "Parecer ao relator",
  vista: "Pedido de vista",
  relatoria: "Relatoria",
  emenda: "Emenda",
  tramitacao: "Apoio à tramitação",
  pauta: "Inclusão ou retirada de pauta",
  evento: "Comparecer a evento",
  outro: "Outro",
};

export const REQUEST_RESULTS = ["aguardando", "atendeu", "nao_atendeu"] as const;
export type RequestResult = (typeof REQUEST_RESULTS)[number];

export const REQUEST_RESULT_LABEL: Record<RequestResult, string> = { aguardando: "Aguardando", atendeu: "Atendeu", nao_atendeu: "Não atendeu" };

export const isRequestKind = (x: unknown): x is RequestKind => typeof x === "string" && (REQUEST_KINDS as readonly string[]).includes(x);
export const isRequestResult = (x: unknown): x is RequestResult => typeof x === "string" && (REQUEST_RESULTS as readonly string[]).includes(x);

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Tipo de pedido a partir da descrição de uma ação do CMS antigo. Sem correspondência: "outro". */
export function classifyCmsDescription(text: string): RequestKind {
  const t = norm(text);
  if (/vista/.test(t)) return "vista";
  if (/relatoria/.test(t)) return "relatoria";
  // Palavra inteira: "comparecer" não é parecer.
  if (/\bparecer/.test(t)) return "parecer";
  if (/emenda/.test(t)) return "emenda";
  if (/solicita/.test(t) && /voto/.test(t)) {
    if (/comiss/.test(t)) return "voto_comissao";
    if (/plenar/.test(t)) return "voto_plenario";
  }
  if (/pauta|retirada/.test(t)) return "pauta";
  if (/tramita/.test(t)) return "tramitacao";
  if (/evento/.test(t)) return "evento";
  return "outro";
}

/** Taxa de sucesso em % (inteiro). Com menos de 3 respondidos, null: poucos dados. */
export function successRate(yes: number, no: number): number | null {
  const n = yes + no;
  return n < 3 ? null : Math.round((yes / n) * 100);
}

export const PERSON_ORDERS = { respondidos: "Mais respondidos", taxa: "Maior taxa", "taxa-menor": "Menor taxa", nome: "Nome" } as const;
export type PersonOrder = keyof typeof PERSON_ORDERS;

/** Ordena a lista por pessoa. Nas ordens por taxa, quem tem poucos dados vai para o fim. */
export function sortPeople<T extends { name: string; yes: number; no: number }>(list: T[], order: PersonOrder): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "pt-BR");
  const answered = (x: T) => x.yes + x.no;
  return [...list].sort((a, b) => {
    if (order === "nome") return byName(a, b);
    if (order === "respondidos") return answered(b) - answered(a) || byName(a, b);
    const ra = successRate(a.yes, a.no);
    const rb = successRate(b.yes, b.no);
    if (ra === null || rb === null) return (ra === null ? 1 : 0) - (rb === null ? 1 : 0) || answered(b) - answered(a) || byName(a, b);
    return (order === "taxa" ? rb - ra : ra - rb) || answered(b) - answered(a) || byName(a, b);
  });
}
