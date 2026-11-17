import { and, eq, ne } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { allowedEmails, sessions, users } from "@/db/schema";
import { normalizeEmail } from "./email";
import { getDummyHash, hashPassword, validateNewPassword, verifyPassword } from "./password";
import { hashSecret } from "./secret";
import type { Role, User } from "./types";

export const BAD_LOGIN = "E-mail ou senha incorretos.";
export const LOCKED = "Muitas tentativas erradas. Tente de novo em 15 minutos.";
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MS = 15 * 60_000;

/**
 * Entra com e-mail e senha. E-mail desconhecido, sem autorização, sem senha ou com senha
 * errada recebem a mesma mensagem. Depois de 5 erros seguidos, o e-mail fica bloqueado
 * por 15 minutos, mesmo para a senha certa.
 */
export async function loginWithPassword(
  db: Db,
  rawEmail: string,
  password: string,
  now: Date,
): Promise<{ ok: true; user: User } | { ok: false; error: string }> {
  const email = normalizeEmail(rawEmail);
  const [row] = await db
    .select({ u: users, role: allowedEmails.role, canApprove: allowedEmails.canApprove })
    .from(users)
    .innerJoin(allowedEmails, eq(allowedEmails.email, users.email))
    .where(eq(users.email, email));

  if (!row) {
    await verifyPassword(password, await getDummyHash()); // mesmo tempo de resposta
    return { ok: false, error: BAD_LOGIN };
  }
  const u = row.u;
  if (u.lockedUntil && u.lockedUntil > now) return { ok: false, error: LOCKED };

  if (!(await verifyPassword(password, u.passwordHash ?? (await getDummyHash())))) {
    // Bloqueio vencido: recomeça a contagem.
    const failed = (u.lockedUntil && u.lockedUntil <= now ? 0 : u.failedLogins) + 1;
    const lock = failed >= MAX_FAILED_LOGINS;
    await db
      .update(users)
      .set({ failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(now.getTime() + LOCK_MS) : null })
      .where(eq(users.id, u.id));
    return { ok: false, error: lock ? LOCKED : BAD_LOGIN };
  }

  if (u.failedLogins !== 0 || u.lockedUntil) await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
  return {
    ok: true,
    user: { id: u.id, email: u.email, name: u.name, role: row.role as Role, mustChangePassword: u.mustChangePassword, canApprove: row.canApprove },
  };
}

/**
 * Troca a própria senha. Encerra as outras sessões da pessoa; a atual (keepSessionCookie) continua.
 */
export async function changePassword(
  db: Db,
  userId: string,
  current: string,
  next: string,
  _now: Date,
  keepSessionCookie?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u || !(await verifyPassword(current, u.passwordHash))) return { ok: false, error: "A senha atual não confere." };
  const problem = validateNewPassword(next, u.email);
  if (problem) return { ok: false, error: problem };
  if (next === current) return { ok: false, error: "A senha nova precisa ser diferente da atual." };
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash: await hashPassword(next), mustChangePassword: false }).where(eq(users.id, userId));
    await tx
      .delete(sessions)
      .where(keepSessionCookie ? and(eq(sessions.userId, userId), ne(sessions.idHash, hashSecret(keepSessionCookie))) : eq(sessions.userId, userId));
  });
  return { ok: true };
}

/**
 * Define uma senha provisória (pelo administrador ou na instalação). A pessoa terá de trocá-la
 * no próximo acesso; as sessões abertas dela são encerradas e um bloqueio por tentativas é desfeito.
 */
export async function resetPassword(db: Db, rawEmail: string, tempPassword: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizeEmail(rawEmail);
  const problem = validateNewPassword(tempPassword, email);
  if (problem) return { ok: false, error: problem };
  const [u] = await db.select().from(users).where(eq(users.email, email));
  if (!u) return { ok: false, error: "Pessoa não encontrada." };
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash: await hashPassword(tempPassword), mustChangePassword: true, failedLogins: 0, lockedUntil: null })
      .where(eq(users.id, u.id));
    await tx.delete(sessions).where(eq(sessions.userId, u.id));
  });
  return { ok: true };
}
