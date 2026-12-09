import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { companies, companyPeople, companyTopics, consents, topics, waConversations, waMessages } from "@/db/schema";
import { CONSENT_TEXT_VERSION, addPerson, currentConsent, setConsent } from "@/lib/data/mobilization/companies";
import { botRuntime, ensureDefaultTopics, handleInbound } from "@/lib/data/mobilization/bot";
import type { CnpjInfo, CnpjLookup } from "@/lib/mobilization/receita";

const ctl = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/db", () => ({ getDb: () => ctl.db }));
import { POST } from "@/app/api/whatsapp/webhook/route";

const PHONE = "5551999990000";
const CNPJ = "11222333000181";
const T0 = new Date("2026-12-09T12:00:00Z");
const RECEITA: CnpjInfo = { legalName: "Loja Exemplo Ltda", tradeName: "Loja Exemplo", city: "Porto Alegre", uf: "RS", cnae: "Comércio varejista" };

let db: Db;
let sent: { phone: string; text: string }[];
let lookup: ReturnType<typeof vi.fn>;
let seq = 0;

beforeEach(async () => {
  db = await createTestDb();
  ctl.db = db;
  sent = [];
  lookup = vi.fn(async (): Promise<CnpjLookup> => ({ kind: "ok", info: RECEITA }));
});

const deps = (now = T0) => ({
  send: async (phone: string, text: string) => {
    sent.push({ phone, text });
  },
  lookup: lookup as never,
  now,
});

/** Manda uma mensagem e devolve o que o robô respondeu nela. */
async function say(text: string, over: { from?: string; at?: Date; now?: Date } = {}) {
  const before = sent.length;
  await handleInbound(db, { from: over.from ?? PHONE, id: `wamid.${++seq}`, text, at: over.at ?? T0 }, deps(over.now ?? T0));
  return sent.slice(before).map((s) => s.text).join("\n");
}
const conversation = async (phone = PHONE) => (await db.select().from(waConversations).where(eq(waConversations.phone, phone)))[0];
const company = async () => (await db.select().from(companies).where(eq(companies.cnpj, CNPJ)))[0];

async function consentRows(personId: string) {
  return db.select().from(consents).where(eq(consents.personId, personId)).orderBy(asc(consents.at));
}

test("roteiro completo, empresa nova: confirmada, origem whatsapp, temas e consentimentos com a versão", async () => {
  expect(await say("Oi")).toMatch(/Fecomércio-RS[\s\S]*CNPJ/);
  expect(await say("11.222.333/0001-81")).toMatch(/É esta empresa\?[\s\S]*Loja Exemplo Ltda/);
  expect(lookup).toHaveBeenCalledWith(CNPJ);
  await say("sim");
  await say("Ana Souza");
  await say("Diretora");
  const temas = await say("Ana@Loja.com.br");
  expect(temas).toMatch(/1 Infraestrutura/);
  expect(temas).toMatch(/8 Varejo/);
  const consent = await say("6, 8");
  expect(consent).toContain("Autorizo a Fecomércio-RS");
  const done = await say("1");
  expect(done).toContain("https://representa.fecomercio-rs.org.br");

  const c = await company();
  expect(c).toMatchObject({ legalName: "Loja Exemplo Ltda", city: "Porto Alegre", uf: "RS", origin: "whatsapp", status: "confirmado", pendingRepresentaSync: true });
  expect(c.confirmedAt).toEqual(T0);
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.companyId, c.id));
  expect(p).toMatchObject({ name: "Ana Souza", role: "Diretora", email: "ana@loja.com.br", phone: PHONE, origin: "whatsapp" });
  const rows = await consentRows(p.id);
  expect(rows.map((r) => [r.channel, r.granted, r.source, r.textVersion]).sort()).toEqual([
    ["email", true, "robo", CONSENT_TEXT_VERSION],
    ["push", true, "robo", CONSENT_TEXT_VERSION],
    ["whatsapp", true, "robo", CONSENT_TEXT_VERSION],
  ]);
  const ct = await db.select({ name: topics.name }).from(companyTopics).innerJoin(topics, eq(topics.id, companyTopics.topicId)).where(eq(companyTopics.companyId, c.id));
  expect(ct.map((t) => t.name).sort()).toEqual(["Tributos", "Varejo"]);

  const conv = await conversation();
  expect(conv).toMatchObject({ step: "fim", needsHuman: false, failedTries: 0 });
  expect(conv.windowUntil).toEqual(new Date(T0.getTime() + 24 * 3600_000));
  const msgs = await db.select().from(waMessages).where(eq(waMessages.phone, PHONE));
  expect(msgs.filter((m) => m.direction === "in")).toHaveLength(8);
  expect(msgs.filter((m) => m.direction === "out").map((m) => m.body)).toEqual(sent.map((s) => s.text));
  expect(sent.every((s) => s.phone === PHONE)).toBe(true);
});

test("CNPJ já na base: pergunta com os nossos dados, sem consultar a Receita, e confirma", async () => {
  await db.insert(companies).values({ cnpj: CNPJ, legalName: "Loja da Base S.A.", city: "Pelotas", origin: "representa" });
  await say("Oi");
  const q = await say("11222333000181");
  expect(q).toMatch(/É esta empresa\?/);
  expect(q).toContain("Loja da Base S.A.");
  expect(q).toContain("Pelotas");
  expect(lookup).not.toHaveBeenCalled();
  for (const t of ["1", "Bruno", "pular", "pular", "1", "2"]) await say(t);
  const c = await company();
  expect(c).toMatchObject({ legalName: "Loja da Base S.A.", origin: "representa", status: "confirmado", pendingRepresentaSync: true });
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.companyId, c.id));
  expect(p).toMatchObject({ name: "Bruno", role: null, email: null });
  expect(await currentConsent(db, p.id, "whatsapp")).toBe(true);
  expect(await currentConsent(db, p.id, "email")).toBe(false);
  expect(await currentConsent(db, p.id, "push")).toBe(false);
});

test("CNPJ com dígito errado é recusado e a conversa continua em cnpj", async () => {
  await say("Oi");
  expect(await say("11.222.333/0001-82")).toMatch(/^Esse CNPJ não parece válido/);
  expect((await conversation()).step).toBe("cnpj");
  expect(lookup).not.toHaveBeenCalled();
});

test("Receita fora do ar: pede a razão social; empresa nova fica em conferência, sem ir ao Representa+", async () => {
  lookup.mockResolvedValue({ kind: "unavailable" });
  await say("Oi");
  expect(await say(CNPJ)).toMatch(/^Não consegui consultar esse CNPJ agora/);
  for (const t of ["Comércio Sem Receita Ltda", "Carla", "Gerente", "carla@x.com.br", "1", "3"]) await say(t);
  const c = await company();
  expect(c).toMatchObject({ legalName: "Comércio Sem Receita Ltda", origin: "whatsapp", status: "em_conferencia", pendingRepresentaSync: false, confirmedAt: null });
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.companyId, c.id));
  // Escolha 3 = só e-mail: nenhum consentimento de WhatsApp gravado.
  expect((await consentRows(p.id)).map((r) => r.channel)).toEqual(["email"]);
});

test("CNPJ que a Receita não conhece: mensagem própria e empresa nova em conferência", async () => {
  lookup.mockResolvedValue({ kind: "not_found" });
  await say("Oi");
  expect(await say(CNPJ)).toMatch(/^Não encontrei esse CNPJ na Receita/);
  for (const t of ["Loja Fantasma Ltda", "Davi", "pular", "pular", "1", "2"]) await say(t);
  expect(await company()).toMatchObject({ status: "em_conferencia", pendingRepresentaSync: false });
});

test("empresa em conferência ou descadastrada que passa pelo robô fica em conferência", async () => {
  for (const [i, prior] of (["em_conferencia", "descadastrado"] as const).entries()) {
    const cnpj = ["11222333000181", "11444777000161"][i];
    await db.insert(companies).values({ cnpj, legalName: `Empresa ${i}`, origin: "representa", status: prior });
    const from = `555199999000${i + 1}`;
    for (const t of ["Oi", cnpj, "1", "Eva", "pular", "pular", "1", "2"]) await say(t, { from });
    const [row] = await db.select().from(companies).where(eq(companies.cnpj, cnpj));
    expect(row.status).toBe("em_conferencia");
    expect(row.confirmedAt).toBeNull();
  }
});

test("e-mail digitado que já é de outra pessoa da empresa: não junta, não altera a outra, e sem canal de e-mail", async () => {
  const [c] = await db.insert(companies).values({ cnpj: CNPJ, legalName: "Loja da Base", origin: "representa", status: "confirmado" }).returning();
  const outra = await addPerson(db, c.id, { name: "Outra Pessoa", email: "x@loja.com", phone: "5551988887777", origin: "representa" });
  await setConsent(db, outra, "email", true, "representa");
  await setConsent(db, outra, "whatsapp", true, "representa");
  for (const t of ["Oi", CNPJ, "1", "Intruso", "pular", "X@Loja.com", "1"]) await say(t);
  const done = await say("1");
  expect(done).toContain("já está no cadastro de outra pessoa");
  expect(done).toMatch(/por WhatsApp e notificação/);
  const people = await db.select().from(companyPeople).where(eq(companyPeople.companyId, c.id));
  expect(people.find((p) => p.id === outra)).toMatchObject({ name: "Outra Pessoa", email: "x@loja.com", phone: "5551988887777" });
  expect(await currentConsent(db, outra, "email")).toBe(true);
  expect(await currentConsent(db, outra, "whatsapp")).toBe(true);
  const nova = people.find((p) => p.id !== outra)!;
  expect(nova).toMatchObject({ name: "Intruso", email: null, phone: PHONE });
  expect((await consentRows(nova.id)).map((r) => r.channel).sort()).toEqual(["push", "whatsapp"]);
});

test("só revoga canal oferecido e não escolhido: sem e-mail na conversa, o consentimento de e-mail fica", async () => {
  const [c] = await db.insert(companies).values({ cnpj: CNPJ, legalName: "Loja", origin: "representa", status: "confirmado" }).returning();
  const p = await addPerson(db, c.id, { name: "Ana", email: "ana@loja.com", phone: PHONE, origin: "representa" });
  await setConsent(db, p, "email", true, "representa");
  await setConsent(db, p, "push", true, "representa");
  for (const t of ["Oi", CNPJ, "1", "Ana", "pular", "pular", "1"]) await say(t);
  await say("2");
  expect(await currentConsent(db, p, "email")).toBe(true);
  expect(await currentConsent(db, p, "whatsapp")).toBe(true);
  // push foi oferecido (opção 1) e não escolhido (opção 2): deixa de valer.
  expect(await currentConsent(db, p, "push")).toBe(false);
});

test("AJUDA mostra MOB_HELP_CONTACT quando configurado", async () => {
  vi.stubEnv("MOB_HELP_CONTACT", "relgov@fecomercio-rs.org.br");
  await say("Oi");
  expect(await say("ajuda")).toContain("Contato da equipe: relgov@fecomercio-rs.org.br");
});

test("duas mensagens simultâneas do mesmo telefone são tratadas uma depois da outra", async () => {
  await Promise.all([
    handleInbound(db, { from: PHONE, id: "wamid.a", text: "Oi", at: T0 }, deps()),
    handleInbound(db, { from: PHONE, id: "wamid.b", text: "Oi", at: T0 }, deps()),
  ]);
  const texts = sent.map((s) => s.text);
  expect(texts).toHaveLength(2);
  expect(texts.filter((t) => t.includes("Olá!"))).toHaveLength(1);
  expect(texts.filter((t) => t.startsWith("Esse CNPJ não parece válido"))).toHaveLength(1);
});

test("três respostas sem sentido: needsHuman, silêncio depois, mas AJUDA e SAIR ainda respondem", async () => {
  await say("Oi");
  await say(CNPJ);
  expect(await say("banana")).toMatch(/É esta empresa/);
  await say("banana");
  expect(await say("banana")).toMatch(/pessoa da nossa equipe/);
  expect(await conversation()).toMatchObject({ needsHuman: true, step: "confirma_empresa" });
  expect(await say("alô?")).toBe("");
  expect(await say("1")).toBe("");
  expect(await say("Ajuda")).toMatch(/pessoa da nossa equipe/);
  expect(await say("sair")).toMatch(/não vai mais receber/);
  expect(await conversation()).toMatchObject({ needsHuman: false, step: "fim" });
});

test("SAIR no meio: revoga só o WhatsApp de todas as pessoas com este telefone e encerra", async () => {
  const [c] = await db.insert(companies).values({ cnpj: CNPJ, legalName: "X", origin: "representa", status: "confirmado" }).returning();
  const [p] = await db.insert(companyPeople).values({ companyId: c.id, name: "Ana", phone: PHONE, origin: "representa" }).returning();
  const [c2] = await db.insert(companies).values({ cnpj: "11444777000161", legalName: "Y", origin: "representa", status: "confirmado" }).returning();
  const [p2] = await db.insert(companyPeople).values({ companyId: c2.id, name: "Ana", phone: PHONE, origin: "representa" }).returning();
  await setConsent(db, p.id, "whatsapp", true, "representa");
  await setConsent(db, p.id, "email", true, "representa");
  await setConsent(db, p2.id, "whatsapp", true, "representa");
  await say("Oi");
  await say(CNPJ);
  expect(await say("Sair.")).toBe("Pronto, você não vai mais receber nossas mensagens pelo WhatsApp. Se mudar de ideia, é só escrever aqui de novo.");
  expect(await currentConsent(db, p.id, "whatsapp")).toBe(false);
  expect(await currentConsent(db, p2.id, "whatsapp")).toBe(false);
  // O pedido foi feito no WhatsApp: o e-mail segue valendo (por pessoa e canal).
  expect(await currentConsent(db, p.id, "email")).toBe(true);
  const revoked = (await consentRows(p.id)).filter((r) => !r.granted);
  expect(revoked.map((r) => [r.channel, r.source])).toEqual([["whatsapp", "descadastro"]]);
  expect((await company()).status).toBe("confirmado");
  // Na outra empresa ninguém mais consente: descadastrada.
  expect((await db.select().from(companies).where(eq(companies.id, c2.id)))[0].status).toBe("descadastrado");
  expect((await conversation()).step).toBe("fim");
  // Escrever de novo recomeça pela saudação.
  expect(await say("oi de novo")).toMatch(/Fecomércio-RS/);
  expect((await conversation()).step).toBe("cnpj");
});

test("SAIR de quem não tem cadastro só se despede", async () => {
  expect(await say("SAIR")).toMatch(/não vai mais receber/);
  expect((await conversation()).step).toBe("fim");
});

test("mensagem antiga (janela já fechada) é registrada, mas não recebe resposta nem avança a conversa", async () => {
  const now = new Date(T0.getTime() + 25 * 3600_000);
  expect(await say("Oi", { at: T0, now })).toBe("");
  expect((await conversation()).step).toBe("inicio");
  expect(await db.select().from(waMessages).where(and(eq(waMessages.phone, PHONE), eq(waMessages.direction, "out")))).toHaveLength(0);
});

test("falha no envio não derruba o turno nem grava a mensagem de saída; a conversa não avança", async () => {
  await handleInbound(db, { from: PHONE, id: "wamid.x", text: "Oi", at: T0 }, { ...deps(), send: async () => { throw new Error("Meta fora"); } });
  expect((await conversation()).step).toBe("inicio");
  expect(await db.select().from(waMessages).where(eq(waMessages.direction, "out"))).toHaveLength(0);
  // A próxima mensagem recebe a pergunta de novo.
  expect(await say("Oi")).toMatch(/envie o CNPJ/);
});

test("pergunta de consentimento que não saiu: o passo fica onde estava e nada é consentido na resposta seguinte", async () => {
  const [t1] = await db.insert(topics).values({ name: "Tributos" }).returning();
  for (const t of ["Oi", CNPJ, "1", "Ana", "pular", "pular"]) await say(t);
  expect((await conversation()).step).toBe("temas");
  const failing = { ...deps(), send: async () => { throw new Error("Meta fora"); } };
  await handleInbound(db, { from: PHONE, id: "wamid.fail", text: "1", at: T0 }, failing);
  expect(await conversation()).toMatchObject({ step: "temas", data: expect.not.objectContaining({ topicIds: expect.anything() }) });
  // "1" de novo é lido como tema (a pergunta de consentimento é feita agora), não como consentimento.
  expect(await say("1")).toContain("Autorizo a Fecomércio-RS");
  expect(await db.select().from(consents)).toHaveLength(0);
  expect((await conversation()).data).toMatchObject({ topicIds: [t1.id] });
});

test("ensureDefaultTopics semeia uma vez e não mexe em temas já cadastrados", async () => {
  await ensureDefaultTopics(db);
  await ensureDefaultTopics(db);
  expect(await db.select().from(topics)).toHaveLength(8);
  const fresh = await createTestDb();
  await fresh.insert(topics).values({ name: "Só este" });
  await ensureDefaultTopics(fresh);
  expect((await fresh.select().from(topics)).map((t) => t.name)).toEqual(["Só este"]);
});

test("sem temas ativos, o robô pula a pergunta de temas", async () => {
  await db.insert(topics).values({ name: "Inativo", active: false });
  for (const t of ["Oi", CNPJ, "1", "Ana", "pular"]) await say(t);
  expect(await say("a@b.com")).toContain("Autorizo a Fecomércio-RS");
});

// --- Rota do webhook --------------------------------------------------------------------------
const SECRET = "segredo-do-app";
const sign = (body: string) => "sha256=" + createHmac("sha256", SECRET).update(body).digest("hex");
const webhook = (id: string, text: string) =>
  JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: PHONE, id, timestamp: String(Date.now() / 1000), type: "text", text: { body: text } }] } }] }] });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("webhook: a mesma mensagem entregue duas vezes recebe uma só resposta", async () => {
  vi.stubEnv("WA_APP_SECRET", SECRET);
  const send = vi.fn(async () => {});
  vi.spyOn(botRuntime, "send").mockImplementation(send);
  vi.spyOn(botRuntime, "lookup").mockImplementation(lookup as never);
  // Em produção é o after() do Next (responde 200 antes); aqui guardamos o trabalho para esperar por ele.
  const pending: Promise<unknown>[] = [];
  vi.spyOn(botRuntime, "schedule").mockImplementation((task) => {
    pending.push(task());
  });
  const body = webhook("wamid.route-1", "Oi");
  const post = () => POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }));
  expect((await post()).status).toBe(200);
  expect(pending).toHaveLength(1);
  // A resposta à Meta saiu antes do turno do robô.
  expect(send).not.toHaveBeenCalled();
  await Promise.all(pending);
  const once = send.mock.calls.length;
  expect(once).toBe(1);
  expect((await post()).status).toBe(200);
  await Promise.all(pending);
  expect(send).toHaveBeenCalledTimes(once);
  expect(send.mock.calls[0]).toEqual([PHONE, expect.stringMatching(/Fecomércio-RS/)]);
  expect((await conversation()).step).toBe("cnpj");
});

test("webhook: erro ao tratar uma mensagem marca a conversa para a equipe", async () => {
  vi.stubEnv("WA_APP_SECRET", SECRET);
  vi.spyOn(botRuntime, "send").mockImplementation(async () => {});
  vi.spyOn(botRuntime, "lookup").mockImplementation(async () => {
    throw new Error("Receita quebrou");
  });
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const pending: Promise<unknown>[] = [];
  vi.spyOn(botRuntime, "schedule").mockImplementation((task) => {
    pending.push(task());
  });
  const post = (id: string, text: string) => {
    const body = webhook(id, text);
    return POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }));
  };
  await post("wamid.e1", "Oi");
  await Promise.all(pending);
  expect((await conversation()).needsHuman).toBe(false);
  await post("wamid.e2", CNPJ);
  await Promise.all(pending);
  expect(errors).toHaveBeenCalled();
  expect(await conversation()).toMatchObject({ needsHuman: true, step: "cnpj" });
});

test("webhook: erro antes de existir conversa cria a conversa já marcada para a equipe", async () => {
  vi.stubEnv("WA_APP_SECRET", SECRET);
  vi.spyOn(botRuntime, "now").mockImplementation(() => {
    throw new Error("relógio quebrou");
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const pending: Promise<unknown>[] = [];
  vi.spyOn(botRuntime, "schedule").mockImplementation((task) => {
    pending.push(task());
  });
  const body = webhook("wamid.e3", "Oi");
  await POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }));
  await Promise.all(pending);
  expect(await conversation()).toMatchObject({ needsHuman: true });
});
