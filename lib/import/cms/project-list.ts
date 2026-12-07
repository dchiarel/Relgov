import { htmlToText } from "./html";
import { fold, type CmsProject } from "./projects";

/**
 * Exportação "Por Projeto" do CMS antigo (tela Projetos & Ações, botão XLS): uma linha por projeto,
 * sem o código do projeto nem a nota. Serve para trazer os projetos criados depois da exportação
 * completa (STG_FATO_RELGOV_PROJETOS_*.csv). Como não há código, o projeto recebe um código
 * montado da casa e da numeração ("LISTA:…").
 */
const COLUMNS = ["Status", "Casa", "Tipo", "Número", "Ano", "Ementa", "Título"] as const;

/** A lista abrevia o status; a exportação completa o traz por extenso. */
const STATUS: Record<string, string> = { T: "TRAMITANDO", AP: "APROVADO", AR: "ARQUIVADO", R: "REJEITADO" };

export const listKey = (p: Pick<CmsProject, "houseText" | "type" | "number" | "year">) => `${fold(p.houseText)}|${fold(p.type)}|${p.number}|${p.year}`;

export function parseProjectList(rows: string[][]): CmsProject[] {
  const [header, ...body] = rows;
  const at = Object.fromEntries(COLUMNS.map((c) => [c, header?.findIndex((h) => h.trim() === c) ?? -1])) as Record<(typeof COLUMNS)[number], number>;
  const missing = COLUMNS.filter((c) => at[c] < 0);
  if (missing.length) throw new Error(`Cabeçalho da planilha diferente do esperado: faltam ${missing.join(", ")}.`);

  const byKey = new Map<string, CmsProject>();
  for (const r of body) {
    const get = (c: (typeof COLUMNS)[number]) => (r[at[c]] ?? "").trim();
    const status = fold(get("Status"));
    const p: CmsProject = {
      cmsId: "",
      type: get("Tipo").toUpperCase(),
      number: Number(get("Número")) || 0,
      year: Number(get("Ano")) || 0,
      status: STATUS[status] ?? status,
      houseText: fold(get("Casa")),
      summary: htmlToText(get("Ementa")),
      nickname: get("Título").slice(0, 80),
      assessor: "",
      position: "none",
      resume: "",
      initialArgument: "",
      arguments: [],
    };
    const key = listKey(p);
    if (byKey.has(key)) continue;
    byKey.set(key, { ...p, cmsId: `LISTA:${key}` });
  }
  return [...byKey.values()];
}

const FEDERAL = new Set(["CAMARA DEPUTADOS", "SENADO"]);

/**
 * A exportação completa mais os projetos da lista que ela não tem. Na exportação completa a casa
 * às vezes vem vazia, ou CONGRESSO para projeto da Câmara ou do Senado: com a mesma numeração,
 * é o mesmo projeto.
 */
export function mergeProjectList(previous: CmsProject[], list: CmsProject[]): CmsProject[] {
  const housesByNumber = new Map<string, Set<string>>();
  for (const p of previous) {
    const n = listKey({ ...p, houseText: "" });
    housesByNumber.set(n, (housesByNumber.get(n) ?? new Set()).add(fold(p.houseText)));
  }
  const known = (p: CmsProject) => {
    const houses = housesByNumber.get(listKey({ ...p, houseText: "" }));
    if (!houses) return false;
    const house = fold(p.houseText);
    return houses.has(house) || houses.has("") || (FEDERAL.has(house) && houses.has("CONGRESSO"));
  };
  return [...previous, ...list.filter((p) => !known(p))];
}
