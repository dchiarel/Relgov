import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDb } from '@/tests/helpers/db'
import type { Db } from '@/lib/db'
import { allowedEmails, loginTokens, sessions } from '@/db/schema'
import { consumeLoginToken, createLoginToken, countRecentLoginTokens } from '@/lib/auth/tokens'
import { createSession, getSessionUser } from '@/lib/auth/session'

const T0 = new Date('2026-11-17T12:00:00Z')
const plus = (ms: number) => new Date(T0.getTime() + ms)
const MIN = 60_000
const DAY = 24 * 60 * MIN
const EMAIL = 'ana@fecomercio-rs.org.br'

let db: Db
beforeEach(async () => {
  db = await createTestDb()
  await db.insert(allowedEmails).values({ email: EMAIL, role: 'admin' })
})

test('link válido entra e cria o usuário com o perfil de allowed_emails', async () => {
  const token = await createLoginToken(db, EMAIL, T0)
  const r = await consumeLoginToken(db, token, plus(MIN))
  expect(r.ok).toBe(true)
  if (r.ok) {
    expect(r.user.email).toBe(EMAIL)
    expect(r.user.role).toBe('admin')
    expect(r.user.name).toBe('ana')
  }
})

test('segundo acesso do mesmo e-mail reaproveita o usuário', async () => {
  const a = await consumeLoginToken(db, await createLoginToken(db, EMAIL, T0), plus(MIN))
  const b = await consumeLoginToken(db, await createLoginToken(db, EMAIL, plus(2 * MIN)), plus(3 * MIN))
  expect(a.ok && b.ok && a.user.id === b.user.id).toBe(true)
})

test('link usado duas vezes: a segunda é recusada', async () => {
  const token = await createLoginToken(db, EMAIL, T0)
  expect((await consumeLoginToken(db, token, plus(MIN))).ok).toBe(true)
  expect(await consumeLoginToken(db, token, plus(2 * MIN))).toEqual({ ok: false })
})

test('link vencido é recusado', async () => {
  const token = await createLoginToken(db, EMAIL, T0)
  expect(await consumeLoginToken(db, token, plus(16 * MIN))).toEqual({ ok: false })
})

test('link ainda vale aos 14 minutos', async () => {
  const token = await createLoginToken(db, EMAIL, T0)
  expect((await consumeLoginToken(db, token, plus(14 * MIN))).ok).toBe(true)
})

test('token inexistente é recusado', async () => {
  expect(await consumeLoginToken(db, 'nao-existe', T0)).toEqual({ ok: false })
})

test('link de e-mail que saiu de allowed_emails é recusado', async () => {
  const token = await createLoginToken(db, EMAIL, T0)
  await db.delete(allowedEmails).where(eq(allowedEmails.email, EMAIL))
  expect(await consumeLoginToken(db, token, plus(MIN))).toEqual({ ok: false })
})

test('sessão válida devolve o usuário', async () => {
  const r = await consumeLoginToken(db, await createLoginToken(db, EMAIL, T0), plus(MIN))
  if (!r.ok) throw new Error('login falhou')
  const cookie = await createSession(db, r.user.id, plus(MIN))
  expect((await getSessionUser(db, cookie, plus(DAY)))?.email).toBe(EMAIL)
})

test('e-mail removido de allowed_emails perde a sessão', async () => {
  const r = await consumeLoginToken(db, await createLoginToken(db, EMAIL, T0), plus(MIN))
  if (!r.ok) throw new Error('login falhou')
  const cookie = await createSession(db, r.user.id, plus(MIN))
  await db.delete(allowedEmails).where(eq(allowedEmails.email, EMAIL))
  expect(await getSessionUser(db, cookie, plus(2 * MIN))).toBeNull()
})

test('mudança de perfil em allowed_emails vale na sessão já aberta', async () => {
  const r = await consumeLoginToken(db, await createLoginToken(db, EMAIL, T0), plus(MIN))
  if (!r.ok) throw new Error('login falhou')
  const cookie = await createSession(db, r.user.id, plus(MIN))
  await db.update(allowedEmails).set({ role: 'team' }).where(eq(allowedEmails.email, EMAIL))
  expect((await getSessionUser(db, cookie, plus(2 * MIN)))?.role).toBe('team')
})

test('sessão vencida não vale', async () => {
  const r = await consumeLoginToken(db, await createLoginToken(db, EMAIL, T0), plus(MIN))
  if (!r.ok) throw new Error('login falhou')
  const cookie = await createSession(db, r.user.id, T0)
  expect(await getSessionUser(db, cookie, plus(31 * DAY))).toBeNull()
})

test('cookie ausente ou desconhecido não vale', async () => {
  expect(await getSessionUser(db, undefined, T0)).toBeNull()
  expect(await getSessionUser(db, 'qualquer-coisa', T0)).toBeNull()
})

test('o banco guarda o hash, não o token', async () => {
  const token = await createLoginToken(db, EMAIL, T0)
  const r = await consumeLoginToken(db, token, plus(MIN))
  if (!r.ok) throw new Error('login falhou')
  const cookie = await createSession(db, r.user.id, plus(MIN))
  const dump = JSON.stringify([await db.select().from(loginTokens), await db.select().from(sessions)])
  expect(dump).not.toContain(token)
  expect(dump).not.toContain(cookie)
  expect(token.length).toBeGreaterThanOrEqual(43)
})

test('conta os pedidos da última hora', async () => {
  await createLoginToken(db, EMAIL, plus(-61 * MIN))
  await createLoginToken(db, EMAIL, plus(-30 * MIN))
  await createLoginToken(db, EMAIL, plus(-MIN))
  expect(await countRecentLoginTokens(db, EMAIL, T0)).toBe(2)
})
