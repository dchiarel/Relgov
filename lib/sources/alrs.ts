import type { BillRefParts } from "@/lib/billref";
import { getJson, getText } from "./http";
import { NOT_FOUND, UNEXPECTED, type AgendaEntry, type Source, type SourceBill, type SourceLegislator, type SourceResult } from "./types";

const BASE = "https://ww4.al.rs.gov.br";
// Serviço público que as próprias páginas do portal consultam.
const SERVICE = `${BASE}:5000`;
const RX_SETTINGS = /<script type="application\/json" data-drupal-selector="drupal-settings-json">(.*?)<\/script>/s;

/**
 * O portal não tem API documentada. As páginas trazem os dados em JSON embutido
 * (bloco de configurações do Drupal, chave `alergs_opine_proposicoes`).
 */
export function extractAlrsData(html: string): Record<string, unknown> | null {
  const m = RX_SETTINGS.exec(html);
  if (!m) return null;
  try {
    const settings = JSON.parse(m[1]) as { alergs_opine_proposicoes?: Record<string, unknown> };
    return settings.alergs_opine_proposicoes ?? null;
  } catch {
    return null;
  }
}

type Proposicao = { proposicaoId?: string; ementa?: string; nomeProponente?: string };
type Deputado = { idDeputado?: number; nomeDeputado?: string; siglaPartido?: string };

export function alrsSource(fetchImpl: typeof fetch = fetch): Source {
  return {
    async fetchBill(ref: BillRefParts): Promise<SourceResult<SourceBill>> {
      const page = await getText(
        fetchImpl,
        `${BASE}/legislativo/pesquisa?siglaTipoProposicao=${encodeURIComponent(ref.type)}&nroProposicao=${ref.number}&anoProposicao=${ref.year}`,
      );
      if (!page.ok) return page;
      const data = extractAlrsData(page.data);
      if (!data || !Array.isArray(data.proposicoes)) return { ok: false, error: UNEXPECTED };
      const p = (data.proposicoes as Proposicao[])[0];
      if (!p) return { ok: false, error: NOT_FOUND };
      return {
        ok: true,
        data: {
          house: "alrs",
          ...ref,
          officialId: p.proposicaoId ?? "",
          summary: (p.ementa ?? "").trim(),
          author: (p.nomeProponente ?? "").trim(),
        },
      };
    },

    async fetchLegislators(): Promise<SourceResult<SourceLegislator[]>> {
      const r = await getJson<{ lista?: Deputado[] }>(fetchImpl, `${SERVICE}/listarDestaqueDeputados`);
      if (!r.ok) return r;
      if (!Array.isArray(r.data?.lista)) return { ok: false, error: UNEXPECTED };
      const out: SourceLegislator[] = [];
      for (const d of r.data.lista) {
        if (d.idDeputado == null || !d.nomeDeputado) continue;
        out.push({ house: "alrs", officialId: String(d.idDeputado), name: d.nomeDeputado, party: d.siglaPartido ?? "", state: "RS" });
      }
      return { ok: true, data: out };
    },

    async fetchAgenda(): Promise<SourceResult<AgendaEntry[]>> {
      return { ok: false, error: "Pauta da ALRS ainda não implementada." };
    },
  };
}
