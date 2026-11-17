"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { consumeLoginToken } from "@/lib/auth/tokens";
import { SESSION_COOKIE, SESSION_TTL_MS, createSession, deleteSession } from "@/lib/auth/session";

export async function confirmLogin(formData: FormData) {
  const db = getDb();
  const now = new Date();
  const result = await consumeLoginToken(db, String(formData.get("token") ?? ""), now);
  if (!result.ok) redirect("/login?erro=link");
  const value = await createSession(db, result.user.id, now);
  (await cookies()).set(SESSION_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
  redirect("/");
}

export async function logout() {
  const store = await cookies();
  await deleteSession(getDb(), store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
