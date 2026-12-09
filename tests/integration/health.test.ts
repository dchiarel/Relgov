import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, collectorRuns } from "@/db/schema";
import { healthStatus, readLastBackup, ROUTINE_STALE_HOURS, reportRoutineFailure } from "@/lib/data/health";

const NOW = new Date("2026-12-05T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);
let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

test("banco no ar e rotina rodou há pouco: tudo certo", async () => {
  await db.insert(collectorRuns).values({ house: "camara", ok: true, ranAt: hoursAgo(5) });
  expect(await healthStatus(db, NOW)).toEqual({
    ok: true,
    database: true,
    routine: "ok",
    lastRoutineAt: hoursAgo(5).toISOString(),
    backup: "não configurada",
    lastBackupAt: null,
  });
});

test("rotina não roda há mais de 26 horas: atrasada", async () => {
  expect(ROUTINE_STALE_HOURS).toBe(26);
  await db.insert(collectorRuns).values({ house: "camara", ok: true, ranAt: hoursAgo(27) });
  expect(await healthStatus(db, NOW)).toMatchObject({ ok: false, database: true, routine: "atrasada" });
});

test("instalação nova, rotina nunca rodou: avisa, sem derrubar", async () => {
  expect(await healthStatus(db, NOW)).toMatchObject({ ok: false, database: true, routine: "nunca rodou", lastRoutineAt: null });
});

test("banco fora do ar: responde sem lançar erro", async () => {
  const broken = { select: () => { throw new Error("conexão recusada"); } } as unknown as Db;
  expect(await healthStatus(broken, NOW)).toMatchObject({ ok: false, database: false, routine: "desconhecida", lastRoutineAt: null });
});

test("cópia no OneDrive enviada há pouco: tudo certo; há mais de 26 horas ou nunca: avisa", async () => {
  await db.insert(collectorRuns).values({ house: "camara", ok: true, ranAt: hoursAgo(5) });
  expect(await healthStatus(db, NOW, hoursAgo(3))).toMatchObject({ ok: true, backup: "ok", lastBackupAt: hoursAgo(3).toISOString() });
  expect(await healthStatus(db, NOW, hoursAgo(27))).toMatchObject({ ok: false, routine: "ok", backup: "atrasada" });
  expect(await healthStatus(db, NOW, null)).toMatchObject({ ok: false, backup: "nunca enviada", lastBackupAt: null });
});

test("banco fora do ar não esconde a situação da cópia", async () => {
  const broken = { select: () => { throw new Error("conexão recusada"); } } as unknown as Db;
  expect(await healthStatus(broken, NOW, hoursAgo(3))).toMatchObject({ ok: false, database: false, backup: "ok" });
});

test("falha da rotina vai por e-mail aos administradores, sem detalhes técnicos no assunto", async () => {
  await db.insert(allowedEmails).values([
    { email: "adm@x.org", role: "admin" },
    { email: "equipe@x.org", role: "team" },
  ]);
  const sendMail = vi.fn(async () => {});
  await reportRoutineFailure(db, { sendMail, appUrl: "https://relgov.x" }, "agenda", new Error("ECONNRESET"));
  expect(sendMail).toHaveBeenCalledTimes(1);
  const [to, mail] = sendMail.mock.calls[0] as unknown as [string[], { subject: string; text: string }];
  expect(to).toEqual(["adm@x.org"]);
  expect(mail.subject).toBe("RelGov: a rotina diária falhou");
  expect(mail.text).toContain("ECONNRESET");
});

test("rotina frequente: no máximo um aviso por intervalo, com assunto e efeito próprios", async () => {
  await db.insert(allowedEmails).values({ email: "adm@x.org", role: "admin" });
  const sendMail = vi.fn(async () => {});
  const at = (m: number) => new Date(Date.UTC(2026, 11, 9, 12, m));
  const opts = (now: Date) => ({ subject: "RelGov: a fila falhou", impact: "As mensagens ficam na fila.", throttleMinutes: 60, now });
  await reportRoutineFailure(db, { sendMail, appUrl: "x" }, "mobilização", new Error("a"), opts(at(0)));
  await reportRoutineFailure(db, { sendMail, appUrl: "x" }, "mobilização", new Error("b"), opts(at(1)));
  await reportRoutineFailure(db, { sendMail, appUrl: "x" }, "mobilização", new Error("c"), opts(at(59)));
  expect(sendMail).toHaveBeenCalledTimes(1);
  const [, mail] = sendMail.mock.calls[0] as unknown as [string[], { subject: string; text: string }];
  expect(mail.subject).toBe("RelGov: a fila falhou");
  expect(mail.text).toContain("As mensagens ficam na fila.");
  expect(mail.text).not.toContain("pautas");
  await reportRoutineFailure(db, { sendMail, appUrl: "x" }, "mobilização", new Error("d"), opts(at(60)));
  expect(sendMail).toHaveBeenCalledTimes(2);
  // Outra rotina não é afetada pelo limite desta.
  await reportRoutineFailure(db, { sendMail, appUrl: "x" }, "agenda", new Error("e"));
  expect(sendMail).toHaveBeenCalledTimes(3);
});

test("se nem o e-mail sai, a falha original não se perde", async () => {
  await db.insert(allowedEmails).values({ email: "adm@x.org", role: "admin" });
  const sendMail = vi.fn(async () => { throw new Error("SMTP fora"); });
  await expect(reportRoutineFailure(db, { sendMail, appUrl: "x" }, "agenda", new Error("boom"))).resolves.toBeUndefined();
});

test("lê a data do último envio da cópia no arquivo que o backup.sh grava", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "relgov-"));
  const file = join(dir, "ultimo-envio.txt");
  expect(await readLastBackup(undefined)).toBeUndefined();
  expect(await readLastBackup("")).toBeUndefined();
  expect(await readLastBackup(file)).toBeNull();
  writeFileSync(file, "2026-12-05T03:31:10-03:00\n");
  expect((await readLastBackup(file))?.toISOString()).toBe("2026-12-05T06:31:10.000Z");
  writeFileSync(file, "lixo");
  expect(await readLastBackup(file)).toBeNull();
});
