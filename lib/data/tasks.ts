import { and, asc, eq, gte, inArray, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { allowedEmails, bills, tasks, users } from "@/db/schema";
import { billLabel } from "@/lib/labels";
import { isUuid } from "@/lib/ids";
import { addDays } from "@/lib/dates";
import { notify } from "@/lib/data/notifications";
import { TASK_STATUSES, validateTask, type TaskInput, type TaskStatus } from "@/lib/tasks/validate";

export type { TaskInput, TaskStatus } from "@/lib/tasks/validate";

export type TaskView = {
  id: string;
  title: string;
  details: string;
  status: TaskStatus;
  ord: number;
  dueDate: string | null;
  overdue: boolean;
  assignee: { id: string; name: string; active: boolean } | null;
  bill: { id: string; label: string } | null;
  createdById: string | null;
  doneAt: Date | null;
};

export type BoardFilter = { who: "mine" | "all" | string; billId?: string };

type Result = { ok: true; id: string } | { ok: false; errors: Record<string, string> };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Confere no banco se o responsável e o projeto existem. */
async function checkRefs(db: Db | Tx, input: TaskInput, errors: Record<string, string>) {
  if (input.assigneeId && !errors.assigneeId) {
    const [r] = await db.select({ id: users.id }).from(users).where(eq(users.id, input.assigneeId));
    if (!r) errors.assigneeId = "Responsável não encontrado.";
  }
  if (input.billId && !errors.billId) {
    const [r] = await db.select({ id: bills.id }).from(bills).where(eq(bills.id, input.billId));
    if (!r) errors.billId = "Projeto não encontrado.";
  }
}

const clean = (input: TaskInput) => ({
  title: input.title.trim(),
  details: (input.details ?? "").trim(),
  assigneeId: input.assigneeId || null,
  billId: input.billId || null,
  dueDate: input.dueDate || null,
});

export async function createTask(db: Db, user: User, input: TaskInput, today: string, commentId?: string): Promise<Result> {
  const errors = validateTask(input, today, true);
  await checkRefs(db, input, errors);
  if (Object.keys(errors).length) return { ok: false, errors };
  const v = clean(input);
  return db.transaction(async (tx) => {
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${tasks.ord}) + 1, 0)::int` })
      .from(tasks)
      .where(eq(tasks.status, "todo"));
    const [row] = await tx
      .insert(tasks)
      .values({ ...v, status: "todo", ord: next, commentId: commentId ?? null, createdBy: user.id })
      .returning({ id: tasks.id });
    if (v.assigneeId) await notify(tx as unknown as Db, { userId: v.assigneeId, actorId: user.id, kind: "task_assigned", taskId: row.id, billId: v.billId });
    return { ok: true as const, id: row.id };
  });
}

export async function updateTask(db: Db, user: User, id: string, input: TaskInput, today: string): Promise<Result> {
  if (!isUuid(id)) return { ok: false, errors: { title: "Tarefa não encontrada." } };
  const [cur] = await db.select().from(tasks).where(eq(tasks.id, id));
  if (!cur) return { ok: false, errors: { title: "Tarefa não encontrada." } };
  const errors = validateTask(input, today, false);
  await checkRefs(db, input, errors);
  if (Object.keys(errors).length) return { ok: false, errors };
  const v = clean(input);
  await db.transaction(async (tx) => {
    await tx.update(tasks).set({ ...v, updatedAt: new Date() }).where(eq(tasks.id, id));
    if (v.assigneeId && v.assigneeId !== cur.assigneeId) {
      await notify(tx as unknown as Db, { userId: v.assigneeId, actorId: user.id, kind: "task_assigned", taskId: id, billId: v.billId });
    }
  });
  return { ok: true, id };
}

/** Move o cartão para `status`, antes de `beforeId` (ou no fim), e renumera as colunas envolvidas. */
export async function moveTask(db: Db, _user: User, id: string, status: TaskStatus, beforeId: string | null): Promise<boolean> {
  if (!isUuid(id) || !TASK_STATUSES.includes(status)) return false;
  if (beforeId !== null && (!isUuid(beforeId) || beforeId === id)) return false;
  return db.transaction(async (tx) => {
    const [cur] = await tx.select().from(tasks).where(eq(tasks.id, id));
    if (!cur) return false;
    const column = async (s: string) =>
      (await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.status, s), ne(tasks.id, id))).orderBy(asc(tasks.ord), asc(tasks.createdAt))).map((r) => r.id);
    const target = await column(status);
    const at = beforeId ? target.indexOf(beforeId) : -1;
    if (beforeId && at < 0) return false;
    target.splice(at < 0 ? target.length : at, 0, id);
    const doneAt = status === "done" ? (cur.status === "done" ? cur.doneAt : new Date()) : null;
    await tx.update(tasks).set({ status, doneAt, updatedAt: new Date() }).where(eq(tasks.id, id));
    const renumber = async (ids: string[]) => {
      for (let i = 0; i < ids.length; i++) await tx.update(tasks).set({ ord: i }).where(eq(tasks.id, ids[i]));
    };
    await renumber(target);
    if (cur.status !== status) await renumber(await column(cur.status));
    return true;
  });
}

export async function deleteTask(db: Db, user: User, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const [cur] = await db.select({ createdBy: tasks.createdBy }).from(tasks).where(eq(tasks.id, id));
  if (!cur || (user.role !== "admin" && cur.createdBy !== user.id)) return false;
  await db.delete(tasks).where(eq(tasks.id, id));
  return true;
}

async function selectViews(db: Db, where: SQL | undefined, today: string, order: SQL[]): Promise<TaskView[]> {
  const rows = await db
    .select({
      t: tasks,
      assigneeName: users.name,
      active: sql<boolean>`${allowedEmails.email} is not null`,
      bType: bills.type,
      bNumber: bills.number,
      bYear: bills.year,
    })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .leftJoin(allowedEmails, eq(allowedEmails.email, users.email))
    .leftJoin(bills, eq(bills.id, tasks.billId))
    .where(where)
    .orderBy(...order);
  return rows.map(({ t, assigneeName, active, bType, bNumber, bYear }) => ({
    id: t.id,
    title: t.title,
    details: t.details,
    status: t.status as TaskStatus,
    ord: t.ord,
    dueDate: t.dueDate,
    overdue: t.status !== "done" && t.dueDate !== null && t.dueDate < today,
    assignee: t.assigneeId ? { id: t.assigneeId, name: assigneeName ?? "", active: Boolean(active) } : null,
    bill: t.billId && bType ? { id: t.billId, label: billLabel({ type: bType, number: bNumber!, year: bYear! }) } : null,
    createdById: t.createdBy,
    doneAt: t.doneAt,
  }));
}

/** Quadro: "Feito" mostra só o que foi concluído nos últimos 30 dias. */
export async function listBoard(db: Db, user: User, filter: BoardFilter, today: string): Promise<Record<TaskStatus, TaskView[]>> {
  const conds: SQL[] = [];
  if (filter.who === "mine") conds.push(eq(tasks.assigneeId, user.id));
  else if (filter.who !== "all") {
    if (!isUuid(filter.who)) return { todo: [], doing: [], done: [] };
    conds.push(eq(tasks.assigneeId, filter.who));
  }
  if (filter.billId) {
    if (!isUuid(filter.billId)) return { todo: [], doing: [], done: [] };
    conds.push(eq(tasks.billId, filter.billId));
  }
  const since = new Date(`${addDays(today, -30)}T00:00:00-03:00`);
  conds.push(or(ne(tasks.status, "done"), and(isNotNull(tasks.doneAt), gte(tasks.doneAt, since)))!);
  const all = await selectViews(db, and(...conds), today, [asc(tasks.ord), asc(tasks.createdAt)]);
  return { todo: all.filter((t) => t.status === "todo"), doing: all.filter((t) => t.status === "doing"), done: all.filter((t) => t.status === "done") };
}

/** Tarefas abertas do usuário: atrasadas primeiro, depois por prazo, sem prazo no fim. */
export async function listMyOpenTasks(db: Db, user: User, today: string, limit = 20): Promise<TaskView[]> {
  const list = await selectViews(db, and(eq(tasks.assigneeId, user.id), inArray(tasks.status, ["todo", "doing"])), today, [
    sql`${tasks.dueDate} asc nulls last`,
    asc(tasks.createdAt),
  ]);
  return list.slice(0, limit);
}

export async function listTasksForBill(db: Db, _user: User, billId: string, today: string): Promise<TaskView[]> {
  if (!isUuid(billId)) return [];
  return selectViews(db, eq(tasks.billId, billId), today, [
    sql`case ${tasks.status} when 'todo' then 0 when 'doing' then 1 else 2 end`,
    asc(tasks.ord),
    asc(tasks.createdAt),
  ]);
}

export async function getTask(db: Db, _user: User, id: string, today: string): Promise<TaskView | null> {
  if (!isUuid(id)) return null;
  return (await selectViews(db, eq(tasks.id, id), today, [asc(tasks.ord)]))[0] ?? null;
}
