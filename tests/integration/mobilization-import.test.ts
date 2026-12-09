import { beforeEach, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { billInterests, bills, companies, companyPeople, consentTexts, consents, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { REPRESENTA_TERMS_VERSION, addPerson, confirmCompany, currentConsent, reviewCompany, setConsent, unsubscribe, upsertCompany } from "@/lib/data/mobilization/companies";
import { parseCompaniesCsv } from "@/lib/import/companies-csv";
import { importCompanies, markRepresentaSynced, pendingRepresentaCsv } from "@/lib/data/mobilization/import";
import { normalizePhone } from "@/lib/mobilization/ids";

let db: Db;
let admin: User;
let billA: string;
beforeEach(async () => {
  db = await createTestDb();
  const [u] = await db.insert(users).values({ email: "adm@x.org", name: "Adm", role: "admin" }).returning();
  admin = { id: u.id, email: u.email, name: u.name, role: "admin", mustChangePassword: false };
  const [a] = await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2025, cmsId: "PL00012025" }).returning();
  await db.insert(bills).values({ house: "senado", type: "PEC", number: 8, year: 2025, cmsId: "PEC00082025" });
  billA = a.id;
});

const NOW = new Date("2026-12-08T12:00:00Z");
const CSV = [
  "CNPJ;Razão social;Nome;E-mail;Telefone;Município;UF;Projetos acompanhados;Aceite",
  "11.222.333/0001-81;Loja Um Ltda;Ana;ana@um.com.br;51999990001;Porto Alegre;RS;pl00012025|PEC00082025|XYZ999;10/05/2025",
  "11444777000161;Loja Dois Ltda;Bruno;bruno@dois.com.br;;Caxias do Sul;RS;;",
  "45997418000153;Loja Três Ltda;;;;Pelotas;RS;PL00012025;",
].join("\n");

const rowsOf = (csv = CSV) => parseCompaniesCsv(csv).rows;
const byCnpj = async (cnpj: string) => (await db.select().from(companies).where(eq(companies.cnpj, cnpj)))[0];

test("importa empresas, pessoas, aceite como consentimento de e-mail e notificação e projetos acompanhados", async () => {
  const r = await importCompanies(db, rowsOf(), "representa");
  expect(r).toMatchObject({ created: 3, updated: 0, people: 2, consents: 2, interests: 3, errors: [] });
  expect(r.warnings).toEqual([{ line: 2, message: expect.stringContaining("XYZ999") }]);

  const um = await byCnpj("11222333000181");
  expect(um).toMatchObject({ legalName: "Loja Um Ltda", city: "Porto Alegre", uf: "RS", origin: "representa", status: "nao_confirmado", pendingRepresentaSync: false });
  const [ana] = await db.select().from(companyPeople).where(eq(companyPeople.companyId, um.id));
  expect(ana).toMatchObject({ name: "Ana", email: "ana@um.com.br", phone: "5551999990001", origin: "representa" });
  const cs = await db.select().from(consents).where(eq(consents.personId, ana.id));
  expect(cs.map((c) => c.channel).sort()).toEqual(["email", "push"]);
  expect(cs.every((c) => c.granted && c.source === "representa" && c.at.toISOString() === "2025-05-10T15:00:00.000Z")).toBe(true);
  // O aceite foi dos termos do Representa+, não do texto do RelGov.
  expect(REPRESENTA_TERMS_VERSION).toBe("representa-termos");
  expect(cs.every((c) => c.textVersion === "representa-termos")).toBe(true);
  const [terms] = await db.select().from(consentTexts).where(eq(consentTexts.version, "representa-termos"));
  expect(terms.body).toMatch(/Representa\+/);
  expect(await currentConsent(db, ana.id, "whatsapp")).toBe(false);

  const interests = await db.select().from(billInterests).where(eq(billInterests.companyId, um.id));
  expect(interests).toHaveLength(2);
  expect(interests.every((i) => i.following && i.source === "representa")).toBe(true);

  // Sem nome, e-mail nem telefone: a empresa entra sem pessoa.
  const tres = await byCnpj("45997418000153");
  expect(await db.select().from(companyPeople).where(eq(companyPeople.companyId, tres.id))).toEqual([]);
});

test("importar duas vezes não duplica nada", async () => {
  await importCompanies(db, rowsOf(), "representa");
  const again = await importCompanies(db, rowsOf(), "representa");
  expect(again).toMatchObject({ created: 0, updated: 3, consents: 0, interests: 0 });
  expect(await db.$count(companies)).toBe(3);
  expect(await db.$count(companyPeople)).toBe(2);
  expect(await db.$count(consents)).toBe(2);
  expect(await db.$count(billInterests)).toBe(3);
});

test("não rebaixa situação decidida no RelGov nem desfaz origem", async () => {
  const conf = await upsertCompany(db, { cnpj: "11222333000181", legalName: "Loja Um (robô)", origin: "whatsapp" });
  await confirmCompany(db, conf.id, { phone: "5551999990001" }, NOW);
  const held = await upsertCompany(db, { cnpj: "11444777000161", legalName: "Dois", origin: "manual" });
  await db.update(companies).set({ status: "em_conferencia" }).where(eq(companies.id, held.id));
  const gone = await upsertCompany(db, { cnpj: "45997418000153", legalName: "Três", origin: "manual" });
  await db.update(companies).set({ status: "descadastrado" }).where(eq(companies.id, gone.id));

  await importCompanies(db, rowsOf(), "representa");
  expect(await byCnpj("11222333000181")).toMatchObject({ status: "confirmado", origin: "whatsapp", legalName: "Loja Um Ltda" });
  expect((await byCnpj("11444777000161")).status).toBe("em_conferencia");
  expect((await byCnpj("45997418000153")).status).toBe("descadastrado");
});

test("não sobrepõe revogação nem consentimento já registrado; nunca apaga", async () => {
  const c = await upsertCompany(db, { cnpj: "11222333000181", legalName: "Loja Um", origin: "whatsapp" });
  const p = await addPerson(db, c.id, { name: "Ana", email: "ana@um.com.br", phone: "51999990001", origin: "whatsapp" });
  await setConsent(db, p, "email", false, "descadastro");
  await setConsent(db, p, "whatsapp", true, "robo");

  const r = await importCompanies(db, rowsOf(), "representa");
  expect(await currentConsent(db, p, "email")).toBe(false);
  expect(await currentConsent(db, p, "push")).toBe(true);
  expect(await currentConsent(db, p, "whatsapp")).toBe(true);
  const mine = await db.select().from(consents).where(eq(consents.personId, p));
  expect(mine).toHaveLength(3); // email revogado, whatsapp do robô, push do aceite
  expect(r.consents).toBe(1);
});

test("não muda interesse que já existe (a empresa pode ter deixado de acompanhar)", async () => {
  const c = await upsertCompany(db, { cnpj: "11222333000181", legalName: "Loja Um", origin: "whatsapp" });
  await db.insert(billInterests).values({ companyId: c.id, billId: billA, following: false, stance: "apoia", source: "robo" });
  await importCompanies(db, rowsOf(), "representa");
  const [i] = await db.select().from(billInterests).where(and(eq(billInterests.companyId, c.id), eq(billInterests.billId, billA)));
  expect(i).toMatchObject({ following: false, stance: "apoia", source: "robo" });
});

test("empresa importada sai da fila do Representa+ (já existe lá)", async () => {
  const c = await upsertCompany(db, { cnpj: "11222333000181", legalName: "Loja Um", origin: "whatsapp" });
  await db.update(companies).set({ pendingRepresentaSync: true }).where(eq(companies.id, c.id));
  await importCompanies(db, rowsOf(), "representa");
  expect((await byCnpj("11222333000181")).pendingRepresentaSync).toBe(false);
});

test("pendingRepresentaCsv lista só as pendentes, uma linha por pessoa, no layout da TI", async () => {
  const a = await upsertCompany(db, { cnpj: "11222333000181", legalName: "Robô Um Ltda", origin: "whatsapp" });
  await addPerson(db, a.id, { name: "Ana", email: "ana@um.com.br", phone: "51999990001", origin: "whatsapp" });
  await addPerson(db, a.id, { name: "Beto", phone: "51999990002", origin: "whatsapp" });
  await db.update(companies).set({ pendingRepresentaSync: true, createdAt: new Date("2026-12-01T02:00:00Z") }).where(eq(companies.id, a.id));
  const b = await upsertCompany(db, { cnpj: "11444777000161", legalName: "Sem Pessoa", origin: "whatsapp" });
  await db.update(companies).set({ pendingRepresentaSync: true, createdAt: new Date("2026-12-02T12:00:00Z") }).where(eq(companies.id, b.id));
  await upsertCompany(db, { cnpj: "45997418000153", legalName: "Não pendente", origin: "representa" });

  const csv = await pendingRepresentaCsv(db);
  expect(csv.startsWith("﻿")).toBe(true);
  const lines = csv.slice(1).trim().split("\r\n");
  expect(lines).toEqual([
    "CNPJ;Razão social;Nome;E-mail;Telefone;Cadastrada em",
    "11.222.333/0001-81;Robô Um Ltda;Ana;ana@um.com.br;5551999990001;30/11/2026",
    "11.222.333/0001-81;Robô Um Ltda;Beto;;5551999990002;30/11/2026",
    "11.444.777/0001-61;Sem Pessoa;;;;02/12/2026",
  ]);
});

test("markRepresentaSynced tira da fila só os CNPJs informados e diz quantos casaram", async () => {
  const ids: string[] = [];
  for (const cnpj of ["11222333000181", "11444777000161", "45997418000153"]) {
    const c = await upsertCompany(db, { cnpj, legalName: cnpj, origin: "whatsapp" });
    ids.push(c.id);
  }
  await db.update(companies).set({ pendingRepresentaSync: true });
  const r = await markRepresentaSynced(db, ["11.222.333/0001-81", "11444777000161", "60701190000104", "123"]);
  expect(r).toEqual({ matched: 2, notFound: ["60701190000104"], invalid: ["123"] });
  const flags = await db.select({ cnpj: companies.cnpj, p: companies.pendingRepresentaSync }).from(companies);
  expect(Object.fromEntries(flags.map((f) => [f.cnpj, f.p]))).toEqual({ "11222333000181": false, "11444777000161": false, "45997418000153": true });
});

test("aprovação da equipe depois da importação continua valendo (fluxo completo)", async () => {
  await importCompanies(db, rowsOf(), "representa");
  const c = await byCnpj("11444777000161");
  await db.update(companies).set({ status: "em_conferencia" }).where(eq(companies.id, c.id));
  expect(await reviewCompany(db, c.id, "aprovar", admin)).toBe(true);
  await importCompanies(db, rowsOf(), "representa");
  expect((await byCnpj("11444777000161")).status).toBe("confirmado");
});

test("na reimportação, o Nome do arquivo não desfaz o nome corrigido no RelGov; pessoa nova usa o nome do arquivo", async () => {
  await importCompanies(db, rowsOf(), "representa");
  const um = await byCnpj("11222333000181");
  await db.update(companyPeople).set({ name: "Ana Maria Souza" }).where(eq(companyPeople.companyId, um.id));
  await importCompanies(db, rowsOf(), "representa");
  const people = await db.select().from(companyPeople).where(eq(companyPeople.companyId, um.id));
  expect(people.map((p) => p.name)).toEqual(["Ana Maria Souza"]);

  // E-mail e telefone novos ao mesmo tempo: não há como saber que é a mesma pessoa, entra uma nova.
  await importCompanies(db, rowsOf(CSV.replace("ana@um.com.br;51999990001", "ana@novo.com.br;51999990009")), "representa");
  const after = await db.select().from(companyPeople).where(eq(companyPeople.companyId, um.id));
  expect(after.map((p) => p.name).sort()).toEqual(["Ana", "Ana Maria Souza"]);
});

test("aceite já registrado não ganha data nova numa importação com outra data", async () => {
  await importCompanies(db, rowsOf(), "representa");
  await importCompanies(db, rowsOf(CSV.replace("10/05/2025", "01/12/2026")), "representa");
  const all = await db.select().from(consents);
  expect(all).toHaveLength(2);
  expect(all.every((c) => c.at.toISOString() === "2025-05-10T15:00:00.000Z")).toBe(true);
});

test("reimportação não concede e-mail a endereço descadastrado em qualquer linha do cadastro", async () => {
  await importCompanies(db, rowsOf(), "representa");
  const [ana] = await db.select().from(companyPeople).where(eq(companyPeople.email, "ana@um.com.br"));
  await unsubscribe(db, ana.id, "email", "descadastro");
  // O mesmo e-mail aparece numa empresa nova do arquivo, em outra pessoa (outro telefone).
  const csv = [
    "CNPJ;Razão social;Nome;E-mail;Telefone;Município;UF;Projetos acompanhados;Aceite",
    "11.222.333/0001-81;Loja Um Ltda;Ana;ana@um.com.br;51999990001;Porto Alegre;RS;;10/05/2025",
    "33000167000101;Loja Quatro Ltda;Ana;ANA@um.com.br;51999990004;Porto Alegre;RS;;10/05/2025",
  ].join("\n");
  const r = await importCompanies(db, rowsOf(csv), "representa");
  const [twin] = await db.select().from(companyPeople).where(eq(companyPeople.phone, normalizePhone("51999990004")!));
  expect(twin).toBeDefined();
  expect(await currentConsent(db, ana.id, "email")).toBe(false);
  expect(await currentConsent(db, twin.id, "email")).toBe(false);
  // Notificação é da empresa: segue o aceite.
  expect(await currentConsent(db, twin.id, "push")).toBe(true);
  expect(r.consents).toBe(1);
});

test("pessoa casada pelo telefone com outro e-mail no arquivo: o e-mail gravado fica e há aviso", async () => {
  const c = await upsertCompany(db, { cnpj: "11222333000181", legalName: "Loja Um", origin: "whatsapp" });
  const p = await addPerson(db, c.id, { name: "Ana", email: "antigo@um.com.br", phone: "51999990001", origin: "whatsapp" });
  const r = await importCompanies(db, rowsOf(), "representa");
  const [row] = await db.select().from(companyPeople).where(eq(companyPeople.id, p));
  expect(row.email).toBe("antigo@um.com.br");
  expect(await db.select().from(companyPeople).where(eq(companyPeople.companyId, c.id))).toHaveLength(1);
  expect(r.warnings.some((w) => w.line === 2 && /e-mail/i.test(w.message))).toBe(true);
  // O aceite veio com outro endereço: não vira consentimento para o e-mail gravado.
  expect(await currentConsent(db, p, "email")).toBe(false);
  expect(await currentConsent(db, p, "push")).toBe(true);
});
