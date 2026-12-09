"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guard";
import { isUuid } from "@/lib/ids";
import { markCompanyUnsubscribed, reviewCompany } from "@/lib/data/mobilization/companies";

/** Volta para a lista que estava aberta (só endereços da própria lista). */
function backTo(fd: FormData, feito: string): string {
  const raw = String(fd.get("voltar") ?? "");
  const base = raw.startsWith("/mobilizacao/empresas") && !raw.startsWith("//") ? raw : "/mobilizacao/empresas";
  const url = new URL(base, "http://x");
  url.searchParams.set("feito", feito);
  return `${url.pathname}${url.search}`;
}

/** Conferência: aprovar ou descadastrar uma empresa que caiu em conferência. Só administradores. */
export async function reviewCompanyAction(fd: FormData) {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const decision = String(fd.get("decisao") ?? "");
  if (!isUuid(id) || (decision !== "aprovar" && decision !== "descadastrar")) redirect("/mobilizacao/empresas");
  const applied = await reviewCompany(getDb(), id, decision, user);
  revalidatePath("/mobilizacao/empresas");
  redirect(backTo(fd, !applied ? "desatualizada" : decision === "aprovar" ? "aprovada" : "descadastrada"));
}

/** Descadastra a empresa inteira (ninguém dela recebe mais nada). Só administradores. */
export async function unsubscribeCompanyAction(fd: FormData) {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) redirect("/mobilizacao/empresas");
  await markCompanyUnsubscribed(getDb(), id, user);
  revalidatePath("/mobilizacao/empresas");
  redirect(`/mobilizacao/empresas/${id}?feito=descadastrada`);
}
