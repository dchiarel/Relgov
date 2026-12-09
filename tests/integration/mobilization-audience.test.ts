import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { billInterests, bills, companies, companyPeople, companyTopics, pushSubscriptions, topics } from "@/db/schema";
import { addPerson, setConsent, upsertCompany } from "@/lib/data/mobilization/companies";
import { countAudience, resolveAudience, type AudienceFilter, type Channel } from "@/lib/data/mobilization/audience";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

const CNPJS = ["11222333000181", "11444777000161", "45997418000153", "33000167000101", "60701190000104"];
type Status = "nao_confirmado" | "em_conferencia" | "confirmado" | "descadastrado";

async function mk(i: number, status: Status, o: { email?: string; phone?: string; consent?: Channel[]; city?: string } = {}) {
  const { id } = await upsertCompany(db, { cnpj: CNPJS[i], legalName: `Empresa ${i}`, origin: "representa", city: o.city });
  await db.update(companies).set({ status }).where(eq(companies.id, id));
  const person = await addPerson(db, id, { name: `P${i}`, email: o.email ?? `p${i}@x.org`, phone: o.phone ?? `5199999000${i}`, origin: "representa" });
  for (const ch of o.consent ?? []) await setConsent(db, person, ch, true, "representa");
  return { id, person };
}

async function base() {
  const c0 = await mk(0, "confirmado", { consent: ["email", "whatsapp"], city: "Porto Alegre" });
  const c1 = await mk(1, "descadastrado", { consent: ["email", "whatsapp"] });
  const c2 = await mk(2, "confirmado", { consent: ["whatsapp"], city: "Canoas" });
  const c3 = await mk(3, "nao_confirmado", { consent: ["email"] });
  const c4 = await mk(4, "nao_confirmado", { consent: ["email"] });
  return { c0, c1, c2, c3, c4 };
}
const F = (o: Partial<AudienceFilter> = {}): AudienceFilter => ({ onlyConfirmed: false, ...o });
const keys = (r: { personId: string; channel: string }[]) => r.map((x) => `${x.personId}:${x.channel}`).sort();

test("e-mail: respeita descadastro, consentimento e situação", async () => {
  const c = await base();
  const r = await resolveAudience(db, F(), ["email"]);
  expect(keys(r)).toEqual(keys([c.c0, c.c3, c.c4].map((x) => ({ personId: x.person, channel: "email" }))));
});

test("onlyConfirmed deixa só confirmadas", async () => {
  const c = await base();
  const r = await resolveAudience(db, F({ onlyConfirmed: true }), ["email"]);
  expect(keys(r)).toEqual(keys([{ personId: c.c0.person, channel: "email" }]));
});

test("WhatsApp exige consentimento de whatsapp, não de e-mail", async () => {
  const c = await base();
  const r = await resolveAudience(db, F(), ["whatsapp"]);
  expect(keys(r)).toEqual(keys([c.c0, c.c2].map((x) => ({ personId: x.person, channel: "whatsapp" }))));
});

test("consentimento revogado depois tira do público", async () => {
  const c = await base();
  await setConsent(db, c.c0.person, "email", false, "descadastro");
  const r = await resolveAudience(db, F(), ["email"]);
  expect(r.map((x) => x.companyId)).not.toContain(c.c0.id);
});

test("e-mail ou telefone inválido fica fora", async () => {
  const c = await base();
  await db.update(companyPeople).set({ invalidEmail: true }).where(eq(companyPeople.id, c.c0.person));
  await db.update(companyPeople).set({ invalidPhone: true }).where(eq(companyPeople.id, c.c2.person));
  expect((await resolveAudience(db, F(), ["email"])).map((x) => x.companyId)).not.toContain(c.c0.id);
  expect((await resolveAudience(db, F(), ["whatsapp"])).map((x) => x.companyId)).not.toContain(c.c2.id);
});

test("push: assinatura ativa e consentimento de push da pessoa principal", async () => {
  const c = await base();
  await setConsent(db, c.c0.person, "push", true, "representa");
  expect(await resolveAudience(db, F(), ["push"])).toEqual([]);
  await db.insert(pushSubscriptions).values({ companyId: c.c0.id, endpoint: "e1", p256dh: "k", auth: "a", active: false });
  expect(await resolveAudience(db, F(), ["push"])).toEqual([]);
  await db.insert(pushSubscriptions).values({ companyId: c.c0.id, endpoint: "e2", p256dh: "k", auth: "a", active: true });
  expect(await resolveAudience(db, F(), ["push"])).toEqual([{ personId: c.c0.person, companyId: c.c0.id, channel: "push" }]);
  // segunda pessoa não vira destinatária de push
  const second = await addPerson(db, c.c0.id, { name: "Outra", email: "o@x.org", origin: "manual" });
  await setConsent(db, second, "push", true, "manual");
  expect((await resolveAudience(db, F(), ["push"])).map((x) => x.personId)).toEqual([c.c0.person]);
});

test("filtros de interesse no projeto: apoia, relevância, seguindo; pessoa não repete", async () => {
  const c = await base();
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2025, summary: "s", history: [] }).returning();
  const [b2] = await db.insert(bills).values({ house: "camara", type: "PL", number: 2, year: 2025, summary: "s", history: [] }).returning();
  await db.insert(billInterests).values([
    { companyId: c.c0.id, billId: b.id, following: true, stance: "apoia", relevance: 5, source: "robo" },
    { companyId: c.c0.id, billId: b2.id, following: true, stance: "apoia", relevance: 5, source: "robo" },
    { companyId: c.c3.id, billId: b.id, following: true, stance: "nao_apoia", relevance: 2, source: "robo" },
    { companyId: c.c4.id, billId: b.id, following: false, stance: "apoia", relevance: 4, source: "robo" },
  ]);
  const all = await resolveAudience(db, F(), ["email"]);
  expect(all.filter((x) => x.personId === c.c0.person)).toHaveLength(1);
  const bill = (o: Partial<AudienceFilter>) => resolveAudience(db, F({ billId: b.id, ...o }), ["email"]).then((r) => r.map((x) => x.companyId).sort());
  expect(await bill({})).toEqual([c.c0.id, c.c3.id, c.c4.id].sort());
  expect(await bill({ stance: "apoia" })).toEqual([c.c0.id, c.c4.id].sort());
  expect(await bill({ minRelevance: 4 })).toEqual([c.c0.id, c.c4.id].sort());
  expect(await bill({ stance: "apoia", minRelevance: 5 })).toEqual([c.c0.id]);
  expect(await bill({ following: true })).toEqual([c.c0.id, c.c3.id].sort());
});

test("filtros de tema e município", async () => {
  const c = await base();
  const [t] = await db.insert(topics).values({ name: "Tributos" }).returning();
  await db.insert(companyTopics).values({ companyId: c.c3.id, topicId: t.id });
  expect((await resolveAudience(db, F({ topicIds: [t.id] }), ["email"])).map((x) => x.companyId)).toEqual([c.c3.id]);
  expect((await resolveAudience(db, F({ cities: ["porto alegre"] }), ["email"])).map((x) => x.companyId)).toEqual([c.c0.id]);
  expect((await resolveAudience(db, F({ topicIds: [] , cities: [] }), ["email"]))).toHaveLength(3);
});

test("countAudience: empresas distintas e total por canal", async () => {
  await base();
  const n = await countAudience(db, F(), ["email", "whatsapp"]);
  expect(n.byChannel).toEqual({ email: 3, whatsapp: 2, push: 0 });
  expect(n.companies).toBe(4);
});

test("empresa em conferência nunca entra no público, nem com onlyConfirmed desligado", async () => {
  const c = await base();
  await db.update(companies).set({ status: "em_conferencia" }).where(eq(companies.id, c.c3.id));
  for (const onlyConfirmed of [false, true]) {
    const r = await resolveAudience(db, F({ onlyConfirmed }), ["email", "whatsapp", "push"]);
    expect(r.map((x) => x.companyId)).not.toContain(c.c3.id);
  }
  expect((await countAudience(db, F(), ["email"])).byChannel.email).toBe(2);
});

test("mesmo e-mail (sem diferenciar maiúsculas) ou telefone em duas empresas: uma entrega só, da pessoa mais antiga", async () => {
  const a = await mk(0, "confirmado", { email: "dono@x.org", phone: "5551999990001", consent: ["email", "whatsapp"] });
  const b = await mk(1, "confirmado", { email: "dono@x.org", phone: "5551999990001", consent: ["email", "whatsapp"] });
  // Registro antigo gravado com maiúsculas continua sendo o mesmo endereço.
  await db.update(companyPeople).set({ email: "Dono@X.org" }).where(eq(companyPeople.id, b.person));
  const r = await resolveAudience(db, F(), ["email", "whatsapp"]);
  expect(keys(r)).toEqual(keys([{ personId: a.person, channel: "email" }, { personId: a.person, channel: "whatsapp" }]));
  expect(await countAudience(db, F(), ["email", "whatsapp"])).toEqual({ companies: 1, byChannel: { email: 1, whatsapp: 1, push: 0 } });
  // A escolha é entre quem pode receber: sem consentimento na mais antiga, vai pela outra linha (ainda uma só).
  await setConsent(db, a.person, "email", false, "manual");
  expect(keys(await resolveAudience(db, F(), ["email"]))).toEqual([`${b.person}:email`]);
});
