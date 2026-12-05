import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails } from "@/db/schema";

let db: Db;
const sendMail = vi.fn(async (_to: string[], _mail: unknown) => {});
vi.mock("@/lib/db", () => ({ getDb: () => db }));
vi.mock("@/lib/mail", () => ({ sendMail: (to: string[], mail: unknown) => sendMail(to, mail) }));
vi.mock("@/lib/data/legislators", () => ({
  syncAllLegislators: async () => {
    throw new Error("banco travado");
  },
  syncPhotos: async () => ({ saved: 0, failed: 0 }),
}));

const { GET } = await import("@/app/api/cron/legislators/route");
const call = (auth: string) => GET(new Request("http://x/api/cron/legislators", { headers: { authorization: auth } }));

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values([
    { email: "adm@x.org", role: "admin" },
    { email: "equipe@x.org", role: "team" },
  ]);
  sendMail.mockClear();
  process.env.CRON_SECRET = "segredo";
});

test("rotina que quebra responde 500 e avisa os administradores por e-mail", async () => {
  const r = await call("Bearer segredo");
  expect(r.status).toBe(500);
  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(sendMail.mock.calls[0][0]).toEqual(["adm@x.org"]);
  expect(JSON.stringify(sendMail.mock.calls[0][1])).toContain("banco travado");
});

test("chamada sem o segredo não dispara aviso", async () => {
  expect((await call("Bearer errado")).status).toBe(401);
  expect(sendMail).not.toHaveBeenCalled();
});
