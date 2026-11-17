"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/auth/guard";
import { changePassword, loginWithPassword } from "@/lib/auth/login";
import { SESSION_COOKIE, SESSION_TTL_MS, createSession, deleteSession } from "@/lib/auth/session";

export type AuthFormState = { error?: string; email?: string } | null;

async function setSessionCookie(value: string) {
  (await cookies()).set(SESSION_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function loginAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const db = getDb();
  const now = new Date();
  const email = String(formData.get("email") ?? "");
  const result = await loginWithPassword(db, email, String(formData.get("password") ?? ""), now);
  // Devolve o e-mail para o formulário continuar preenchido depois de uma senha errada.
  if (!result.ok) return { error: result.error, email };
  await setSessionCookie(await createSession(db, result.user.id, now));
  redirect(result.user.mustChangePassword ? "/trocar-senha" : "/");
}

export async function changePasswordAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const next = String(formData.get("next") ?? "");
  if (next !== String(formData.get("confirm") ?? "")) return { error: "A confirmação não é igual à senha nova." };
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  const result = await changePassword(getDb(), user.id, String(formData.get("current") ?? ""), next, new Date(), cookie);
  if (!result.ok) return { error: result.error };
  redirect("/?senha=trocada");
}

export async function logout() {
  const store = await cookies();
  await deleteSession(getDb(), store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
