import { asc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { allowedEmails, users } from "@/db/schema";
import type { Role, User } from "@/lib/auth/types";
import { isValidEmail, normalizeEmail } from "@/lib/auth/email";
import { resetPassword } from "@/lib/auth/login";
import { hashPassword, validateNewPassword } from "@/lib/auth/password";

const ROLES: Role[] = ["team", "admin"];
export const ROLE_LABEL: Record<Role, string> = { team: "Equipe", admin: "Administrador" };

type Result = { ok: true } | { ok: false; error: string };
export type AccessRow = { email: string; role: Role; name: string | null; hasPassword: boolean; mustChangePassword: boolean; canApprove: boolean };

/** Quem pode entrar. */
export async function listAccess(db: Db, _admin: User): Promise<AccessRow[]> {
  const rows = await db
    .select({
      email: allowedEmails.email,
      role: allowedEmails.role,
      name: users.name,
      hash: users.passwordHash,
      must: users.mustChangePassword,
      canApprove: allowedEmails.canApprove,
    })
    .from(allowedEmails)
    .leftJoin(users, eq(users.email, allowedEmails.email))
    .orderBy(asc(allowedEmails.email));
  return rows.map((r) => ({ email: r.email, role: r.role as Role, name: r.name, hasPassword: !!r.hash, mustChangePassword: !!r.must, canApprove: r.canApprove }));
}

/** Cadastra uma pessoa com senha provisória; ela troca a senha no primeiro acesso. */
export async function createAccess(
  db: Db,
  _admin: User,
  input: { email: string; name: string; role: Role; tempPassword: string },
): Promise<Result> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  if (!isValidEmail(email)) return { ok: false, error: "E-mail inválido." };
  if (!name) return { ok: false, error: "Informe o nome." };
  if (!ROLES.includes(input.role)) return { ok: false, error: "Perfil inválido." };
  const problem = validateNewPassword(input.tempPassword, email);
  if (problem) return { ok: false, error: problem };
  if ((await db.select().from(allowedEmails).where(eq(allowedEmails.email, email))).length > 0) {
    return { ok: false, error: "Este e-mail já tem acesso." };
  }
  const passwordHash = await hashPassword(input.tempPassword);
  await db.transaction(async (tx) => {
    await tx.insert(allowedEmails).values({ email, role: input.role });
    // Quem já entrou antes (e teve o acesso removido) mantém o mesmo usuário e o histórico.
    await tx
      .insert(users)
      .values({ email, name, role: input.role, passwordHash, mustChangePassword: true })
      .onConflictDoUpdate({
        target: users.email,
        set: { name, role: input.role, passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null },
      });
  });
  return { ok: true };
}

export async function setAccessRole(db: Db, admin: User, rawEmail: string, role: Role): Promise<Result> {
  const email = normalizeEmail(rawEmail);
  if (!ROLES.includes(role)) return { ok: false, error: "Perfil inválido." };
  if (email === admin.email && role !== "admin") return { ok: false, error: "Você não pode tirar o próprio perfil de administrador." };
  await db.update(allowedEmails).set({ role }).where(eq(allowedEmails.email, email));
  await db.update(users).set({ role }).where(eq(users.email, email));
  return { ok: true };
}

export async function resetAccessPassword(db: Db, admin: User, rawEmail: string, tempPassword: string): Promise<Result> {
  if (normalizeEmail(rawEmail) === admin.email) return { ok: false, error: 'Para trocar a sua própria senha, use "Trocar senha".' };
  return resetPassword(db, rawEmail, tempPassword);
}

/** Remove o acesso. As sessões abertas da pessoa deixam de valer na próxima requisição. */
export async function revokeAccess(db: Db, admin: User, rawEmail: string): Promise<Result> {
  const email = normalizeEmail(rawEmail);
  if (email === admin.email) return { ok: false, error: "Você não pode remover o próprio acesso." };
  await db.delete(allowedEmails).where(eq(allowedEmails.email, email));
  return { ok: true };
}

/** Liga ou desliga a permissão de aprovar notas técnicas. Vale na próxima requisição da pessoa. */
export async function setAccessApprover(db: Db, _admin: User, rawEmail: string, canApprove: boolean): Promise<Result> {
  await db.update(allowedEmails).set({ canApprove }).where(eq(allowedEmails.email, normalizeEmail(rawEmail)));
  return { ok: true };
}
