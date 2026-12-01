"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { markAllRead, markRead } from "@/lib/data/notifications";

/** Abre o destino do aviso e marca como lido. Só segue para caminhos internos. */
export async function openNotificationAction(fd: FormData) {
  const user = await requireUser();
  await markRead(getDb(), user, String(fd.get("id") ?? ""));
  const href = String(fd.get("href") ?? "/avisos");
  revalidatePath("/avisos");
  redirect(href.startsWith("/") && !href.startsWith("//") ? href : "/avisos");
}

export async function markAllReadAction() {
  const user = await requireUser();
  await markAllRead(getDb(), user);
  revalidatePath("/avisos");
}
