import { and, asc, desc, eq, or } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, contactBills, contactParties, contacts, legislators, stakeholders } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { billLabel, houseLabel } from "@/lib/labels";
import { originLabel } from "@/lib/manual";

export type PickerItem = { id: string; label: string; sub?: string; avatar?: boolean };
/** Quem pode ser marcado com @ no registro. */
export type PersonItem = PickerItem & { kind: "legislator" | "stakeholder" };

/** Dados das buscas da tela de registro: tudo vai para o celular de uma vez, e a busca é instantânea. */
export async function pickerData(db: Db, user: User, alwaysIncludeBillIds: string[] = []) {
  const billRows = await db
    .select()
    .from(bills)
    .where(alwaysIncludeBillIds.length ? or(eq(bills.tracked, true), ...alwaysIncludeBillIds.map((id) => eq(bills.id, id))) : eq(bills.tracked, true))
    .orderBy(desc(bills.year), desc(bills.number));
  const legislatorRows = await db.select().from(legislators).where(eq(legislators.active, true)).orderBy(asc(legislators.name));

  // Sugestões: o que a pessoa usou nos últimos registros, depois os projetos de que é responsável.
  const recentBills = await db
    .select({ id: contactBills.billId })
    .from(contactBills)
    .innerJoin(contacts, eq(contacts.id, contactBills.contactId))
    .where(eq(contacts.authorId, user.id))
    .orderBy(desc(contacts.createdAt))
    .limit(20);
  const recentLegislators = await db
    .select({ id: contactParties.legislatorId })
    .from(contactParties)
    .innerJoin(contacts, eq(contacts.id, contactParties.contactId))
    .where(eq(contacts.authorId, user.id))
    .orderBy(desc(contacts.createdAt))
    .limit(20);
  const stakeholderRows = await db.select().from(stakeholders).where(eq(stakeholders.active, true)).orderBy(asc(stakeholders.name));
  const owned = billRows.filter((b) => b.ownerId === user.id).map((b) => b.id);

  const legislatorItems = legislatorRows.map(
    (l): PickerItem => ({
      id: l.id,
      label: l.name,
      sub: [l.party && (l.house === "alrs" ? l.party : `${l.party}-${l.state}`), houseLabel(l.house)].filter(Boolean).join(" · "),
      avatar: true,
    }),
  );
  const people: PersonItem[] = [
    ...legislatorItems.map((l) => ({ ...l, kind: "legislator" as const })),
    ...stakeholderRows.map((s) => ({ id: s.id, label: s.name, sub: [s.role, s.organization].filter(Boolean).join(" · "), avatar: true, kind: "stakeholder" as const })),
  ].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

  return {
    bills: billRows.map((b): PickerItem => ({ id: b.id, label: `${billLabel(b)} · ${originLabel(b)}`, sub: b.summary || undefined })),
    legislators: legislatorItems,
    people,
    suggestedBillIds: [...new Set([...recentBills.map((r) => r.id), ...owned])],
    suggestedLegislatorIds: [...new Set(recentLegislators.map((r) => r.id).filter((id): id is string => !!id))],
  };
}

export async function getLegislator(db: Db, _user: User, id: string) {
  const [row] = await db.select().from(legislators).where(eq(legislators.id, id));
  return row ?? null;
}

/** Parlamentares em exercício de uma Casa, para escolher quem votou. */
export async function legislatorsOfHouse(db: Db, _user: User, house: string): Promise<PickerItem[]> {
  const rows = await db
    .select()
    .from(legislators)
    .where(and(eq(legislators.house, house), eq(legislators.active, true)))
    .orderBy(asc(legislators.name));
  return rows.map((l) => ({ id: l.id, label: l.name, sub: l.house === "alrs" ? l.party : [l.party, l.state].filter(Boolean).join("-"), avatar: true }));
}
