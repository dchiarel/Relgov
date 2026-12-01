import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { contactParties, contacts, legislators, stakeholders, users } from "@/db/schema";
import { houseLabel } from "@/lib/labels";
import { stakeholderSub } from "@/lib/data/stakeholders";
import { daysBetween } from "@/lib/relationship/heat";

export type RelGroup = "alrs" | "camara" | "senado" | "stakeholder";
export const REL_GROUPS: RelGroup[] = ["alrs", "camara", "senado", "stakeholder"];

export type RelPerson = {
  id: string;
  name: string;
  sub: string;
  group: RelGroup;
  href: string;
  photo: boolean;
  lastDate: string | null;
  lastBy: string | null;
  days: number | null;
};

type Last = { date: string; by: string };

/** "PP-RS · Câmara" */
export const legislatorSub = (l: { party: string; state: string; house: string }) =>
  [[l.party, l.state].filter(Boolean).join("-"), houseLabel(l.house)].filter(Boolean).join(" · ");

/** Último contato concluído de cada parlamentar e stakeholder (o mais recente; no empate, o lançado por último). Uma linha por pessoa. */
async function lastContacts(db: Db) {
  const latest = (col: typeof contactParties.legislatorId | typeof contactParties.stakeholderId) =>
    db
      .selectDistinctOn([col], { id: col, date: contacts.contactDate, by: users.name })
      .from(contactParties)
      .innerJoin(contacts, eq(contacts.id, contactParties.contactId))
      .innerJoin(users, eq(users.id, contacts.authorId))
      .where(and(eq(contacts.status, "done"), isNotNull(col)))
      .orderBy(col, desc(contacts.contactDate), desc(contacts.createdAt));
  const toMap = (rows: { id: string | null; date: string; by: string }[]) => new Map<string, Last>(rows.map((r) => [r.id!, { date: r.date, by: r.by }]));
  const [legRows, stkRows] = await Promise.all([latest(contactParties.legislatorId), latest(contactParties.stakeholderId)]);
  return { leg: toMap(legRows), stk: toMap(stkRows) };
}

const withLast = (last: Last | undefined, today: string) => ({
  lastDate: last?.date ?? null,
  lastBy: last?.by ?? null,
  days: last ? Math.max(0, daysBetween(last.date, today)) : null,
});

/**
 * Quem a equipe precisa manter por perto: deputados estaduais, federais e senadores do RS, parlamentares de
 * outro estado com quem já houve contato, e os stakeholders ativos. Do mais frio ao mais quente; sem contato no fim.
 */
export async function listRelationship(db: Db, _user: User, today: string): Promise<RelPerson[]> {
  const { leg, stk } = await lastContacts(db);
  const legs = await db
    .select()
    .from(legislators)
    .where(and(eq(legislators.active, true), or(eq(legislators.house, "alrs"), eq(legislators.state, "RS"))));
  const known = new Set(legs.map((l) => l.id));
  const others = [...leg.keys()].filter((id) => !known.has(id));
  if (others.length) {
    legs.push(...(await db.select().from(legislators).where(and(eq(legislators.active, true), inArray(legislators.id, others)))));
  }
  const stks = await db.select().from(stakeholders).where(eq(stakeholders.active, true));

  const people: RelPerson[] = [
    ...legs.map((l) => ({
      id: l.id,
      name: l.name,
      sub: legislatorSub(l),
      group: l.house as RelGroup,
      href: `/parlamentares/${l.id}`,
      photo: true,
      ...withLast(leg.get(l.id), today),
    })),
    ...stks.map((s) => ({
      id: s.id,
      name: s.name,
      sub: stakeholderSub(s),
      group: "stakeholder" as const,
      href: `/stakeholders/${s.id}`,
      photo: false,
      ...withLast(stk.get(s.id), today),
    })),
  ];
  return people.sort((a, b) => {
    if (a.days === null || b.days === null) {
      if (a.days !== b.days) return a.days === null ? 1 : -1;
    } else if (a.days !== b.days) return b.days - a.days;
    return a.name.localeCompare(b.name, "pt-BR");
  });
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filterRelationship(list: RelPerson[], opts: { group?: string; q?: string }): RelPerson[] {
  const q = fold(opts.q?.trim() ?? "");
  return list.filter((p) => (!opts.group || p.group === opts.group) && (!q || fold(`${p.name} ${p.sub}`).includes(q)));
}
