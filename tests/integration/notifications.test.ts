import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, notifications, reminders, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { generateDueReminders, listNotifications, markAllRead, markRead, notify, unreadCount } from "@/lib/data/notifications";

let db: Db;
let ana: User;
let bia: User;
let billId: string;
const NOW = new Date("2026-12-09T12:00:00Z");
const u = (r: { id: string; email: string; name: string }): User => ({ id: r.id, email: r.email, name: r.name, role: "team", mustChangePassword: false });

beforeEach(async () => {
  db = await createTestDb();
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "team" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = u(a);
  bia = u(b);
  [{ id: billId }] = await db.insert(bills).values({ house: "camara", type: "PL", number: 10, year: 2025 }).returning();
});

const reminder = (o: Partial<typeof reminders.$inferInsert> = {}) =>
  db
    .insert(reminders)
    .values({ userId: ana.id, billId, text: "Audiência na CDH", eventDate: "2026-12-10", advance: "1d", notifyAt: new Date("2026-12-09T11:00:00Z"), ...o })
    .returning()
    .then((r) => r[0]);

test("quem age não recebe aviso da própria ação", async () => {
  await notify(db, { userId: ana.id, actorId: ana.id, kind: "mention", billId });
  await notify(db, { userId: bia.id, actorId: ana.id, kind: "mention", billId });
  expect(await db.select({ u: notifications.userId }).from(notifications)).toEqual([{ u: bia.id }]);
});

test("lembrete vencido vira um único aviso, mesmo chamado duas vezes", async () => {
  await reminder();
  await reminder({ notifyAt: new Date("2026-12-20T11:00:00Z") }); // ainda não venceu
  await reminder({ dismissedAt: new Date("2026-12-08T00:00:00Z") }); // dispensado
  expect(await generateDueReminders(db, NOW)).toBe(1);
  expect(await generateDueReminders(db, NOW)).toBe(0);
  expect(await db.select().from(notifications)).toHaveLength(1);
});

test("contagem, lista e leitura só do próprio usuário", async () => {
  await reminder();
  await notify(db, { userId: ana.id, actorId: bia.id, kind: "mention", billId });
  await notify(db, { userId: bia.id, actorId: ana.id, kind: "mention", billId });
  expect(await unreadCount(db, ana, NOW)).toBe(2);
  const list = await listNotifications(db, ana);
  expect(list.map((n) => n.text).sort()).toEqual(["Bia mencionou você em PL 10/2025", "Lembrete: Audiência na CDH (PL 10/2025, 10/12)"]);
  expect(list.find((n) => n.kind === "mention")?.href).toBe(`/projetos/${billId}#conversa`);
  const bias = await listNotifications(db, bia);
  await markRead(db, ana, bias[0].id); // de outra pessoa: nada muda
  expect(await unreadCount(db, bia, NOW)).toBe(1);
  await markRead(db, ana, list[0].id);
  expect(await unreadCount(db, ana, NOW)).toBe(1);
  await markAllRead(db, ana);
  expect(await unreadCount(db, ana, NOW)).toBe(0);
  expect(await unreadCount(db, bia, NOW)).toBe(1);
});
