import { isIsoDate } from "@/lib/dates";
import { isUuid } from "@/lib/ids";

export type TaskStatus = "todo" | "doing" | "done";
export const TASK_STATUSES: TaskStatus[] = ["todo", "doing", "done"];
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: "A fazer", doing: "Fazendo", done: "Feito" };

export type TaskInput = { title: string; details?: string; assigneeId?: string | null; billId?: string | null; dueDate?: string | null };

export const MAX_TASK_TITLE = 200;
const MAX_DETAILS = 5_000;

/** Regras que não dependem do banco. `isNew`: na criação o prazo não pode ser passado. */
export function validateTask(input: TaskInput, today: string, isNew: boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = input.title.trim();
  if (!title) errors.title = "Escreva o título da tarefa.";
  else if (title.length > MAX_TASK_TITLE) errors.title = "O título passa de 200 caracteres.";
  if ((input.details ?? "").length > MAX_DETAILS) errors.details = "Os detalhes passam de 5.000 caracteres.";
  if (input.assigneeId && !isUuid(input.assigneeId)) errors.assigneeId = "Responsável inválido.";
  if (input.billId && !isUuid(input.billId)) errors.billId = "Projeto inválido.";
  if (input.dueDate) {
    if (!isIsoDate(input.dueDate)) errors.dueDate = "Prazo inválido.";
    else if (isNew && input.dueDate < today) errors.dueDate = "O prazo já passou.";
  }
  return errors;
}
