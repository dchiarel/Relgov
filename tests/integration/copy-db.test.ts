import { expect, test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import { copyDatabase, type Queryable } from "@/lib/migrate/copy-db";

async function freshDb() {
  const client = new PGlite();
  await migrate(drizzle(client, { schema }), { migrationsFolder: "./db/migrations" });
  return client;
}
const one = async (q: Queryable, sql: string) => (await q.query<Record<string, unknown>>(sql)).rows[0];

async function seeded() {
  const src = await freshDb();
  const db = drizzle(src, { schema });
  const [u] = await db.insert(schema.users).values({ email: "ana@x.org", name: "Ana", role: "admin", passwordHash: "scrypt$1$1$1$a$b" }).returning();
  await db.insert(schema.allowedEmails).values({ email: "ana@x.org", role: "admin" });
  const [b] = await db
    .insert(schema.bills)
    .values({ house: "camara", type: "PL", number: 1, year: 2025, summary: "Ementa com acento: ação", history: [{ at: "2025-01-02T10:00:00-03:00", body: "CCJC", title: "Relator", text: "Texto \"com\" aspas" }], ownerId: u.id })
    .returning();
  const [l] = await db.insert(schema.legislators).values({ house: "alrs", officialId: "1", name: "Dep. A", party: "PX", state: "RS", birthDay: 29, birthMonth: 2, birthYear: 1980 }).returning();
  await db.insert(schema.legislatorPhotos).values({ legislatorId: l.id, contentType: "image/jpeg", data: Buffer.from([0, 255, 1, 2, 3]), sourceUrl: "x" } as typeof schema.legislatorPhotos.$inferInsert);
  const [c] = await db.insert(schema.contacts).values({ authorId: u.id, contactDate: "2026-01-01", content: "Conversa" }).returning();
  await db.insert(schema.contactBills).values({ contactId: c.id, billId: b.id });
  await db.insert(schema.contactParties).values({ contactId: c.id, legislatorId: l.id });
  await db.insert(schema.sessions).values({ idHash: "h", userId: u.id, expiresAt: new Date("2030-01-01T00:00:00Z") });
  return { src, billId: b.id };
}

test("copia todas as tabelas, sem perder datas, acentos, tramitação nem fotos; não leva as sessões", async () => {
  const { src, billId } = await seeded();
  const dst = await freshDb();
  const report = await copyDatabase(src, dst);

  expect(report.tables.find((t) => t.table === "bills")).toEqual({ table: "bills", source: 1, copied: 1 });
  expect(report.tables.every((t) => t.source === t.copied)).toBe(true);
  expect(report.skipped).toContain("sessions");
  expect(Number((await one(dst, "select count(*) n from sessions")).n)).toBe(0);

  const b = await one(dst, `select summary, history, owner_id is not null as has_owner from bills where id = '${billId}'`);
  expect(b).toMatchObject({ summary: "Ementa com acento: ação", has_owner: true });
  expect(b.history).toEqual([{ at: "2025-01-02T10:00:00-03:00", body: "CCJC", title: "Relator", text: 'Texto "com" aspas' }]);
  expect(await one(dst, "select contact_date::text d from contacts")).toEqual({ d: "2026-01-01" });
  expect(await one(dst, "select encode(data, 'hex') h from legislator_photos")).toEqual({ h: "00ff010203" });
  expect(await one(dst, "select birth_day, birth_month, birth_year from legislators")).toEqual({ birth_day: 29, birth_month: 2, birth_year: 1980 });
});

test("recusa um destino que já tem dados, sem tocar em nada", async () => {
  const { src } = await seeded();
  const dst = await freshDb();
  await dst.query("insert into allowed_emails (email, role) values ('outro@x.org', 'team')");
  await expect(copyDatabase(src, dst)).rejects.toThrow(/destino já tem dados/i);
  expect(Number((await one(dst, "select count(*) n from users")).n)).toBe(0);
});

test("destino sem as migrações aplicadas: para e explica", async () => {
  const { src } = await seeded();
  const dst = new PGlite();
  await expect(copyDatabase(src, dst)).rejects.toThrow(/migra/i);
});
