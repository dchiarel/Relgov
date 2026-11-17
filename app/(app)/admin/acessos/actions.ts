"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guard";
import type { Role } from "@/lib/auth/types";
import { grantAccess, revokeAccess } from "@/lib/data/access";

export type AccessState = { error?: string; saved?: string } | null;

export async function grantAccessAction(_prev: AccessState, formData: FormData): Promise<AccessState> {
  const admin = await requireAdmin();
  const email = String(formData.get("email") ?? "");
  const r = await grantAccess(getDb(), admin, email, String(formData.get("role") ?? "team") as Role);
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/acessos");
  return { saved: `${email.trim().toLowerCase()} autorizado. A pessoa já pode pedir o link de acesso.` };
}

export async function revokeAccessAction(_prev: AccessState, formData: FormData): Promise<AccessState> {
  const admin = await requireAdmin();
  const r = await revokeAccess(getDb(), admin, String(formData.get("email") ?? ""));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/acessos");
  return { saved: "Acesso removido." };
}
