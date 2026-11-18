import { and, eq, gte, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, allowedEmails, bills, collectorRuns, users } from "@/db/schema";
import { buildAlertEmail, buildFailureEmail, buildVotesReminderEmail, type AlertKind, type ReminderItem } from "@/lib/agenda/email";
import { listUnrecordedVotesWithOwners } from "@/lib/data/votes";
import { recipientsFor } from "@/lib/agenda/recipients";
import { listContactsForBill } from "@/lib/data/contacts";
import { billLabel, formatDate, formatDateTime, houseLabel } from "@/lib/labels";
import type { Mail } from "@/lib/mail";
import { HOUSES, HOUSE_LABEL, type House } from "@/lib/sources/types";

const REMOVED = "removed";
// Saiu de pauta antes de qualquer aviso: ninguém soube. Se voltar, o aviso é "Em pauta", não "De volta".
const REMOVED_SILENT = "removed:silent";

export type NotifyDeps = {
  sendMail: (to: string[], mail: Mail) => Promise<void>;
  today: string;
  appUrl: string;
  failures: { house: House; error: string }[];
};

/**
 * Envia os avisos de pauta pendentes. Chamada só pela rota de cron.
 *
 * Um item está pendente quando o que foi avisado por último (`notified_signature`) difere do
 * estado atual. A marca só é gravada depois que o e-mail sai: se o envio falhar, o item
 * continua pendente e é reenviado na próxima execução.
 */
export async function notifyAgenda(db: Db, deps: NotifyDeps): Promise<{ sent: number; failed: number }> {
  const current = sql<string>`case when ${agendaItems.status} = 'removed' then (case when ${agendaItems.notifiedSignature} = ${REMOVED_SILENT} then ${REMOVED_SILENT} else 'removed' end) else ${agendaItems.signature} end`;
  const pending = await db
    .select({
      id: agendaItems.id,
      house: agendaItems.house,
      body: agendaItems.body,
      startsAt: agendaItems.startsAt,
      rapporteur: agendaItems.rapporteur,
      status: agendaItems.status,
      signature: agendaItems.signature,
      notified: agendaItems.notifiedSignature,
      billId: bills.id,
      type: bills.type,
      number: bills.number,
      year: bills.year,
      summary: bills.summary,
      ownerEmail: users.email,
    })
    .from(agendaItems)
    .innerJoin(bills, eq(bills.id, agendaItems.billId))
    .leftJoin(users, eq(users.id, bills.ownerId))
    .where(
      and(
        eq(bills.tracked, true),
        // Projetos manuais (MAN) não geram aviso automático.
        ne(bills.house, "manual"),
        gte(agendaItems.startsAt, new Date(`${deps.today}T00:00:00-03:00`)),
        or(isNull(agendaItems.notifiedSignature), sql`${agendaItems.notifiedSignature} <> ${current}`),
      ),
    )
    .orderBy(agendaItems.startsAt);

  const team = await db.select({ email: allowedEmails.email, role: allowedEmails.role }).from(allowedEmails).orderBy(allowedEmails.email);
  const teamEmails = team.map((t) => t.email);
  const failures = deps.failures.map((f) => ({ houseLabel: HOUSE_LABEL[f.house] }));

  let sent = 0;
  let failed = 0;
  for (const item of pending) {
    const removed = item.status === REMOVED;
    const mark = (value: string) => db.update(agendaItems).set({ notifiedSignature: value }).where(eq(agendaItems.id, item.id));

    // Entrou e saiu de pauta antes de qualquer aviso: não há o que contar a ninguém.
    if (removed && (item.notified === null || item.notified === REMOVED_SILENT)) {
      await mark(REMOVED_SILENT);
      continue;
    }
    const kind: AlertKind = removed ? "removed" : item.notified === null || item.notified === REMOVED_SILENT ? "added" : item.notified === REMOVED ? "returned" : "changed";

    const contacts = await listContactsForBill(db, null, item.billId, 3);
    const mail = buildAlertEmail({
      kind,
      billLabel: billLabel(item),
      summary: item.summary,
      houseLabel: houseLabel(item.house),
      body: item.body,
      startsAtLocal: formatDateTime(item.startsAt),
      rapporteur: item.rapporteur ?? undefined,
      lastContacts: contacts.map((c) => ({
        date: formatDate(c.contactDate),
        who: c.parties.map((p) => p.name + (p.viaAide ? ` (via assessor${p.aideName ? `: ${p.aideName}` : ""})` : "")).join("; "),
        excerpt: c.content.length > 300 ? `${c.content.slice(0, 300)}…` : c.content,
      })),
      failures,
      appUrl: `${deps.appUrl}/projetos/${item.billId}`,
    });
    const to = recipientsFor({ ownerEmail: item.ownerEmail }, teamEmails);
    if (to.length === 0) continue;
    try {
      await deps.sendMail(to, mail);
      await mark(removed ? REMOVED : item.signature);
      sent++;
    } catch (err) {
      console.error(`Falha ao enviar o aviso de pauta do item ${item.id}:`, err);
      failed++;
    }
  }

  // Alguma Casa não foi lida e nenhum aviso saiu levando essa informação:
  // quem administra precisa saber que o silêncio daquela Casa não é confiável.
  if (deps.failures.length > 0 && sent === 0 && failed === 0) {
    const admins = team.filter((t) => t.role === "admin").map((t) => t.email);
    if (admins.length > 0) {
      try {
        const list = deps.failures.map((f) => ({ houseLabel: HOUSE_LABEL[f.house], error: f.error }));
        await deps.sendMail(admins, buildFailureEmail(list, deps.failures.length === HOUSES.length));
        sent++;
      } catch (err) {
        console.error("Falha ao avisar os administradores:", err);
        failed++;
      }
    }
  }
  return { sent, failed };
}

const REMINDER_KEY = "lembrete_votos";

/** Segunda-feira da semana de uma data "AAAA-MM-DD" (semana de segunda a domingo). */
function weekStart(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/**
 * Lembrete semanal das votações sem registro. Chamada só pelo cron.
 * Sai uma vez por semana: na segunda, ou no primeiro dia seguinte em que a rotina rodar, se a de
 * segunda falhou. A semana fica registrada em collector_runs só depois de algum envio dar certo
 * (ou de não haver pendência), então rodar de novo no mesmo dia não repete o e-mail.
 * Um e-mail por destinatário: o responsável recebe os seus; projetos sem responsável vão para a equipe toda.
 */
export async function remindUnrecordedVotes(
  db: Db,
  deps: { sendMail: (to: string[], mail: Mail) => Promise<void>; today: string; appUrl: string },
): Promise<{ sent: number; failed: number }> {
  const week = weekStart(deps.today);
  const [done] = await db
    .select({ id: collectorRuns.id })
    .from(collectorRuns)
    .where(and(eq(collectorRuns.house, REMINDER_KEY), eq(collectorRuns.ok, true), eq(collectorRuns.message, week)));
  if (done) return { sent: 0, failed: 0 };
  const markDone = () => db.insert(collectorRuns).values({ house: REMINDER_KEY, ok: true, message: week });

  const items = await listUnrecordedVotesWithOwners(db, deps.today);
  if (items.length === 0) {
    await markDone();
    return { sent: 0, failed: 0 };
  }
  const team = (await db.select({ email: allowedEmails.email }).from(allowedEmails).orderBy(allowedEmails.email)).map((t) => t.email);

  const groups = new Map<string, { to: string[]; items: ReminderItem[] }>();
  for (const i of items) {
    const to = recipientsFor({ ownerEmail: i.ownerEmail }, team);
    if (to.length === 0) continue;
    const key = to.join(",");
    const g = groups.get(key) ?? { to, items: [] };
    g.items.push({
      billLabel: billLabel({ type: i.billType, number: i.billNumber, year: i.billYear }),
      houseLabel: houseLabel(i.house),
      body: i.body,
      whenLocal: formatDateTime(i.startsAt),
      url: `${deps.appUrl}/votacoes/nova?projeto=${i.billId}&pauta=${i.id}`,
    });
    groups.set(key, g);
  }

  let sent = 0;
  let failed = 0;
  for (const g of groups.values()) {
    try {
      await deps.sendMail(g.to, buildVotesReminderEmail(g.items));
      sent++;
    } catch (err) {
      console.error("Falha ao enviar o lembrete de votos:", err);
      failed++;
    }
  }
  if (sent > 0) await markDone();
  return { sent, failed };
}
