import { and, asc, eq, ilike, isNotNull, or, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { stakeholders } from "@/db/schema";
import { isUuid } from "@/lib/ids";
import { validateStakeholder, type StakeholderInput } from "@/lib/stakeholders/validate";
import { parseBirth, upcomingBirthdays } from "@/lib/stakeholders/birthdays";
import { todayInSaoPaulo } from "@/lib/dates";

export type { StakeholderInput } from "@/lib/stakeholders/validate";
export type StakeholderRow = typeof stakeholders.$inferSelect;
type Result = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

const fields = (i: StakeholderInput) => ({
  name: i.name.trim(),
  role: i.role.trim(),
  organization: (i.organization ?? "").trim(),
  sphere: i.sphere || null,
  city: (i.city ?? "").trim(),
  email: (i.email ?? "").trim(),
  phone: (i.phone ?? "").trim(),
  notes: (i.notes ?? "").trim(),
  ...birth(i),
});

const birth = (i: StakeholderInput) => {
  const r = parseBirth(i, todayInSaoPaulo());
  return r.ok ? r.value : { birthDay: null, birthMonth: null, birthYear: null };
};

/** "Secretário da Fazenda · Governo do Estado do RS" */
export const stakeholderSub = (s: { role: string; organization: string }) => [s.role, s.organization].filter(Boolean).join(" · ");

export async function createStakeholder(db: Db, user: User, input: StakeholderInput): Promise<Result> {
  const errors = validateStakeholder(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  const [row] = await db.insert(stakeholders).values({ ...fields(input), createdBy: user.id }).returning({ id: stakeholders.id });
  return { ok: true, id: row.id };
}

export async function updateStakeholder(db: Db, _user: User, id: string, input: StakeholderInput): Promise<Result> {
  if (!isUuid(id)) return { ok: false, errors: { name: "Stakeholder não encontrado." } };
  const errors = validateStakeholder(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  const rows = await db.update(stakeholders).set({ ...fields(input), updatedAt: new Date() }).where(eq(stakeholders.id, id)).returning({ id: stakeholders.id });
  return rows.length ? { ok: true, id } : { ok: false, errors: { name: "Stakeholder não encontrado." } };
}

/** Desativar = "não ocupa mais o cargo": some da @ e das listas; a página e o histórico ficam. */
export async function setStakeholderActive(db: Db, _user: User, id: string, active: boolean): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db.update(stakeholders).set({ active, updatedAt: new Date() }).where(eq(stakeholders.id, id)).returning({ id: stakeholders.id });
  return rows.length > 0;
}

export async function getStakeholder(db: Db, _user: User, id: string): Promise<StakeholderRow | null> {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(stakeholders).where(eq(stakeholders.id, id));
  return row ?? null;
}

export async function listStakeholders(db: Db, _user: User, opts: { q?: string; sphere?: string; includeInactive?: boolean }): Promise<StakeholderRow[]> {
  const conds: SQL[] = [];
  if (!opts.includeInactive) conds.push(eq(stakeholders.active, true));
  if (opts.sphere) conds.push(eq(stakeholders.sphere, opts.sphere));
  const q = opts.q?.trim().slice(0, 100);
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    conds.push(or(ilike(stakeholders.name, like), ilike(stakeholders.role, like), ilike(stakeholders.organization, like), ilike(stakeholders.city, like))!);
  }
  return db.select().from(stakeholders).where(and(...conds)).orderBy(asc(stakeholders.name)).limit(500);
}

/** Aniversariantes de hoje até daqui a 30 dias, entre quem está no cargo. */
export async function listUpcomingBirthdays(db: Db, _user: User, today: string) {
  const rows = await db
    .select({
      id: stakeholders.id,
      name: stakeholders.name,
      role: stakeholders.role,
      organization: stakeholders.organization,
      birthDay: stakeholders.birthDay,
      birthMonth: stakeholders.birthMonth,
      birthYear: stakeholders.birthYear,
    })
    .from(stakeholders)
    .where(and(eq(stakeholders.active, true), isNotNull(stakeholders.birthDay)));
  return upcomingBirthdays(rows, today);
}
