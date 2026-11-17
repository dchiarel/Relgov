import { asc, desc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, bills, contactBills, contactParties, contacts, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { STATUS_LABEL, type ContactStatus } from "@/lib/contacts/validate";
import { toCsv, type CsvColumn } from "@/lib/export/csv";
import { billLabel, houseLabel } from "@/lib/labels";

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
    columns: cols(["casa", "projeto", "tipo", "numero", "ano", "id_oficial", "ementa", "autoria", "responsavel", "acompanhado"]),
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
      "interlocutor_id_oficial",
      "interlocutor_cargo",
      "via_assessor",
      "assessor",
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
          .select({ c: contacts, author: users.email, b: bills, p: contactParties, l: legislators })
          .from(contacts)
          .innerJoin(users, eq(users.id, contacts.authorId))
          .innerJoin(contactBills, eq(contactBills.contactId, contacts.id))
          .innerJoin(bills, eq(bills.id, contactBills.billId))
          .innerJoin(contactParties, eq(contactParties.contactId, contacts.id))
          .leftJoin(legislators, eq(legislators.id, contactParties.legislatorId))
          .orderBy(desc(contacts.contactDate), asc(contacts.id), asc(bills.number), asc(contactParties.id))
      ).map(({ c, author, b, p, l }) => ({
        data: c.contactDate,
        projeto: billLabel(b),
        casa: houseLabel(b.house),
        projeto_id_oficial: b.officialId,
        interlocutor: l?.name ?? p.otherName,
        interlocutor_id_oficial: l?.officialId,
        interlocutor_cargo: l ? null : p.otherRole,
        via_assessor: yesNo(p.viaAide),
        assessor: p.aideName,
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
} satisfies Record<string, Exporter>;

export type ExportName = keyof typeof EXPORTS;
export const isExportName = (name: string): name is ExportName => Object.hasOwn(EXPORTS, name);

export async function exportCsv(db: Db, _user: User, name: ExportName): Promise<string> {
  const e: Exporter = EXPORTS[name];
  return toCsv(await e.rows(db), e.columns);
}
