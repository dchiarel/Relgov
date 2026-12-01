import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, bills, legislators, noteArguments, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { createStakeholder, getStakeholder, listStakeholders, setStakeholderActive, updateStakeholder } from "@/lib/data/stakeholders";
import { listUpcomingBirthdays } from "@/lib/data/birthdays";
import { listContactsForLegislator, listContactsForStakeholder, saveContact } from "@/lib/data/contacts";
import { pickerData } from "@/lib/data/pickers";
import { exportCsv } from "@/lib/data/export";
import { globalSearch } from "@/lib/data/search";
import { addArgument, approveDraft, startDraft, updateDraftHeader } from "@/lib/data/notes";

const TODAY = "2026-12-01";
let db: Db;
let ana: User;
let billId: string;
let legId: string;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  await db.insert(allowedEmails).values({ email: "ana@x.org", role: "team", canApprove: true });
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false, canApprove: true };
  [{ id: billId }] = await db.insert(bills).values({ house: "alrs", type: "PL", number: 418, year: 2026, summary: "ICMS" }).returning();
  [{ id: legId }] = await db.insert(legislators).values({ house: "alrs", officialId: "1", name: "Dep. Fulano", party: "PX", state: "RS" }).returning();
});

const sec = { name: "Pedro Souza", role: "Secretário da Fazenda", organization: "Governo do Estado do RS", sphere: "estadual" };
const mk = async (input = sec) => {
  const r = await createStakeholder(db, ana, input);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.id;
};

test("validações do cadastro", async () => {
  const r = await createStakeholder(db, ana, { name: " ", role: "", sphere: "galáctica", email: "nao-email" });
  expect(r.ok).toBe(false);
  if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["email", "name", "role", "sphere"]);
  expect((await createStakeholder(db, ana, { ...sec, name: "x".repeat(121) })).ok).toBe(false);
  const id = await mk();
  const up = await updateStakeholder(db, ana, id, { ...sec, role: "Secretário do Planejamento", city: "Porto Alegre" });
  expect(up.ok).toBe(true);
  expect(await getStakeholder(db, ana, id)).toMatchObject({ role: "Secretário do Planejamento", city: "Porto Alegre", active: true });
  expect(await getStakeholder(db, ana, "nao-uuid")).toBeNull();
});

test("registro com stakeholder via assessor grava e aparece na página dele", async () => {
  const id = await mk();
  const r = await saveContact(
    db,
    ana,
    {
      billIds: [billId],
      parties: [
        { stakeholderId: id, viaAide: true, aideName: "Joana" },
        { legislatorId: legId, viaAide: true, aideName: "Carlos" },
      ],
      date: TODAY,
      content: "Conversa com @Pedro Souza e @Dep. Fulano",
    },
    TODAY,
  );
  expect(r.ok).toBe(true);
  const list = await listContactsForStakeholder(db, ana, id);
  expect(list).toHaveLength(1);
  const p = list[0].parties.find((x) => x.stakeholderId === id)!;
  expect(p).toMatchObject({ name: "Pedro Souza", viaAide: true, aideName: "Joana", role: "Secretário da Fazenda · Governo do Estado do RS", legislatorId: null });
  expect((await listContactsForLegislator(db, ana, legId))[0].parties.find((x) => x.legislatorId === legId)).toMatchObject({ viaAide: true, aideName: "Carlos" });
});

test("parte sem ninguém → erro", async () => {
  const r = await saveContact(db, ana, { billIds: [billId], parties: [{ stakeholderId: "", viaAide: false }], date: TODAY, content: "x" }, TODAY);
  expect(r.ok).toBe(false);
});

test("desativado some da @ e da lista padrão, mas o histórico fica", async () => {
  const id = await mk();
  await saveContact(db, ana, { billIds: [billId], parties: [{ stakeholderId: id, viaAide: false }], date: TODAY, content: "x" }, TODAY);
  let people = (await pickerData(db, ana)).people;
  expect(people.map((x) => [x.label, x.kind])).toEqual([
    ["Dep. Fulano", "legislator"],
    ["Pedro Souza", "stakeholder"],
  ]);
  expect(people.find((x) => x.kind === "stakeholder")!.sub).toBe("Secretário da Fazenda · Governo do Estado do RS");
  expect(await setStakeholderActive(db, ana, id, false)).toBe(true);
  people = (await pickerData(db, ana)).people;
  expect(people.map((x) => x.label)).toEqual(["Dep. Fulano"]);
  expect(await listStakeholders(db, ana, {})).toEqual([]);
  expect((await listStakeholders(db, ana, { includeInactive: true })).map((s) => s.name)).toEqual(["Pedro Souza"]);
  expect(await listContactsForStakeholder(db, ana, id)).toHaveLength(1);
});

test("lista filtra por texto e esfera", async () => {
  await mk();
  await mk({ name: "Maria Prefeita", role: "Prefeita", organization: "Prefeitura de Canoas", sphere: "municipal" });
  expect((await listStakeholders(db, ana, { q: "fazenda" })).map((s) => s.name)).toEqual(["Pedro Souza"]);
  expect((await listStakeholders(db, ana, { sphere: "municipal" })).map((s) => s.name)).toEqual(["Maria Prefeita"]);
  expect((await listStakeholders(db, ana, { q: "canoas" })).map((s) => s.name)).toEqual(["Maria Prefeita"]);
});

test("exportação traz tipo, cargo e órgão do interlocutor", async () => {
  const id = await mk();
  await saveContact(
    db,
    ana,
    { billIds: [billId], parties: [{ stakeholderId: id, viaAide: false }, { legislatorId: legId, viaAide: false }, { otherName: "Maria", otherRole: "Assessora" }], date: TODAY, content: "x" },
    TODAY,
  );
  const rows = (await exportCsv(db, ana, "registros")).replace(/^﻿/, "").trim().split("\r\n").map((l) => l.split(";"));
  const head = rows[0];
  const col = (r: string[], name: string) => r[head.indexOf(name)];
  const byName = (n: string) => rows.find((r) => col(r, "interlocutor") === n)!;
  expect([col(byName("Pedro Souza"), "interlocutor_tipo"), col(byName("Pedro Souza"), "interlocutor_cargo"), col(byName("Pedro Souza"), "interlocutor_orgao")]).toEqual([
    "stakeholder",
    "Secretário da Fazenda",
    "Governo do Estado do RS",
  ]);
  expect(col(byName("Dep. Fulano"), "interlocutor_tipo")).toBe("parlamentar");
  expect([col(byName("Maria"), "interlocutor_tipo"), col(byName("Maria"), "interlocutor_cargo")]).toEqual(["outro", "Assessora"]);
});

test("busca rápida acha stakeholder por cargo e argumento de nota aprovada", async () => {
  const id = await mk();
  const draft = await startDraft(db, ana, billId);
  await updateDraftHeader(db, ana, draft, { shortName: "ICMS", summary: "Resumo", position: "contra" });
  await addArgument(db, ana, draft, { icon: "IconCoin", title: "Aumento da carga tributária", body: "Eleva o custo do varejo." });
  const [{ id: argId }] = await db.select({ id: noteArguments.id }).from(noteArguments);
  let res = await globalSearch(db, ana, "carga tributária");
  expect(res.arguments).toEqual([]); // rascunho não aparece
  const [b] = await db.insert(users).values({ email: "bia@x.org", name: "Bia", role: "team" }).returning();
  await db.insert(allowedEmails).values({ email: "bia@x.org", role: "team", canApprove: true });
  expect((await approveDraft(db, { id: b.id, email: b.email, name: b.name, role: "team", mustChangePassword: false }, draft)).ok).toBe(true);
  res = await globalSearch(db, ana, "carga tributária");
  expect(res.arguments).toHaveLength(1);
  expect(res.arguments[0]).toMatchObject({ label: "Aumento da carga tributária", sub: expect.stringContaining("PL 418/2026") });
  expect(res.arguments[0].href).toBe(`/imprimir/notas/${draft}#arg-${argId}`);
  const s = await globalSearch(db, ana, "fazenda");
  expect(s.stakeholders).toEqual([{ id, label: "Pedro Souza", sub: "Secretário da Fazenda · Governo do Estado do RS", href: `/stakeholders/${id}`, avatar: true }]);
});

test("aniversário: grava, apaga e lista os próximos 30 dias só de quem está no cargo", async () => {
  const id = await mk({ ...sec, birthDay: "10", birthMonth: "12", birthYear: "1970" } as typeof sec);
  expect(await getStakeholder(db, ana, id)).toMatchObject({ birthDay: 10, birthMonth: 12, birthYear: 1970 });
  const other = await mk({ ...sec, name: "Maria Lima", birthDay: "5", birthMonth: "12" } as typeof sec);
  await mk({ ...sec, name: "Longe", birthDay: "5", birthMonth: "6" } as typeof sec);
  const gone = await mk({ ...sec, name: "Saiu", birthDay: "2", birthMonth: "12" } as typeof sec);
  await setStakeholderActive(db, ana, gone, false);

  expect((await listUpcomingBirthdays(db, ana, TODAY)).map((b) => [b.name, b.inDays, b.turning])).toEqual([
    ["Maria Lima", 4, null],
    ["Pedro Souza", 9, 56],
  ]);

  expect((await updateStakeholder(db, ana, other, { ...sec, name: "Maria Lima" })).ok).toBe(true);
  expect(await getStakeholder(db, ana, other)).toMatchObject({ birthDay: null, birthMonth: null, birthYear: null });
  expect((await createStakeholder(db, ana, { ...sec, birthDay: "31", birthMonth: "4" } as typeof sec)).ok).toBe(false);
});
