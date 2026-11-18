import type { BillRefParts } from "@/lib/billref";
import { brasiliaIso, getJson, getText } from "./http";
import { NOT_FOUND, UNEXPECTED, https, newestFirst, sameRef, sentenceCase, type AgendaEntry, type BillHistory, type Source, type SourceBill, type SourceLegislator, type SourceResult } from "./types";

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

type Proposicao = {
  proposicaoId?: string;
  ementa?: string;
  nomeProponente?: string;
  siglaTipoProposicao?: string;
  nroProposicao?: string;
  anoProposicao?: string;
};
type Deputado = { idDeputado?: number; nomeDeputado?: string; siglaPartido?: string; fotoGrandeDeputado?: string; emailDeputado?: string | null };
type OrdemDia = {
  dthOrdemDia?: string;
  dthOrdemDiaSessao?: string;
  siglaTipoProposicao?: string;
  nroProposicao?: string;
  anoProposicao?: string;
};

/** "03/11/2026" → "2026-11-03" */
function brDate(s?: string): string | null {
  return s && /^\d{2}\/\d{2}\/\d{4}/.test(s) ? `${s.slice(6, 10)}-${s.slice(3, 5)}-${s.slice(0, 2)}` : null;
}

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
      const p = (data.proposicoes as Proposicao[]).find((d) => sameRef(ref, d.siglaTipoProposicao, d.nroProposicao, d.anoProposicao));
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

    async fetchHistory(ref: BillRefParts): Promise<SourceResult<BillHistory>> {
      const page = await getText(
        fetchImpl,
        `${BASE}/legislativo/pesquisa?siglaTipoProposicao=${encodeURIComponent(ref.type)}&nroProposicao=${ref.number}&anoProposicao=${ref.year}`,
      );
      if (!page.ok) return page;
      const data = extractAlrsData(page.data);
      if (!data || !Array.isArray(data.proposicoes)) return { ok: false, error: UNEXPECTED };
      type ComSituacoes = Proposicao & { situacoesPorPeriodo?: { situacao?: string; data?: string }[] };
      const p = (data.proposicoes as ComSituacoes[]).find((d) => sameRef(ref, d.siglaTipoProposicao, d.nroProposicao, d.anoProposicao));
      if (!p) return { ok: false, error: NOT_FOUND };
      // Datas "30/03/2026"; a ALRS não informa hora nem órgão em cada situação.
      const events = (p.situacoesPorPeriodo ?? [])
        .filter((s) => s.situacao && /^\d{2}\/\d{2}\/\d{4}$/.test(s.data ?? ""))
        .map((s) => {
          const [d, m, y] = s.data!.split("/");
          return { at: brasiliaIso(`${y}-${m}-${d}`), body: "", title: sentenceCase(s.situacao!), text: "" };
        });
      const sorted = newestFirst(events);
      return { ok: true, data: { status: sorted[0]?.title ?? "", events: sorted } };
    },

    async fetchLegislators(): Promise<SourceResult<SourceLegislator[]>> {
      const r = await getJson<{ lista?: Deputado[] }>(fetchImpl, `${SERVICE}/listarDestaqueDeputados`);
      if (!r.ok) return r;
      if (!Array.isArray(r.data?.lista)) return { ok: false, error: UNEXPECTED };
      const out: SourceLegislator[] = [];
      for (const d of r.data.lista) {
        if (d.idDeputado == null || !d.nomeDeputado) continue;
        out.push({
          house: "alrs",
          officialId: String(d.idDeputado),
          name: d.nomeDeputado.trim(),
          party: d.siglaPartido ?? "",
          state: "RS",
          photoUrl: https(d.fotoGrandeDeputado),
          email: d.emailDeputado ?? "",
        });
      }
      return { ok: true, data: out };
    },

    /**
     * Só o plenário. As pautas das comissões da ALRS existem apenas em PDF, num servidor que
     * recusa download automático; por decisão da equipe, são lançadas à mão no aplicativo.
     */
    async fetchAgenda(fromISO: string, toISO: string): Promise<SourceResult<AgendaEntry[]>> {
      const page = await getText(fetchImpl, `${BASE}/legislativo`);
      if (!page.ok) return page;
      const data = extractAlrsData(page.data);
      if (!data) return { ok: false, error: UNEXPECTED };

      const out = new Map<string, AgendaEntry>();
      const lists: [string, "dthOrdemDia" | "dthOrdemDiaSessao"][] = [
        ["proposicoesOrdemDia", "dthOrdemDia"],
        ["proposicoesOrdemDiaSessao", "dthOrdemDiaSessao"],
      ];
      for (const [listKey, dateKey] of lists) {
        const lista = (data[listKey] as { lista?: OrdemDia[] } | undefined)?.lista ?? [];
        for (const p of lista) {
          const day = brDate(p[dateKey]);
          const number = Number(p.nroProposicao);
          const year = Number(p.anoProposicao);
          if (!day || day < fromISO || day > toISO || !p.siglaTipoProposicao || !number || !year) continue;
          const sourceKey = `alrs:plen-${day}:${p.siglaTipoProposicao}-${number}-${year}`;
          out.set(sourceKey, {
            house: "alrs",
            ref: { type: p.siglaTipoProposicao, number, year },
            body: "Plenário da ALRS",
            startsAt: brasiliaIso(day, "14:00"),
            sourceKey,
          });
        }
      }
      return { ok: true, data: [...out.values()] };
    },
  };
}
