import { desc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { allowedEmails, collectorRuns } from "@/db/schema";
import type { Mail } from "@/lib/mail";

/** A rotina roda todo dia às 6h; passou de 26 horas sem rodar, algo parou. */
export const ROUTINE_STALE_HOURS = 26;

export type Health = {
  ok: boolean;
  database: boolean;
  routine: "ok" | "atrasada" | "nunca rodou" | "desconhecida";
  lastRoutineAt: string | null;
};

/**
 * Para o monitor externo: o banco responde e a rotina diária está em dia?
 * Não expõe nada além disso (a página é pública). Nunca lança erro.
 */
export async function healthStatus(db: Db, now: Date): Promise<Health> {
  try {
    const [last] = await db.select({ ranAt: collectorRuns.ranAt }).from(collectorRuns).orderBy(desc(collectorRuns.ranAt)).limit(1);
    if (!last) return { ok: false, database: true, routine: "nunca rodou", lastRoutineAt: null };
    const stale = now.getTime() - last.ranAt.getTime() > ROUTINE_STALE_HOURS * 3600_000;
    return { ok: !stale, database: true, routine: stale ? "atrasada" : "ok", lastRoutineAt: last.ranAt.toISOString() };
  } catch {
    return { ok: false, database: false, routine: "desconhecida", lastRoutineAt: null };
  }
}

/**
 * Avisa os administradores de que uma rotina quebrou. Se nem o e-mail sair, registra no log e
 * segue: quem chamou ainda responde com erro, e o monitor externo pega o atraso.
 */
export async function reportRoutineFailure(
  db: Db,
  deps: { sendMail: (to: string[], mail: Mail) => Promise<void>; appUrl: string },
  routine: string,
  err: unknown,
): Promise<void> {
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`Rotina ${routine} falhou:`, err);
  try {
    const admins = (await db.select({ email: allowedEmails.email }).from(allowedEmails).where(eq(allowedEmails.role, "admin"))).map((a) => a.email);
    const text = `A rotina "${routine}" do RelGov falhou e não terminou.\n\nErro: ${detail}\n\nAs pautas e os avisos deste ciclo podem não ter sido atualizados. Confira o registro em /var/log/relgov/cron.log no servidor.\n\n${deps.appUrl}`;
    await deps.sendMail(admins, { subject: "RelGov: a rotina diária falhou", text, html: `<p>${text.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!).replace(/\n/g, "<br>")}</p>` });
  } catch (mailErr) {
    console.error("Também não foi possível avisar os administradores:", mailErr);
  }
}
