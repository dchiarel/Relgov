import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, billInterests, companies, companyTopics, consents, consentTexts, deliveries, dispatches, topics, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import {
  CONSENT_TEXT_VERSION,
  addPerson,
  companiesCsv,
  confirmCompany,
  currentConsent,
  ensureConsentText,
  getCompany,
  listCompanies,
  listCompanyCities,
  listTopics,
  markCompanyUnsubscribed,
  mobilizationSummary,
  reviewCompany,
  setConsent,
  unsubscribe,
  upsertCompany,
} from "@/lib/data/mobilization/companies";

let db: Db;
let ana: User;
beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
});

// CNPJs válidos (dígitos verificadores corretos).
const CNPJS = ["11222333000181", "11444777000161", "45997418000153", "33000167000101", "60701190000104"];
const NOW = new Date("2026-12-08T12:00:00Z");

async function company(i = 0, o: Partial<Parameters<typeof upsertCompany>[1]> = {}) {
  return upsertCompany(db, { cnpj: CNPJS[i], legalName: `Empresa ${i} Ltda`, origin: "representa", ...o });
}
const statusOf = async (id: string) => (await db.select().from(companies).where(eq(companies.id, id)))[0].status;

test("upsert do mesmo CNPJ (com ou sem pontuação) devolve created:false e não rebaixa confirmado", async () => {
  const a = await company(0);
  expect(a.created).toBe(true);
  await confirmCompany(db, a.id, { phone: "5551999990001" }, NOW);
  const b = await upsertCompany(db, { cnpj: "11.222.333/0001-81", legalName: "Nome Novo", city: "Porto Alegre", origin: "manual" });
  expect(b).toEqual({ id: a.id, created: false });
  const [row] = await db.select().from(companies).where(eq(companies.id, a.id));
  expect(row.status).toBe("confirmado");
  expect(row.legalName).toBe("Nome Novo");
  expect(row.city).toBe("Porto Alegre");
  expect(row.origin).toBe("representa");
});

test("upsert recusa CNPJ inválido", async () => {
  await expect(upsertCompany(db, { cnpj: "11222333000182", legalName: "X", origin: "manual" })).rejects.toThrow(/CNPJ/);
});

test("não rebaixa descadastrado no upsert", async () => {
  const a = await company(0);
  await markCompanyUnsubscribed(db, a.id, ana);
  await upsertCompany(db, { cnpj: CNPJS[0], legalName: "Outra", origin: "representa" });
  expect(await statusOf(a.id)).toBe("descadastrado");
});

test("o texto de consentimento é gravado uma vez", async () => {
  await ensureConsentText(db);
  await ensureConsentText(db);
  const rows = await db.select().from(consentTexts);
  expect(rows).toHaveLength(1);
  expect(rows[0].version).toBe(CONSENT_TEXT_VERSION);
  expect(rows[0].body).toMatch(/WhatsApp/);
  expect(rows[0].body).toMatch(/SAIR/);
});

test("addPerson reaproveita a pessoa da mesma empresa com mesmo e-mail ou telefone", async () => {
  const { id } = await company(0);
  const p1 = await addPerson(db, id, { name: "Maria", email: "Maria@Empresa.com", origin: "representa" });
  const p2 = await addPerson(db, id, { name: "Maria Silva", role: "Diretora", email: "maria@empresa.com", origin: "whatsapp" });
  expect(p2).toBe(p1);
  const p3 = await addPerson(db, id, { name: "Maria S.", phone: "(51) 99999-0001", origin: "whatsapp" });
  expect(p3).not.toBe(p1);
  const p4 = await addPerson(db, id, { name: "Maria Silva", phone: "+55 51 99999-0001", origin: "whatsapp" });
  expect(p4).toBe(p3);
  const other = await company(1);
  const p5 = await addPerson(db, other.id, { name: "Maria", phone: "51999990001", origin: "whatsapp" });
  expect(p5).not.toBe(p3);
  const detail = await getCompany(db, id);
  expect(detail!.people.find((p) => p.id === p1)).toMatchObject({ name: "Maria Silva", role: "Diretora" });
});

test("consentimento: concede, revoga, o mais recente vale e há 2 linhas", async () => {
  const { id } = await company(0);
  const p = await addPerson(db, id, { name: "Ana", phone: "51999990001", origin: "whatsapp" });
  expect(await currentConsent(db, p, "whatsapp")).toBe(false);
  await setConsent(db, p, "whatsapp", true, "robo");
  expect(await currentConsent(db, p, "whatsapp")).toBe(true);
  await setConsent(db, p, "whatsapp", false, "manual");
  expect(await currentConsent(db, p, "whatsapp")).toBe(false);
  expect(await db.select().from(consents).where(eq(consents.personId, p))).toHaveLength(2);
  const [first] = await db.select().from(consents).where(eq(consents.personId, p));
  expect(first.textVersion).toBe(CONSENT_TEXT_VERSION);
});

test("4 empresas confirmadas pelo mesmo telefone viram em_conferencia; 3 seguem confirmadas", async () => {
  const ids: string[] = [];
  for (let i = 0; i < 4; i++) {
    const { id } = await company(i);
    await addPerson(db, id, { name: `P${i}`, phone: "51999990001", origin: "whatsapp" });
    ids.push(id);
  }
  for (let i = 0; i < 3; i++) await confirmCompany(db, ids[i], { phone: "5551999990001" }, NOW);
  for (const id of ids.slice(0, 3)) expect(await statusOf(id)).toBe("confirmado");
  await confirmCompany(db, ids[3], { phone: "5551999990001" }, NOW);
  for (const id of ids) expect(await statusOf(id)).toBe("em_conferencia");
});

test("a regra de conferência vale também para o mesmo e-mail (sem diferenciar maiúsculas)", async () => {
  const ids: string[] = [];
  for (let i = 0; i < 4; i++) {
    const { id } = await company(i);
    await addPerson(db, id, { name: `P${i}`, email: i % 2 ? "CONTATO@x.com" : "contato@x.com", origin: "whatsapp" });
    ids.push(id);
  }
  for (const id of ids) await confirmCompany(db, id, { email: "contato@x.com" }, NOW);
  for (const id of ids) expect(await statusOf(id)).toBe("em_conferencia");
});

test("confirmCompany confirma empresa descadastrada que voltou por conta própria", async () => {
  const { id } = await company(0);
  await markCompanyUnsubscribed(db, id, ana);
  await confirmCompany(db, id, { phone: "5551999990001" }, NOW);
  const [row] = await db.select().from(companies).where(eq(companies.id, id));
  expect(row.status).toBe("confirmado");
  expect(row.confirmedAt).toEqual(NOW);
});

const toReview = (id: string) => db.update(companies).set({ status: "em_conferencia" }).where(eq(companies.id, id));

test("reviewCompany aprova ou descadastra uma empresa em conferência", async () => {
  const a = await company(0);
  await toReview(a.id);
  expect(await reviewCompany(db, a.id, "aprovar", ana)).toBe(true);
  expect(await statusOf(a.id)).toBe("confirmado");
  const b = await company(1);
  await toReview(b.id);
  expect(await reviewCompany(db, b.id, "descadastrar", ana)).toBe(true);
  expect(await statusOf(b.id)).toBe("descadastrado");
});

test("reviewCompany só vale em conferência: Aprovar atrasado não reconfirma empresa descadastrada", async () => {
  const a = await company(0);
  await toReview(a.id);
  await markCompanyUnsubscribed(db, a.id, ana);
  expect(await reviewCompany(db, a.id, "aprovar", ana)).toBe(false);
  expect(await statusOf(a.id)).toBe("descadastrado");
  const b = await company(1);
  await confirmCompany(db, b.id, {}, NOW);
  expect(await reviewCompany(db, b.id, "descadastrar", ana)).toBe(false);
  expect(await statusOf(b.id)).toBe("confirmado");
  const c = await company(2);
  expect(await reviewCompany(db, c.id, "aprovar", ana)).toBe(false);
  expect(await statusOf(c.id)).toBe("nao_confirmado");
});

test("unsubscribe: única pessoa em todos os canais descadastra a empresa; com outra consentindo, segue", async () => {
  const solo = await company(0);
  const p = await addPerson(db, solo.id, { name: "Solo", phone: "51999990001", email: "s@x.com", origin: "whatsapp" });
  await setConsent(db, p, "whatsapp", true, "robo");
  await setConsent(db, p, "email", true, "robo");
  await confirmCompany(db, solo.id, {}, NOW);
  await unsubscribe(db, p, "whatsapp");
  expect(await statusOf(solo.id)).toBe("confirmado");
  await unsubscribe(db, p, "todos");
  expect(await currentConsent(db, p, "email")).toBe(false);
  expect(await statusOf(solo.id)).toBe("descadastrado");
  const [last] = (await db.select().from(consents).where(eq(consents.personId, p))).slice(-1);
  expect(last.source).toBe("descadastro");

  const duo = await company(1);
  const a = await addPerson(db, duo.id, { name: "A", phone: "51999990002", origin: "whatsapp" });
  const b = await addPerson(db, duo.id, { name: "B", phone: "51999990003", origin: "whatsapp" });
  await setConsent(db, a, "whatsapp", true, "robo");
  await setConsent(db, b, "whatsapp", true, "robo");
  await confirmCompany(db, duo.id, {}, NOW);
  await unsubscribe(db, a, "todos");
  expect(await statusOf(duo.id)).toBe("confirmado");
  await unsubscribe(db, b, "todos");
  expect(await statusOf(duo.id)).toBe("descadastrado");
});

test("listCompanies busca por nome sem acento e por CNPJ com ou sem pontuação, e filtra", async () => {
  await company(0, { legalName: "Açougue São João Ltda", city: "Canoas" });
  await company(1, { legalName: "Padaria Central", city: "Porto Alegre", origin: "manual" });
  expect((await listCompanies(db, { q: "11.222.333" })).rows.map((r) => r.cnpj)).toEqual([CNPJS[0]]);
  expect((await listCompanies(db, { q: "11222333000181" })).total).toBe(1);
  expect((await listCompanies(db, { q: "acougue sao joao" })).total).toBe(1);
  expect((await listCompanies(db, { q: "AÇOUGUE" })).total).toBe(1);
  expect((await listCompanies(db, { origin: "manual" })).rows.map((r) => r.legalName)).toEqual(["Padaria Central"]);
  expect((await listCompanies(db, { city: "canoas" })).total).toBe(1);
  expect((await listCompanies(db, { status: "confirmado" })).total).toBe(0);
  expect((await listCompanies(db, {})).total).toBe(2);
});

test("listCompanies pagina de 50 em 50", async () => {
  for (let i = 0; i < 52; i++) {
    await db.insert(companies).values({ cnpj: String(10000000000000 + i), legalName: `E${String(i).padStart(2, "0")}`, origin: "demonstracao" });
  }
  const p1 = await listCompanies(db, { page: 1 });
  const p2 = await listCompanies(db, { page: 2 });
  expect(p1.total).toBe(52);
  expect(p1.rows).toHaveLength(50);
  expect(p2.rows).toHaveLength(2);
});

test("getCompany traz pessoas com consentimento vigente, interesses com apelido e entregas", async () => {
  const { id } = await company(0);
  const p = await addPerson(db, id, { name: "Ana", phone: "51999990001", origin: "whatsapp" });
  await setConsent(db, p, "whatsapp", true, "robo");
  await setConsent(db, p, "email", true, "robo");
  await setConsent(db, p, "email", false, "descadastro");
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 7, year: 2025, nickname: "Reforma X", summary: "s", history: [] }).returning();
  await db.insert(billInterests).values({ companyId: id, billId: b.id, following: true, stance: "apoia", source: "robo" });
  const d = await getCompany(db, id);
  expect(d!.company.legalName).toBe("Empresa 0 Ltda");
  expect(d!.people[0].consents).toEqual({ whatsapp: true, email: false, push: false });
  expect(d!.interests[0]).toMatchObject({ billId: b.id, nickname: "Reforma X", following: true, stance: "apoia" });
  expect(d!.deliveries).toEqual([]);
  expect(await getCompany(db, "00000000-0000-0000-0000-000000000000")).toBeNull();
});

test("companiesCsv tem o cabeçalho exato e a linha", async () => {
  const { id } = await company(0, { legalName: "Açougue; Ltda", city: "Canoas", uf: "RS" });
  await confirmCompany(db, id, { phone: "5551999990001" }, NOW);
  const csv = await companiesCsv(db, {});
  const lines = csv.replace("\uFEFF", "").trimEnd().split("\r\n");
  expect(lines[0]).toBe("CNPJ;Razão social;Município;UF;Situação;Origem;Confirmada em");
  expect(lines[1]).toBe('11.222.333/0001-81;"Açougue; Ltda";Canoas;RS;Confirmada;Representa+;2026-12-08');
});

test("mobilizationSummary conta por situação, origem e mês de confirmação", async () => {
  const a = await company(0);
  const b = await company(1, { origin: "whatsapp" });
  await company(2);
  await confirmCompany(db, a.id, { phone: "5551999990001" }, NOW);
  await confirmCompany(db, b.id, { phone: "5551999990002" }, new Date("2026-11-20T12:00:00Z"));
  const s = await mobilizationSummary(db);
  expect(s.byStatus).toEqual({ nao_confirmado: 1, em_conferencia: 0, confirmado: 2, descadastrado: 0 });
  expect(s.byOrigin).toEqual({ representa: 2, whatsapp: 1, manual: 0, demonstracao: 0 });
  expect(s.confirmedByMonth).toEqual([{ month: "2026-11", n: 1 }, { month: "2026-12", n: 1 }]);
});

test("listCompanies filtra por tema", async () => {
  const a = await company(0);
  await company(1);
  const [t] = await db.insert(topics).values({ name: "Tributação" }).returning();
  await db.insert(companyTopics).values({ companyId: a.id, topicId: t.id });
  expect((await listCompanies(db, { topicId: t.id })).rows.map((r) => r.id)).toEqual([a.id]);
});

test("addPerson com matchBy phone: só o telefone identifica; e-mail de outra pessoa não é gravado nem mexe nela", async () => {
  const c = await company(0);
  const outra = await addPerson(db, c.id, { name: "Outra", email: "x@loja.com", phone: "51999990001", origin: "representa" });
  const nova = await addPerson(db, c.id, { name: "Nova", email: "X@loja.com", phone: "51999990002", origin: "whatsapp" }, { matchBy: "phone" });
  expect(nova).not.toBe(outra);
  const { people } = (await getCompany(db, c.id))!;
  expect(people.find((p) => p.id === outra)).toMatchObject({ name: "Outra", email: "x@loja.com", phone: "5551999990001" });
  expect(people.find((p) => p.id === nova)).toMatchObject({ name: "Nova", email: null, phone: "5551999990002" });
  // Mesmo telefone: atualiza a mesma pessoa.
  expect(await addPerson(db, c.id, { name: "Nova Silva", email: "nova@loja.com", phone: "5551999990002", origin: "whatsapp" }, { matchBy: "phone" })).toBe(nova);
});

test("confirmCompany com review: fica em conferência e sem data de confirmação", async () => {
  const { id } = await company(0);
  await confirmCompany(db, id, { phone: "5551999990001" }, NOW, { review: true });
  const [row] = await db.select().from(companies).where(eq(companies.id, id));
  expect(row.status).toBe("em_conferencia");
  expect(row.confirmedAt).toBeNull();
});

test("reviewCompany aprovar marca pendingRepresentaSync só para origem whatsapp", async () => {
  const wa = await company(0, { origin: "whatsapp" });
  const rp = await company(1);
  await toReview(wa.id);
  await toReview(rp.id);
  await reviewCompany(db, wa.id, "aprovar", ana);
  await reviewCompany(db, rp.id, "aprovar", ana);
  const flag = async (id: string) => (await db.select().from(companies).where(eq(companies.id, id)))[0].pendingRepresentaSync;
  expect(await flag(wa.id)).toBe(true);
  expect(await flag(rp.id)).toBe(false);
});

test("getCompany traz o consentimento vigente com data e origem, e as entregas com o projeto do disparo", async () => {
  const { id } = await company(0);
  const p = await addPerson(db, id, { name: "Ana", phone: "51999990001", origin: "whatsapp" });
  await setConsent(db, p, "whatsapp", true, "robo");
  await setConsent(db, p, "email", true, "representa");
  await setConsent(db, p, "email", false, "descadastro");
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 7, year: 2025, nickname: "Reforma X" }).returning();
  const [d] = await db.insert(dispatches).values({ billId: b.id, channels: ["email"], audience: {}, subject: "Assunto", body: "B", createdBy: ana.id }).returning();
  await db.insert(deliveries).values({ dispatchId: d.id, personId: p, companyId: id, channel: "email", token: "t1", status: "enviado", sentAt: NOW });
  const c = (await getCompany(db, id))!;
  const info = c.people[0].consentInfo;
  expect(info.whatsapp).toMatchObject({ granted: true, source: "robo" });
  expect(info.whatsapp!.at).toBeInstanceOf(Date);
  expect(info.email).toMatchObject({ granted: false, source: "descadastro" });
  expect(info.push).toBeNull();
  expect(c.deliveries[0]).toMatchObject({ channel: "email", status: "enviado", personName: "Ana", subject: "Assunto", billNickname: "Reforma X", billNumber: 7 });
  expect(await getCompany(db, "nao-e-uuid")).toBeNull();
});

test("listTopics e listCompanyCities em ordem alfabética, sem repetir município", async () => {
  await db.insert(topics).values([{ name: "Varejo" }, { name: "Saúde", active: false }, { name: "Turismo" }]);
  expect((await listTopics(db)).map((t) => t.name)).toEqual(["Saúde", "Turismo", "Varejo"]);
  await company(0, { city: "Porto Alegre" });
  await company(1, { city: "Canoas" });
  await company(2, { city: "porto alegre" });
  await company(3);
  const cities = await listCompanyCities(db);
  expect(cities).toHaveLength(2);
  expect(cities[0]).toBe("Canoas");
  expect(cities[1].toLowerCase()).toBe("porto alegre");
});

test("descadastro pela equipe (página da empresa ou conferência) revoga todos os canais de todas as pessoas, com origem manual", async () => {
  for (const [i, act] of [
    [0, (id: string) => markCompanyUnsubscribed(db, id, ana)],
    [1, async (id: string) => {
      await toReview(id);
      expect(await reviewCompany(db, id, "descadastrar", ana)).toBe(true);
    }],
  ] as const) {
    const c = await company(i);
    const a = await addPerson(db, c.id, { name: "A", phone: `5551999990${i}01`, email: `a${i}@x.com`, origin: "representa" });
    const b = await addPerson(db, c.id, { name: "B", phone: `5551999990${i}02`, origin: "representa" });
    for (const ch of ["whatsapp", "email", "push"] as const) await setConsent(db, a, ch, true, "representa");
    await setConsent(db, b, "whatsapp", true, "robo");
    await act(c.id);
    expect(await statusOf(c.id)).toBe("descadastrado");
    for (const p of [a, b]) for (const ch of ["whatsapp", "email", "push"] as const) expect(await currentConsent(db, p, ch)).toBe(false);
    const revoked = (await db.select().from(consents).where(eq(consents.personId, a))).filter((r) => !r.granted);
    expect(revoked.map((r) => r.source)).toEqual(["manual", "manual", "manual"]);
    // Acrescenta, nunca apaga.
    expect(await db.select().from(consents).where(eq(consents.personId, a))).toHaveLength(6);
  }
});

test("unsubscribe de e-mail pela equipe vale para o mesmo endereço em outra empresa, com a mesma origem e versão", async () => {
  const a = await company(0);
  const b = await company(1);
  const pa = await addPerson(db, a.id, { name: "A", email: "dono@x.com", origin: "representa" });
  const pb = await addPerson(db, b.id, { name: "B", email: "Dono@X.com", origin: "representa" });
  const pc = await addPerson(db, b.id, { name: "C", phone: "5551999990003", origin: "representa" });
  for (const p of [pa, pb]) await setConsent(db, p, "email", true, "representa");
  await setConsent(db, pc, "whatsapp", true, "robo");
  await unsubscribe(db, pa, "email", "manual");
  expect(await currentConsent(db, pb, "email")).toBe(false);
  const [rec] = (await db.select().from(consents).where(eq(consents.personId, pb))).filter((r) => !r.granted);
  expect(rec).toMatchObject({ source: "manual", textVersion: CONSENT_TEXT_VERSION });
  // A outra empresa ainda tem quem receba: segue como está.
  expect(await statusOf(b.id)).not.toBe("descadastrado");
});

test("mobilizationSummary agrupa a confirmação pelo mês de Porto Alegre", async () => {
  const a = await company(0);
  // 30/11/2026 23:30 em America/Sao_Paulo (já é 1º/12 em UTC).
  await confirmCompany(db, a.id, {}, new Date("2026-12-01T02:30:00Z"));
  expect((await mobilizationSummary(db)).confirmedByMonth).toEqual([{ month: "2026-11", n: 1 }]);
});
