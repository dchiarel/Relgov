"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guard";
import type { Role } from "@/lib/auth/types";
import { createAccess, resetAccessPassword, revokeAccess, setAccessApprover, setAccessRole } from "@/lib/data/access";

export type AccessState = { error?: string; saved?: string; values?: Record<string, string> } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function createAccessAction(_prev: AccessState, formData: FormData): Promise<AccessState> {
  const admin = await requireAdmin();
  const email = str(formData, "email").trim().toLowerCase();
  const r = await createAccess(getDb(), admin, {
    email,
    name: str(formData, "name"),
    role: str(formData, "role") as Role,
    tempPassword: str(formData, "tempPassword"),
  });
  if (!r.ok) return { error: r.error, values: { name: str(formData, "name"), email: str(formData, "email"), role: str(formData, "role") } };
  revalidatePath("/admin/acessos");
  return { saved: `${email} cadastrado. Passe a senha provisória à pessoa; ela vai trocá-la no primeiro acesso.` };
}

export async function setRoleAction(_prev: AccessState, formData: FormData): Promise<AccessState> {
  const admin = await requireAdmin();
  const r = await setAccessRole(getDb(), admin, str(formData, "email"), str(formData, "role") as Role);
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/acessos");
  return { saved: "Perfil alterado." };
}

export async function resetPasswordAction(_prev: AccessState, formData: FormData): Promise<AccessState> {
  const admin = await requireAdmin();
  const r = await resetAccessPassword(getDb(), admin, str(formData, "email"), str(formData, "tempPassword"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/acessos");
  return { saved: "Senha redefinida. A pessoa vai trocá-la no próximo acesso." };
}

export async function revokeAccessAction(_prev: AccessState, formData: FormData): Promise<AccessState> {
  const admin = await requireAdmin();
  const r = await revokeAccess(getDb(), admin, str(formData, "email"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/acessos");
  return { saved: "Acesso removido." };
}

export async function setApproverAction(formData: FormData) {
  const admin = await requireAdmin();
  await setAccessApprover(getDb(), admin, str(formData, "email"), formData.get("canApprove") === "1");
  revalidatePath("/admin/acessos");
}
