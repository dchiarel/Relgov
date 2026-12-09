import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { users, waConversations, waMessages } from "@/db/schema";
import { addPerson, upsertCompany } from "@/lib/data/mobilization/companies";
import { WINDOW_MS, listWaitingConversations, replyInWindow, resolveConversation } from "@/lib/data/mobilization/bot";
import type { SendResult } from "@/lib/mobilization/channels";

const PHONE = "5551999990000";
const T0 = new Date("2026-12-09T12:00:00Z");
let db: Db;
let ana: User;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
});

async function conversation(o: { phone?: string; windowUntil?: Date; needsHuman?: boolean; failedTries?: number; updatedAt?: Date } = {}) {
  await db.insert(waConversations).values({
    phone: o.phone ?? PHONE,
    step: "ajuda",
    windowUntil: o.windowUntil ?? new Date(T0.getTime() + WINDOW_MS),
    needsHuman: o.needsHuman ?? true,
    failedTries: o.failedTries ?? 3,
    updatedAt: o.updatedAt ?? T0,
  });
}
const out = async () => db.select().from(waMessages).where(eq(waMessages.direction, "out"));
const deps = (result: SendResult | Error, now = T0) => {
  const send = vi.fn(async (_to: string, _body: string): Promise<SendResult> => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { send, now: () => now };
};

test("replyInWindow com a janela aberta envia, grava a mensagem de saída e devolve ok", async () => {
  await conversation();
  const d = deps({ ok: true, providerId: "wamid.1" }, new Date(T0.getTime() + 3600_000));
  expect(await replyInWindow(db, PHONE, "  Olá, posso ajudar.\r\nAté já  ", ana, d)).toEqual({ ok: true });
  expect(d.send).toHaveBeenCalledWith(PHONE, "Olá, posso ajudar.\nAté já");
  const rows = await out();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ phone: PHONE, direction: "out", body: "Olá, posso ajudar.\nAté já" });
});

test("replyInWindow com a janela fechada não envia nada", async () => {
  await conversation({ windowUntil: T0 });
  const d = deps({ ok: true });
  expect(await replyInWindow(db, PHONE, "Oi", ana, d)).toEqual({ ok: false, reason: "janela_fechada" });
  expect(d.send).not.toHaveBeenCalled();
  expect(await out()).toHaveLength(0);
  // Sem conversa nenhuma também é janela fechada.
  expect(await replyInWindow(db, "5551988887777", "Oi", ana, d)).toEqual({ ok: false, reason: "janela_fechada" });
});

test("replyInWindow: falha do envio volta como 'falha', sem o texto da Meta, e nada é gravado", async () => {
  await conversation();
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const failed = await replyInWindow(db, PHONE, "Oi", ana, deps({ ok: false, permanent: true, error: "WhatsApp 400 (131047): Re-engagement message" }));
  expect(failed).toEqual({ ok: false, reason: "falha" });
  expect(JSON.stringify(failed)).not.toContain("131047");
  expect(await replyInWindow(db, PHONE, "Oi", ana, deps(new Error("rede caiu")))).toEqual({ ok: false, reason: "falha" });
  expect(await out()).toHaveLength(0);
  spy.mockRestore();
});

test("replyInWindow recusa texto vazio ou longo demais sem enviar", async () => {
  await conversation();
  const d = deps({ ok: true });
  expect(await replyInWindow(db, PHONE, "   ", ana, d)).toEqual({ ok: false, reason: "vazia" });
  expect(await replyInWindow(db, PHONE, "x".repeat(4001), ana, d)).toEqual({ ok: false, reason: "vazia" });
  expect(d.send).not.toHaveBeenCalled();
});

test("resolveConversation tira a conversa da fila da equipe e zera as tentativas", async () => {
  await conversation({ failedTries: 3 });
  await resolveConversation(db, PHONE);
  const [c] = await db.select().from(waConversations).where(eq(waConversations.phone, PHONE));
  expect(c).toMatchObject({ needsHuman: false, failedTries: 0 });
  expect(await listWaitingConversations(db)).toEqual([]);
});

test("listWaitingConversations: só as que pedem a equipe, mais antiga primeiro, com quem é e as últimas mensagens em ordem", async () => {
  const { id } = await upsertCompany(db, { cnpj: "11222333000181", legalName: "Loja Exemplo Ltda", origin: "whatsapp" });
  await addPerson(db, id, { name: "Ana Souza", phone: PHONE, origin: "whatsapp" });
  await conversation({ updatedAt: new Date(T0.getTime() + 1000) });
  await conversation({ phone: "5551988887777", updatedAt: T0 });
  await conversation({ phone: "5551977776666", needsHuman: false });
  for (let i = 0; i < 8; i++) {
    await db.insert(waMessages).values({ phone: PHONE, direction: i % 2 ? "out" : "in", body: `m${i}`, at: new Date(T0.getTime() + i * 1000) });
  }
  const list = await listWaitingConversations(db, { messages: 3 });
  expect(list.map((c) => c.phone)).toEqual(["5551988887777", PHONE]);
  expect(list[0]).toMatchObject({ personName: null, companyName: null, messages: [] });
  expect(list[1]).toMatchObject({ personName: "Ana Souza", companyName: "Loja Exemplo Ltda" });
  expect(list[1].messages.map((m) => [m.direction, m.body])).toEqual([
    ["out", "m5"],
    ["in", "m6"],
    ["out", "m7"],
  ]);
});

test("replyInWindow só responde conversa que aguarda a equipe", async () => {
  await conversation({ needsHuman: false });
  const d = deps({ ok: true });
  expect(await replyInWindow(db, PHONE, "Oi", ana, d)).toEqual({ ok: false, reason: "nao_aguarda" });
  expect(d.send).not.toHaveBeenCalled();
  expect(await out()).toHaveLength(0);
});
