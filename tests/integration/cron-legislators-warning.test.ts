import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails } from "@/db/schema";

let db: Db;
let report: unknown[] = [];
const sendMail = vi.fn(async (_to: string[], _mail: unknown) => {});
vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("@/lib/mail", () => ({ sendMail: (to: string[], mail: unknown) => sendMail(to, mail) }));
vi.mock("@/lib/data/legislators", () => ({ syncAllLegislators: async () => report, syncPhotos: async () => ({ saved: 0, failed: 0 }) }));
vi.mock("@/lib/data/birthdays", () => ({ syncBirthdates: async () => ({ saved: 0 }) }));

const { GET } = await import("@/app/api/cron/legislators/route");
const call = () => GET(new Request("http://x/api/cron/legislators", { headers: { authorization: "Bearer segredo" } }));

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values([
    { email: "adm@x.org", role: "admin" },
    { email: "equipe@x.org", role: "team" },
  ]);
  sendMail.mockClear();
  process.env.CRON_SECRET = "segredo";
});

test("lista parcial de uma Casa: a rotina termina e avisa os administradores", async () => {
  report = [
    { house: "alrs", ok: true, count: 55 },
    { house: "camara", ok: true, count: 40, warning: "A fonte devolveu só 40 parlamentares, contra 513 ativos no RelGov; ninguém foi marcado como fora de exercício." },
    { house: "senado", ok: true, count: 81 },
  ];
  const r = await call();
  expect(r.status).toBe(200);
  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(sendMail.mock.calls[0][0]).toEqual(["adm@x.org"]);
  const mail = JSON.stringify(sendMail.mock.calls[0][1]);
  expect(mail).toContain("Câmara");
  expect(mail).toContain("só 40 parlamentares");
});

test("sem aviso, ninguém recebe e-mail", async () => {
  report = [{ house: "alrs", ok: true, count: 55 }];
  expect((await call()).status).toBe(200);
  expect(sendMail).not.toHaveBeenCalled();
});
