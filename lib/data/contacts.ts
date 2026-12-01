import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, contactBills, contactParties, contacts, legislators, stakeholders, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { isUuid } from "@/lib/ids";
import { isOtherParty, isStakeholderParty, validateContact, type ContactInput, type ContactStatus } from "@/lib/contacts/validate";

export type SaveResult = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

export type ContactView = {
  id: string;
  authorId: string;
  authorName: string;
  contactDate: string;
  content: string;
  status: ContactStatus;
  result: string | null;
  nextAction: string | null;
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string | null;
  updatedByName: string | null;
  edited: boolean;
  bills: { id: string; house: string; type: string; number: number; year: number }[];
  /** `role`: cargo de quem não é parlamentar ("cargo · órgão" para stakeholder). */
  parties: { legislatorId: string | null; stakeholderId: string | null; name: string; party: string | null; viaAide: boolean; aideName: string | null; role: string | null }[];
};

const clean = (s: string | undefined) => (s?.trim() ? s.trim() : null);

function fields(input: ContactInput) {
  return {
    contactDate: input.date,
    content: input.content.trim(),
    status: input.status ?? "done",
    result: clean(input.result),
    nextAction: clean(input.nextAction),
    dueDate: input.dueDate || null,
  };
}

/** Grava os vínculos. Projeto e parlamentar repetidos entram uma vez só. */
async function writeLinks(tx: Db, contactId: string, input: ContactInput) {
  const billIds = [...new Set(input.billIds)];
  await tx.insert(contactBills).values(billIds.map((billId) => ({ contactId, billId })));

  const seen = new Set<string>();
  const rows = [];
  for (const p of input.parties) {
    if (isOtherParty(p)) {
      rows.push({ contactId, otherName: p.otherName.trim(), otherRole: clean(p.otherRole) });
    } else if (isStakeholderParty(p)) {
      if (seen.has(p.stakeholderId)) continue;
      seen.add(p.stakeholderId);
      rows.push({ contactId, stakeholderId: p.stakeholderId, viaAide: p.viaAide, aideName: p.viaAide ? clean(p.aideName) : null });
    } else if (!seen.has(p.legislatorId)) {
      seen.add(p.legislatorId);
      rows.push({ contactId, legislatorId: p.legislatorId, viaAide: p.viaAide, aideName: p.viaAide ? clean(p.aideName) : null });
    }
  }
  await tx.insert(contactParties).values(rows);
}

const LINK_ERROR = { ok: false as const, errors: { _: "Projeto ou pessoa não encontrada. Atualize a página e tente de novo." } };

export async function saveContact(db: Db, user: User, input: ContactInput, today: string): Promise<SaveResult> {
  const valid = validateContact(input, today);
  if (!valid.ok) return valid;
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(contacts)
        .values({ ...fields(input), authorId: user.id })
        .returning({ id: contacts.id });
      await writeLinks(tx as unknown as Db, row.id, input);
      return { ok: true as const, id: row.id };
    });
  } catch (err) {
    console.error("Falha ao gravar o registro:", err);
    return LINK_ERROR;
  }
}

export async function updateContact(db: Db, user: User, id: string, input: ContactInput, today: string): Promise<SaveResult> {
  const [existing] = await db.select({ authorId: contacts.authorId }).from(contacts).where(eq(contacts.id, id));
  if (!existing) return { ok: false, errors: { _: "Registro não encontrado." } };
  if (existing.authorId !== user.id) return { ok: false, errors: { _: "Só o autor pode editar este registro." } };
  const valid = validateContact(input, today);
  if (!valid.ok) return valid;
  try {
    return await db.transaction(async (tx) => {
      await tx
        .update(contacts)
        .set({ ...fields(input), updatedAt: sql`now()`, updatedBy: user.id })
        .where(eq(contacts.id, id));
      await tx.delete(contactBills).where(eq(contactBills.contactId, id));
      await tx.delete(contactParties).where(eq(contactParties.contactId, id));
      await writeLinks(tx as unknown as Db, id, input);
      return { ok: true as const, id };
    });
  } catch (err) {
    console.error("Falha ao atualizar o registro:", err);
    return LINK_ERROR;
  }
}

/** Muda só o status. Usado pelo botão "Concluir" das pendências. */
export async function setContactStatus(db: Db, user: User, id: string, status: ContactStatus): Promise<boolean> {
  const rows = await db
    .update(contacts)
    .set({ status, updatedAt: sql`now()`, updatedBy: user.id })
    .where(and(eq(contacts.id, id), eq(contacts.authorId, user.id)))
    .returning({ id: contacts.id });
  return rows.length > 0;
}

async function loadViews(db: Db, ids: string[]): Promise<ContactView[]> {
  if (ids.length === 0) return [];
  const editor = sql<string | null>`(select name from users u2 where u2.id = ${contacts.updatedBy})`;
  const base = await db
    .select({
      id: contacts.id,
      authorId: contacts.authorId,
      authorName: users.name,
      contactDate: contacts.contactDate,
      content: contacts.content,
      status: contacts.status,
      result: contacts.result,
      nextAction: contacts.nextAction,
      dueDate: contacts.dueDate,
      createdAt: contacts.createdAt,
      updatedAt: contacts.updatedAt,
      updatedBy: contacts.updatedBy,
      updatedByName: editor,
    })
    .from(contacts)
    .innerJoin(users, eq(users.id, contacts.authorId))
    .where(inArray(contacts.id, ids));
  const billRows = await db
    .select({ contactId: contactBills.contactId, id: bills.id, house: bills.house, type: bills.type, number: bills.number, year: bills.year })
    .from(contactBills)
    .innerJoin(bills, eq(bills.id, contactBills.billId))
    .where(inArray(contactBills.contactId, ids));
  const partyRows = await db
    .select({
      contactId: contactParties.contactId,
      legislatorId: contactParties.legislatorId,
      legislatorName: legislators.name,
      party: legislators.party,
      stakeholderId: contactParties.stakeholderId,
      stakeholderName: stakeholders.name,
      stakeholderRole: stakeholders.role,
      stakeholderOrg: stakeholders.organization,
      viaAide: contactParties.viaAide,
      aideName: contactParties.aideName,
      otherName: contactParties.otherName,
      otherRole: contactParties.otherRole,
    })
    .from(contactParties)
    .leftJoin(legislators, eq(legislators.id, contactParties.legislatorId))
    .leftJoin(stakeholders, eq(stakeholders.id, contactParties.stakeholderId))
    .where(inArray(contactParties.contactId, ids));

  const byId = new Map(
    base.map((c) => [
      c.id,
      { ...c, status: c.status as ContactStatus, edited: c.updatedBy !== null, bills: [], parties: [] } as ContactView,
    ]),
  );
  for (const { contactId, ...b } of billRows) byId.get(contactId)?.bills.push(b);
  for (const p of partyRows) {
    byId.get(p.contactId)?.parties.push({
      legislatorId: p.legislatorId,
      stakeholderId: p.stakeholderId,
      name: p.legislatorName ?? p.stakeholderName ?? p.otherName ?? "",
      party: p.legislatorId ? p.party : null,
      viaAide: p.viaAide,
      aideName: p.aideName,
      role: p.legislatorId
        ? null
        : p.stakeholderId
          ? [p.stakeholderRole, p.stakeholderOrg].filter(Boolean).join(" · ") || null
          : p.otherRole,
    });
  }
  // Devolve na ordem pedida.
  return ids.map((id) => byId.get(id)).filter((c): c is ContactView => !!c);
}

const newestFirst = [desc(contacts.contactDate), desc(contacts.createdAt)];

export async function getContact(db: Db, _user: User, id: string): Promise<ContactView | null> {
  return (await loadViews(db, [id]))[0] ?? null;
}

export async function listContactsForBill(db: Db, _user: User | null, billId: string, limit = 50): Promise<ContactView[]> {
  const rows = await db
    .select({ id: contacts.id })
    .from(contacts)
    .innerJoin(contactBills, eq(contactBills.contactId, contacts.id))
    .where(eq(contactBills.billId, billId))
    .orderBy(...newestFirst)
    .limit(limit);
  return loadViews(
    db,
    rows.map((r) => r.id),
  );
}

export async function listContactsForLegislator(db: Db, _user: User, legislatorId: string, limit = 50): Promise<ContactView[]> {
  const rows = await db
    .select({ id: contacts.id })
    .from(contacts)
    .innerJoin(contactParties, eq(contactParties.contactId, contacts.id))
    .where(eq(contactParties.legislatorId, legislatorId))
    .orderBy(...newestFirst)
    .limit(limit);
  return loadViews(
    db,
    rows.map((r) => r.id),
  );
}

export async function listContactsForStakeholder(db: Db, _user: User, stakeholderId: string, limit = 50): Promise<ContactView[]> {
  if (!isUuid(stakeholderId)) return [];
  const rows = await db
    .select({ id: contacts.id })
    .from(contacts)
    .innerJoin(contactParties, eq(contactParties.contactId, contacts.id))
    .where(eq(contactParties.stakeholderId, stakeholderId))
    .orderBy(...newestFirst)
    .limit(limit);
  return loadViews(
    db,
    rows.map((r) => r.id),
  );
}

/** Registros abertos do próprio usuário com próxima ação: a matéria-prima das pendências. */
export async function listOpenContacts(db: Db, user: User): Promise<ContactView[]> {
  const rows = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.authorId, user.id), eq(contacts.status, "open"), sql`${contacts.nextAction} is not null`))
    .limit(200);
  return loadViews(
    db,
    rows.map((r) => r.id),
  );
}
