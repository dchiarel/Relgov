"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { isUuid } from "@/lib/ids";
import { deleteComment, postComment } from "@/lib/data/comments";
import { createReminder, deleteReminder, dismissReminder } from "@/lib/data/reminders";
import type { Advance } from "@/lib/reminders";

export type ConversaState = { ok?: number; errors?: Record<string, string>; values?: { body: string; asTask: boolean; dueDate: string } } | null;

export async function postCommentAction(_prev: ConversaState, fd: FormData): Promise<ConversaState> {
  const user = await requireUser();
  const billId = String(fd.get("billId") ?? "");
  const body = String(fd.get("body") ?? "");
  const asTask = fd.get("asTask") === "on";
  const dueDate = String(fd.get("dueDate") ?? "");
  const mentionIds = fd.getAll("mention").map(String);
  const r = await postComment(getDb(), user, billId, { body, mentionIds, asTask, dueDate: asTask ? dueDate || null : null }, todayInSaoPaulo());
  if (!r.ok) return { errors: r.errors, values: { body, asTask, dueDate } };
  revalidatePath(`/projetos/${billId}`);
  if (r.taskId) revalidatePath("/tarefas");
  return { ok: Date.now() };
}

export async function deleteCommentAction(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const billId = String(fd.get("billId") ?? "");
  await deleteComment(getDb(), user, id);
  if (isUuid(billId)) revalidatePath(`/projetos/${billId}`);
}

export type LembreteState = {
  ok?: { at: number; immediate: boolean; agenda: boolean };
  errors?: Record<string, string>;
  values?: Record<string, string>;
} | null;

export async function createReminderAction(_prev: LembreteState, fd: FormData): Promise<LembreteState> {
  const user = await requireUser();
  const get = (k: string) => String(fd.get(k) ?? "");
  const billId = get("billId");
  const toAgenda = fd.get("toAgenda") === "on";
  const values = { text: get("text"), eventDate: get("eventDate"), eventTime: get("eventTime"), advance: get("advance"), agendaBody: get("agendaBody"), toAgenda: toAgenda ? "on" : "" };
  const r = await createReminder(
    getDb(),
    user,
    {
      billId,
      text: values.text,
      eventDate: values.eventDate,
      eventTime: values.eventTime || null,
      advance: values.advance as Advance,
      toAgenda: toAgenda ? { body: values.agendaBody || values.text } : null,
    },
    todayInSaoPaulo(),
    new Date(),
  );
  if (!r.ok) return { errors: r.errors, values };
  revalidatePath(`/projetos/${billId}`);
  revalidatePath("/");
  if (toAgenda) revalidatePath("/pauta");
  return { ok: { at: Date.now(), immediate: r.immediate, agenda: toAgenda } };
}

export async function dismissReminderAction(fd: FormData) {
  const user = await requireUser();
  await dismissReminder(getDb(), user, String(fd.get("id") ?? ""));
  const billId = String(fd.get("billId") ?? "");
  if (isUuid(billId)) revalidatePath(`/projetos/${billId}`);
  revalidatePath("/");
}

export async function deleteReminderAction(fd: FormData) {
  const user = await requireUser();
  await deleteReminder(getDb(), user, String(fd.get("id") ?? ""));
  const billId = String(fd.get("billId") ?? "");
  if (isUuid(billId)) revalidatePath(`/projetos/${billId}`);
  revalidatePath("/");
}
