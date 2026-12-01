import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { bills, notifications, reminders, tasks, users } from "@/db/schema";
import { billLabel } from "@/lib/labels";
import { isUuid } from "@/lib/ids";

export type NotificationKind = "mention" | "task_assigned" | "reminder";

export type NotificationView = { id: string; kind: NotificationKind; text: string; href: string; createdAt: Date; read: boolean };

/** Grava um aviso. Quem age não recebe aviso da própria ação. */
export async function notify(
  tx: Db,
  n: { userId: string; actorId: string | null; kind: NotificationKind; billId?: string | null; taskId?: string | null; commentId?: string | null; reminderId?: string | null },
): Promise<void> {
  if (n.userId === n.actorId) return;
  await tx.insert(notifications).values({
    userId: n.userId,
    actorId: n.actorId,
    kind: n.kind,
    billId: n.billId ?? null,
    taskId: n.taskId ?? null,
    commentId: n.commentId ?? null,
    reminderId: n.reminderId ?? null,
  });
}

/** Transforma lembretes vencidos em avisos (um só por lembrete). Devolve quantos avisos novos. */
export async function generateDueReminders(db: Db, now: Date, userId?: string): Promise<number> {
  const conds = [lte(reminders.notifyAt, now), isNull(reminders.dismissedAt)];
  if (userId) conds.push(eq(reminders.userId, userId));
  const due = await db
    .select({ id: reminders.id, userId: reminders.userId, billId: reminders.billId })
    .from(reminders)
    .leftJoin(notifications, and(eq(notifications.reminderId, reminders.id), eq(notifications.kind, "reminder")))
    .where(and(...conds, isNull(notifications.id)));
  if (!due.length) return 0;
  const inserted = await db
    .insert(notifications)
    .values(due.map((r) => ({ userId: r.userId, kind: "reminder", billId: r.billId, reminderId: r.id, actorId: null, createdAt: now })))
    .onConflictDoNothing()
    .returning({ id: notifications.id });
  return inserted.length;
}

export async function unreadCount(db: Db, user: User, now: Date): Promise<number> {
  await generateDueReminders(db, now, user.id);
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  return r.n;
}

const actor = alias(users, "actor");

function ddmm(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
}

/** Avisos dos últimos 60 dias, não lidos primeiro. */
export async function listNotifications(db: Db, user: User): Promise<NotificationView[]> {
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000);
  const rows = await db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      billId: notifications.billId,
      taskId: notifications.taskId,
      actorName: actor.name,
      billType: bills.type,
      billNumber: bills.number,
      billYear: bills.year,
      taskTitle: tasks.title,
      remText: reminders.text,
      remDate: reminders.eventDate,
    })
    .from(notifications)
    .leftJoin(actor, eq(actor.id, notifications.actorId))
    .leftJoin(bills, eq(bills.id, notifications.billId))
    .leftJoin(tasks, eq(tasks.id, notifications.taskId))
    .leftJoin(reminders, eq(reminders.id, notifications.reminderId))
    .where(and(eq(notifications.userId, user.id), gte(notifications.createdAt, since)))
    .orderBy(sql`${notifications.readAt} is not null`, desc(notifications.createdAt))
    .limit(100);
  return rows.map((r) => {
    const who = r.actorName ?? "Alguém";
    const label = r.billType ? billLabel({ type: r.billType, number: r.billNumber!, year: r.billYear! }) : "";
    const kind = r.kind as NotificationKind;
    let text: string;
    let href: string;
    if (kind === "mention") {
      text = `${who} mencionou você em ${label}`;
      href = `/projetos/${r.billId}#conversa`;
    } else if (kind === "task_assigned") {
      text = `${who} passou a tarefa “${r.taskTitle ?? ""}” para você`;
      href = `/tarefas?tarefa=${r.taskId}`;
    } else {
      text = `Lembrete: ${r.remText ?? ""} (${label}${r.remDate ? `, ${ddmm(r.remDate)}` : ""})`;
      href = `/projetos/${r.billId}`;
    }
    return { id: r.id, kind, text, href, createdAt: r.createdAt, read: r.readAt !== null };
  });
}

export async function markRead(db: Db, user: User, id: string): Promise<void> {
  if (!isUuid(id)) return;
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, user.id), isNull(notifications.readAt)));
}

export async function markAllRead(db: Db, user: User): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
}
