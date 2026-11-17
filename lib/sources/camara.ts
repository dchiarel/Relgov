import type { BillRefParts } from "@/lib/billref";
import { getJson } from "./http";
import { NOT_FOUND, UNEXPECTED, type AgendaEntry, type Source, type SourceBill, type SourceLegislator, type SourceResult } from "./types";

const BASE = "https://dadosabertos.camara.leg.br/api/v2";
const MAX_PAGES = 20;

type Page<T> = { dados: T[]; links?: { rel: string; href: string }[] };
type Proposicao = { id: number; ementa?: string };
type Autor = { nome: string; proponente?: number };
type Deputado = { id: number; nome: string; siglaPartido?: string; siglaUf?: string };

export function camaraSource(fetchImpl: typeof fetch = fetch): Source {
  return {
    async fetchBill(ref: BillRefParts): Promise<SourceResult<SourceBill>> {
      const found = await getJson<Page<Proposicao>>(
        fetchImpl,
        `${BASE}/proposicoes?siglaTipo=${encodeURIComponent(ref.type)}&numero=${ref.number}&ano=${ref.year}`,
      );
      if (!found.ok) return found;
      if (!Array.isArray(found.data?.dados)) return { ok: false, error: UNEXPECTED };
      const p = found.data.dados[0];
      if (!p) return { ok: false, error: NOT_FOUND };

      // Os autores vêm de outra chamada; se ela falhar, o projeto entra sem autor.
      const autores = await getJson<Page<Autor>>(fetchImpl, `${BASE}/proposicoes/${p.id}/autores`);
      let author = "";
      if (autores.ok && Array.isArray(autores.data?.dados)) {
        const all = autores.data.dados;
        const proponentes = all.filter((a) => a.proponente === 1);
        const names = (proponentes.length ? proponentes : all).map((a) => a.nome);
        author = names.slice(0, 3).join(", ") + (names.length > 3 ? " e outros" : "");
      }
      return {
        ok: true,
        data: { house: "camara", ...ref, officialId: String(p.id), summary: (p.ementa ?? "").trim(), author },
      };
    },

    async fetchLegislators(): Promise<SourceResult<SourceLegislator[]>> {
      const out: SourceLegislator[] = [];
      let url: string | undefined = `${BASE}/deputados?itens=100&ordem=ASC&ordenarPor=nome`;
      for (let page = 0; url && page < MAX_PAGES; page++) {
        const r: SourceResult<Page<Deputado>> = await getJson<Page<Deputado>>(fetchImpl, url);
        if (!r.ok) return r;
        if (!Array.isArray(r.data?.dados)) return { ok: false, error: UNEXPECTED };
        for (const d of r.data.dados) {
          out.push({ house: "camara", officialId: String(d.id), name: d.nome, party: d.siglaPartido ?? "", state: d.siglaUf ?? "" });
        }
        url = r.data.links?.find((l) => l.rel === "next")?.href;
      }
      return { ok: true, data: out };
    },

    async fetchAgenda(): Promise<SourceResult<AgendaEntry[]>> {
      return { ok: false, error: "Pauta da Câmara ainda não implementada." };
    },
  };
}
