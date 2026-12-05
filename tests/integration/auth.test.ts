import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, sessions, users } from "@/db/schema";
import { changePassword, loginWithPassword, resetPassword, BAD_LOGIN, LOCKED } from "@/lib/auth/login";
import { hashPassword } from "@/lib/auth/password";
import { createSession, deleteExpiredSessions, getSessionUser, SESSION_TTL_MS } from "@/lib/auth/session";

const T0 = new Date("2026-11-17T12:00:00Z");
const plus = (ms: number) => new Date(T0.getTime() + ms);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const EMAIL = "ana@fecomercio-rs.org.br";
const PASS = "senha-inicial-123";

let db: Db;
let userId: string;
beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values({ email: EMAIL, role: "admin" });
  const [u] = await db.insert(users).values({ email: EMAIL, name: "Ana", role: "admin", passwordHash: await hashPassword(PASS) }).returning();
  userId = u.id;
});

const login = (email: string, password: string, now = T0) => loginWithPassword(db, email, password, now);

// ---------- login ----------

test("e-mail e senha certos entram, com o perfil de allowed_emails", async () => {
  const r = await login(" Ana@Fecomercio-RS.org.br ", PASS);
  expect(r).toEqual({ ok: true, user: { id: userId, email: EMAIL, name: "Ana", role: "admin", mustChangePassword: false, canApprove: false } });
});

test("senha errada, e-mail desconhecido e e-mail sem senha dão a mesma mensagem", async () => {
  await db.insert(allowedEmails).values({ email: "semsenha@x.org", role: "team" });
  await db.insert(users).values({ email: "semsenha@x.org", name: "Sem", role: "team" });
  expect(await login(EMAIL, "errada-errada")).toEqual({ ok: false, error: BAD_LOGIN });
  expect(await login("ninguem@x.org", PASS)).toEqual({ ok: false, error: BAD_LOGIN });
  expect(await login("semsenha@x.org", "")).toEqual({ ok: false, error: BAD_LOGIN });
  expect(BAD_LOGIN).toBe("E-mail ou senha incorretos.");
});

test("quem saiu da lista de autorizados não entra, mesmo com a senha certa", async () => {
  await db.delete(allowedEmails).where(eq(allowedEmails.email, EMAIL));
  expect(await login(EMAIL, PASS)).toEqual({ ok: false, error: BAD_LOGIN });
});

test("5 tentativas erradas bloqueiam por 15 minutos, mesmo com a senha certa", async () => {
  for (let i = 0; i < 4; i++) expect(await login(EMAIL, "errada-errada", plus(i * MIN))).toEqual({ ok: false, error: BAD_LOGIN });
  expect(await login(EMAIL, "errada-errada", plus(4 * MIN))).toEqual({ ok: false, error: LOCKED });
  expect(await login(EMAIL, PASS, plus(5 * MIN))).toEqual({ ok: false, error: LOCKED });
  expect((await login(EMAIL, PASS, plus(20 * MIN))).ok).toBe(true);
  expect(LOCKED).toBe("Muitas tentativas erradas. Tente de novo em 15 minutos.");
});

test("entrar zera a contagem de tentativas erradas", async () => {
  for (let i = 0; i < 4; i++) await login(EMAIL, "errada-errada");
  expect((await login(EMAIL, PASS)).ok).toBe(true);
  for (let i = 0; i < 4; i++) expect(await login(EMAIL, "errada-errada")).toEqual({ ok: false, error: BAD_LOGIN });
});

// ---------- troca e redefinição ----------

test("troca de senha: exige a atual, valida a nova e desliga a troca obrigatória", async () => {
  await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, userId));
  expect(await changePassword(db, userId, "errada-errada", "nova-senha-boa-1", T0)).toEqual({ ok: false, error: "A senha atual não confere." });
  expect(await changePassword(db, userId, PASS, "curta", T0)).toEqual({ ok: false, error: "A senha precisa ter pelo menos 10 caracteres." });
  expect(await changePassword(db, userId, PASS, PASS, T0)).toEqual({ ok: false, error: "A senha nova precisa ser diferente da atual." });
  expect(await changePassword(db, userId, PASS, "nova-senha-boa-1", T0)).toEqual({ ok: true });
  expect(await login(EMAIL, PASS)).toEqual({ ok: false, error: BAD_LOGIN });
  const r = await login(EMAIL, "nova-senha-boa-1");
  expect(r.ok && r.user.mustChangePassword).toBe(false);
});

test("troca de senha encerra as outras sessões e mantém a atual", async () => {
  const current = await createSession(db, userId, T0);
  const other = await createSession(db, userId, T0);
  await changePassword(db, userId, PASS, "nova-senha-boa-1", T0, current);
  expect(await getSessionUser(db, current, plus(MIN))).not.toBeNull();
  expect(await getSessionUser(db, other, plus(MIN))).toBeNull();
});

test("redefinição pelo administrador: senha provisória, troca obrigatória, sessões encerradas e desbloqueio", async () => {
  const s = await createSession(db, userId, T0);
  for (let i = 0; i < 5; i++) await login(EMAIL, "errada-errada");
  expect(await resetPassword(db, EMAIL, "provisoria-123")).toEqual({ ok: true });
  expect(await getSessionUser(db, s, plus(MIN))).toBeNull();
  const r = await login(EMAIL, "provisoria-123");
  expect(r.ok && r.user.mustChangePassword).toBe(true);
});

test("redefinição com senha provisória fraca é recusada", async () => {
  expect(await resetPassword(db, EMAIL, "123")).toEqual({ ok: false, error: "A senha precisa ter pelo menos 10 caracteres." });
});

// ---------- sessão ----------

test("sessão traz a obrigação de trocar a senha", async () => {
  await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, userId));
  const cookie = await createSession(db, userId, T0);
  expect((await getSessionUser(db, cookie, plus(MIN)))?.mustChangePassword).toBe(true);
});

test("e-mail removido de allowed_emails perde a sessão", async () => {
  const cookie = await createSession(db, userId, T0);
  await db.delete(allowedEmails).where(eq(allowedEmails.email, EMAIL));
  expect(await getSessionUser(db, cookie, plus(MIN))).toBeNull();
});

test("mudança de perfil em allowed_emails vale na sessão já aberta", async () => {
  const cookie = await createSession(db, userId, T0);
  await db.update(allowedEmails).set({ role: "team" }).where(eq(allowedEmails.email, EMAIL));
  expect((await getSessionUser(db, cookie, plus(MIN)))?.role).toBe("team");
});

test("sessão vencida, cookie ausente ou desconhecido não valem", async () => {
  const cookie = await createSession(db, userId, T0);
  expect(await getSessionUser(db, cookie, plus(31 * DAY))).toBeNull();
  expect(await getSessionUser(db, undefined, T0)).toBeNull();
  expect(await getSessionUser(db, "qualquer-coisa", T0)).toBeNull();
});

test("o banco guarda hashes, não a senha nem o cookie", async () => {
  const cookie = await createSession(db, userId, T0);
  const dump = JSON.stringify([await db.select().from(users), await db.select().from(sessions)]);
  expect(dump).not.toContain(PASS);
  expect(dump).not.toContain(cookie);
});

// ---------- limpeza ----------

test("a limpeza apaga só as sessões vencidas", async () => {
  const old = await createSession(db, userId, plus(-SESSION_TTL_MS - DAY)); // venceu ontem
  const fresh = await createSession(db, userId, T0);
  expect(await deleteExpiredSessions(db, T0)).toBe(1);
  expect(await db.select().from(sessions)).toHaveLength(1);
  expect(await getSessionUser(db, fresh, T0)).not.toBeNull();
  expect(await getSessionUser(db, old, T0)).toBeNull();
});
