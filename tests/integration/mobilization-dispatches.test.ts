import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import type { User } from "@/lib/auth/types";
import { billInterestEvents, billInterests, bills, deliveries, dispatches, users } from "@/db/schema";
import { addPerson, setConsent, upsertCompany } from "@/lib/data/mobilization/companies";
import { saveTemplate } from "@/lib/data/mobilization/templates";
import type { ChannelSet, OutboundMessage } from "@/lib/mobilization/channels";
import {
  billMobilization,
  DispatchError,
  cancelDispatch,
  dispatchBills,
  dispatchFingerprint,
  confirmDispatch,
  getDispatchReport,
  listDispatches,
  saveDraft,
  sendTest,
  validateDispatch,
  validationContext,
} from "@/lib/data/mobilization/dispatches";

let db: Db;
let ana: User;
let billId: string;
const READY = { whatsapp: "pronto", email: "pronto", push: "pronto" } as const;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2026 }).returning();
  billId = b.id;
});
afterEach(() => {
  delete process.env.WA_TEST_PHONE;
});

const CNPJS = ["11222333000181", "11444777000161", "45997418000153"];
async function company(i: number) {
  const { id } = await upsertCompany(db, { cnpj: CNPJS[i], legalName: `Empresa ${i}`, origin: "representa" });
  const person = await addPerson(db, id, { name: `P${i}`, email: `p${i}@x.org`, phone: `5199999000${i}`, origin: "representa" });
  await setConsent(db, person, "email", true, "representa");
  return { id, person };
}
const draft = (o: Record<string, unknown> = {}) =>
  saveDraft(db, ana, { billId, channels: ["email"], audience: { onlyConfirmed: false }, subject: "Assunto", body: "Olá {{pessoa}}", ...o } as never);

test("validateDispatch: erros em português", async () => {
  const t = await saveTemplate(db, ana, { name: "W", kind: "whatsapp", channels: ["whatsapp"], body: "x", waName: "w", waLanguage: "pt_BR", waStatus: "em_analise" });
  expect(validateDispatch({ channels: [], body: "x" }, [], READY)).toContain("Escolha ao menos um canal.");
  expect(validateDispatch({ channels: ["email"], body: " " }, [], READY)).toContain("Escreva o texto da mensagem.");
  expect(validateDispatch({ channels: ["email"], body: "x" }, [], READY)).toContain("Informe o assunto do e-mail.");
  expect(validateDispatch({ channels: ["whatsapp"], body: "x", templateId: t.id }, [t], READY)).toEqual(["O modelo de WhatsApp ainda não foi aprovado pela Meta."]);
  expect(validateDispatch({ channels: ["email", "whatsapp"], body: "x", subject: "s" }, [], { ...READY, whatsapp: "aguardando configuração", email: "aguardando configuração" })).toEqual(
    expect.arrayContaining(["O canal WhatsApp ainda não está configurado.", "O canal E-mail ainda não está configurado."]),
  );
  expect(validateDispatch({ channels: ["push"], body: "x" }, [], { ...READY, push: "aguardando configuração" })).toContain("O canal Notificação ainda não está configurado.");
  expect(validateDispatch({ channels: ["push"], body: "x".repeat(4001) }, [], READY)).toContain("O texto passa de 4000 caracteres.");
  expect(validateDispatch({ channels: ["email"], body: "x", subject: "s".repeat(201) }, [], READY)).toContain("O assunto passa de 200 caracteres.");
  expect(validateDispatch({ channels: ["email"], body: "x", subject: "s" }, [], READY)).toEqual([]);
});

test("validateDispatch: texto com dados do projeto exige projeto escolhido", async () => {
  const MSG = "O texto usa dados do projeto ({{projeto}}…), mas nenhum projeto foi escolhido.";
  expect(validateDispatch({ channels: ["email"], subject: "{{projeto}}: teste", body: "x" }, [], READY)).toContain(MSG);
  expect(validateDispatch({ channels: ["email"], subject: "s", body: "Pauta em {{pauta_data}}" }, [], READY)).toContain(MSG);
  expect(validateDispatch({ channels: ["email"], subject: "s", body: "Olá {{pessoa}} da {{empresa}}" }, [], READY)).toEqual([]);
  // Com projeto escolhido, o mesmo texto passa.
  expect(validateDispatch({ channels: ["email"], subject: "{{projeto}}: teste", body: "{{link}}", billId }, [], READY)).toEqual([]);
  // O erro aparece uma vez, mesmo com assunto e texto usando campos do projeto.
  const both = validateDispatch({ channels: ["email"], subject: "{{projeto}}", body: "{{numero}}" }, [], READY);
  expect(both.filter((e) => e === MSG)).toHaveLength(1);
  // WhatsApp: vale para os campos mapeados do modelo escolhido.
  const w = await saveTemplate(db, ana, { name: "W2", kind: "whatsapp", channels: ["whatsapp"], body: "Projeto {{1}} para {{2}}", waName: "w2", waLanguage: "pt_BR", waStatus: "aprovado", waParams: ["projeto", "pessoa"] });
  expect(validateDispatch({ channels: ["whatsapp"], body: "x", templateId: w.id }, [w], READY)).toEqual([MSG]);
  expect(validateDispatch({ channels: ["whatsapp"], body: "x", templateId: w.id, billId }, [w], READY)).toEqual([]);
});

test("saveDraft cria e atualiza só rascunho", async () => {
  const id = await draft();
  expect(await saveDraft(db, ana, { id, channels: ["email"], audience: { onlyConfirmed: true }, subject: "Novo", body: "b" })).toBe(id);
  const [row] = await db.select().from(dispatches).where(eq(dispatches.id, id));
  expect(row).toMatchObject({ subject: "Novo", status: "rascunho", createdBy: ana.id });
  await confirmDispatch(db, ana, id, new Date());
  await expect(saveDraft(db, ana, { id, channels: ["email"], audience: { onlyConfirmed: false }, body: "c" })).rejects.toThrow();
});

test("confirmar duas vezes: a segunda lança e não duplica entregas", async () => {
  await company(0);
  await company(1);
  const id = await draft();
  const now = new Date("2026-12-08T12:00:00Z");
  const r = await confirmDispatch(db, ana, id, now);
  expect(r.queued).toBe(2);
  await expect(confirmDispatch(db, ana, id, now)).rejects.toThrow("Este disparo já foi enviado.");
  const rows = await db.select().from(deliveries);
  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((x) => x.token)).size).toBe(2);
  expect(rows[0].token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(rows.every((x) => x.status === "na_fila" && x.nextAttemptAt.getTime() === now.getTime())).toBe(true);
  const [d] = await db.select().from(dispatches);
  expect(d).toMatchObject({ status: "na_fila", sentBy: ana.id });
  expect(d.sentAt!.getTime()).toBe(now.getTime());
  expect(d.counts).toMatchObject({ companies: 2, total: 2, byChannel: { email: 2 } });
  const c = d.counts as { byChannel: Record<string, number> };
  expect(Object.values(c.byChannel).reduce((a, b) => a + b, 0)).toBe(r.queued);
});

test("confirmar sem destinatários: vai direto a concluido", async () => {
  const id = await draft();
  const now = new Date("2026-12-08T12:00:00Z");
  expect(await confirmDispatch(db, ana, id, now)).toEqual({ queued: 0 });
  const [d] = await db.select().from(dispatches);
  expect(d).toMatchObject({ status: "concluido", sentBy: ana.id });
  expect(d.sentAt!.getTime()).toBe(now.getTime());
  expect(d.counts).toMatchObject({ companies: 0, total: 0 });
});

test("confirmações simultâneas enfileiram uma vez", async () => {
  await company(0);
  const id = await draft();
  const res = await Promise.allSettled([confirmDispatch(db, ana, id, new Date()), confirmDispatch(db, ana, id, new Date())]);
  expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(await db.select().from(deliveries)).toHaveLength(1);
});

test("cancelar: na_fila vira cancelado e enviado é preservado", async () => {
  await company(0);
  await company(1);
  const id = await draft();
  await confirmDispatch(db, ana, id, new Date());
  const [first] = await db.select().from(deliveries);
  await db.update(deliveries).set({ status: "enviado", sentAt: new Date() }).where(eq(deliveries.id, first.id));
  await cancelDispatch(db, id, new Date());
  const rows = await db.select().from(deliveries);
  expect(rows.map((x) => x.status).sort()).toEqual(["cancelado", "enviado"]);
  const [d] = await db.select().from(dispatches);
  expect(d.status).toBe("cancelado");
  expect(d.cancelledAt).not.toBeNull();
});

async function draftWithLink() {
  const sent: OutboundMessage[] = [];
  const id = await draft({ body: "Veja {{link}}" });
  await sendTest(db, ana, id, { channels: { email: { async send(m) { sent.push(m); return { ok: true as const }; } } } });
  return `|${sent[0].text}`;
}

test("sendTest: e-mail ao usuário com [TESTE], sem entregas; WhatsApp só com WA_TEST_PHONE", async () => {
  const sent: OutboundMessage[] = [];
  const fake = { async send(m: OutboundMessage) { sent.push(m); return { ok: true as const }; } };
  const channels: ChannelSet = { email: fake, whatsapp: fake, push: fake };
  const id = await draft({ channels: ["email", "whatsapp", "push"] });
  const r1 = await sendTest(db, ana, id, { channels });
  expect(r1.sent).toEqual(["email"]);
  expect(r1.skipped.sort()).toEqual(["push", "whatsapp"]);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ channel: "email", to: "ana@x.org" });
  expect(sent[0].subject).toBe("[TESTE] Assunto");
  expect(sent[0].text).toContain("/m/sair/teste");
  expect(sent[0].html).toContain("/m/sair/teste");
  const [, cli] = (await draftWithLink()).split("|");
  expect(cli).toContain("/m/c/teste");
  expect(await db.select().from(deliveries)).toHaveLength(0);
  process.env.WA_TEST_PHONE = "5551999990000";
  const r2 = await sendTest(db, ana, id, { channels });
  expect(r2.sent.sort()).toEqual(["email", "whatsapp"]);
  expect(sent.find((m) => m.channel === "whatsapp")!.to).toBe("5551999990000");
});

test("relatório: clicado, falhou com motivos, descadastros e votaramDepois", async () => {
  const c0 = await company(0);
  const c1 = await company(1);
  const c2 = await company(2);
  const id = await draft();
  const now = new Date("2026-12-08T12:00:00Z");
  await confirmDispatch(db, ana, id, now);
  const rows = await db.select().from(deliveries);
  const by = (cid: string) => rows.find((r) => r.companyId === cid)!;
  await db.update(deliveries).set({ status: "lido", sentAt: now, readAt: now, clickedAt: now }).where(eq(deliveries.id, by(c0.id).id));
  await db.update(deliveries).set({ status: "falhou", error: "caixa cheia", unsubscribedAt: now }).where(eq(deliveries.id, by(c1.id).id));
  const before = new Date("2026-12-07T00:00:00Z");
  const after = new Date("2026-12-09T00:00:00Z");
  const ev = { billId, following: true, source: "representa" };
  await db.insert(billInterestEvents).values([
    { ...ev, companyId: c0.id, at: after },
    { ...ev, companyId: c0.id, at: after },
    { ...ev, companyId: c1.id, at: before },
    { ...ev, companyId: c2.id, at: after }, // c2 também recebeu o disparo e votou depois
  ]);
  const rep = await getDispatchReport(db, id);
  expect(rep.channels.email).toMatchObject({ na_fila: 1, enviado: 1, entregue: 1, lido: 1, clicado: 1, falhou: 1 });
  expect(rep.channels.email.motivos).toEqual([{ motivo: "caixa cheia", total: 1 }]);
  expect(rep.descadastros).toBe(1);
  expect(rep.votaramDepois).toBe(2);
});

test("relatório sem projeto: votaramDepois 0", async () => {
  await company(0);
  const id = await draft({ billId: undefined });
  await confirmDispatch(db, ana, id, new Date());
  expect((await getDispatchReport(db, id)).votaramDepois).toBe(0);
});

test("billMobilization e listDispatches; nada é removido", async () => {
  const c0 = await company(0);
  const c1 = await company(1);
  await db.insert(billInterests).values([
    { companyId: c0.id, billId, following: true, stance: "apoia", relevance: 4, source: "x" },
    { companyId: c1.id, billId, following: true, stance: "nao_apoia", relevance: 2, source: "x" },
  ]);
  const id = await draft();
  expect((await billMobilization(db, billId)).dispatches).toHaveLength(0);
  const now = new Date("2026-12-08T12:00:00Z");
  await confirmDispatch(db, ana, id, now);
  const m = await billMobilization(db, billId);
  expect(m).toMatchObject({ following: 2, apoia: 1, naoApoia: 1, relevanciaMedia: 3 });
  expect(m.dispatches).toEqual([{ id, sentAt: now, sentBy: "Ana", channels: ["email"] }]);
  await cancelDispatch(db, id, now);
  const list = await listDispatches(db, { page: 1 });
  expect(list.total).toBe(1);
  expect(list.rows[0].id).toBe(id);
  expect(await db.select().from(dispatches)).toHaveLength(1);
});

test("listDispatches filtra por projeto e traz projeto, autor e quem enviou; dispatchBills lista só projetos com disparo", async () => {
  const [other] = await db.insert(bills).values({ house: "camara", type: "PL", number: 2, year: 2026, nickname: "Escala" }).returning();
  await db.insert(bills).values({ house: "camara", type: "PL", number: 3, year: 2026 });
  const [bia] = await db.insert(users).values({ email: "bia@x.org", name: "Bia", role: "team" }).returning();
  const a = await draft();
  const b = await draft({ billId: other.id });
  const c = await draft({ billId: null });
  await confirmDispatch(db, { ...ana, id: bia.id, name: "Bia", email: bia.email }, b, new Date("2026-12-08T12:00:00Z"));

  const all = await listDispatches(db, {});
  expect(all.total).toBe(3);
  expect(all.rows.map((r) => r.id).sort()).toEqual([a, b, c].sort());

  const only = await listDispatches(db, { billId: other.id });
  expect(only.total).toBe(1);
  expect(only.rows[0]).toMatchObject({ id: b, billNickname: "Escala", billNumber: 2, createdByName: "Ana", sentByName: "Bia", status: "concluido" });
  expect((await listDispatches(db, { billId })).rows.map((r) => r.id)).toEqual([a]);

  const limited = await listDispatches(db, { limit: 2 });
  expect(limited.rows).toHaveLength(2);
  expect(limited.pageSize).toBe(2);

  expect((await dispatchBills(db)).map((x) => x.number)).toEqual([1, 2]);
});

describe("confirmDispatch com o que foi revisado", () => {
  const status = { ...READY };
  const statusOf = async (id: string) => (await db.select().from(dispatches).where(eq(dispatches.id, id)))[0];

  test("rascunho editado entre a revisão e a confirmação não sai e continua rascunho", async () => {
    await company(0);
    const id = await draft();
    const reviewed = dispatchFingerprint(await statusOf(id));
    await saveDraft(db, ana, { id, billId, channels: ["email"], audience: { onlyConfirmed: false }, subject: "Assunto", body: "Texto trocado" });
    await expect(confirmDispatch(db, ana, id, new Date(), { fingerprint: reviewed, status })).rejects.toMatchObject({
      code: "mudou",
      message: "O rascunho mudou depois da revisão; confira de novo.",
    });
    expect((await statusOf(id)).status).toBe("rascunho");
    expect(await db.select().from(deliveries)).toHaveLength(0);
  });

  test("linha travada inválida (canal sem configuração) não sai e continua rascunho", async () => {
    await company(0);
    const id = await draft();
    const fp = dispatchFingerprint(await statusOf(id));
    const err = await confirmDispatch(db, ana, id, new Date(), { fingerprint: fp, status: { ...READY, email: "aguardando configuração" } }).catch((e) => e);
    expect(err).toBeInstanceOf(DispatchError);
    expect(err.code).toBe("invalido");
    expect(err.messages).toEqual(["O canal E-mail ainda não está configurado."]);
    const row = await statusOf(id);
    expect(row).toMatchObject({ status: "rascunho", sentAt: null, sentBy: null });
    expect(await db.select().from(deliveries)).toHaveLength(0);
  });

  test("com a impressão digital certa e tudo válido, sai; a segunda vez dá nao_rascunho", async () => {
    await company(0);
    const id = await draft();
    const fp = dispatchFingerprint(await statusOf(id));
    expect(await confirmDispatch(db, ana, id, new Date(), { fingerprint: fp, status })).toEqual({ queued: 1 });
    await expect(confirmDispatch(db, ana, id, new Date(), { fingerprint: fp, status })).rejects.toMatchObject({ code: "nao_rascunho" });
  });

  test("a impressão digital não depende da ordem das chaves nem dos canais", () => {
    const base = { channels: ["email", "push"], audience: { onlyConfirmed: true, billId: "x" }, subject: "s", body: "b", templateId: null, billId: "x" };
    expect(dispatchFingerprint(base)).toBe(dispatchFingerprint({ ...base, channels: ["push", "email"], audience: { billId: "x", onlyConfirmed: true } }));
    expect(dispatchFingerprint(base)).not.toBe(dispatchFingerprint({ ...base, body: "c" }));
    expect(dispatchFingerprint(base)).not.toBe(dispatchFingerprint({ ...base, audience: { onlyConfirmed: false, billId: "x" } }));
  });
});

test("validateDispatch: parâmetro do modelo do WhatsApp sem campo, ou com campo vazio no projeto, bloqueia", async () => {
  const unmapped = await saveTemplate(db, ana, { name: "U", kind: "whatsapp", channels: ["whatsapp"], body: "Olá {{1}}, {{2}}", waName: "u", waLanguage: "pt_BR", waStatus: "aprovado", waParams: ["pessoa", ""] });
  expect(validateDispatch({ channels: ["whatsapp"], body: "x", templateId: unmapped.id }, [unmapped], READY)).toEqual(["O parâmetro {{2}} do modelo do WhatsApp está sem dado."]);
  // Projeto sem pauta marcada: {{pauta_data}} sairia vazio.
  const pauta = await saveTemplate(db, ana, { name: "P", kind: "whatsapp", channels: ["whatsapp"], body: "{{1}} em {{2}}", waName: "p", waLanguage: "pt_BR", waStatus: "aprovado", waParams: ["numero", "pauta_data"] });
  const ctx = await validationContext(db, billId);
  const errors = validateDispatch({ channels: ["whatsapp"], body: "x", templateId: pauta.id, billId }, [pauta], READY, ctx);
  expect(errors).toEqual([expect.stringMatching(/^O parâmetro \{\{2\}\} do modelo do WhatsApp está sem dado/)]);
  // Com o campo preenchido, passa.
  expect(validateDispatch({ channels: ["whatsapp"], body: "x", templateId: pauta.id, billId }, [pauta], READY, { ...ctx, pauta_data: "10/12/2026 10:00" })).toEqual([]);
});

test("confirmDispatch com conferência recusa modelo do WhatsApp cujo campo do projeto está vazio", async () => {
  const pauta = await saveTemplate(db, ana, { name: "P", kind: "whatsapp", channels: ["whatsapp"], body: "{{1}} em {{2}}", waName: "p", waLanguage: "pt_BR", waStatus: "aprovado", waParams: ["numero", "pauta_data"] });
  const id = await draft({ channels: ["whatsapp"], templateId: pauta.id, subject: null });
  const [row] = await db.select().from(dispatches).where(eq(dispatches.id, id));
  const err = await confirmDispatch(db, ana, id, new Date(), { fingerprint: dispatchFingerprint(row), status: READY }).catch((e) => e);
  expect(err).toBeInstanceOf(DispatchError);
  expect(err.messages).toEqual([expect.stringMatching(/^O parâmetro \{\{2\}\}/)]);
  expect((await db.select().from(dispatches).where(eq(dispatches.id, id)))[0].status).toBe("rascunho");
});
