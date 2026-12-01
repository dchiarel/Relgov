import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, bills, commentMentions, notifications, tasks, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { activeColleagues, deleteComment, listComments, postComment } from "@/lib/data/comments";

let db: Db;
let ana: User;
let bia: User;
let caio: User;
let billId: string;
const TODAY = "2026-12-01";
const u = (r: { id: string; email: string; name: string; role: string }): User => ({ id: r.id, email: r.email, name: r.name, role: r.role as User["role"], mustChangePassword: false });

beforeEach(async () => {
  db = await createTestDb();
  const rows = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana Lima", role: "team" },
      { email: "bia@x.org", name: "Bia Costa", role: "team" },
      { email: "caio@x.org", name: "Caio Reis", role: "admin" },
      { email: "ex@x.org", name: "Ex Colega", role: "team" },
    ])
    .returning();
  [ana, bia, caio] = rows.map(u); // a quarta pessoa (Ex Colega) não tem acesso
  await db.insert(allowedEmails).values([{ email: "ana@x.org" }, { email: "bia@x.org" }, { email: "caio@x.org", role: "admin" }]);
  [{ id: billId }] = await db.insert(bills).values({ house: "camara", type: "PL", number: 10, year: 2025 }).returning();
});

test("colegas ativos são só os com acesso", async () => {
  expect((await activeColleagues(db)).map((c) => c.name)).toEqual(["Ana Lima", "Bia Costa", "Caio Reis"]);
});

test("menção avisa; a si mesmo não; ex-colega é ignorado", async () => {
  const r = await postComment(db, ana, billId, { body: "@Bia Costa @Ana Lima @Ex Colega vejam a emenda" }, TODAY);
  expect(r.ok).toBe(true);
  const ns = await db.select().from(notifications);
  expect(ns.map((n) => [n.userId, n.kind])).toEqual([[bia.id, "mention"]]);
  expect((await db.select().from(commentMentions)).map((m) => m.userId).sort()).toEqual([ana.id, bia.id].sort());
});

test("@Nome digitado à mão avisa; nome que só começa outro não avisa ninguém a mais", async () => {
  await db.insert(users).values({ email: "bc@x.org", name: "Bia Costa Neves", role: "team" });
  await db.insert(allowedEmails).values({ email: "bc@x.org" });
  const r = await postComment(db, ana, billId, { body: "@Bia Costa Neves e @Caio Reis, vejam", asTask: false }, TODAY);
  expect(r.ok).toBe(true);
  const names = await db.select({ name: users.name }).from(notifications).innerJoin(users, eq(users.id, notifications.userId));
  expect(names.map((n) => n.name).sort()).toEqual(["Bia Costa Neves", "Caio Reis"]);
});

test("mensagem vazia ou projeto inexistente → erro", async () => {
  expect((await postComment(db, ana, billId, { body: "  " }, TODAY)).ok).toBe(false);
  expect((await postComment(db, ana, "00000000-0000-0000-0000-000000000000", { body: "oi" }, TODAY)).ok).toBe(false);
});

test("criar como tarefa exige exatamente uma menção", async () => {
  const zero = await postComment(db, ana, billId, { body: "ligar pro relator", asTask: true }, TODAY);
  expect(zero.ok).toBe(false);
  if (!zero.ok) expect(zero.errors.mentionIds).toBeTruthy();
  const two = await postComment(db, ana, billId, { body: "@Bia Costa @Caio Reis ligar", asTask: true }, TODAY);
  expect(two.ok).toBe(false);
  expect(await db.select().from(tasks)).toHaveLength(0);
});

test("com uma menção vira tarefa e só um aviso; apagar a mensagem mantém a tarefa", async () => {
  const r = await postComment(db, ana, billId, { body: "@Bia Costa ligar para o relator", asTask: true, dueDate: "2026-12-05" }, TODAY);
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  const [t] = await db.select().from(tasks);
  expect(t).toMatchObject({ title: "ligar para o relator", assigneeId: bia.id, billId, dueDate: "2026-12-05", commentId: r.id });
  expect(r.taskId).toBe(t.id);
  expect((await db.select().from(notifications)).map((n) => n.kind)).toEqual(["task_assigned"]);
  const list = await listComments(db, ana, billId);
  expect(list.items[0]).toMatchObject({ authorName: "Ana Lima", taskId: t.id, deleted: false });

  expect(await deleteComment(db, bia, r.id)).toBe(false);
  expect(await deleteComment(db, ana, r.id)).toBe(true);
  expect(await db.select().from(tasks)).toHaveLength(1);
  const after = await listComments(db, ana, billId);
  expect(after.items[0]).toMatchObject({ deleted: true, body: "" });
});

test("admin apaga; lista em ordem e pagina", async () => {
  for (let i = 0; i < 3; i++) await postComment(db, ana, billId, { body: `m${i}` }, TODAY);
  const all = await listComments(db, ana, billId, { limit: 2 });
  expect(all.items.map((c) => c.body)).toEqual(["m1", "m2"]);
  expect(all.hasMore).toBe(true);
  const older = await listComments(db, ana, billId, { before: all.items[0].createdAt, limit: 2 });
  expect(older.items.map((c) => c.body)).toEqual(["m0"]);
  expect(older.hasMore).toBe(false);
  expect(await deleteComment(db, caio, all.items[0].id)).toBe(true);
});
