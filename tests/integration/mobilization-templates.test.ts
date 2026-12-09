import { afterEach, beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import { fakeFetch } from "@/tests/helpers/fake-fetch";
import type { Db } from "@/lib/db";
import { agendaItems, bills, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { billContext } from "@/lib/mobilization/render";
import {
  archiveTemplate,
  getTemplate,
  listTemplates,
  previewContext,
  saveTemplate,
  ensureDefaultTemplates,
  seedDefaultTemplates,
  setWhatsappParams,
  syncWhatsappTemplates,
} from "@/lib/data/mobilization/templates";

let db: Db;
let ana: User;
const ENV = ["WA_PUBLIC_NUMBER", "WA_BUSINESS_ACCOUNT_ID", "WA_TOKEN"] as const;
beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
});
afterEach(() => {
  for (const k of ENV) delete process.env[k];
});

test("seedDefaultTemplates duas vezes cria 3", async () => {
  await seedDefaultTemplates(db, ana);
  await seedDefaultTemplates(db, ana);
  const list = await listTemplates(db);
  expect(list.map((t) => t.name).sort()).toEqual(["Fale com os deputados", "Projeto em pauta", "Receba os alertas no WhatsApp"]);
  expect(list.find((t) => t.name.startsWith("Receba"))!.body).toContain("{{link_whatsapp}}");
});

test("saveTemplate, atualizar e arquivar", async () => {
  const t = await saveTemplate(db, ana, { name: "A", kind: "livre", channels: ["email"], subject: "S", body: "B" });
  await saveTemplate(db, ana, { id: t.id, name: "A2", kind: "livre", channels: ["email"], subject: "S", body: "B2" });
  expect((await listTemplates(db))[0]).toMatchObject({ name: "A2", body: "B2" });
  await archiveTemplate(db, t.id);
  expect(await listTemplates(db)).toHaveLength(0);
  expect(await listTemplates(db, { includeArchived: true })).toHaveLength(1);
});

const META = JSON.stringify({
  data: [
    { name: "alerta_pauta", language: "pt_BR", status: "APPROVED", components: [{ type: "BODY", text: "Olá {{1}}, o projeto {{2}} está em pauta." }] },
    { name: "boas_vindas", language: "pt_BR", status: "PENDING", components: [{ type: "HEADER", text: "Oi" }, { type: "BODY", text: "Bem-vindo." }] },
    { name: "velho", language: "pt_BR", status: "REJECTED", components: [{ type: "BODY", text: "{{1}}" }] },
  ],
});

test("syncWhatsappTemplates sem variáveis de ambiente lança", async () => {
  await expect(syncWhatsappTemplates(db, fakeFetch([]))).rejects.toThrow("WhatsApp não configurado");
});

test("syncWhatsappTemplates grava status e parâmetros e mantém o mapeamento", async () => {
  process.env.WA_BUSINESS_ACCOUNT_ID = "123";
  process.env.WA_TOKEN = "tok";
  const f = fakeFetch([{ match: "/123/message_templates", body: META }]);
  await syncWhatsappTemplates(db, f);
  expect(f.calls[0].url).toContain("https://graph.facebook.com/v21.0/123/message_templates");
  expect((f.calls[0].init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  let list = await listTemplates(db);
  const a = list.find((t) => t.waName === "alerta_pauta")!;
  expect(a).toMatchObject({ kind: "whatsapp", waStatus: "aprovado", waLanguage: "pt_BR", waParams: ["", ""], body: "Olá {{1}}, o projeto {{2}} está em pauta." });
  expect(list.find((t) => t.waName === "boas_vindas")).toMatchObject({ waStatus: "em_analise", waParams: [] });
  expect(list.find((t) => t.waName === "velho")!.waStatus).toBe("recusado");

  await saveTemplate(db, ana, { id: a.id, name: a.name, kind: "whatsapp", channels: a.channels, body: a.body, waName: "alerta_pauta", waLanguage: "pt_BR", waStatus: "aprovado", waParams: ["empresa", "projeto"] });
  await syncWhatsappTemplates(db, fakeFetch([{ match: "message_templates", body: META }]));
  list = await listTemplates(db);
  expect(list.filter((t) => t.waName === "alerta_pauta")).toHaveLength(1);
  expect(list.find((t) => t.waName === "alerta_pauta")!.waParams).toEqual(["empresa", "projeto"]);
});

test("syncWhatsappTemplates propaga erro da API", async () => {
  process.env.WA_BUSINESS_ACCOUNT_ID = "123";
  process.env.WA_TOKEN = "tok";
  await expect(syncWhatsappTemplates(db, fakeFetch([{ match: "message_templates", status: 401, body: "{}" }]))).rejects.toThrow(/401/);
});

test("billContext monta apelido, situação, próxima pauta e parlamentares", async () => {
  process.env.WA_PUBLIC_NUMBER = "5551999990000";
  const [b] = await db
    .insert(bills)
    .values({ house: "camara", type: "PL", number: 1234, year: 2026, nickname: "Escala 6x1", statusText: "Aguardando parecer", cmsId: "ABC-1" })
    .returning();
  const now = new Date("2026-12-08T12:00:00Z");
  await db.insert(agendaItems).values([
    { house: "camara", billId: b.id, body: "CCJC", startsAt: new Date("2026-12-01T12:00:00Z"), source: "manual", sourceKey: "k1", signature: "s" },
    { house: "camara", billId: b.id, body: "CTRAB", startsAt: new Date("2026-12-10T15:00:00Z"), rapporteur: "Maria Souza", source: "manual", sourceKey: "k2", signature: "s" },
    { house: "camara", billId: b.id, body: "CCJC", startsAt: new Date("2026-12-20T15:00:00Z"), source: "manual", sourceKey: "k3", signature: "s" },
  ]);
  await db.insert(legislators).values([
    { house: "camara", officialId: "1", name: "Maria Souza", email: "maria@camara.leg.br" },
    { house: "camara", officialId: "2", name: "João Lima", email: "joao@camara.leg.br", committees: [{ acronym: "CTRAB", name: "Trabalho", role: "Titular" }] },
    { house: "camara", officialId: "4", name: "Inativo", email: "i@camara.leg.br", active: false, committees: [{ acronym: "CTRAB", name: "Trabalho", role: "Titular" }] },
    { house: "camara", officialId: "3", name: "Outro", email: "o@camara.leg.br", committees: [{ acronym: "CCJC", name: "CCJ", role: "Titular" }] },
  ]);
  const c = await billContext(db, b.id, now);
  expect(c.projeto).toBe("Escala 6x1");
  expect(c.numero).toBe("PL 1234/2026");
  expect(c.situacao).toBe("Aguardando parecer");
  expect(c.pauta_data).toBe("10/12/2026 às 12h00");
  expect(c.pauta_comissao).toBe("CTRAB");
  expect(c.link).toBe("https://representa.fecomercio-rs.org.br/projects/abc-1");
  expect(c.link_whatsapp).toBe("https://wa.me/5551999990000?text=Quero%20receber%20os%20alertas");
  expect(c.parlamentares!.split("\n").sort()).toEqual(["João Lima — joao@camara.leg.br", "Maria Souza — maria@camara.leg.br"]);
  expect(c.parlamentares).not.toContain("Inativo");
});

test("billContext sem pauta, sem cmsId e sem env", async () => {
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 5, year: 2026 }).returning();
  const c = await billContext(db, b.id);
  expect(c).toMatchObject({ pauta_data: "", pauta_comissao: "", parlamentares: "", link: "", link_whatsapp: "", projeto: "PL 5/2026" });
});

test("getTemplate com id malformado ou inexistente devolve null", async () => {
  expect(await getTemplate(db, "nao-e-uuid")).toBeNull();
  expect(await getTemplate(db, "00000000-0000-0000-0000-000000000000")).toBeNull();
  const t = await saveTemplate(db, ana, { name: "A", kind: "livre", channels: ["email"], body: "B" });
  expect((await getTemplate(db, t.id))!.name).toBe("A");
});

test("setWhatsappParams grava o mapeamento e recusa campo desconhecido, contagem errada e modelo livre", async () => {
  const wa = await saveTemplate(db, ana, { name: "alerta", kind: "whatsapp", channels: ["whatsapp"], body: "Olá {{1}}, {{2}}", waName: "alerta", waLanguage: "pt_BR", waStatus: "aprovado", waParams: ["", ""] });
  const livre = await saveTemplate(db, ana, { name: "L", kind: "livre", channels: ["email"], body: "B" });
  expect(await setWhatsappParams(db, wa.id, ["pessoa", ""])).toEqual({ ok: true });
  expect((await getTemplate(db, wa.id))!.waParams).toEqual(["pessoa", ""]);
  expect(await setWhatsappParams(db, wa.id, ["pessoa", "senha"])).toEqual({ ok: false, error: "Campo desconhecido." });
  expect((await setWhatsappParams(db, wa.id, ["pessoa"])).ok).toBe(false);
  expect((await setWhatsappParams(db, livre.id, [])).ok).toBe(false);
  expect((await setWhatsappParams(db, "nao-e-uuid", [])).ok).toBe(false);
  expect((await getTemplate(db, wa.id))!.waParams).toEqual(["pessoa", ""]);
});

test("previewContext sem projeto usa os valores de exemplo", async () => {
  const { ctx, billId } = await previewContext(db);
  expect(billId).toBeNull();
  expect(ctx.empresa).toBe("Empresa Exemplo Ltda");
  expect(ctx.pessoa).toBe("Maria");
  expect(ctx.projeto).toBeTruthy();
  expect(ctx.pauta_data).toBeTruthy();
});

test("previewContext prefere o projeto acompanhado com a próxima pauta e completa o que falta", async () => {
  const now = new Date("2026-12-08T12:00:00Z");
  await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2020, nickname: "Antigo" });
  await db.insert(bills).values({ house: "camara", type: "PL", number: 3, year: 2026, nickname: "Não acompanhado", tracked: false });
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 2, year: 2026, nickname: "Em pauta" }).returning();
  await db.insert(agendaItems).values({ house: "camara", billId: b.id, body: "CTRAB", startsAt: new Date("2026-12-10T15:00:00Z"), source: "manual", sourceKey: "k", signature: "s" });
  const { ctx, billId } = await previewContext(db, now);
  expect(billId).toBe(b.id);
  expect(ctx).toMatchObject({ projeto: "Em pauta", numero: "PL 2/2026", pauta_comissao: "CTRAB", empresa: "Empresa Exemplo Ltda" });
  // Sem cmsId o projeto não tem link: fica o de exemplo.
  expect(ctx.link).toMatch(/^https:/);
});

test("ensureDefaultTemplates: só com modelo do WhatsApp, cria os 3 livres; arquivados não voltam", async () => {
  await saveTemplate(db, ana, { name: "alerta_pauta", kind: "whatsapp", channels: ["whatsapp"], body: "Olá {{1}}", waName: "alerta_pauta", waLanguage: "pt_BR", waStatus: "aprovado" });
  await ensureDefaultTemplates(db, ana);
  const free = (await listTemplates(db)).filter((t) => t.kind === "livre");
  expect(free.map((t) => t.name).sort()).toEqual(["Fale com os deputados", "Projeto em pauta", "Receba os alertas no WhatsApp"]);

  for (const t of free) await archiveTemplate(db, t.id);
  await ensureDefaultTemplates(db, ana);
  expect((await listTemplates(db)).filter((t) => t.kind === "livre")).toEqual([]);
  expect(await listTemplates(db, { includeArchived: true })).toHaveLength(4);
});
