import { asc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { allowedEmails, users } from "@/db/schema";
import type { Role, User } from "@/lib/auth/types";
import { normalizeEmail } from "@/lib/auth/request-login";

const ROLES: Role[] = ["team", "admin"];
export const ROLE_LABEL: Record<Role, string> = { team: "Equipe", admin: "Administrador" };

export type AccessRow = { email: string; role: Role; name: string | null };

/** Quem pode entrar, e o nome de quem já entrou alguma vez. */
export async function listAccess(db: Db, _admin: User): Promise<AccessRow[]> {
  const rows = await db
    .select({ email: allowedEmails.email, role: allowedEmails.role, name: users.name })
    .from(allowedEmails)
    .leftJoin(users, eq(users.email, allowedEmails.email))
    .orderBy(asc(allowedEmails.email));
  return rows.map((r) => ({ ...r, role: r.role as Role }));
}

/** Autoriza um e-mail, ou muda o perfil de quem já está autorizado. */
export async function grantAccess(db: Db, admin: User, rawEmail: string, role: Role): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizeEmail(rawEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "E-mail inválido." };
  if (!ROLES.includes(role)) return { ok: false, error: "Perfil inválido." };
  if (email === admin.email && role !== "admin") return { ok: false, error: "Você não pode tirar o próprio perfil de administrador." };
  await db.insert(allowedEmails).values({ email, role }).onConflictDoUpdate({ target: allowedEmails.email, set: { role } });
  return { ok: true };
}

/** Remove o acesso. As sessões abertas da pessoa deixam de valer na próxima requisição. */
export async function revokeAccess(db: Db, admin: User, rawEmail: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizeEmail(rawEmail);
  if (email === admin.email) return { ok: false, error: "Você não pode remover o próprio acesso." };
  await db.delete(allowedEmails).where(eq(allowedEmails.email, email));
  return { ok: true };
}
