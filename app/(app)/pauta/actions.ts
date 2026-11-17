"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { addManualAgendaItem, removeManualAgendaItem } from "@/lib/data/agenda";

export type AgendaFormState = { errors?: Record<string, string>; saved?: boolean } | null;

export async function addAgendaItemAction(_prev: AgendaFormState, formData: FormData): Promise<AgendaFormState> {
  const user = await requireUser();
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "") || "09:00";
  const result = await addManualAgendaItem(
    getDb(),
    user,
    {
      billId: String(formData.get("billId") ?? ""),
      body: String(formData.get("body") ?? ""),
      // A equipe digita a hora de Brasília.
      startsAt: `${date}T${time}:00-03:00`,
      rapporteur: String(formData.get("rapporteur") ?? ""),
    },
    todayInSaoPaulo(),
  );
  if (!result.ok) return { errors: result.errors };
  revalidatePath("/pauta");
  revalidatePath("/");
  return { saved: true };
}

export async function removeAgendaItemAction(formData: FormData) {
  const user = await requireUser();
  await removeManualAgendaItem(getDb(), user, String(formData.get("id") ?? ""), todayInSaoPaulo());
  revalidatePath("/pauta");
  revalidatePath("/");
}
