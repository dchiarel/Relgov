import { parseBillRef, type BillRefParts } from "@/lib/billref";
import { asArray, brasiliaIso, getJson } from "./http";
import { NOT_FOUND, UNEXPECTED, https, newestFirst, sameRef, sentenceCase, type BillHistory, type Committee, type AgendaEntry, type Source, type SourceBill, type SourceLegislator, type SourceResult, isoBirth } from "./types";

const BASE = "https://legis.senado.leg.br/dadosabertos";

type OneOrMany<T> = T | T[] | null | undefined;
type Processo = { id: number; ementa?: string; autoria?: string; identificacao?: string };
type Senador = {
  IdentificacaoParlamentar?: {
    CodigoParlamentar?: string;
    NomeParlamentar?: string;
    SiglaPartidoParlamentar?: string;
    UfParlamentar?: string;
    UrlFotoParlamentar?: string;
    EmailParlamentar?: string;
  };
};
type ComissaoSen = { IdentificacaoComissao?: { SiglaComissao?: string; NomeComissao?: string }; DescricaoParticipacao?: string; DataFim?: string };
type Senadores = { ListaParlamentarEmExercicio?: { Parlamentares?: { Parlamentar?: OneOrMany<Senador> } } };
type ItemReuniao = { nome?: string };
type Parte = { itens?: OneOrMany<ItemReuniao> };
type Reuniao = {
  codigo?: string;
  dataInicio?: string;
  situacao?: string;
  colegiados?: { sigla?: string; nome?: string };
  partes?: OneOrMany<Parte>;
};
type AgendaComissoes = { AgendaReuniao?: { reunioes?: { reuniao?: OneOrMany<Reuniao> } | null } };
type Materia = { SiglaMateria?: string; NumeroMateria?: string; AnoMateria?: string; Parecer?: string };
type Sessao = {
  CodigoSessao?: string;
  Data?: string;
  Hora?: string;
  Casa?: string;
  SituacaoSessao?: string;
  Materias?: { Materia?: OneOrMany<Materia> } | null;
};
type AgendaPlenario = { AgendaPlenario?: { Sessoes?: { Sessao?: OneOrMany<Sessao> } | null } };

const ymd = (iso: string) => iso.replaceAll("-", "");
const RX_RELATOR = /Relator(?:a)?:\s*([^,;.\n]+)/;

export function senadoSource(fetchImpl: typeof fetch = fetch): Source {
  return {
    async fetchBill(ref: BillRefParts): Promise<SourceResult<SourceBill>> {
      const r = await getJson<Processo[]>(
        fetchImpl,
        `${BASE}/processo?sigla=${encodeURIComponent(ref.type)}&numero=${ref.number}&ano=${ref.year}`,
      );
      if (!r.ok) return r;
      if (!Array.isArray(r.data)) return { ok: false, error: UNEXPECTED };
      const p = r.data.find((d) => {
        const id = parseBillRef(d.identificacao ?? "");
        return !!id && sameRef(ref, id.type, id.number, id.year);
      });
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
      for (const s of asArray(list.Parlamentar)) {
        const id = s.IdentificacaoParlamentar;
        if (!id?.CodigoParlamentar || !id.NomeParlamentar) continue;
        out.push({
          house: "senado",
          officialId: id.CodigoParlamentar,
          name: id.NomeParlamentar,
          party: id.SiglaPartidoParlamentar ?? "",
          state: id.UfParlamentar ?? "",
          photoUrl: https(id.UrlFotoParlamentar),
          email: id.EmailParlamentar ?? "",
        });
      }
      return { ok: true, data: out };
    },

    async fetchHistory(_ref: BillRefParts, officialId: string): Promise<SourceResult<BillHistory>> {
      type Informe = { data?: string; colegiado?: { sigla?: string }; descricao?: string };
      type Processo2 = { situacaoAtual?: string; autuacoes?: { informesLegislativos?: Informe[] }[] };
      const r = await getJson<Processo2>(fetchImpl, `${BASE}/processo/${encodeURIComponent(officialId)}?v=1`);
      if (!r.ok) return r;
      if (!r.data || typeof r.data !== "object") return { ok: false, error: UNEXPECTED };
      const informes = asArray(r.data.autuacoes).flatMap((a) => asArray(a.informesLegislativos)).filter((i) => i.data && i.descricao);
      return {
        ok: true,
        data: {
          status: sentenceCase(r.data.situacaoAtual ?? ""),
          events: newestFirst(informes.map((i) => ({ at: brasiliaIso(i.data!.replace(" ", "T")), body: (i.colegiado?.sigla ?? "").trim(), title: i.descricao!.trim(), text: "" }))),
        },
      };
    },

    async fetchBirthdate(officialId: string): Promise<SourceResult<string | null>> {
      const r = await getJson<{ DetalheParlamentar?: { Parlamentar?: { DadosBasicosParlamentar?: { DataNascimento?: string } } } }>(
        fetchImpl,
        `${BASE}/senador/${encodeURIComponent(officialId)}.json`,
      );
      if (!r.ok) return r;
      return { ok: true, data: isoBirth(r.data?.DetalheParlamentar?.Parlamentar?.DadosBasicosParlamentar?.DataNascimento) };
    },

    async fetchCommittees(officialId: string): Promise<SourceResult<Committee[]>> {
      const r = await getJson<{ MembroComissaoParlamentar?: { Parlamentar?: { MembroComissoes?: { Comissao?: OneOrMany<ComissaoSen> } } } }>(
        fetchImpl,
        `${BASE}/senador/${encodeURIComponent(officialId)}/comissoes.json`,
      );
      if (!r.ok) return r;
      const list = asArray(r.data?.MembroComissaoParlamentar?.Parlamentar?.MembroComissoes?.Comissao);
      // Só as atuais (sem data de fim).
      return {
        ok: true,
        data: list
          .filter((c) => !c.DataFim && c.IdentificacaoComissao?.SiglaComissao)
          .map((c) => ({
            acronym: c.IdentificacaoComissao!.SiglaComissao!,
            name: (c.IdentificacaoComissao!.NomeComissao ?? "").trim(),
            role: (c.DescricaoParticipacao ?? "").trim(),
          })),
      };
    },

    async fetchAgenda(fromISO: string, toISO: string): Promise<SourceResult<AgendaEntry[]>> {
      const out = new Map<string, AgendaEntry>();

      // Comissões
      const com = await getJson<AgendaComissoes>(fetchImpl, `${BASE}/comissao/agenda/${ymd(fromISO)}/${ymd(toISO)}.json`);
      if (!com.ok) return com;
      if (!com.data?.AgendaReuniao) return { ok: false, error: UNEXPECTED };
      for (const r of asArray(com.data.AgendaReuniao.reunioes?.reuniao)) {
        if (!r.codigo || !r.dataInicio || /Cancelad/i.test(r.situacao ?? "")) continue;
        const body = r.colegiados?.nome ?? r.colegiados?.sigla ?? "Comissão do Senado";
        for (const parte of asArray(r.partes)) {
          for (const item of asArray(parte.itens)) {
            const ref = parseBillRef(item.nome ?? "");
            if (!ref) continue;
            const sourceKey = `senado:${r.codigo}:${ref.type}-${ref.number}-${ref.year}`;
            out.set(sourceKey, { house: "senado", ref, body, startsAt: brasiliaIso(r.dataInicio), sourceKey });
          }
        }
      }

      // Plenário: o serviço devolve da data pedida até o fim do mês.
      // Se a janela vira o mês, consulta também o mês seguinte.
      const starts = [fromISO];
      if (toISO.slice(0, 7) !== fromISO.slice(0, 7)) starts.push(`${toISO.slice(0, 7)}-01`);
      for (const start of starts) {
        const plen = await getJson<AgendaPlenario>(fetchImpl, `${BASE}/plenario/agenda/mes/${ymd(start)}.json`);
        if (!plen.ok) return plen;
        if (!plen.data?.AgendaPlenario) return { ok: false, error: UNEXPECTED };
        for (const s of asArray(plen.data.AgendaPlenario.Sessoes?.Sessao)) {
          if (!s.CodigoSessao || !s.Data || s.Data < fromISO || s.Data > toISO) continue;
          if (/Cancelad/i.test(s.SituacaoSessao ?? "")) continue;
          const body = s.Casa === "CN" ? "Plenário do Congresso" : "Plenário do Senado";
          for (const m of asArray(s.Materias?.Materia)) {
            const number = Number(m.NumeroMateria);
            const year = Number(m.AnoMateria);
            if (!m.SiglaMateria || !number || !year) continue;
            const sourceKey = `senado:plen-${s.CodigoSessao}:${m.SiglaMateria}-${number}-${year}`;
            const rapporteur = RX_RELATOR.exec(m.Parecer ?? "")?.[1]?.trim();
            out.set(sourceKey, {
              house: "senado",
              ref: { type: m.SiglaMateria, number, year },
              body,
              startsAt: brasiliaIso(s.Data, s.Hora ?? "14:00"),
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
