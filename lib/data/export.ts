import { isRequestKind, isRequestResult, REQUEST_KIND_LABEL, REQUEST_RESULT_LABEL } from "@/lib/requests/kinds";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db";
import { agendaItems, bills, contactBills, contactParties, contacts, legislators, noteArguments, noteVersions, stakeholders, users, votes, votings } from "@/db/schema";
import { adherence } from "@/lib/votes/adherence";
import { NOTE_ICON_LABEL } from "@/lib/notes/icons";
import { ORIENTATION_LABEL, POSITION_LABEL, RESULT_LABEL, VOTE_LABEL, type Orientation, type Position, type Result, type Vote } from "@/lib/votes/position";
import type { User } from "@/lib/auth/types";
import { STATUS_LABEL, type ContactStatus } from "@/lib/contacts/validate";
import { toCsv, type CsvColumn } from "@/lib/export/csv";
import { billLabel, houseLabel } from "@/lib/labels";
import { originLabel } from "@/lib/manual";

const yesNo = (b: boolean) => (b ? "sim" : "não");
const cols = (keys: string[]): CsvColumn[] => keys.map((k) => ({ key: k, header: k }));

/** Instante → "2026-11-19T09:00:00-03:00" (horário de Brasília, que não tem horário de verão). */
function brasiliaIso(d: Date): string {
  return `${new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 19)}-03:00`;
}

type Exporter = { filename: string; label: string; columns: CsvColumn[]; rows: (db: Db) => Promise<Record<string, unknown>[]> };

/**
 * Saída completa dos dados, com os identificadores oficiais de projetos e parlamentares,
 * para que tudo possa ser levado a outro sistema.
 */
export const EXPORTS = {
  projetos: {
    filename: "projetos.csv",
    label: "Projetos",
    columns: cols(["casa", "projeto", "tipo", "numero", "ano", "id_oficial", "ementa", "autoria", "responsavel", "acompanhado", "categoria_manual", "descricao", "local"]),
    rows: async (db) =>
      (
        await db
          .select({ b: bills, owner: users.email })
          .from(bills)
          .leftJoin(users, eq(users.id, bills.ownerId))
          .orderBy(asc(bills.house), desc(bills.year), asc(bills.type), asc(bills.number))
      ).map(({ b, owner }) => ({
        casa: houseLabel(b.house),
        projeto: billLabel(b),
        tipo: b.type,
        numero: b.number,
        ano: b.year,
        id_oficial: b.officialId,
        ementa: b.summary,
        autoria: b.author,
        responsavel: owner,
        acompanhado: yesNo(b.tracked),
        categoria_manual: b.house === "manual" ? originLabel(b) : "",
        descricao: b.description,
        local: b.place,
      })),
  },
  parlamentares: {
    filename: "parlamentares.csv",
    label: "Parlamentares",
    columns: cols(["casa", "id_oficial", "nome", "partido", "uf", "em_exercicio"]),
    rows: async (db) =>
      (await db.select().from(legislators).orderBy(asc(legislators.house), asc(legislators.name))).map((l) => ({
        casa: houseLabel(l.house),
        id_oficial: l.officialId,
        nome: l.name,
        partido: l.party,
        uf: l.state,
        em_exercicio: yesNo(l.active),
      })),
  },
  registros: {
    filename: "registros.csv",
    label: "Registros de contato",
    columns: cols([
      "data",
      "projeto",
      "casa",
      "projeto_id_oficial",
      "interlocutor",
      "interlocutor_tipo",
      "interlocutor_id_oficial",
      "interlocutor_cargo",
      "interlocutor_orgao",
      "via_assessor",
      "assessor",
      "pedido",
      "resultado_pedido",
      "conteudo",
      "status",
      "resultado",
      "proxima_acao",
      "prazo",
      "autor",
      "registro_id",
    ]),
    // Uma linha por registro × interlocutor × projeto.
    rows: async (db) =>
      (
        await db
          .select({ c: contacts, author: users.email, b: bills, p: contactParties, l: legislators, s: stakeholders })
          .from(contacts)
          .innerJoin(users, eq(users.id, contacts.authorId))
          .innerJoin(contactBills, eq(contactBills.contactId, contacts.id))
          .innerJoin(bills, eq(bills.id, contactBills.billId))
          .innerJoin(contactParties, eq(contactParties.contactId, contacts.id))
          .leftJoin(legislators, eq(legislators.id, contactParties.legislatorId))
          .leftJoin(stakeholders, eq(stakeholders.id, contactParties.stakeholderId))
          .orderBy(desc(contacts.contactDate), asc(contacts.id), asc(bills.number), asc(contactParties.id))
      ).map(({ c, author, b, p, l, s }) => ({
        data: c.contactDate,
        projeto: billLabel(b),
        casa: houseLabel(b.house),
        projeto_id_oficial: b.officialId,
        interlocutor: l?.name ?? s?.name ?? p.otherName,
        interlocutor_tipo: l ? "parlamentar" : s ? "stakeholder" : "outro",
        interlocutor_id_oficial: l?.officialId,
        interlocutor_cargo: l ? null : s ? s.role : p.otherRole,
        interlocutor_orgao: s?.organization || null,
        via_assessor: yesNo(p.viaAide),
        assessor: p.aideName,
        pedido: isRequestKind(c.requestKind) ? REQUEST_KIND_LABEL[c.requestKind] : null,
        resultado_pedido: isRequestResult(p.requestResult) ? REQUEST_RESULT_LABEL[p.requestResult] : null,
        conteudo: c.content,
        status: STATUS_LABEL[c.status as ContactStatus] ?? c.status,
        resultado: c.result,
        proxima_acao: c.nextAction,
        prazo: c.dueDate,
        autor: author,
        registro_id: c.id,
      })),
  },
  pauta: {
    filename: "pauta.csv",
    label: "Itens de pauta",
    columns: cols(["casa", "projeto", "projeto_id_oficial", "colegiado", "inicio", "relator", "origem", "situacao"]),
    rows: async (db) =>
      (
        await db
          .select({ i: agendaItems, b: bills })
          .from(agendaItems)
          .innerJoin(bills, eq(bills.id, agendaItems.billId))
          .orderBy(desc(agendaItems.startsAt))
      ).map(({ i, b }) => ({
        casa: houseLabel(i.house),
        projeto: billLabel(b),
        projeto_id_oficial: b.officialId,
        colegiado: i.body,
        inicio: brasiliaIso(i.startsAt),
        relator: i.rapporteur,
        origem: i.source === "manual" ? "manual" : "automática",
        situacao: i.status === "removed" ? "retirado" : "agendado",
      })),
  },
  votacoes: {
    filename: "votacoes.csv",
    label: "Votações",
    columns: cols(["data", "projeto", "casa", "projeto_id_oficial", "colegiado", "o_que_foi_votado", "orientacao", "resultado", "simbolica", "votacao_id"]),
    rows: async (db) =>
      (
        await db
          .select({ v: votings, b: bills })
          .from(votings)
          .innerJoin(bills, eq(bills.id, votings.billId))
          .orderBy(desc(votings.votedOn), asc(votings.id))
      ).map(({ v, b }) => ({
        data: v.votedOn,
        projeto: billLabel(b),
        casa: houseLabel(b.house),
        projeto_id_oficial: b.officialId,
        colegiado: v.body,
        o_que_foi_votado: v.subject,
        orientacao: ORIENTATION_LABEL[v.orientation as Orientation],
        resultado: RESULT_LABEL[v.result as Result],
        simbolica: yesNo(v.symbolic),
        votacao_id: v.id,
      })),
  },
  votos: {
    filename: "votos.csv",
    label: "Votos",
    columns: cols(["data", "projeto", "casa", "parlamentar", "parlamentar_id_oficial", "partido", "voto", "orientacao", "com_a_fecomercio", "votacao_id"]),
    rows: async (db) =>
      (
        await db
          .select({ v: votings, b: bills, l: legislators, vote: votes.vote })
          .from(votes)
          .innerJoin(votings, eq(votings.id, votes.votingId))
          .innerJoin(bills, eq(bills.id, votings.billId))
          .innerJoin(legislators, eq(legislators.id, votes.legislatorId))
          .orderBy(desc(votings.votedOn), asc(votings.id), asc(legislators.name))
      ).map(({ v, b, l, vote }) => {
        const counted = adherence([{ orientation: v.orientation as Orientation, vote: vote as Vote, symbolic: v.symbolic }]);
        return {
          data: v.votedOn,
          projeto: billLabel(b),
          casa: houseLabel(b.house),
          parlamentar: l.name,
          parlamentar_id_oficial: l.officialId,
          partido: l.party,
          voto: VOTE_LABEL[vote as Vote],
          orientacao: ORIENTATION_LABEL[v.orientation as Orientation],
          // "fora da conta" quando abstenção, ausência ou orientação Liberado.
          com_a_fecomercio: counted.counted ? yesNo(counted.aligned === 1) : "fora da conta",
          votacao_id: v.id,
        };
      }),
  },
  notas: {
    filename: "notas.csv",
    label: "Notas técnicas",
    columns: cols(["projeto", "casa", "projeto_id_oficial", "versao", "situacao", "nome_curto", "posicao", "resumo", "escrita_por", "aprovada_por", "aprovada_em", "nota_id"]),
    rows: async (db) => {
      const name = (col: AnyPgColumn) => sql<string | null>`(select name from users u where u.id = ${col})`;
      return (
        await db
          .select({ n: noteVersions, b: bills, author: name(noteVersions.createdBy), approver: name(noteVersions.approvedBy) })
          .from(noteVersions)
          .innerJoin(bills, eq(bills.id, noteVersions.billId))
          .orderBy(asc(bills.year), asc(bills.type), asc(bills.number), desc(noteVersions.version))
      ).map(({ n, b, author, approver }) => ({
        projeto: billLabel(b),
        casa: originLabel(b),
        projeto_id_oficial: b.officialId,
        versao: n.version,
        situacao: NOTE_STATUS_LABEL[n.status] ?? n.status,
        nome_curto: n.shortName,
        posicao: POSITION_LABEL[n.position as Position],
        resumo: n.summary,
        escrita_por: author,
        aprovada_por: approver,
        aprovada_em: n.approvedAt ? brasiliaIso(n.approvedAt) : null,
        nota_id: n.id,
      }));
    },
  },
  argumentos: {
    filename: "argumentos.csv",
    label: "Argumentos das notas",
    columns: cols(["projeto", "versao", "situacao", "ordem", "simbolo", "simbolo_chave", "titulo", "texto", "figura_legenda", "nota_id"]),
    rows: async (db) =>
      (
        await db
          .select({ a: noteArguments, n: noteVersions, b: bills })
          .from(noteArguments)
          .innerJoin(noteVersions, eq(noteVersions.id, noteArguments.versionId))
          .innerJoin(bills, eq(bills.id, noteVersions.billId))
          .orderBy(asc(bills.year), asc(bills.type), asc(bills.number), desc(noteVersions.version), asc(noteArguments.ord))
      ).map(({ a, n, b }) => ({
        projeto: billLabel(b),
        versao: n.version,
        situacao: NOTE_STATUS_LABEL[n.status] ?? n.status,
        ordem: a.ord,
        simbolo: NOTE_ICON_LABEL[a.icon] ?? a.icon,
        simbolo_chave: a.icon,
        titulo: a.title,
        texto: a.body,
        figura_legenda: a.figureId ? (a.figureCaption ?? "") : "",
        nota_id: n.id,
      })),
  },
} satisfies Record<string, Exporter>;

const NOTE_STATUS_LABEL: Record<string, string> = { draft: "rascunho", approved: "aprovada", superseded: "substituída" };

export type ExportName = keyof typeof EXPORTS;
export const isExportName = (name: string): name is ExportName => Object.hasOwn(EXPORTS, name);

export async function exportCsv(db: Db, _user: User, name: ExportName): Promise<string> {
  const e: Exporter = EXPORTS[name];
  return toCsv(await e.rows(db), e.columns);
}
