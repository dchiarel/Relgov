"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { MAX_REPLY, replyInWindow, resolveConversation } from "@/lib/data/mobilization/bot";

export type ReplyState = { ok: boolean; message: string; text?: string } | null;

const isPhone = (p: string) => /^\d{10,15}$/.test(p);

const REASON: Record<string, string> = {
  janela_fechada: "A janela de 24 horas fechou; a empresa precisa escrever de novo.",
  falha: "A mensagem não saiu. Tente de novo em alguns minutos.",
  vazia: `Escreva a resposta (até ${MAX_REPLY} caracteres).`,
  nao_aguarda: "Esta conversa não aguarda mais a equipe.",
};

/** Resposta da equipe pelo WhatsApp, em texto livre, só com a janela de 24 h aberta. */
export async function replyConversationAction(_prev: ReplyState, fd: FormData): Promise<ReplyState> {
  const user = await requireUser();
  const phone = String(fd.get("phone") ?? "");
  const text = String(fd.get("text") ?? "");
  if (!isPhone(phone)) return { ok: false, message: "Conversa não encontrada.", text };
  const r = await replyInWindow(getDb(), phone, text, user);
  revalidatePath("/mobilizacao");
  return r.ok ? { ok: true, message: "Resposta enviada." } : { ok: false, message: REASON[r.reason], text };
}

/** A conversa sai da lista e o robô volta a atender o número. */
export async function resolveConversationAction(fd: FormData) {
  await requireUser();
  const phone = String(fd.get("phone") ?? "");
  if (!isPhone(phone)) return;
  await resolveConversation(getDb(), phone);
  revalidatePath("/mobilizacao");
}
