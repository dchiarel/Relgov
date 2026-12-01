import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { contactParties, contacts, legislators, stakeholders } from "@/db/schema";
import type { Source } from "@/lib/sources/types";
import { isUuid } from "@/lib/ids";
import { parseBirth, upcomingBirthdays } from "@/lib/stakeholders/birthdays";
import { stakeholderSub } from "@/lib/data/stakeholders";
import { legislatorSub } from "@/lib/data/relationship";

/** Quem a fonte não informou só é consultado de novo depois deste prazo. */
const RECHECK_DAYS = 30;

/** Parlamentares com contato concluído registrado. */
async function contactedLegislators(db: Db): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: contactParties.legislatorId })
    .from(contactParties)
    .innerJoin(contacts, eq(contacts.id, contactParties.contactId))
    .where(and(eq(contacts.status, "done"), isNotNull(contactParties.legislatorId)));
  return rows.map((r) => r.id!);
}

/** O mesmo grupo do Relacionamento: ALRS, RS nas outras Casas e quem já teve contato. */
async function inScope(db: Db) {
  const contacted = await contactedLegislators(db);
  const scope = [eq(legislators.house, "alrs"), eq(legislators.state, "RS")];
  if (contacted.length) scope.push(inArray(legislators.id, contacted));
  return or(...scope)!;
}

/**
 * Busca na Câmara e no Senado a data de nascimento de quem ainda não tem. Quem a fonte não informa
 * só é consultado de novo depois de 30 dias; quem falhou é tentado na rodada seguinte.
 */
export async function syncBirthdates(
  db: Db,
  sources: { camara: Source; senado: Source },
  now: Date = new Date(),
  concurrency = 4,
): Promise<{ updated: number; failed: number }> {
  const recheck = new Date(now.getTime() - RECHECK_DAYS * 24 * 60 * 60 * 1000);
  const todo = await db
    .select({ id: legislators.id, house: legislators.house, officialId: legislators.officialId })
    .from(legislators)
    .where(
      and(
        eq(legislators.active, true),
        inArray(legislators.house, ["camara", "senado"]),
        isNull(legislators.birthDay),
        or(isNull(legislators.birthCheckedAt), lt(legislators.birthCheckedAt, recheck)),
        await inScope(db),
      ),
    );
  let updated = 0;
  let failed = 0;
  const queue = [...todo];
  async function worker() {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const fetchBirthdate = sources[item.house as "camara" | "senado"].fetchBirthdate;
      const r = fetchBirthdate ? await fetchBirthdate(item.officialId) : null;
      if (!r?.ok) {
        failed++;
        continue;
      }
      const [y, m, d] = r.data ? r.data.split("-").map(Number) : [null, null, null];
      try {
        await db.update(legislators).set({ birthDay: d, birthMonth: m, birthYear: y, birthCheckedAt: now }).where(eq(legislators.id, item.id));
        if (r.data) updated++;
      } catch (err) {
        console.error("Falha ao gravar a data de nascimento:", err);
        failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return { updated, failed };
}

/** Data lançada à mão: só deputados estaduais (a ALRS não publica). Tudo vazio apaga. */
export async function setLegislatorBirth(
  db: Db,
  _user: User,
  id: string,
  input: { birthDay?: string; birthMonth?: string; birthYear?: string },
  today: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(id)) return { ok: false, error: "Parlamentar não encontrado." };
  const parsed = parseBirth(input, today);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const rows = await db
    .update(legislators)
    .set(parsed.value)
    .where(and(eq(legislators.id, id), eq(legislators.house, "alrs")))
    .returning({ id: legislators.id });
  return rows.length ? { ok: true } : { ok: false, error: "Só a data dos deputados estaduais é lançada à mão; a de federais e senadores vem da fonte oficial." };
}

export type UpcomingBirthday = { id: string; name: string; sub: string; href: string; photo: boolean; date: string; inDays: number; turning: number | null };

/** Aniversariantes de hoje até daqui a 30 dias: stakeholders e parlamentares em exercício do grupo do Relacionamento. */
export async function listUpcomingBirthdays(db: Db, _user: User, today: string): Promise<UpcomingBirthday[]> {
  const scope = await inScope(db);
  const [stks, legs] = await Promise.all([
    db.select().from(stakeholders).where(and(eq(stakeholders.active, true), isNotNull(stakeholders.birthDay))),
    db.select().from(legislators).where(and(eq(legislators.active, true), isNotNull(legislators.birthDay), scope)),
  ]);
  const people = [
    ...stks.map((s) => ({ id: s.id, name: s.name, birthDay: s.birthDay, birthMonth: s.birthMonth, birthYear: s.birthYear, sub: stakeholderSub(s), href: `/stakeholders/${s.id}`, photo: false })),
    ...legs.map((l) => ({ id: l.id, name: l.name, birthDay: l.birthDay, birthMonth: l.birthMonth, birthYear: l.birthYear, sub: legislatorSub(l), href: `/parlamentares/${l.id}`, photo: true })),
  ];
  return upcomingBirthdays(people, today).map(({ id, name, sub, href, photo, date, inDays, turning }) => ({ id, name, sub, href, photo, date, inDays, turning }));
}
