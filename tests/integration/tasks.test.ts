import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, bills, notifications, tasks, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { createTask, deleteTask, getTask, listBoard, listMyOpenTasks, listTasksForBill, moveTask, updateTask } from "@/lib/data/tasks";

let db: Db;
let ana: User;
let bia: User;
let admin: User;
let billId: string;
const TODAY = "2026-12-01";
const u = (r: { id: string; email: string; name: string; role: string }): User => ({ id: r.id, email: r.email, name: r.name, role: r.role as User["role"], mustChangePassword: false });

beforeEach(async () => {
  db = await createTestDb();
  const rows = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "team" },
      { email: "bia@x.org", name: "Bia", role: "team" },
      { email: "chefe@x.org", name: "Chefe", role: "admin" },
    ])
    .returning();
  [ana, bia, admin] = rows.map(u);
  await db.insert(allowedEmails).values([{ email: "ana@x.org" }, { email: "chefe@x.org", role: "admin" }]); // Bia saiu
  [{ id: billId }] = await db.insert(bills).values({ house: "camara", type: "PL", number: 10, year: 2025 }).returning();
});

const make = async (user: User, title: string, extra: Record<string, unknown> = {}) => {
  const r = await createTask(db, user, { title, ...extra }, TODAY);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.id;
};
const titles = async (who = "all") => {
  const b = await listBoard(db, ana, { who }, TODAY);
  return { todo: b.todo.map((t) => t.title), doing: b.doing.map((t) => t.title), done: b.done.map((t) => t.title) };
};

test("criação valida título, ids e prazo", async () => {
  const r = await createTask(db, ana, { title: "  ", assigneeId: "x", billId: "nao-uuid", dueDate: "2026-11-30" }, TODAY);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["assigneeId", "billId", "dueDate", "title"]);
  expect((await createTask(db, ana, { title: "x".repeat(201) }, TODAY)).ok).toBe(false);
  expect((await createTask(db, ana, { title: "Ligar", billId: "00000000-0000-0000-0000-000000000000" }, TODAY)).ok).toBe(false);
});

test("avisa o responsável, não quem criou para si mesmo", async () => {
  await make(ana, "Para mim", { assigneeId: ana.id });
  const id = await make(ana, "Para a Bia", { assigneeId: bia.id, billId });
  const ns = await db.select().from(notifications);
  expect(ns).toHaveLength(1);
  expect(ns[0]).toMatchObject({ userId: bia.id, kind: "task_assigned", taskId: id, actorId: ana.id });
  // trocar responsável avisa o novo; manter não avisa de novo
  await updateTask(db, ana, id, { title: "Para a Bia", assigneeId: bia.id }, TODAY);
  await updateTask(db, ana, id, { title: "Para o chefe", assigneeId: admin.id }, TODAY);
  expect(await db.select().from(notifications)).toHaveLength(2);
});

test("nova tarefa vai para o fim de A fazer; mover renumera sem buracos", async () => {
  const a = await make(ana, "A");
  const b = await make(ana, "B");
  const c = await make(ana, "C");
  expect(await titles()).toEqual({ todo: ["A", "B", "C"], doing: [], done: [] });
  expect(await moveTask(db, ana, b, "doing", null)).toBe(true);
  expect(await moveTask(db, ana, c, "doing", b)).toBe(true); // antes de B
  expect(await moveTask(db, ana, a, "todo", null)).toBe(true);
  expect(await titles()).toEqual({ todo: ["A"], doing: ["C", "B"], done: [] });
  const ords = await db.select({ s: tasks.status, o: tasks.ord }).from(tasks);
  expect(ords.filter((r) => r.s === "doing").map((r) => r.o).sort()).toEqual([0, 1]);
  expect(ords.find((r) => r.s === "todo")?.o).toBe(0);
  expect(await moveTask(db, ana, a, "nope" as never, null)).toBe(false);
});

test("feito liga done_at; feito antigo sai do quadro mas fica no projeto", async () => {
  const a = await make(ana, "Antiga", { billId });
  await moveTask(db, ana, a, "done", null);
  const [row] = await db.select().from(tasks).where(eq(tasks.id, a));
  expect(row.doneAt).not.toBeNull();
  expect((await titles()).done).toEqual(["Antiga"]);
  await db.update(tasks).set({ doneAt: new Date("2026-10-30T12:00:00Z") }).where(eq(tasks.id, a));
  expect((await titles()).done).toEqual([]);
  expect((await listTasksForBill(db, ana, billId, TODAY)).map((t) => t.title)).toEqual(["Antiga"]);
  await moveTask(db, ana, a, "todo", null);
  const [back] = await db.select().from(tasks).where(eq(tasks.id, a));
  expect(back.doneAt).toBeNull();
});

test("filtros: minhas e por pessoa; atrasada; responsável inativo", async () => {
  await make(ana, "Minha", { assigneeId: ana.id, dueDate: "2026-12-05" });
  const t = await make(bia, "Da Bia", { assigneeId: bia.id, dueDate: "2026-12-02" });
  await updateTask(db, bia, t, { title: "Da Bia", assigneeId: bia.id, dueDate: "2026-11-20" }, TODAY); // atrasada na edição é permitido
  expect((await titles("mine")).todo).toEqual(["Minha"]);
  expect((await titles(bia.id)).todo).toEqual(["Da Bia"]);
  const board = await listBoard(db, ana, { who: "all" }, TODAY);
  const biaTask = board.todo.find((x) => x.title === "Da Bia")!;
  expect(biaTask.overdue).toBe(true);
  expect(biaTask.assignee).toEqual({ id: bia.id, name: "Bia", active: false });
  expect(board.todo.find((x) => x.title === "Minha")!.overdue).toBe(false);
  expect((await listMyOpenTasks(db, ana, TODAY)).map((x) => x.title)).toEqual(["Minha"]);
});

test("minhas abertas: atrasadas, depois prazo, depois sem prazo", async () => {
  await make(ana, "Sem prazo", { assigneeId: ana.id });
  await make(ana, "Dia 10", { assigneeId: ana.id, dueDate: "2026-12-10" });
  const late = await make(ana, "Atrasada", { assigneeId: ana.id, dueDate: "2026-12-03" });
  await updateTask(db, ana, late, { title: "Atrasada", assigneeId: ana.id, dueDate: "2026-11-28" }, TODAY);
  await make(ana, "Dia 2", { assigneeId: ana.id, dueDate: "2026-12-02" });
  expect((await listMyOpenTasks(db, ana, TODAY)).map((x) => x.title)).toEqual(["Atrasada", "Dia 2", "Dia 10", "Sem prazo"]);
});

test("apagar: só quem criou ou admin", async () => {
  const id = await make(ana, "X");
  expect(await deleteTask(db, bia, id)).toBe(false);
  expect(await deleteTask(db, admin, id)).toBe(true);
  const id2 = await make(ana, "Y");
  expect(await deleteTask(db, ana, id2)).toBe(true);
  expect(await db.select().from(tasks)).toHaveLength(0);
});

test("getTask devolve a tarefa com responsável e projeto", async () => {
  const id = await make(ana, "Ver", { assigneeId: bia.id, billId, details: "detalhe" });
  const t = await getTask(db, ana, id, TODAY);
  expect(t).toMatchObject({ title: "Ver", details: "detalhe", assignee: { id: bia.id }, bill: { id: billId, label: "PL 10/2025" } });
  expect(await getTask(db, ana, "x", TODAY)).toBeNull();
});
