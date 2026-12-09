import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails } from "@/db/schema";

let db: Db;
const sendMail = vi.fn(async (_to: string[], _mail: unknown) => {});
const summary = async (_db: unknown, _deps: unknown) => ({ sent: 1, failed: 0, retried: 0, skipped: 0 });
const worker = vi.fn(summary);
vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("@/lib/mail", () => ({ sendMail: (to: string[], mail: unknown) => sendMail(to, mail) }));
vi.mock("@/lib/data/mobilization/worker", () => ({ runDeliveryWorker: (d: unknown, deps: unknown) => worker(d, deps) }));

const { GET } = await import("@/app/api/cron/mobilizacao/route");
const call = (auth: string) => GET(new Request("http://x/api/cron/mobilizacao", { headers: { authorization: auth } }));

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values({ email: "adm@x.org", role: "admin" });
  sendMail.mockClear();
  worker.mockReset();
  worker.mockImplementation(summary);
  process.env.CRON_SECRET = "segredo";
});

test("sem o segredo: 401 e a fila não roda", async () => {
  expect((await call("Bearer errado")).status).toBe(401);
  expect(worker).not.toHaveBeenCalled();
});

test("com o segredo: roda a fila e devolve o resumo", async () => {
  const r = await call("Bearer segredo");
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ sent: 1, failed: 0, retried: 0, skipped: 0 });
  expect(worker).toHaveBeenCalledTimes(1);
});

test("falha da fila: 500 e aviso aos administradores com o nome da rotina", async () => {
  worker.mockRejectedValueOnce(new Error("fila travada"));
  const r = await call("Bearer segredo");
  expect(r.status).toBe(500);
  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(sendMail.mock.calls[0][1])).toContain("mobilização");
  expect((sendMail.mock.calls[0][1] as { subject: string }).subject).toBe("RelGov: a fila de envio da mobilização falhou");
});

test("falhas seguidas a cada minuto: um aviso só", async () => {
  worker.mockRejectedValue(new Error("fila travada"));
  for (let i = 0; i < 3; i++) expect((await call("Bearer segredo")).status).toBe(500);
  expect(sendMail).toHaveBeenCalledTimes(1);
});
