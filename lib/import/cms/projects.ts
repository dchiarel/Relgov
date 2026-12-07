import { htmlToText } from "./html";

/** Exportação STG_FATO_RELGOV_PROJETOS do CMS: uma linha por argumento × coautor de cada projeto. */
export type CmsArgument = { title: string; body: string };
export type CmsPosition = "favor" | "favor_reservas" | "contra" | "none";
export type CmsProject = {
  cmsId: string;
  type: string;
  number: number;
  year: number;
  status: string;
  houseText: string;
  summary: string;
  nickname: string;
  assessor: string;
  position: CmsPosition;
  resume: string;
  initialArgument: string;
  arguments: CmsArgument[];
};

export type CmsHouse = "camara" | "senado" | "alrs";
export type Plan =
  | { kind: "bill"; house: CmsHouse | null; tracked: boolean }
  | {
      kind: "manual";
      manualKind: "infraestrutura" | "executivo" | "camara_municipal";
      sphere: "municipal" | "estadual" | "federal" | null;
      sphereGuessed: boolean;
      tracked: boolean;
    }
  | { kind: "skip"; reason: string };

/** Sem acento, maiúsculas, espaços simples: para comparar textos do CMS. */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();

const POSITION: Record<string, CmsPosition> = { APOIA: "favor", "COM RESSALVAS": "favor_reservas", "NAO APOIA": "contra" };

function nicknameOf(title: string, consolidated: string): string {
  const own = title.trim();
  const fromConsolidated = /\(([^()]*)\)\s*$/.exec(consolidated)?.[1]?.trim() ?? "";
  return (own || fromConsolidated).slice(0, 80);
}

export function groupProjects(rows: Record<string, string>[]): CmsProject[] {
  const byId = new Map<string, CmsProject>();
  for (const r of rows) {
    const id = (r.ID_PROJETO ?? "").trim().toUpperCase();
    if (!id) continue;
    let p = byId.get(id);
    if (!p) {
      p = {
        cmsId: id,
        type: (r.TIPO ?? "").trim(),
        number: Number(r.NUMERO) || 0,
        year: Number(r.ANO) || 0,
        status: fold(r.STATUS ?? ""),
        houseText: fold(r["CASA LEGISLATIVA"] ?? ""),
        summary: htmlToText(r.EMENTA ?? ""),
        nickname: nicknameOf(r.TITULO_PROJETO ?? "", r.PROJETO_CONSOLIDADO ?? ""),
        assessor: (r.ASSESSOR_RESPONSAVEL ?? "").trim(),
        position: POSITION[fold(r["PROJETO FECOMERCIO"] ?? "")] ?? "none",
        resume: "",
        initialArgument: "",
        arguments: [],
      };
      byId.set(id, p);
    }
    if (!p.resume) p.resume = htmlToText(r.RESUMO ?? "");
    if (!p.initialArgument) p.initialArgument = htmlToText(r.ARGUMENTACAO_INICIAL ?? "");
    const title = htmlToText(r.TITULO_CLASSE ?? "");
    const body = htmlToText(r.ANALISE_DE_IMPACTO_CLASSE ?? "");
    if ((title || body) && !p.arguments.some((a) => a.title === title && a.body === body)) p.arguments.push({ title, body });
  }
  return [...byId.values()];
}

export const hasNote = (p: CmsProject) => p.position !== "none" || !!p.resume || !!p.initialArgument || p.arguments.length > 0;

export function planFor(p: CmsProject): Plan {
  const type = fold(p.type);
  if (!type) return { kind: "skip", reason: "sem tipo" };
  if (type.startsWith("EVENTOS")) return { kind: "skip", reason: "evento ou reunião" };
  if (type === "INDICACAO") return { kind: "skip", reason: "indicação" };
  // Encerrado entra como arquivo (não acompanhado), com ou sem nota: guarda as ações do CMS.
  const tracked = p.status === "TRAMITANDO";

  const house = fold(p.houseText);
  if (type === "INFRAESTRUTURA") return { kind: "manual", manualKind: "infraestrutura", sphere: null, sphereGuessed: false, tracked };
  if (type === "EXECUTIVO") {
    const sphere = house === "CONGRESSO" ? "federal" : "estadual";
    return { kind: "manual", manualKind: "executivo", sphere, sphereGuessed: !house, tracked };
  }
  if (type === "LEGISLATIVO" || house === "CAMARA DE VEREADORES" || house === "CAMARA MUNICIPAL") {
    return { kind: "manual", manualKind: "camara_municipal", sphere: null, sphereGuessed: false, tracked };
  }
  if (p.number <= 0 || p.year <= 0) return { kind: "skip", reason: "sem número" };
  if (house === "CAMARA DEPUTADOS") return { kind: "bill", house: "camara", tracked };
  if (house === "SENADO") return { kind: "bill", house: "senado", tracked };
  if (house === "ASSEMBLEIA LEGISLATIVA") return { kind: "bill", house: "alrs", tracked };
  return { kind: "bill", house: null, tracked };
}
