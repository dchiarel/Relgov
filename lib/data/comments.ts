import { and, asc, desc, eq, inArray, lt, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { allowedEmails, billComments, bills, commentMentions, tasks, users } from "@/db/schema";
import { isUuid } from "@/lib/ids";
import { mentionedIds, stripMention } from "@/lib/mentions";
import { notify } from "@/lib/data/notifications";
import { createTask } from "@/lib/data/tasks";
import { MAX_TASK_TITLE, validateTask } from "@/lib/tasks/validate";

/** As menções saem do texto: cada "@Nome Completo" de um colega ativo, escolhido na lista ou digitado. */
export type CommentInput = { body: string; asTask?: boolean; dueDate?: string | null };
export type CommentView = { id: string; authorId: string | null; authorName: string; body: string; createdAt: Date; deleted: boolean; taskId: string | null };

const MAX_BODY = 5_000;

/** Quem pode ser mencionado: usuários com acesso liberado. */
export async function activeColleagues(db: Db): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .innerJoin(allowedEmails, eq(allowedEmails.email, users.email))
    .orderBy(asc(users.name));
}

export async function postComment(
  db: Db,
  user: User,
  billId: string,
  input: CommentInput,
  today: string,
): Promise<{ ok: true; id: string; taskId?: string } | { ok: false; errors: Record<string, string> }> {
  const body = input.body.trim();
  if (!body) return { ok: false, errors: { body: "Escreva a mensagem." } };
  if (body.length > MAX_BODY) return { ok: false, errors: { body: "A mensagem passa de 5.000 caracteres." } };
  if (!isUuid(billId)) return { ok: false, errors: { body: "Projeto não encontrado." } };
  const [bill] = await db.select({ id: bills.id }).from(bills).where(eq(bills.id, billId));
  if (!bill) return { ok: false, errors: { body: "Projeto não encontrado." } };

  const colleagues = await activeColleagues(db);
  const mentioned = mentionedIds(body, colleagues);

  let taskTitle = "";
  if (input.asTask) {
    if (mentioned.length !== 1) return { ok: false, errors: { mentionIds: "Para criar uma tarefa, mencione exatamente uma pessoa com @." } };
    const name = colleagues.find((c) => c.id === mentioned[0])!.name;
    taskTitle = stripMention(body, name).slice(0, MAX_TASK_TITLE);
    const errors = validateTask({ title: taskTitle, dueDate: input.dueDate ?? null }, today, true);
    if (Object.keys(errors).length) return { ok: false, errors: errors.title ? { body: "Escreva o que a pessoa deve fazer." } : errors };
  }

  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const [row] = await t.insert(billComments).values({ billId, authorId: user.id, body, createdAt: new Date() }).returning({ id: billComments.id });
    if (mentioned.length) await t.insert(commentMentions).values(mentioned.map((userId) => ({ commentId: row.id, userId })));
    if (input.asTask) {
      const r = await createTask(t, user, { title: taskTitle, assigneeId: mentioned[0], billId, dueDate: input.dueDate ?? null }, today, row.id);
      if (!r.ok) throw new Error("tarefa inválida após validação");
      return { ok: true as const, id: row.id, taskId: r.id };
    }
    for (const userId of mentioned) await notify(t, { userId, actorId: user.id, kind: "mention", billId, commentId: row.id });
    return { ok: true as const, id: row.id };
  });
}

/** Mensagens do projeto, as mais antigas primeiro (as últimas `limit`, ou as anteriores a `before`). */
export async function listComments(
  db: Db,
  _user: User,
  billId: string,
  opts: { before?: Date; limit?: number } = {},
): Promise<{ items: CommentView[]; hasMore: boolean }> {
  if (!isUuid(billId)) return { items: [], hasMore: false };
  const limit = opts.limit ?? 50;
  const conds: SQL[] = [eq(billComments.billId, billId)];
  if (opts.before) conds.push(lt(billComments.createdAt, opts.before));
  const rows = await db
    .select({ c: billComments, authorName: users.name })
    .from(billComments)
    .leftJoin(users, eq(users.id, billComments.authorId))
    .where(and(...conds))
    .orderBy(desc(billComments.createdAt), desc(billComments.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  const ids = page.map((r) => r.c.id);
  const linked = ids.length
    ? await db.select({ id: tasks.id, commentId: tasks.commentId }).from(tasks).where(inArray(tasks.commentId, ids))
    : [];
  return {
    hasMore,
    items: page.map(({ c, authorName }) => ({
      id: c.id,
      authorId: c.authorId,
      authorName: authorName ?? "Ex-integrante",
      body: c.deletedAt ? "" : c.body,
      createdAt: c.createdAt,
      deleted: c.deletedAt !== null,
      taskId: linked.find((l) => l.commentId === c.id)?.id ?? null,
    })),
  };
}

/** Autor ou admin. A mensagem some do texto, mas a tarefa criada a partir dela fica. */
export async function deleteComment(db: Db, user: User, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const [c] = await db.select({ authorId: billComments.authorId, deletedAt: billComments.deletedAt }).from(billComments).where(eq(billComments.id, id));
  if (!c || c.deletedAt || (user.role !== "admin" && c.authorId !== user.id)) return false;
  await db.update(billComments).set({ deletedAt: new Date() }).where(eq(billComments.id, id));
  return true;
}
