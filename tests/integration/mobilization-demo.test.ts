import { beforeEach, expect, test } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import {
  billInterests,
  bills,
  companies,
  companyPeople,
  companyTopics,
  consents,
  deliveries,
  dispatches,
  messageTemplates,
  topics,
  users,
  waConversations,
  waMessages,
} from "@/db/schema";
import { upsertCompany } from "@/lib/data/mobilization/companies";
import { listWaitingConversations } from "@/lib/data/mobilization/bot";
import { getDispatchReport } from "@/lib/data/mobilization/dispatches";
import { demoRefusal, seedMobilizationDemo } from "@/lib/data/mobilization/demo";
import { normalizeCnpj } from "@/lib/mobilization/ids";

let db: Db;
const NOW = new Date("2026-12-09T15:00:00Z");
beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values({ email: "demo@relgov.demo", name: "Usuário Demonstração", role: "admin" });
  await db.insert(bills).values([
    { house: "camara", type: "PL", number: 9, year: 2020, tracked: false },
    { house: "camara", type: "PEC", number: 8, year: 2025, cmsId: "PEC00082025" },
    { house: "camara", type: "PL", number: 1087, year: 2025 },
    { house: "senado", type: "PLP", number: 68, year: 2024 },
    { house: "alrs", type: "PL", number: 150, year: 2023 },
  ]);
});

const TABLES = { companies, companyPeople, consents, topics, companyTopics, billInterests, dispatches, deliveries, messageTemplates, waConversations, waMessages };
async function counts() {
  const out: Record<string, number> = {};
  for (const [k, t] of Object.entries(TABLES)) out[k] = await db.$count(t);
  return out;
}

test("monta a demonstração com todas as situações, só com dados fictícios", async () => {
  const r = await seedMobilizationDemo(db, NOW);
  const all = await db.select().from(companies);
  expect(all.length).toBeGreaterThanOrEqual(38);
  expect(all.length).toBeLessThanOrEqual(42);
  expect(r.companies).toBe(all.length);
  expect(all.every((c) => c.origin === "demonstracao" && c.legalName.startsWith("[DEMO]") && normalizeCnpj(c.cnpj) === c.cnpj)).toBe(true);
  const by = (s: string) => all.filter((c) => c.status === s);
  expect(by("confirmado").length).toBeGreaterThan(10);
  expect(by("nao_confirmado").length).toBeGreaterThan(5);
  expect(by("descadastrado")).toHaveLength(1);
  const held = by("em_conferencia");
  expect(held.length).toBeGreaterThanOrEqual(3);
  expect(held.filter((c) => c.pendingRepresentaSync)).toHaveLength(1);

  // Um mesmo telefone em 4 CNPJs, todos em conferência.
  const phones = await db.select({ phone: companyPeople.phone, companyId: companyPeople.companyId }).from(companyPeople);
  const perPhone = new Map<string, Set<string>>();
  for (const p of phones) if (p.phone) perPhone.set(p.phone, (perPhone.get(p.phone) ?? new Set()).add(p.companyId));
  const big = [...perPhone.entries()].find(([, s]) => s.size === 4);
  expect(big).toBeDefined();
  expect([...big![1]].every((id) => held.some((h) => h.id === id))).toBe(true);

  const people = await db.select().from(companyPeople);
  // Domínio reservado (.invalid): um envio por engano nunca chega a ninguém.
  expect(people.every((p) => !p.email || p.email.endsWith("@exemplo.invalid"))).toBe(true);
  expect(people.every((p) => !p.phone || p.phone.startsWith("55519000"))).toBe(true);
  const channels = new Set((await db.select({ ch: consents.channel }).from(consents)).map((c) => c.ch));
  expect([...channels].sort()).toEqual(["email", "push", "whatsapp"]);

  // Interesses nos 3 projetos acompanhados (os mais antigos acompanhados, sempre os mesmos).
  const interestBills = await db.selectDistinct({ id: billInterests.billId }).from(billInterests);
  expect(interestBills).toHaveLength(3);
  const tracked = await db.select({ id: bills.id }).from(bills).where(eq(bills.tracked, true));
  expect(interestBills.every((b) => tracked.some((t) => t.id === b.id))).toBe(true);
  expect(await db.$count(companyTopics)).toBeGreaterThan(0);

  // Dois disparos concluídos com resultados variados.
  const ds = await db.select().from(dispatches);
  expect(ds).toHaveLength(2);
  expect(ds.every((d) => d.status === "concluido" && d.sentAt && d.sentAt < NOW)).toBe(true);
  const dl = await db.select().from(deliveries);
  const statuses = new Set(dl.map((d) => d.status));
  for (const s of ["entregue", "lido", "falhou"]) expect(statuses.has(s)).toBe(true);
  expect(dl.some((d) => d.clickedAt)).toBe(true);
  expect(dl.some((d) => d.unsubscribedAt)).toBe(true);
  expect(dl.filter((d) => d.status === "falhou").every((d) => d.error && /[a-zà-ú]/.test(d.error))).toBe(true);
  const report = await getDispatchReport(db, ds[0].id);
  expect(report.dispatch.counts).toMatchObject({ total: expect.any(Number) });

  // Os 3 modelos livres padrão, para o "Modelo" do Novo disparo.
  const free = await db.select({ name: messageTemplates.name }).from(messageTemplates).where(eq(messageTemplates.kind, "livre"));
  expect(free.map((t) => t.name).sort()).toEqual(["Fale com os deputados", "Projeto em pauta", "Receba os alertas no WhatsApp"]);

  // Uma conversa à espera da equipe, dentro da janela de 24 h.
  const waiting = await listWaitingConversations(db);
  expect(waiting).toHaveLength(1);
  expect(waiting[0].windowUntil > NOW).toBe(true);
  expect(new Set(waiting[0].messages.map((m) => m.direction))).toEqual(new Set(["in", "out"]));
});

test("rodar duas vezes não duplica nada", async () => {
  await seedMobilizationDemo(db, NOW);
  const first = await counts();
  await seedMobilizationDemo(db, new Date(NOW.getTime() + 3600_000));
  expect(await counts()).toEqual(first);
});

test("sem projeto acompanhado, usa os primeiros projetos; sem projeto algum, não quebra", async () => {
  await db.update(bills).set({ tracked: false });
  await seedMobilizationDemo(db, NOW);
  expect(await db.selectDistinct({ id: billInterests.billId }).from(billInterests)).toHaveLength(3);

  const empty = await createTestDb();
  await empty.insert(users).values({ email: "x@x.org", name: "X", role: "admin" });
  const r = await seedMobilizationDemo(empty, NOW);
  expect(r.companies).toBeGreaterThan(30);
  expect(await empty.$count(billInterests)).toBe(0);
});

test("recusa fora da demonstração quando a base tem empresas de verdade ou não é a base de demonstração", async () => {
  const demoUrl = "pglite:./.data/demo";
  expect(await demoRefusal(db, { DEMO_MODE: "1", DATABASE_URL: "pglite:./.data/dev" })).toBeNull();
  expect(await demoRefusal(db, { DATABASE_URL: demoUrl })).toBeNull();
  expect(await demoRefusal(db, { DATABASE_URL: "pglite:./.data/dev" })).toMatch(/DEMO_MODE/);
  expect(await demoRefusal(db, { DATABASE_URL: "postgres://x/relgov" })).toMatch(/DEMO_MODE/);
  await upsertCompany(db, { cnpj: "11222333000181", legalName: "Real", origin: "representa" });
  expect(await demoRefusal(db, { DATABASE_URL: demoUrl })).toMatch(/outra origem/);
  expect(await demoRefusal(db, { DEMO_MODE: "1", DATABASE_URL: demoUrl })).toBeNull();
});

test("base montada com os e-mails antigos (@exemplo.com.br): rodar de novo troca os endereços sem duplicar pessoas", async () => {
  await seedMobilizationDemo(db, NOW);
  const before = await counts();
  // Simula a base de antes da troca do domínio.
  await db.update(companyPeople).set({ email: sql`replace(${companyPeople.email}, '@exemplo.invalid', '@exemplo.com.br')` });
  await seedMobilizationDemo(db, NOW);
  expect(await counts()).toEqual(before);
  const people = await db.select().from(companyPeople);
  expect(people.every((p) => !p.email || p.email.endsWith("@exemplo.invalid"))).toBe(true);
});
