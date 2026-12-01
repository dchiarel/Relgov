import { and, asc, desc, eq, ilike, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, contactBills, contacts, legislators } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { listBills } from "@/lib/data/bills";
import { searchArguments } from "@/lib/data/notes";
import { listStakeholders, stakeholderSub } from "@/lib/data/stakeholders";
import { billLabel, formatDate, houseLabel } from "@/lib/labels";
import { originLabel } from "@/lib/manual";

export type SearchHit = { id: string; label: string; sub?: string; origin?: string; href: string; avatar?: boolean };
export type SearchResult = { bills: SearchHit[]; legislators: SearchHit[]; stakeholders: SearchHit[]; arguments: SearchHit[]; contacts: SearchHit[] };

const EMPTY: SearchResult = { bills: [], legislators: [], stakeholders: [], arguments: [], contacts: [] };

/** Busca rápida: projetos, parlamentares em exercício, stakeholders ativos, argumentos de notas aprovadas e registros. */
export async function globalSearch(db: Db, user: User, rawQ: string): Promise<SearchResult> {
  const q = rawQ.trim().slice(0, 100);
  if (q.length < 2) return EMPTY;
  const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;

  const billRows = await listBills(db, user, { q, limit: 6 });
  const legRows = await db
    .select()
    .from(legislators)
    .where(and(eq(legislators.active, true), ilike(legislators.name, like)))
    .orderBy(asc(legislators.name))
    .limit(6);
  const stkRows = (await listStakeholders(db, user, { q })).slice(0, 5);
  const argRows = (await searchArguments(db, user, q)).slice(0, 5);
  const contactRows = await db
    .select({ id: contacts.id, date: contacts.contactDate, content: contacts.content })
    .from(contacts)
    .where(ilike(contacts.content, like))
    .orderBy(desc(contacts.contactDate), desc(contacts.createdAt))
    .limit(5);
  const links = contactRows.length
    ? await db
        .select({ contactId: contactBills.contactId, bill: bills })
        .from(contactBills)
        .innerJoin(bills, eq(bills.id, contactBills.billId))
        .where(inArray(contactBills.contactId, contactRows.map((c) => c.id)))
    : [];

  return {
    bills: billRows.map((b) => ({ id: b.id, label: billLabel(b), sub: [b.nickname, b.summary].filter(Boolean).join(" — ") || undefined, origin: originLabel(b), href: `/projetos/${b.id}` })),
    legislators: legRows.map((l) => ({
      id: l.id,
      label: l.name,
      sub: [l.party, houseLabel(l.house)].filter(Boolean).join(" · "),
      href: `/parlamentares/${l.id}`,
      avatar: true,
    })),
    stakeholders: stkRows.map((s) => ({ id: s.id, label: s.name, sub: stakeholderSub(s) || undefined, href: `/stakeholders/${s.id}`, avatar: true })),
    arguments: argRows.map((a) => ({
      id: a.id,
      label: a.title,
      sub: `${a.billLabel} — ${a.body.replace(/\s+/g, " ").slice(0, 120)}`,
      href: `/imprimir/notas/${a.versionId}#arg-${a.id}`,
    })),
    contacts: contactRows.map((c) => {
      const mine = links.filter((x) => x.contactId === c.id).map((x) => x.bill);
      const first = mine[0];
      return {
        id: c.id,
        label: [formatDate(c.date), ...mine.map(billLabel)].join(" · "),
        sub: c.content.replace(/\s+/g, " ").slice(0, 140),
        href: first ? `/projetos/${first.id}#historico` : `/registros/${c.id}/editar`,
      };
    }),
  };
}
