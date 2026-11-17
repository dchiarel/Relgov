import { getDb } from "@/lib/db";
import { isCronAuthorized } from "@/lib/cron-auth";
import { todayInSaoPaulo } from "@/lib/dates";
import { collectAgenda } from "@/lib/data/agenda";
import { refreshPendingBills } from "@/lib/data/bills";
import { notifyAgenda, remindUnrecordedVotes } from "@/lib/data/notify";
import { sendMail } from "@/lib/mail";
import { sourceFor } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const maxDuration = 900;

/** Quantas ementas pendentes (projetos que entraram por planilha) preencher por execução. */
const PENDING_BILLS_PER_RUN = 30;

/**
 * Rotina diária: lê as pautas, grava o que mudou e envia os avisos.
 * Chamada pelo crontab da VPS com `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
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
  // Segunda-feira: lembrete das votações sem registro.
  const votesReminder = await remindUnrecordedVotes(db, { sendMail, today, appUrl: process.env.APP_URL ?? "http://localhost:3000" });
  const bills = await refreshPendingBills(db, (house) => sources[house], PENDING_BILLS_PER_RUN);

  return Response.json({ today, collected, notified, votesReminder, bills });
}
