"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { setLegislatorBirth } from "@/lib/data/birthdays";

export type BirthFormState = { ok?: boolean; error?: string; values?: Record<string, string> } | null;

export async function saveLegislatorBirthAction(_prev: BirthFormState, fd: FormData): Promise<BirthFormState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const values = { birthDay: String(fd.get("birthDay") ?? ""), birthMonth: String(fd.get("birthMonth") ?? ""), birthYear: String(fd.get("birthYear") ?? "") };
  const r = await setLegislatorBirth(getDb(), user, id, values, todayInSaoPaulo());
  if (!r.ok) return { error: r.error, values };
  revalidatePath(`/parlamentares/${id}`);
  revalidatePath("/stakeholders");
  return { ok: true };
}
