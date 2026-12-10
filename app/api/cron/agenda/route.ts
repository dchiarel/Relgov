import { getDb } from "@/lib/db";
import { reportRoutineFailure } from "@/lib/data/health";
import { isCronAuthorized } from "@/lib/cron-auth";
import { todayInSaoPaulo } from "@/lib/dates";
import { collectAgenda } from "@/lib/data/agenda";
import { refreshPendingBills } from "@/lib/data/bills";
import { refreshStaleHistories } from "@/lib/data/timeline";
import { notifyAgenda, remindUnrecordedVotes } from "@/lib/data/notify";
import { generateDueReminders } from "@/lib/data/notifications";
import { sendMail } from "@/lib/mail";
import { sourceFor } from "@/lib/sources";
import { deleteExpiredSessions } from "@/lib/auth/session";
import { agendaRoutineParts } from "@/lib/agenda/routine";

export const dynamic = "force-dynamic";
export const maxDuration = 900;

/** Quantas ementas pendentes (projetos que entraram por planilha) preencher por execução. */
const PENDING_BILLS_PER_RUN = 30;
/**
 * Quantas tramitações atualizar por execução, e quantas ler ao mesmo tempo. Com ~2.300 projetos
 * acompanhados, 400 por dia dão a volta em uns 6 dias; os que estão em pauta vêm sempre primeiro.
 */
const HISTORIES_PER_RUN = 400;
const HISTORY_CONCURRENCY = 4;

/**
 * Rotina da pauta: lê as pautas, grava o que mudou e envia os avisos. Às 8h, completa (com a
 * manutenção); às 12h e às 16h, com `?parte=pauta`, só a pauta e os avisos.
 * Chamada pelo crontab da VPS com `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const startedAt = Date.now();
    const db = getDb();
    const today = todayInSaoPaulo();
    const sources = { alrs: sourceFor("alrs"), camara: sourceFor("camara"), senado: sourceFor("senado") };

    const collected = await collectAgenda(db, sources, today);
    const notified = await notifyAgenda(db, {
      sendMail,
      today,
      appUrl: process.env.APP_URL ?? "http://localhost:3000",
      failures: collected.failures,
    });
    if (!agendaRoutineParts(new URL(request.url)).upkeep) return Response.json({ today, collected, notified });
    // Segunda-feira: lembrete das votações sem registro.
    const votesReminder = await remindUnrecordedVotes(db, { sendMail, today, appUrl: process.env.APP_URL ?? "http://localhost:3000" });
    const bills = await refreshPendingBills(db, (house) => sources[house], PENDING_BILLS_PER_RUN);

    // Tramitação oficial: em pauta primeiro, depois os que têm responsável, depois a mais antiga.
    // Para em 10 minutos desde o início, para a rotina caber no tempo do agendamento.
    const history = await refreshStaleHistories(db, (house) => sources[house], new Date(), HISTORIES_PER_RUN, startedAt + 600_000, HISTORY_CONCURRENCY);

    // Lembretes pessoais que venceram viram avisos no sino (o sino também gera ao abrir).
    const reminders = await generateDueReminders(db, new Date());

    // Sessões vencidas não servem para nada; apagar evita acúmulo no banco.
    const expiredSessions = await deleteExpiredSessions(db, new Date());

    return Response.json({ today, collected, notified, votesReminder, bills, history, reminders, expiredSessions });
  } catch (err) {
    // Avisa quem administra; o monitor externo também vê o atraso pela página de saúde.
    await reportRoutineFailure(getDb(), { sendMail, appUrl: process.env.APP_URL ?? "http://localhost:3000" }, "agenda", err);
    return new Response("A rotina falhou.", { status: 500 });
  }
}
