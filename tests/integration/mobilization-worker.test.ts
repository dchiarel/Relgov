import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { bills, companies, companyPeople, deliveries, dispatches, pushSubscriptions, users } from "@/db/schema";
import { setConsent } from "@/lib/data/mobilization/companies";
import { saveTemplate } from "@/lib/data/mobilization/templates";
import { cancelDispatch, confirmDispatch, saveDraft } from "@/lib/data/mobilization/dispatches";
import type { Channel } from "@/lib/data/mobilization/audience";
import type { ChannelSender, OutboundMessage, SendResult } from "@/lib/mobilization/channels";
import { runDeliveryWorker } from "@/lib/data/mobilization/worker";

let db: Db;
let ana: User;
let billId: string;
const APP = "https://relgov.test";
const T0 = new Date("2026-12-09T12:00:00Z");
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 7, year: 2026 }).returning();
  billId = b.id;
});

/** Canal falso que registra as chamadas. */
function fake(result: (m: OutboundMessage, n: number) => SendResult | Promise<SendResult> = () => ({ ok: true, providerId: "x" })) {
  const calls: OutboundMessage[] = [];
  const sender: ChannelSender = {
    async send(m) {
      calls.push(m);
      return result(m, calls.length);
    },
  };
  return { calls, sender };
}

async function companiesWith(n: number, channels: Channel[] = ["email"]) {
  const out: { companyId: string; personId: string }[] = [];
  for (let i = 0; i < n; i++) {
    const cnpj = String(10_000_000_000_000 + i).padStart(14, "0");
    const [c] = await db.insert(companies).values({ cnpj, legalName: `Empresa ${i} Ltda`, tradeName: `Loja ${i}`, origin: "representa" }).returning();
    const [p] = await db
      .insert(companyPeople)
      .values({ companyId: c.id, name: `Pessoa ${i}`, email: `p${i}@x.org`, phone: `5551999990${String(i).padStart(3, "0")}`, origin: "representa" })
      .returning();
    for (const ch of channels) await setConsent(db, p.id, ch, true, "representa");
    out.push({ companyId: c.id, personId: p.id });
  }
  return out;
}

async function queued(channels: Channel[] = ["email"], extra: Record<string, unknown> = {}) {
  const id = await saveDraft(db, ana, {
    billId,
    channels,
    audience: { onlyConfirmed: false },
    subject: "Sobre o {{numero}}",
    body: "Olá {{pessoa}}, da {{empresa}}. Veja: {{link}}",
    ...extra,
  } as never);
  await confirmDispatch(db, ana, id, T0);
  return id;
}

const rows = () => db.select().from(deliveries);
const dispatchStatus = async (id: string) => (await db.select().from(dispatches).where(eq(dispatches.id, id)))[0].status;

test("dois trabalhadores em paralelo: 10 entregas, 10 envios, nenhum repetido", async () => {
  await companiesWith(10);
  const id = await queued();
  const email = fake();
  const [a, b] = await Promise.all([
    runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP }),
    runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP }),
  ]);
  expect(a.sent + b.sent).toBe(10);
  expect(email.calls).toHaveLength(10);
  expect(new Set(email.calls.map((c) => c.to)).size).toBe(10);
  const all = await rows();
  expect(all.every((d) => d.status === "enviado" && d.lockedUntil === null && d.providerId === "x")).toBe(true);
  expect(all.every((d) => d.sentAt!.getTime() === T0.getTime())).toBe(true);
  expect(await dispatchStatus(id)).toBe("concluido");
});

test("consentimento revogado depois da confirmação: cancelado e nada enviado", async () => {
  const [c] = await companiesWith(1);
  await queued();
  await setConsent(db, c.personId, "email", false, "descadastro");
  const email = fake();
  const r = await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect(email.calls).toHaveLength(0);
  expect(r).toMatchObject({ sent: 0, skipped: 1 });
  const [d] = await rows();
  expect(d).toMatchObject({ status: "cancelado", error: "consentimento revogado" });
});

test("empresa descadastrada depois da confirmação: cancelado e nada enviado", async () => {
  const [c] = await companiesWith(1);
  await queued();
  await db.update(companies).set({ status: "descadastrado" }).where(eq(companies.id, c.companyId));
  const email = fake();
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect(email.calls).toHaveLength(0);
  expect((await rows())[0].status).toBe("cancelado");
});

test("falha temporária 3 vezes: tenta de novo em 2 e 4 minutos e termina em falhou com attempts = 3", async () => {
  await companiesWith(1);
  const id = await queued();
  const email = fake(() => ({ ok: false, permanent: false, error: "timeout" }));
  const deps = (now: Date) => ({ channels: { email: email.sender }, now, appUrl: APP });

  expect(await runDeliveryWorker(db, deps(T0))).toMatchObject({ retried: 1 });
  let [d] = await rows();
  expect(d).toMatchObject({ status: "na_fila", attempts: 1, error: "timeout", lockedUntil: null });
  expect(d.nextAttemptAt.getTime()).toBe(min(2).getTime());

  // Antes da hora, não tenta.
  await runDeliveryWorker(db, deps(min(1)));
  expect(email.calls).toHaveLength(1);

  await runDeliveryWorker(db, deps(min(2)));
  [d] = await rows();
  expect(d).toMatchObject({ status: "na_fila", attempts: 2 });
  expect(d.nextAttemptAt.getTime()).toBe(min(2 + 4).getTime());

  expect(await runDeliveryWorker(db, deps(min(6)))).toMatchObject({ failed: 1 });
  [d] = await rows();
  expect(d).toMatchObject({ status: "falhou", attempts: 3 });
  expect(email.calls).toHaveLength(3);
  expect(await dispatchStatus(id)).toBe("concluido");
});

test("falha permanente de endereço: falhou na 1ª e marca invalidEmail", async () => {
  const [c] = await companiesWith(1);
  await queued();
  const email = fake(() => ({ ok: false, permanent: true, invalidRecipient: true, error: "550 mailbox unavailable" }));
  expect(await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP })).toMatchObject({ failed: 1 });
  const [d] = await rows();
  expect(d).toMatchObject({ status: "falhou", attempts: 1, error: "550 mailbox unavailable" });
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.id, c.personId));
  expect(p.invalidEmail).toBe(true);
});

test("falha permanente que não é do endereço: falhou sem marcar o e-mail como inválido", async () => {
  const [c] = await companiesWith(1);
  await queued();
  const email = fake(() => ({ ok: false, permanent: true, error: "554 message rejected" }));
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect((await rows())[0].status).toBe("falhou");
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.id, c.personId));
  expect(p.invalidEmail).toBe(false);
});

test("o e-mail leva List-Unsubscribe, o link /m/c/ e os campos preenchidos", async () => {
  await companiesWith(1);
  await queued();
  const email = fake();
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  const [d] = await rows();
  const [m] = email.calls;
  expect(m).toMatchObject({ channel: "email", to: "p0@x.org", subject: "Sobre o PL 7/2026" });
  expect(m.headers).toEqual({ "List-Unsubscribe": `<${APP}/m/sair/${d.token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  expect(m.text).toContain(`Olá Pessoa 0, da Loja 0. Veja: ${APP}/m/c/${d.token}`);
  expect(m.text).toContain(`${APP}/m/sair/${d.token}`);
  expect(m.html).toContain(`href="${APP}/m/c/${d.token}"`);
});

test("limite de 2 por canal: envia 2, deixa o resto e o disparo fica enviando", async () => {
  await companiesWith(5);
  const id = await queued();
  const email = fake();
  const r = await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP, limits: { email: 2 } });
  expect(r.sent).toBe(2);
  expect(email.calls).toHaveLength(2);
  const all = await rows();
  expect(all.filter((d) => d.status === "na_fila")).toHaveLength(3);
  expect(await dispatchStatus(id)).toBe("enviando");
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect(await dispatchStatus(id)).toBe("concluido");
});

test("canal sem remetente configurado: entregas ficam na fila", async () => {
  await companiesWith(1);
  const id = await queued();
  expect(await runDeliveryWorker(db, { channels: {}, now: T0, appUrl: APP })).toEqual({ sent: 0, failed: 0, retried: 0, skipped: 0 });
  expect((await rows())[0]).toMatchObject({ status: "na_fila", lockedUntil: null });
  expect(await dispatchStatus(id)).toBe("na_fila");
});

test("disparo cancelado com o lote já travado: o resto do lote não é enviado", async () => {
  await companiesWith(3);
  const id = await queued();
  // O primeiro envio cancela o disparo; os outros dois, já travados, não podem sair.
  const email = fake(async () => {
    await cancelDispatch(db, id, T0);
    return { ok: true, providerId: "x" };
  });
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect(email.calls).toHaveLength(1);
  const all = await rows();
  expect(all.every((d) => d.status === "cancelado")).toBe(true);
  expect(await dispatchStatus(id)).toBe("cancelado");
});

test("disparo cancelado depois de travar: o trabalhador não envia", async () => {
  await companiesWith(2);
  const id = await queued();
  // Trava como faria outra execução e cancela antes de enviar.
  await db.update(deliveries).set({ lockedUntil: min(5) });
  await cancelDispatch(db, id, T0);
  await db.update(deliveries).set({ status: "na_fila" }); // simula a corrida: o cancelamento ainda não alcançou as entregas
  const email = fake();
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: min(6), appUrl: APP });
  expect(email.calls).toHaveLength(0);
  expect((await rows()).every((d) => d.status === "cancelado")).toBe(true);
});

test("WhatsApp: modelo aprovado envia com os parâmetros na ordem", async () => {
  await companiesWith(1, ["whatsapp"]);
  const t = await saveTemplate(db, ana, {
    name: "Alerta",
    kind: "whatsapp",
    channels: ["whatsapp"],
    body: "Olá {{1}}, o {{2}} está em pauta. {{3}}",
    waName: "alerta_pauta",
    waLanguage: "pt_BR",
    waStatus: "aprovado",
    waParams: ["pessoa", "numero", "pauta_comissao"],
  } as never);
  await queued(["whatsapp"], { templateId: t.id, subject: null });
  const wa = fake(() => ({ ok: true, providerId: "wamid.1" }));
  await runDeliveryWorker(db, { channels: { whatsapp: wa.sender }, now: T0, appUrl: APP });
  expect(wa.calls).toHaveLength(1);
  expect(wa.calls[0]).toMatchObject({ channel: "whatsapp", to: "5551999990000", waTemplate: { name: "alerta_pauta", language: "pt_BR", params: ["Pessoa 0", "PL 7/2026", ""] } });
  expect((await rows())[0]).toMatchObject({ status: "enviado", providerId: "wamid.1" });
});

test("WhatsApp: modelo não aprovado na hora do envio falha sem marcar o telefone", async () => {
  const [c] = await companiesWith(1, ["whatsapp"]);
  const t = await saveTemplate(db, ana, {
    name: "Alerta",
    kind: "whatsapp",
    channels: ["whatsapp"],
    body: "Olá {{1}}",
    waName: "alerta",
    waLanguage: "pt_BR",
    waStatus: "aprovado",
    waParams: ["pessoa"],
  } as never);
  await queued(["whatsapp"], { templateId: t.id, subject: null });
  const { messageTemplates } = await import("@/db/schema");
  await db.update(messageTemplates).set({ waStatus: "recusado" }).where(eq(messageTemplates.id, t.id));
  const wa = fake();
  const r = await runDeliveryWorker(db, { channels: { whatsapp: wa.sender }, now: T0, appUrl: APP });
  expect(wa.calls).toHaveLength(0);
  expect(r.failed).toBe(1);
  expect((await rows())[0]).toMatchObject({ status: "falhou", error: "modelo do WhatsApp não aprovado" });
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.id, c.personId));
  expect(p.invalidPhone).toBe(false);
});

test("WhatsApp: número inválido marca invalidPhone", async () => {
  const [c] = await companiesWith(1, ["whatsapp"]);
  const t = await saveTemplate(db, ana, {
    name: "A",
    kind: "whatsapp",
    channels: ["whatsapp"],
    body: "Olá {{1}}",
    waName: "a",
    waLanguage: "pt_BR",
    waStatus: "aprovado",
    waParams: ["pessoa"],
  } as never);
  await queued(["whatsapp"], { templateId: t.id, subject: null });
  const wa = fake(() => ({ ok: false, permanent: true, invalidRecipient: true, error: "131026" }));
  await runDeliveryWorker(db, { channels: { whatsapp: wa.sender }, now: T0, appUrl: APP });
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.id, c.personId));
  expect(p.invalidPhone).toBe(true);
});

test("push: envia a cada inscrição ativa e desativa a que sumiu (404/410)", async () => {
  const [c] = await companiesWith(1, ["push"]);
  await db.insert(pushSubscriptions).values([
    { companyId: c.companyId, endpoint: "https://push.test/a", p256dh: "k1", auth: "a1" },
    { companyId: c.companyId, endpoint: "https://push.test/b", p256dh: "k2", auth: "a2" },
  ]);
  await queued(["push"]);
  const push = fake((m) =>
    JSON.parse(m.to).endpoint.endsWith("/b") ? { ok: false, permanent: true, invalidRecipient: true, error: "410 Gone" } : { ok: true },
  );
  const r = await runDeliveryWorker(db, { channels: { push: push.sender }, now: T0, appUrl: APP });
  expect(r.sent).toBe(1);
  expect(push.calls).toHaveLength(2);
  const [d] = await rows();
  expect(push.calls[0]).toMatchObject({ channel: "push", subject: "Sobre o PL 7/2026", url: `${APP}/m/c/${d.token}` });
  expect(JSON.parse(push.calls[0].to)).toEqual({ endpoint: "https://push.test/a", keys: { p256dh: "k1", auth: "a1" } });
  expect(d.status).toBe("enviado");
  const subs = await db.select().from(pushSubscriptions);
  expect(Object.fromEntries(subs.map((s) => [s.endpoint, s.active]))).toEqual({ "https://push.test/a": true, "https://push.test/b": false });
});
