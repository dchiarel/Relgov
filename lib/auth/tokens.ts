import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import type { Db } from '@/lib/db'
import { allowedEmails, loginTokens, users } from '@/db/schema'
import { hashSecret, newSecret } from './secret'
import type { Role, User } from './types'

export const LOGIN_TOKEN_TTL_MS = 15 * 60_000

export async function createLoginToken(db: Db, email: string, now: Date): Promise<string> {
  const token = newSecret()
  await db.insert(loginTokens).values({
    tokenHash: hashSecret(token),
    email,
    createdAt: now,
    expiresAt: new Date(now.getTime() + LOGIN_TOKEN_TTL_MS),
  })
  return token
}

export async function countRecentLoginTokens(db: Db, email: string, now: Date): Promise<number> {
  const since = new Date(now.getTime() - 60 * 60_000)
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(loginTokens)
    .where(and(eq(loginTokens.email, email), gt(loginTokens.createdAt, since)))
  return row?.n ?? 0
}

export async function consumeLoginToken(
  db: Db,
  token: string,
  now: Date,
): Promise<{ ok: true; user: User } | { ok: false }> {
  // Marca como usado numa só instrução: dois cliques simultâneos não entram duas vezes.
  const [used] = await db
    .update(loginTokens)
    .set({ usedAt: now })
    .where(and(eq(loginTokens.tokenHash, hashSecret(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, now)))
    .returning({ email: loginTokens.email })
  if (!used) return { ok: false }

  const [allowed] = await db.select().from(allowedEmails).where(eq(allowedEmails.email, used.email))
  if (!allowed) return { ok: false }
  const role = allowed.role as Role

  const [existing] = await db.select().from(users).where(eq(users.email, used.email))
  if (existing) {
    if (existing.role !== role) await db.update(users).set({ role }).where(eq(users.id, existing.id))
    return { ok: true, user: { id: existing.id, email: existing.email, name: existing.name, role } }
  }
  const [created] = await db
    .insert(users)
    .values({ email: used.email, name: used.email.split('@')[0], role })
    .returning()
  return { ok: true, user: { id: created.id, email: created.email, name: created.name, role } }
}
