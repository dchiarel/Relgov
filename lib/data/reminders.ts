import { and, asc, eq, gte, isNull, lte, or } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { bills, reminders } from "@/db/schema";
import { isUuid } from "@/lib/ids";
import { addDays, isIsoDate } from "@/lib/dates";
import { billLabel } from "@/lib/labels";
import { ADVANCES, notifyAtFor, type Advance } from "@/lib/reminders";
import { addManualAgendaItem } from "@/lib/data/agenda";

export type ReminderInput = { billId: string; text: string; eventDate: string; eventTime?: string | null; advance: Advance; toAgenda?: { body: string } | null };
export type ReminderView = { id: string; billId: string; billLabel: string; text: string; eventDate: string; eventTime: string | null; due: boolean; agendaItemId: string | null };

const MAX_TEXT = 300;
const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

class Rollback extends Error {
  constructor(public errors: Record<string, string>) {
    super("rollback");
  }
}

export async function createReminder(
  db: Db,
  user: User,
  input: ReminderInput,
  today: string,
  now: Date,
): Promise<{ ok: true; id: string; immediate: boolean } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  const text = input.text.trim();
  const time = input.eventTime?.trim() || null;
  if (!text) errors.text = "Escreva do que lembrar.";
  else if (text.length > MAX_TEXT) errors.text = "O lembrete passa de 300 caracteres.";
  if (!isIsoDate(input.eventDate)) errors.eventDate = "Data inválida.";
  else if (input.eventDate < today) errors.eventDate = "A data já passou.";
  if (time && !isTime(time)) errors.eventTime = "Hora inválida.";
  if (!ADVANCES.includes(input.advance)) errors.advance = "Escolha quando avisar.";
  if (input.toAgenda) {
    if (!time) errors.eventTime ??= "Informe a hora para incluir na pauta.";
    if (!input.toAgenda.body.trim()) errors.agendaBody = "Informe onde: comissão, plenário, audiência ou reunião.";
  }
  if (!isUuid(input.billId)) errors.billId = "Projeto não encontrado.";
  if (Object.keys(errors).length) return { ok: false, errors };
  const [bill] = await db.select({ id: bills.id }).from(bills).where(eq(bills.id, input.billId));
  if (!bill) return { ok: false, errors: { billId: "Projeto não encontrado." } };

  const { at, immediate } = notifyAtFor(input.eventDate, time, input.advance, now);
  try {
    const id = await db.transaction(async (tx) => {
      const t = tx as unknown as Db;
      let agendaItemId: string | null = null;
      if (input.toAgenda) {
        const r = await addManualAgendaItem(t, user, { billId: input.billId, body: input.toAgenda.body, startsAt: `${input.eventDate}T${time}:00-03:00` }, today);
        if (!r.ok) throw new Rollback(r.errors.startsAt ? { eventDate: r.errors.startsAt } : r.errors);
        agendaItemId = r.id;
      }
      const [row] = await t
        .insert(reminders)
        .values({ userId: user.id, billId: input.billId, text, eventDate: input.eventDate, eventTime: time, advance: input.advance, notifyAt: at, agendaItemId })
        .returning({ id: reminders.id });
      return row.id;
    });
    return { ok: true, id, immediate };
  } catch (e) {
    if (e instanceof Rollback) return { ok: false, errors: e.errors };
    throw e;
  }
}

const mine = (user: User, id: string) => and(eq(reminders.id, id), eq(reminders.userId, user.id));

export async function dismissReminder(db: Db, user: User, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db.update(reminders).set({ dismissedAt: new Date() }).where(and(mine(user, id), isNull(reminders.dismissedAt))).returning({ id: reminders.id });
  return rows.length > 0;
}

/** Apaga o lembrete; o item de pauta criado junto (se houver) fica. */
export async function deleteReminder(db: Db, user: User, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db.delete(reminders).where(mine(user, id)).returning({ id: reminders.id });
  return rows.length > 0;
}

async function select(db: Db, where: ReturnType<typeof and>, now: Date): Promise<ReminderView[]> {
  const rows = await db
    .select({ r: reminders, type: bills.type, number: bills.number, year: bills.year })
    .from(reminders)
    .innerJoin(bills, eq(bills.id, reminders.billId))
    .where(where)
    .orderBy(asc(reminders.eventDate), asc(reminders.eventTime), asc(reminders.createdAt));
  return rows.map(({ r, type, number, year }) => ({
    id: r.id,
    billId: r.billId,
    billLabel: billLabel({ type, number, year }),
    text: r.text,
    eventDate: r.eventDate,
    eventTime: r.eventTime,
    due: r.notifyAt <= now,
    agendaItemId: r.agendaItemId,
  }));
}

/** Para o Início: lembretes já vencidos e eventos dos próximos 7 dias (sem os dispensados e os de datas passadas). */
export async function listMyReminders(db: Db, user: User, today: string, now: Date): Promise<ReminderView[]> {
  return select(
    db,
    and(
      eq(reminders.userId, user.id),
      isNull(reminders.dismissedAt),
      gte(reminders.eventDate, today),
      or(lte(reminders.notifyAt, now), lte(reminders.eventDate, addDays(today, 7))),
    ),
    now,
  );
}

/** Na página do projeto: os lembretes futuros do próprio usuário. */
export async function listMyRemindersForBill(db: Db, user: User, billId: string, today: string): Promise<ReminderView[]> {
  if (!isUuid(billId)) return [];
  return select(db, and(eq(reminders.userId, user.id), eq(reminders.billId, billId), isNull(reminders.dismissedAt), gte(reminders.eventDate, today)), new Date());
}
