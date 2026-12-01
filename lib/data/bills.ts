import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { parseBillRef } from "@/lib/billref";
import type { ImportRow } from "@/lib/import/bills";
import { NOT_FOUND, type House, type Source } from "@/lib/sources";
import { POSITIONS, type Position } from "@/lib/votes/position";
import { MANUAL_TYPE, MAN_RESERVED } from "@/lib/manual";
import { isUuid } from "@/lib/ids";

export type SourceLookup = (house: House) => Source;
export type BillRow = typeof bills.$inferSelect & { ownerName: string | null; ownerEmail: string | null };

const BAD_REF = "Não entendi o projeto. Use o formato PL 418/2026.";

function sameBill(house: House, ref: { type: string; number: number; year: number }) {
  return and(eq(bills.house, house), eq(bills.type, ref.type), eq(bills.number, ref.number), eq(bills.year, ref.year));
}

/**
 * Passa a acompanhar um projeto. Consulta a fonte oficial para ementa, autor e identificador.
 * Se a fonte estiver indisponível, grava mesmo assim (a ementa é preenchida depois);
 * se a fonte disser que o projeto não existe, recusa.
 */
export async function addTrackedBill(
  db: Db,
  user: User,
  lookup: SourceLookup,
  input: { house: House; refText: string; ownerId?: string | null },
): Promise<{ ok: true; billId: string } | { ok: false; error: string }> {
  const ref = parseBillRef(input.refText);
  if (!ref) return { ok: false, error: BAD_REF };
  if (ref.type === MANUAL_TYPE) return { ok: false, error: MAN_RESERVED };

  const [existing] = await db.select().from(bills).where(sameBill(input.house, ref));
  if (existing) {
    await db
      .update(bills)
      .set({ tracked: true, ...(input.ownerId ? { ownerId: input.ownerId } : {}) })
      .where(eq(bills.id, existing.id));
    return { ok: true, billId: existing.id };
  }

  const fetched = await lookup(input.house).fetchBill(ref);
  if (!fetched.ok && fetched.error === NOT_FOUND) return { ok: false, error: NOT_FOUND };
  const [created] = await db
    .insert(bills)
    .values({
      house: input.house,
      ...ref,
      officialId: fetched.ok ? fetched.data.officialId || null : null,
      summary: fetched.ok ? fetched.data.summary : "",
      author: fetched.ok ? fetched.data.author : "",
      ownerId: input.ownerId || null,
      createdBy: user.id,
    })
    .returning({ id: bills.id });
  return { ok: true, billId: created.id };
}

const withOwner = (db: Db) =>
  db
    .select({
      id: bills.id,
      house: bills.house,
      type: bills.type,
      number: bills.number,
      year: bills.year,
      officialId: bills.officialId,
      summary: bills.summary,
      author: bills.author,
      ownerId: bills.ownerId,
      tracked: bills.tracked,
      notFoundAt: bills.notFoundAt,
      position: bills.position,
      positionUpdatedAt: bills.positionUpdatedAt,
      positionUpdatedBy: bills.positionUpdatedBy,
      createdBy: bills.createdBy,
      createdAt: bills.createdAt,
      manualKind: bills.manualKind,
      manualSphere: bills.manualSphere,
      description: bills.description,
      place: bills.place,
      history: bills.history,
      statusText: bills.statusText,
      historyAt: bills.historyAt,
      historyCheckedAt: bills.historyCheckedAt,
      cmsId: bills.cmsId,
      nickname: bills.nickname,
      ownerName: users.name,
      ownerEmail: users.email,
    })
    .from(bills)
    .leftJoin(users, eq(users.id, bills.ownerId));

export async function listBills(
  db: Db,
  user: User,
  opts: { q?: string; mine?: boolean; limit?: number } = {},
): Promise<BillRow[]> {
  const conds = [eq(bills.tracked, true)];
  if (opts.mine) conds.push(eq(bills.ownerId, user.id));
  const q = opts.q?.trim();
  if (q) {
    const ref = parseBillRef(q);
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    const any = [ilike(bills.summary, like), ilike(bills.nickname, like), ilike(bills.type, like), ilike(bills.description, like), ilike(bills.place, like)];
    if (/^\d+$/.test(q)) any.push(eq(bills.number, Number(q)));
    if (ref) any.push(and(eq(bills.type, ref.type), eq(bills.number, ref.number), eq(bills.year, ref.year))!);
    conds.push(or(...any)!);
  }
  return withOwner(db)
    .where(and(...conds))
    .orderBy(desc(bills.year), asc(bills.type), desc(bills.number))
    .limit(opts.limit ?? 200);
}

export async function getBill(db: Db, _user: User, id: string): Promise<BillRow | null> {
  const [row] = await withOwner(db).where(eq(bills.id, id));
  return row ?? null;
}

export async function setBillOwner(db: Db, _user: User, billId: string, ownerId: string | null): Promise<void> {
  if (!isUuid(billId) || (ownerId !== null && !isUuid(ownerId))) return;
  await db.update(bills).set({ ownerId }).where(eq(bills.id, billId));
}

/** Volta a acompanhar um projeto que tinha saído da lista. */
export async function trackBill(db: Db, _user: User, billId: string): Promise<void> {
  if (!isUuid(billId)) return;
  await db.update(bills).set({ tracked: true }).where(eq(bills.id, billId));
}

/** Deixa de acompanhar. O projeto e o histórico de contatos continuam no banco. */
export async function untrackBill(db: Db, _user: User, billId: string): Promise<void> {
  if (!isUuid(billId)) return;
  await db.update(bills).set({ tracked: false }).where(eq(bills.id, billId));
}

/**
 * Carga inicial por planilha. Não consulta as fontes oficiais (seriam centenas de pedidos
 * numa só requisição): as ementas ficam pendentes e são preenchidas por refreshPendingBills.
 */
export async function importBills(
  db: Db,
  user: User,
  rows: ImportRow[],
): Promise<{ imported: number; unknownOwners: string[] }> {
  const emails = [...new Set(rows.map((r) => r.ownerEmail).filter((e): e is string => !!e))];
  const owners = emails.length ? await db.select().from(users).where(inArray(users.email, emails)) : [];
  const idByEmail = new Map(owners.map((o) => [o.email, o.id]));
  const unknownOwners = emails.filter((e) => !idByEmail.has(e));

  for (const row of rows) {
    const ownerId = row.ownerEmail ? (idByEmail.get(row.ownerEmail) ?? null) : null;
    await db
      .insert(bills)
      .values({ house: row.house, type: row.type, number: row.number, year: row.year, ownerId, createdBy: user.id })
      .onConflictDoUpdate({
        target: [bills.house, bills.type, bills.number, bills.year],
        set: { tracked: true, ...(ownerId ? { ownerId } : {}) },
      });
  }
  return { imported: rows.length, unknownOwners };
}

/** Chamada só pela rota de cron: preenche ementa e identificador dos projetos que entraram sem a fonte. */
export async function refreshPendingBills(
  db: Db,
  lookup: SourceLookup,
  limit: number,
): Promise<{ updated: number; failed: number; notFound: number }> {
  const pending = await db
    .select()
    .from(bills)
    // Projetos manuais (MAN) não têm fonte oficial.
    .where(and(eq(bills.tracked, true), ne(bills.house, "manual"), isNull(bills.officialId), isNull(bills.notFoundAt)))
    // Ordem aleatória: uma fonte instável para um projeto não trava a fila dos outros.
    .orderBy(sql`random()`)
    .limit(limit);
  let updated = 0;
  let failed = 0;
  let notFound = 0;
  for (const b of pending) {
    const r = await lookup(b.house as House).fetchBill({ type: b.type, number: b.number, year: b.year });
    if (!r.ok && r.error === NOT_FOUND) {
      // Número provavelmente errado: marca, mostra no projeto e para de tentar.
      await db.update(bills).set({ notFoundAt: new Date() }).where(eq(bills.id, b.id));
      notFound++;
      continue;
    }
    if (!r.ok || !r.data.officialId) {
      failed++;
      continue;
    }
    await db
      .update(bills)
      .set({ officialId: r.data.officialId, summary: r.data.summary, author: r.data.author })
      .where(eq(bills.id, b.id));
    updated++;
  }
  return { updated, failed, notFound };
}

export async function listTeam(db: Db, _user: User) {
  return db.select({ id: users.id, name: users.name, email: users.email }).from(users).orderBy(asc(users.name));
}

export const billCount = async (db: Db) =>
  (await db.select({ n: sql<number>`count(*)::int` }).from(bills).where(eq(bills.tracked, true)))[0].n;

/** Define a posição da Fecomércio-RS no projeto, guardando quem e quando. */
export async function setBillPosition(db: Db, user: User, billId: string, position: Position): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(billId)) return { ok: false, error: "Projeto não encontrado." };
  if (!POSITIONS.includes(position)) return { ok: false, error: "Posição inválida." };
  await db.update(bills).set({ position, positionUpdatedAt: new Date(), positionUpdatedBy: user.id }).where(eq(bills.id, billId));
  return { ok: true };
}
