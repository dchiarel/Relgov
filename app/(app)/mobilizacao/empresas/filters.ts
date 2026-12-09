import { isUuid } from "@/lib/ids";
import { isOrigin, isStatus, type CompanyFilters } from "@/lib/data/mobilization/companies";

export type CompanySearch = { q?: string; situacao?: string; origem?: string; tema?: string; municipio?: string; pagina?: string };

const one = (v: unknown) => (typeof v === "string" ? v : "");

/** Parâmetros da URL (?q=&situacao=&origem=&tema=&municipio=&pagina=) já conferidos; o que não vale é ignorado. */
export function companySearch(sp: Record<string, unknown>): Required<CompanySearch> {
  const situacao = one(sp.situacao);
  const origem = one(sp.origem);
  const tema = one(sp.tema);
  const pagina = Number.parseInt(one(sp.pagina), 10);
  return {
    q: one(sp.q).trim().slice(0, 100),
    situacao: isStatus(situacao) ? situacao : "",
    origem: isOrigin(origem) ? origem : "",
    tema: isUuid(tema) ? tema : "",
    municipio: one(sp.municipio).trim().slice(0, 100),
    pagina: Number.isFinite(pagina) && pagina > 1 ? String(Math.min(pagina, 100000)) : "",
  };
}

export function companyFilters(sp: Record<string, unknown>): CompanyFilters {
  const s = companySearch(sp);
  return {
    q: s.q || undefined,
    status: isStatus(s.situacao) ? s.situacao : undefined,
    origin: isOrigin(s.origem) ? s.origem : undefined,
    topicId: s.tema || undefined,
    city: s.municipio || undefined,
    page: s.pagina ? Number(s.pagina) : 1,
  };
}

/** Endereço da lista (ou de outra rota) com os filtros informados; vazios ficam de fora. */
export function withSearch(path: string, s: CompanySearch): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(s)) if (v) p.set(k, v);
  const q = p.toString();
  return q ? `${path}?${q}` : path;
}
