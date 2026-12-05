import { and, eq, gt, lte } from 'drizzle-orm'
import type { Db } from '@/lib/db'
import { allowedEmails, sessions, users } from '@/db/schema'
import { hashSecret, newSecret } from './secret'
import type { Role, User } from './types'

export const SESSION_COOKIE = 'session'
export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000

/** Devolve o valor do cookie. O banco guarda só o hash. */
export async function createSession(db: Db, userId: string, now: Date): Promise<string> {
  const value = newSecret()
  await db.insert(sessions).values({
    idHash: hashSecret(value),
    userId,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
  })
  return value
}

/** O perfil vem de allowed_emails a cada leitura: tirar o e-mail da lista encerra o acesso na hora. */
export async function getSessionUser(db: Db, cookieValue: string | undefined, now: Date): Promise<User | null> {
  if (!cookieValue) return null
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: allowedEmails.role,
      mustChangePassword: users.mustChangePassword,
      canApprove: allowedEmails.canApprove,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(allowedEmails, eq(allowedEmails.email, users.email))
    .where(and(eq(sessions.idHash, hashSecret(cookieValue)), gt(sessions.expiresAt, now)))
  return row ? { ...row, role: row.role as Role } : null
}

export async function deleteSession(db: Db, cookieValue: string | undefined): Promise<void> {
  if (cookieValue) await db.delete(sessions).where(eq(sessions.idHash, hashSecret(cookieValue)))
}

/** Apaga as sessões vencidas (rotina diária). Devolve quantas apagou. */
export async function deleteExpiredSessions(db: Db, now: Date): Promise<number> {
  const gone = await db.delete(sessions).where(lte(sessions.expiresAt, now)).returning({ id: sessions.idHash })
  return gone.length
}
