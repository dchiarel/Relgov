"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { createStakeholder, setStakeholderActive, updateStakeholder } from "@/lib/data/stakeholders";

export type StakeholderFormState = { errors?: Record<string, string>; values?: Record<string, string> } | null;

const FIELDS = ["name", "role", "organization", "sphere", "city", "email", "phone", "notes", "birthDay", "birthMonth", "birthYear"] as const;

export async function saveStakeholderAction(_prev: StakeholderFormState, fd: FormData): Promise<StakeholderFormState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const v = Object.fromEntries(FIELDS.map((k) => [k, String(fd.get(k) ?? "")])) as Record<(typeof FIELDS)[number], string>;
  const input = { ...v, sphere: v.sphere || null };
  const r = id ? await updateStakeholder(getDb(), user, id, input) : await createStakeholder(getDb(), user, input);
  if (!r.ok) return { errors: r.errors, values: v };
  revalidatePath("/stakeholders");
  redirect(`/stakeholders/${r.id}${id ? "?salvo=1" : "?novo=1"}`);
}

export async function setActiveAction(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const active = fd.get("active") === "1";
  await setStakeholderActive(getDb(), user, id, active);
  revalidatePath("/stakeholders");
  revalidatePath(`/stakeholders/${id}`);
}
