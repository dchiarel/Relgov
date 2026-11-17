import type { BillRefParts } from "@/lib/billref";
import { asArray, getJson } from "./http";
import { NOT_FOUND, UNEXPECTED, type AgendaEntry, type Source, type SourceBill, type SourceLegislator, type SourceResult } from "./types";

const BASE = "https://legis.senado.leg.br/dadosabertos";

type Processo = { id: number; ementa?: string; autoria?: string };
type Senadores = {
  ListaParlamentarEmExercicio?: {
    Parlamentares?: {
      Parlamentar?: unknown;
    };
  };
};
type Senador = {
  IdentificacaoParlamentar?: {
    CodigoParlamentar?: string;
    NomeParlamentar?: string;
    SiglaPartidoParlamentar?: string;
    UfParlamentar?: string;
  };
};

export function senadoSource(fetchImpl: typeof fetch = fetch): Source {
  return {
    async fetchBill(ref: BillRefParts): Promise<SourceResult<SourceBill>> {
      const r = await getJson<Processo[]>(
        fetchImpl,
        `${BASE}/processo?sigla=${encodeURIComponent(ref.type)}&numero=${ref.number}&ano=${ref.year}`,
      );
      if (!r.ok) return r;
      if (!Array.isArray(r.data)) return { ok: false, error: UNEXPECTED };
      const p = r.data[0];
      if (!p) return { ok: false, error: NOT_FOUND };
      return {
        ok: true,
        data: { house: "senado", ...ref, officialId: String(p.id), summary: (p.ementa ?? "").trim(), author: (p.autoria ?? "").trim() },
      };
    },

    async fetchLegislators(): Promise<SourceResult<SourceLegislator[]>> {
      const r = await getJson<Senadores>(fetchImpl, `${BASE}/senador/lista/atual.json`);
      if (!r.ok) return r;
      const list = r.data?.ListaParlamentarEmExercicio?.Parlamentares;
      if (!list) return { ok: false, error: UNEXPECTED };
      const out: SourceLegislator[] = [];
      for (const s of asArray(list.Parlamentar as Senador | Senador[])) {
        const id = s.IdentificacaoParlamentar;
        if (!id?.CodigoParlamentar || !id.NomeParlamentar) continue;
        out.push({
          house: "senado",
          officialId: id.CodigoParlamentar,
          name: id.NomeParlamentar,
          party: id.SiglaPartidoParlamentar ?? "",
          state: id.UfParlamentar ?? "",
        });
      }
      return { ok: true, data: out };
    },

    async fetchAgenda(): Promise<SourceResult<AgendaEntry[]>> {
      return { ok: false, error: "Pauta do Senado ainda não implementada." };
    },
  };
}
