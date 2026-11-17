import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { SESSION_COOKIE, getSessionUser } from "./session";
import type { User } from "./types";

export async function currentUser(): Promise<User | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return getSessionUser(getDb(), value, new Date());
}

/**
 * Toda página e toda Server Action do aplicativo começa por aqui.
 * Quem está com senha provisória só chega à tela de troca de senha.
 */
export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/trocar-senha");
  return user;
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/?erro=acesso");
  return user;
}
