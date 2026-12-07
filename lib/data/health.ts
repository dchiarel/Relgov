import { readFile } from "node:fs/promises";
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
  /** Cópia de segurança fora do servidor (OneDrive). Roda todo dia às 3h30. */
  backup: "ok" | "atrasada" | "nunca enviada" | "não configurada";
  lastBackupAt: string | null;
};

/**
 * Para o monitor externo: o banco responde, a rotina diária está em dia e a cópia de segurança
 * chegou ao OneDrive? Não expõe nada além disso (a página é pública). Nunca lança erro.
 * `lastBackupAt`: último envio da cópia (null = nunca); omitido quando a cópia não foi configurada.
 */
export async function healthStatus(db: Db, now: Date, lastBackupAt?: Date | null): Promise<Health> {
  const stale = (at: Date) => now.getTime() - at.getTime() > ROUTINE_STALE_HOURS * 3600_000;
  const backup: Health["backup"] =
    lastBackupAt === undefined ? "não configurada" : lastBackupAt === null ? "nunca enviada" : stale(lastBackupAt) ? "atrasada" : "ok";
  const backupPart = { backup, lastBackupAt: lastBackupAt ? lastBackupAt.toISOString() : null };
  const backupOk = backup === "ok" || backup === "não configurada";
  try {
    const [last] = await db.select({ ranAt: collectorRuns.ranAt }).from(collectorRuns).orderBy(desc(collectorRuns.ranAt)).limit(1);
    if (!last) return { ok: false, database: true, routine: "nunca rodou", lastRoutineAt: null, ...backupPart };
    const late = stale(last.ranAt);
    return { ok: !late && backupOk, database: true, routine: late ? "atrasada" : "ok", lastRoutineAt: last.ranAt.toISOString(), ...backupPart };
  } catch {
    return { ok: false, database: false, routine: "desconhecida", lastRoutineAt: null, ...backupPart };
  }
}

/**
 * Data do último envio da cópia ao OneDrive, que o deploy/backup.sh grava em `BACKUP_STATUS_FILE`.
 * undefined: cópia não configurada (sem caminho); null: nunca enviada ou arquivo ilegível.
 */
export async function readLastBackup(path: string | undefined): Promise<Date | null | undefined> {
  if (!path) return undefined;
  try {
    const at = new Date((await readFile(path, "utf8")).trim());
    return Number.isNaN(at.getTime()) ? null : at;
  } catch {
    return null;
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
