"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { unsubscribeByToken } from "@/lib/data/mobilization/public";

/** Só roda no POST do formulário da página (o GET nunca altera nada). */
export async function unsubscribeAction(token: string, scope: "canal" | "todos") {
  await unsubscribeByToken(getDb(), token, scope === "todos" ? "todos" : "canal", new Date());
  redirect(`/m/sair/${encodeURIComponent(token)}?feito=${scope === "todos" ? "todos" : "canal"}`);
}
