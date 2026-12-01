"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { createTask, deleteTask, moveTask, updateTask, type TaskStatus } from "@/lib/data/tasks";

export type TaskFormState = { errors?: Record<string, string>; values?: Record<string, string> } | null;

const read = (fd: FormData) => ({
  title: String(fd.get("title") ?? ""),
  details: String(fd.get("details") ?? ""),
  assigneeId: String(fd.get("assigneeId") ?? ""),
  billId: String(fd.get("billId") ?? ""),
  dueDate: String(fd.get("dueDate") ?? ""),
});

export async function saveTaskAction(_prev: TaskFormState, fd: FormData): Promise<TaskFormState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const v = read(fd);
  const input = { ...v, assigneeId: v.assigneeId || null, billId: v.billId || null, dueDate: v.dueDate || null };
  const db = getDb();
  const r = id ? await updateTask(db, user, id, input, todayInSaoPaulo()) : await createTask(db, user, input, todayInSaoPaulo());
  if (!r.ok) return { errors: r.errors, values: v };
  revalidatePath("/tarefas");
  revalidatePath("/");
  if (input.billId) revalidatePath(`/projetos/${input.billId}`);
  const back = String(fd.get("back") ?? "");
  redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/tarefas?quem=todas");
}

/** Usado pelo quadro (arrastar ou "Mover para…"). */
export async function moveTaskAction(id: string, status: TaskStatus, beforeId: string | null): Promise<boolean> {
  const user = await requireUser();
  const ok = await moveTask(getDb(), user, id, status, beforeId);
  if (ok) {
    revalidatePath("/tarefas");
    revalidatePath("/");
  }
  return ok;
}

export async function deleteTaskAction(fd: FormData) {
  const user = await requireUser();
  await deleteTask(getDb(), user, String(fd.get("id") ?? ""));
  revalidatePath("/tarefas");
  revalidatePath("/");
  redirect("/tarefas?quem=todas");
}
