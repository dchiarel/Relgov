import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { companies, companyPeople, companyTopics, consents, topics, waConversations, waMessages } from "@/db/schema";
import { CONSENT_TEXT_VERSION, currentConsent, setConsent } from "@/lib/data/mobilization/companies";
import { botRuntime, ensureDefaultTopics, handleInbound } from "@/lib/data/mobilization/bot";
import type { CnpjInfo } from "@/lib/mobilization/receita";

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
  lookup = vi.fn(async () => RECEITA);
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

test("Receita fora do ar: pede a razão social e grava com ela", async () => {
  lookup.mockResolvedValue(null);
  await say("Oi");
  expect(await say(CNPJ)).toMatch(/razão social/);
  for (const t of ["Comércio Sem Receita Ltda", "Carla", "Gerente", "carla@x.com.br", "1", "3"]) await say(t);
  const c = await company();
  expect(c).toMatchObject({ legalName: "Comércio Sem Receita Ltda", origin: "whatsapp", status: "confirmado" });
  const [p] = await db.select().from(companyPeople).where(eq(companyPeople.companyId, c.id));
  // Escolha 3 = só e-mail: nenhum consentimento de WhatsApp gravado.
  expect((await consentRows(p.id)).map((r) => r.channel)).toEqual(["email"]);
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

test("SAIR no meio: revoga os consentimentos da pessoa deste telefone e encerra", async () => {
  const [c] = await db.insert(companies).values({ cnpj: CNPJ, legalName: "X", origin: "representa", status: "confirmado" }).returning();
  const [p] = await db.insert(companyPeople).values({ companyId: c.id, name: "Ana", phone: PHONE, origin: "representa" }).returning();
  await setConsent(db, p.id, "whatsapp", true, "representa");
  await setConsent(db, p.id, "email", true, "representa");
  await say("Oi");
  await say(CNPJ);
  expect(await say("Sair.")).toMatch(/não vai mais receber/);
  expect(await currentConsent(db, p.id, "whatsapp")).toBe(false);
  expect(await currentConsent(db, p.id, "email")).toBe(false);
  const revoked = (await consentRows(p.id)).filter((r) => !r.granted);
  expect(revoked.every((r) => r.source === "descadastro")).toBe(true);
  expect((await company()).status).toBe("descadastrado");
  expect((await conversation()).step).toBe("fim");
  // Escrever de novo recomeça pela saudação.
  expect(await say("oi de novo")).toMatch(/Fecomércio-RS/);
  expect((await conversation()).step).toBe("cnpj");
});

test("SAIR de quem não tem cadastro só se despede", async () => {
  expect(await say("SAIR")).toMatch(/não vai mais receber/);
  expect((await conversation()).step).toBe("fim");
});

test("mensagem antiga (janela já fechada) é registrada, mas não recebe resposta", async () => {
  const now = new Date(T0.getTime() + 25 * 3600_000);
  expect(await say("Oi", { at: T0, now })).toBe("");
  expect((await conversation()).step).toBe("cnpj");
  expect(await db.select().from(waMessages).where(and(eq(waMessages.phone, PHONE), eq(waMessages.direction, "out")))).toHaveLength(0);
});

test("falha no envio não derruba o turno nem grava a mensagem de saída", async () => {
  await handleInbound(db, { from: PHONE, id: "wamid.x", text: "Oi", at: T0 }, { ...deps(), send: async () => { throw new Error("Meta fora"); } });
  expect((await conversation()).step).toBe("cnpj");
  expect(await db.select().from(waMessages).where(eq(waMessages.direction, "out"))).toHaveLength(0);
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
  const body = webhook("wamid.route-1", "Oi");
  const post = () => POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }));
  expect((await post()).status).toBe(200);
  const once = send.mock.calls.length;
  expect(once).toBe(1);
  expect((await post()).status).toBe(200);
  expect(send).toHaveBeenCalledTimes(once);
  expect(send.mock.calls[0]).toEqual([PHONE, expect.stringMatching(/Fecomércio-RS/)]);
  expect((await conversation()).step).toBe("cnpj");
});
