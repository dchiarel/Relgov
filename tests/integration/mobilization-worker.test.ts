import { beforeEach, expect, test, vi } from "vitest";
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

// billContext real, salvo para o projeto em `ctxFailsFor` (simula erro ao montar uma entrega).
const ctl = vi.hoisted(() => ({ ctxFailsFor: null as string | null }));
vi.mock("@/lib/mobilization/render", async (orig) => {
  const real = await orig<typeof import("@/lib/mobilization/render")>();
  return {
    ...real,
    billContext: async (db: Db, billId: string, now?: Date) => {
      if (billId === ctl.ctxFailsFor) throw new Error("contexto quebrado");
      return real.billContext(db, billId, now);
    },
  };
});

let db: Db;
let ana: User;
let billId: string;
const APP = "https://relgov.test";
const T0 = new Date("2026-12-09T12:00:00Z");
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

beforeEach(async () => {
  ctl.ctxFailsFor = null;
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
  expect(m.headers).toEqual({ "List-Unsubscribe": `<${APP}/m/sair/${d.token}/um-clique>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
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

test("cancelar durante o envio fica enviado; o resto do lote não sai", async () => {
  await companiesWith(3);
  const id = await queued();
  // O primeiro envio cancela o disparo; os outros dois, já travados, não podem sair.
  const email = fake(async () => {
    await cancelDispatch(db, id, T0);
    return { ok: true, providerId: "msg-1" };
  });
  const r = await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect(email.calls).toHaveLength(1);
  expect(r.sent).toBe(1);
  const all = await rows();
  const sent = all.filter((d) => d.status === "enviado");
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ providerId: "msg-1", lockedUntil: null });
  expect(sent[0].sentAt!.getTime()).toBe(T0.getTime());
  expect(all.filter((d) => d.status === "cancelado")).toHaveLength(2);
  expect(await dispatchStatus(id)).toBe("cancelado");
});

test("trava: uma execução 6 min depois não envia o que outra ainda está enviando", async () => {
  await companiesWith(3);
  await queued();
  let release!: () => void;
  const paused = new Promise<void>((r) => (release = r));
  let firstStarted!: () => void;
  const started = new Promise<void>((r) => (firstStarted = r));
  const a = fake(async (_m, n) => {
    if (n === 1) {
      firstStarted();
      await paused;
    }
    return { ok: true };
  });
  const b = fake();
  const runA = runDeliveryWorker(db, { channels: { email: a.sender }, now: T0, appUrl: APP });
  await started;
  // Outra execução, um ciclo depois: as travas de A (relógio do banco) ainda valem.
  const rb = await runDeliveryWorker(db, { channels: { email: b.sender }, now: min(6), appUrl: APP });
  expect(b.calls).toHaveLength(0);
  expect(rb.sent).toBe(0);
  release();
  await runA;
  expect(a.calls).toHaveLength(3);
  expect(new Set(a.calls.map((c) => c.to)).size).toBe(3);
  expect((await rows()).every((d) => d.status === "enviado")).toBe(true);
});

test("trava vencida e tomada por outra execução: a primeira não envia de novo", async () => {
  await companiesWith(3);
  await queued();
  let release!: () => void;
  const paused = new Promise<void>((r) => (release = r));
  let firstStarted!: (to: string) => void;
  const started = new Promise<string>((r) => (firstStarted = r));
  const a = fake(async (m, n) => {
    if (n === 1) {
      firstStarted(m.to);
      await paused;
    }
    return { ok: true };
  });
  const b = fake();
  const runA = runDeliveryWorker(db, { channels: { email: a.sender }, now: T0, appUrl: APP });
  const inFlight = await started;
  // Simula as travas das outras duas vencidas: B as assume e envia.
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.email, inFlight));
  const { ne } = await import("drizzle-orm");
  await db.update(deliveries).set({ lockedUntil: new Date("2000-01-01T00:00:00Z") }).where(ne(deliveries.personId, p.id));
  await runDeliveryWorker(db, { channels: { email: b.sender }, now: min(6), appUrl: APP });
  expect(b.calls).toHaveLength(2);
  release();
  await runA;
  expect(a.calls.map((c) => c.to)).toEqual([inFlight]);
  const all = [...a.calls, ...b.calls].map((c) => c.to);
  expect(new Set(all).size).toBe(all.length);
});

test("trava tomada por outra execução durante o envio: a primeira não reagenda a entrega", async () => {
  await companiesWith(1);
  await queued();
  let release!: () => void;
  const paused = new Promise<void>((r) => (release = r));
  let started!: () => void;
  const sending = new Promise<void>((r) => (started = r));
  const a = fake(async () => {
    started();
    await paused;
    return { ok: false, permanent: false, error: "timeout" };
  });
  const runA = runDeliveryWorker(db, { channels: { email: a.sender }, now: T0, appUrl: APP });
  await sending;
  // Outra execução assumiu a entrega (trava nova, dela).
  const theirs = new Date(Date.now() + 10 * 60_000);
  await db.update(deliveries).set({ lockedUntil: theirs });
  release();
  expect(await runA).toMatchObject({ retried: 0 });
  const [d] = await rows();
  expect(d).toMatchObject({ status: "na_fila", attempts: 0, error: null });
  expect(d.lockedUntil!.getTime()).toBe(theirs.getTime());
});

test("orçamento de tempo esgotado: solta as travas do resto do lote", async () => {
  await companiesWith(5);
  await queued();
  let t = 0;
  const email = fake(() => {
    t += 1000;
    return { ok: true };
  });
  const r = await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP, budgetMs: 1500, clock: () => t });
  expect(r.sent).toBe(2);
  const left = (await rows()).filter((d) => d.status === "na_fila");
  expect(left).toHaveLength(3);
  expect(left.every((d) => d.lockedUntil === null)).toBe(true);
  // A próxima execução pega o resto na hora.
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect(email.calls).toHaveLength(5);
});

test("erro ao montar uma entrega não impede as outras", async () => {
  await companiesWith(2);
  const [other] = await db.insert(bills).values({ house: "senado", type: "PL", number: 8, year: 2026 }).returning();
  const broken = await queued(["email"], { billId: other.id });
  const fine = await queued();
  ctl.ctxFailsFor = other.id;
  const email = fake();
  const r = await runDeliveryWorker(db, { channels: { email: email.sender }, now: T0, appUrl: APP });
  expect(r).toMatchObject({ sent: 2, retried: 2 });
  const all = await rows();
  const ofBroken = all.filter((d) => d.dispatchId === broken);
  expect(ofBroken.every((d) => d.status === "na_fila" && d.attempts === 1 && d.error === "erro interno: contexto quebrado" && d.lockedUntil === null)).toBe(true);
  expect(all.filter((d) => d.dispatchId === fine).every((d) => d.status === "enviado")).toBe(true);
  expect(await dispatchStatus(fine)).toBe("concluido");
});

test("registro do envio falha 3 vezes: não volta para a fila", async () => {
  await companiesWith(1);
  await queued();
  let failUpdates = 0;
  const flaky = new Proxy(db, {
    get(target, prop, recv) {
      if (prop === "update" && failUpdates > 0) {
        failUpdates--;
        throw new Error("banco instável");
      }
      const v = Reflect.get(target, prop, recv);
      return typeof v === "function" ? v.bind(target) : v;
    },
  }) as Db;
  const email = fake(() => {
    failUpdates = 3;
    return { ok: true, providerId: "m1" };
  });
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  await runDeliveryWorker(flaky, { channels: { email: email.sender }, now: T0, appUrl: APP });
  const [d] = await rows();
  expect(err.mock.calls.some((c) => String(c[0]).includes(d.id))).toBe(true);
  err.mockRestore();
  expect(d).toMatchObject({ status: "falhou", error: "envio feito, registro falhou", providerId: "m1", lockedUntil: null });
  await runDeliveryWorker(db, { channels: { email: email.sender }, now: min(10), appUrl: APP });
  expect(email.calls).toHaveLength(1);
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

test("WhatsApp: modelo aprovado envia com os parâmetros na ordem; parâmetro vazio sai como travessão", async () => {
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
  expect(wa.calls[0]).toMatchObject({ channel: "whatsapp", to: "5551999990000", waTemplate: { name: "alerta_pauta", language: "pt_BR", params: ["Pessoa 0", "PL 7/2026", "—"] } });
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
    { companyId: c.companyId, endpoint: "https://push.test/a", p256dh: "k1", auth: "a1", createdAt: min(-1) },
    { companyId: c.companyId, endpoint: "https://push.test/b", p256dh: "k2", auth: "a2", createdAt: min(-2) },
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

test("push: renova a trava antes de cada inscrição; perdida a trava, as outras não recebem", async () => {
  const [c] = await companiesWith(1, ["push"]);
  await db.insert(pushSubscriptions).values(
    [1, 2, 3].map((i) => ({ companyId: c.companyId, endpoint: `https://push.test/${i}`, p256dh: `k${i}`, auth: `a${i}`, createdAt: min(-i) })),
  );
  await queued(["push"]);
  const push = fake(async () => {
    // Depois do primeiro envio, outra execução assume a entrega.
    if (push.calls.length === 1) await db.update(deliveries).set({ lockedUntil: new Date(Date.now() + 10 * 60_000) });
    return { ok: true };
  });
  await runDeliveryWorker(db, { channels: { push: push.sender }, now: T0, appUrl: APP });
  expect(push.calls).toHaveLength(1);
  expect(JSON.parse(push.calls[0].to).endpoint).toBe("https://push.test/1");
  // O que saiu fica registrado.
  expect((await rows())[0]).toMatchObject({ status: "enviado", lockedUntil: null });
});

test("push: no máximo 10 inscrições por entrega, as mais recentes", async () => {
  const [c] = await companiesWith(1, ["push"]);
  await db.insert(pushSubscriptions).values(
    Array.from({ length: 12 }, (_, i) => ({ companyId: c.companyId, endpoint: `https://push.test/${i}`, p256dh: "k", auth: "a", createdAt: min(-i) })),
  );
  await queued(["push"]);
  const push = fake();
  await runDeliveryWorker(db, { channels: { push: push.sender }, now: T0, appUrl: APP });
  expect(push.calls).toHaveLength(10);
  expect(push.calls.map((m) => JSON.parse(m.to).endpoint)).toEqual(Array.from({ length: 10 }, (_, i) => `https://push.test/${i}`));
});
