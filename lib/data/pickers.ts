import { and, asc, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, contactBills, contactParties, contacts, legislators, stakeholders } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { billLabel, houseLabel } from "@/lib/labels";
import { originLabel } from "@/lib/manual";
import { parseBillRef } from "@/lib/billref";
import { isUuid } from "@/lib/ids";

export type PickerItem = { id: string; label: string; sub?: string; avatar?: boolean };
/** Quem pode ser marcado com @ no registro. */
export type PersonItem = PickerItem & { kind: "legislator" | "stakeholder" };

/** Só as colunas que a escolha de projeto usa (a tramitação inteira fica no banco). */
const OPTION_COLUMNS = {
  id: bills.id,
  type: bills.type,
  number: bills.number,
  year: bills.year,
  house: bills.house,
  manualKind: bills.manualKind,
  manualSphere: bills.manualSphere,
  summary: bills.summary,
  ownerId: bills.ownerId,
};
type OptionRow = { id: string; type: string; number: number; year: number; house: string; manualKind: string | null; manualSphere: string | null; summary: string };
const toOption = (b: OptionRow): PickerItem => ({ id: b.id, label: `${billLabel(b)} · ${originLabel(b)}`, sub: b.summary || undefined });

// Sem acento e em minúsculas, nos dois lados da comparação (funciona sem a extensão unaccent).
const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const PLAIN = "aaaaaeeeeiiiiooooouuuucn";
const fold = (s: string) => s.normalize("NFC").toLowerCase().replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, (c) => PLAIN[ACCENTED.indexOf(c)]);
const folded = (col: SQL) => sql`translate(lower(${col}), ${ACCENTED}, ${PLAIN})`;

/**
 * Escolha de projeto: o celular recebe só as sugestões (os últimos que a pessoa usou e os de que é
 * responsável) e os projetos pedidos em `alwaysIncludeBillIds`; o resto vem de searchBillOptions,
 * enquanto a pessoa digita. Antes ia tudo (~2.300 projetos, 1 MB na tela de registro).
 */
export async function pickerData(db: Db, user: User, alwaysIncludeBillIds: string[] = []) {
  const legislatorRows = await db.select().from(legislators).where(eq(legislators.active, true)).orderBy(asc(legislators.name));

  // Sugestões: o que a pessoa usou nos últimos registros, depois os projetos de que é responsável.
  const recentBills = await db
    .select({ id: contactBills.billId })
    .from(contactBills)
    .innerJoin(contacts, eq(contacts.id, contactBills.contactId))
    .innerJoin(bills, eq(bills.id, contactBills.billId))
    .where(and(eq(contacts.authorId, user.id), eq(bills.tracked, true)))
    .orderBy(desc(contacts.createdAt))
    .limit(20);
  const owned = await db
    .select({ id: bills.id })
    .from(bills)
    .where(and(eq(bills.tracked, true), eq(bills.ownerId, user.id)))
    .orderBy(desc(bills.year), desc(bills.number))
    .limit(40);
  const suggestedBillIds = [...new Set([...recentBills.map((r) => r.id), ...owned.map((r) => r.id)])];
  const [any] = await db.select({ id: bills.id }).from(bills).where(eq(bills.tracked, true)).limit(1);

  const recentLegislators = await db
    .select({ id: contactParties.legislatorId })
    .from(contactParties)
    .innerJoin(contacts, eq(contacts.id, contactParties.contactId))
    .where(eq(contacts.authorId, user.id))
    .orderBy(desc(contacts.createdAt))
    .limit(20);
  const stakeholderRows = await db.select().from(stakeholders).where(eq(stakeholders.active, true)).orderBy(asc(stakeholders.name));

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

  const wanted = [...new Set([...suggestedBillIds, ...alwaysIncludeBillIds])];
  const known = new Map((await billOptions(db, wanted)).map((b) => [b.id, b]));
  return {
    bills: wanted.map((id) => known.get(id)).filter((b): b is PickerItem => !!b),
    hasBills: !!any,
    legislators: legislatorItems,
    people,
    suggestedBillIds,
    suggestedLegislatorIds: [...new Set(recentLegislators.map((r) => r.id).filter((id): id is string => !!id))],
  };
}

/** Rótulos de projetos já conhecidos pelo id (acompanhados ou não), na mesma forma da busca. */
export async function billOptions(db: Db, ids: string[]): Promise<PickerItem[]> {
  const valid = ids.filter(isUuid);
  if (valid.length === 0) return [];
  return (await db.select(OPTION_COLUMNS).from(bills).where(inArray(bills.id, valid))).map(toOption);
}

/**
 * Busca de projeto acompanhado enquanto a pessoa digita: todas as palavras precisam aparecer
 * (ementa, apelido, tipo, descrição ou local), sem diferenciar acento; número e referência
 * completa ("PL 418/2026") também valem. Os mais recentes primeiro, no máximo `limit`.
 */
export async function searchBillOptions(db: Db, _user: User, rawQ: string, limit = 8): Promise<PickerItem[]> {
  const q = rawQ.trim().slice(0, 100);
  const words = fold(q).replace(/[%_\\]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const text = folded(sql`${bills.summary} || ' ' || ${bills.nickname} || ' ' || ${bills.type} || ' ' || ${bills.description} || ' ' || ${bills.place}`);
  const any: SQL[] = [and(...words.map((w) => sql`${text} like ${`%${w}%`}`))!];
  if (/^\d+$/.test(q)) any.push(eq(bills.number, Number(q)));
  const ref = parseBillRef(q);
  if (ref) any.push(and(eq(bills.type, ref.type), eq(bills.number, ref.number), eq(bills.year, ref.year))!);
  const rows = await db
    .select(OPTION_COLUMNS)
    .from(bills)
    .where(and(eq(bills.tracked, true), or(...any)))
    .orderBy(desc(bills.year), desc(bills.number))
    .limit(limit);
  return rows.map(toOption);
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
