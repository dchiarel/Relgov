import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, collectorRuns } from "@/db/schema";
import { healthStatus, ROUTINE_STALE_HOURS, reportRoutineFailure } from "@/lib/data/health";

const NOW = new Date("2026-12-05T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);
let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

test("banco no ar e rotina rodou há pouco: tudo certo", async () => {
  await db.insert(collectorRuns).values({ house: "camara", ok: true, ranAt: hoursAgo(5) });
  expect(await healthStatus(db, NOW)).toEqual({ ok: true, database: true, routine: "ok", lastRoutineAt: hoursAgo(5).toISOString() });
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
  expect(await healthStatus(broken, NOW)).toEqual({ ok: false, database: false, routine: "desconhecida", lastRoutineAt: null });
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

test("se nem o e-mail sai, a falha original não se perde", async () => {
  await db.insert(allowedEmails).values({ email: "adm@x.org", role: "admin" });
  const sendMail = vi.fn(async () => { throw new Error("SMTP fora"); });
  await expect(reportRoutineFailure(db, { sendMail, appUrl: "x" }, "agenda", new Error("boom"))).resolves.toBeUndefined();
});
