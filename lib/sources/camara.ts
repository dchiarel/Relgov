import type { BillRefParts } from "@/lib/billref";
import { brasiliaIso, getJson } from "./http";
import { NOT_FOUND, UNEXPECTED, https, isoBirth, newestFirst, sameRef, type BillHistory, type Committee, type AgendaEntry, type Source, type SourceBill, type SourceLegislator, type SourceResult } from "./types";

const BASE = "https://dadosabertos.camara.leg.br/api/v2";
// 100 itens por página: 50 páginas são 5.000 eventos, muito acima de uma quinzena da Câmara.
const MAX_PAGES = 50;
const TOO_MANY = "A Câmara devolveu mais páginas do que o limite de leitura; a lista não foi lida por inteiro e foi descartada.";

type Page<T> = { dados: T[]; links?: { rel: string; href: string }[] };
type Proposicao = { id: number; ementa?: string; siglaTipo?: string; numero?: number | string; ano?: number | string };
type Autor = { nome: string; proponente?: number };
type Deputado = { id: number; nome: string; siglaPartido?: string; siglaUf?: string; urlFoto?: string; email?: string | null };
type Orgao2 = { siglaOrgao?: string; nomeOrgao?: string; titulo?: string; dataFim?: string | null };
type Orgao = { sigla?: string; nome?: string };
type Evento = { id: number; dataHoraInicio: string; situacao?: string; descricaoTipo?: string; orgaos?: Orgao[] };
// A API devolve número e ano ora como número, ora como texto.
type Prop = { siglaTipo?: string; numero?: number | string; ano?: number | string } | null;
type ItemPauta = { proposicao_?: Prop; proposicaoRelacionada_?: Prop; relator?: { nome?: string } | null };

export function camaraSource(fetchImpl: typeof fetch = fetch): Source {
  /**
   * Segue os links `next` até o fim. Se passar de MAX_PAGES, é falha: uma lista cortada faria
   * itens ainda agendados parecerem fora de pauta.
   */
  async function allPages<T>(firstUrl: string): Promise<SourceResult<T[]>> {
    const out: T[] = [];
    let url: string | undefined = firstUrl;
    for (let page = 0; url && page < MAX_PAGES; page++) {
      const r: SourceResult<Page<T>> = await getJson<Page<T>>(fetchImpl, url);
      if (!r.ok) return r;
      if (!Array.isArray(r.data?.dados)) return { ok: false, error: UNEXPECTED };
      out.push(...r.data.dados);
      url = r.data.links?.find((l) => l.rel === "next")?.href;
    }
    if (url) return { ok: false, error: TOO_MANY };
    return { ok: true, data: out };
  }

  return {
    async fetchBill(ref: BillRefParts): Promise<SourceResult<SourceBill>> {
      const found = await getJson<Page<Proposicao>>(
        fetchImpl,
        `${BASE}/proposicoes?siglaTipo=${encodeURIComponent(ref.type)}&numero=${ref.number}&ano=${ref.year}`,
      );
      if (!found.ok) return found;
      if (!Array.isArray(found.data?.dados)) return { ok: false, error: UNEXPECTED };
      const p = found.data.dados.find((d) => sameRef(ref, d.siglaTipo, d.numero, d.ano));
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
      const r = await allPages<Deputado>(`${BASE}/deputados?itens=100&ordem=ASC&ordenarPor=nome`);
      if (!r.ok) return r;
      return {
        ok: true,
        data: r.data.map((d) => ({
          house: "camara",
          officialId: String(d.id),
          name: d.nome,
          party: d.siglaPartido ?? "",
          state: d.siglaUf ?? "",
          photoUrl: https(d.urlFoto),
          email: d.email ?? "",
        })),
      };
    },

    async fetchHistory(_ref: BillRefParts, officialId: string): Promise<SourceResult<BillHistory>> {
      type Tram = { dataHora?: string; sequencia?: number; siglaOrgao?: string; descricaoTramitacao?: string; descricaoSituacao?: string | null; despacho?: string };
      const r = await getJson<Page<Tram>>(fetchImpl, `${BASE}/proposicoes/${encodeURIComponent(officialId)}/tramitacoes`);
      if (!r.ok) return r;
      if (!Array.isArray(r.data?.dados)) return { ok: false, error: UNEXPECTED };
      const list = r.data.dados.filter((t) => t.dataHora);
      // Ordem oficial da Câmara (sequencia); a data empata em andamentos do mesmo minuto.
      const withStatus = [...list].sort((a, b) => (a.sequencia ?? 0) - (b.sequencia ?? 0) || a.dataHora!.localeCompare(b.dataHora!)).filter((t) => t.descricaoSituacao);
      return {
        ok: true,
        data: {
          status: (withStatus.at(-1)?.descricaoSituacao ?? "").trim(),
          events: newestFirst(
            list.map((t) => ({
              at: brasiliaIso(t.dataHora!),
              body: (t.siglaOrgao ?? "").trim(),
              title: (t.descricaoTramitacao ?? "").trim(),
              text: (t.despacho ?? "").trim(),
            })),
          ),
        },
      };
    },

    async fetchBirthdate(officialId: string): Promise<SourceResult<string | null>> {
      const r = await getJson<{ dados?: { dataNascimento?: string | null } }>(fetchImpl, `${BASE}/deputados/${encodeURIComponent(officialId)}`);
      if (!r.ok) return r;
      return { ok: true, data: isoBirth(r.data?.dados?.dataNascimento) };
    },

    async fetchCommittees(officialId: string): Promise<SourceResult<Committee[]>> {
      const r = await allPages<Orgao2>(`${BASE}/deputados/${encodeURIComponent(officialId)}/orgaos?itens=100&ordem=DESC&ordenarPor=dataInicio`);
      if (!r.ok) return r;
      // Só as atuais e só colegiados de fato: o Plenário não é comissão.
      return {
        ok: true,
        data: r.data
          .filter((o) => !o.dataFim && o.siglaOrgao && o.siglaOrgao !== "PLEN")
          .map((o) => ({ acronym: o.siglaOrgao!, name: (o.nomeOrgao ?? "").trim(), role: (o.titulo ?? "").trim() })),
      };
    },

    async fetchAgenda(fromISO: string, toISO: string): Promise<SourceResult<AgendaEntry[]>> {
      const events = await allPages<Evento>(
        `${BASE}/eventos?dataInicio=${fromISO}&dataFim=${toISO}&itens=100&ordem=ASC&ordenarPor=dataHoraInicio`,
      );
      if (!events.ok) return events;

      // Só os eventos deliberativos têm pauta de votação.
      const deliberative = events.data.filter((e) => {
        const tipo = e.descricaoTipo ?? "";
        return /Deliberativa|Deliberação/.test(tipo) && !/Não Deliberativa/.test(tipo) && !/Cancelad/i.test(e.situacao ?? "");
      });

      // Qualquer falha invalida a coleta: uma lista parcial faria itens que continuam
      // em pauta parecerem retirados.
      const out = new Map<string, AgendaEntry>();
      for (const e of deliberative) {
        const r = await getJson<Page<ItemPauta>>(fetchImpl, `${BASE}/eventos/${e.id}/pauta`);
        if (!r.ok) return r;
        if (!Array.isArray(r.data?.dados)) return { ok: false, error: UNEXPECTED };
        const orgao = e.orgaos?.[0];
        const body = orgao?.sigla === "PLEN" ? "Plenário da Câmara" : (orgao?.nome ?? orgao?.sigla ?? "Câmara");
        for (const item of r.data.dados) {
          // O item pode ser um parecer ou requerimento; o projeto de interesse vem então no relacionado.
          for (const p of [item.proposicao_, item.proposicaoRelacionada_]) {
            const number = Number(p?.numero);
            const year = Number(p?.ano);
            if (!p?.siglaTipo || !number || !year) continue;
            const sourceKey = `camara:${e.id}:${p.siglaTipo}-${number}-${year}`;
            const rapporteur = item.relator?.nome ?? out.get(sourceKey)?.rapporteur;
            out.set(sourceKey, {
              house: "camara",
              ref: { type: p.siglaTipo, number, year },
              body,
              startsAt: brasiliaIso(e.dataHoraInicio),
              ...(rapporteur ? { rapporteur } : {}),
              sourceKey,
            });
          }
        }
      }
      return { ok: true, data: [...out.values()] };
    },
  };
}
