import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { agendaItems, allowedEmails, bills, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { createManualBill, updateManualBill } from "@/lib/data/manual";
import { addTrackedBill, getBill, listBills, refreshPendingBills, trackBill, untrackBill } from "@/lib/data/bills";
import { parseBillsCsv } from "@/lib/import/bills";
import { listUnrecordedVotes, saveVoting } from "@/lib/data/votes";
import { addManualAgendaItem } from "@/lib/data/agenda";
import { notifyAgenda } from "@/lib/data/notify";
import { billLabel } from "@/lib/labels";
import { originLabel } from "@/lib/manual";

let db: Db;
let ana: User;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values({ email: "ana@x.org", role: "admin" });
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "admin" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "admin", mustChangePassword: false };
});

const infra = { kind: "infraestrutura", sphere: "", title: "Duplicação da BR-116", description: "Trecho Guaíba–Pelotas.", place: "Guaíba a Pelotas", ownerId: null };

async function create(over: Record<string, unknown> = {}, today = "2027-03-10") {
  const r = await createManualBill(db, ana, { ...infra, ...over } as Parameters<typeof createManualBill>[2], today);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return (await getBill(db, ana, r.billId))!;
}

test("numeração sequencial por ano de entrada: MAN 1/2027, MAN 2/2027, MAN 1/2028", async () => {
  const a = await create();
  const b = await create({ kind: "camara_municipal", title: "Lei do comércio aos domingos", place: "Câmara de Vereadores de Caxias do Sul" });
  const c = await create({}, "2028-01-02");
  expect([a, b, c].map(billLabel)).toEqual(["MAN 1/2027", "MAN 2/2027", "MAN 1/2028"]);
  expect(a).toMatchObject({ house: "manual", summary: "Duplicação da BR-116", description: "Trecho Guaíba–Pelotas.", place: "Guaíba a Pelotas", manualKind: "infraestrutura", manualSphere: null, createdBy: ana.id });
});

test("validação: título, tipo e, no Poder Executivo, a esfera", async () => {
  expect(await createManualBill(db, ana, { ...infra, title: "  " }, "2027-03-10")).toEqual({ ok: false, errors: { title: "Dê um título ao projeto." } });
  expect(await createManualBill(db, ana, { ...infra, kind: "outro" }, "2027-03-10")).toEqual({ ok: false, errors: { kind: "Escolha o tipo." } });
  expect(await createManualBill(db, ana, { ...infra, kind: "executivo", sphere: "" }, "2027-03-10")).toEqual({
    ok: false,
    errors: { sphere: "Escolha a esfera: municipal, estadual ou federal." },
  });
  expect(await db.select().from(bills)).toHaveLength(0);
});

test("Poder Executivo guarda a esfera; nos outros tipos a esfera é ignorada", async () => {
  const e = await create({ kind: "executivo", sphere: "estadual", title: "Decreto do ICMS", place: "Secretaria da Fazenda" });
  const c = await create({ kind: "camara_municipal", sphere: "federal" });
  expect([e.manualSphere, c.manualSphere]).toEqual(["estadual", null]);
  expect([originLabel(e), originLabel(c)]).toEqual(["Poder Executivo estadual", "Câmara de Vereadores"]);
});

test("editar os dados não muda o número", async () => {
  const a = await create();
  expect(await updateManualBill(db, ana, a.id, { ...infra, kind: "executivo", sphere: "federal", title: "Concessão da BR-116", place: "DNIT" })).toEqual({ ok: true });
  const after = (await getBill(db, ana, a.id))!;
  expect(after).toMatchObject({ number: 1, year: 2027, summary: "Concessão da BR-116", manualKind: "executivo", manualSphere: "federal", place: "DNIT" });
});

test("editar como manual um projeto de Casa legislativa é recusado", async () => {
  const [pl] = await db.insert(bills).values({ house: "alrs", type: "PL", number: 1, year: 2026 }).returning();
  expect(await updateManualBill(db, ana, pl.id, infra)).toEqual({ ok: false, errors: { _: "Só projetos manuais são editados aqui." } });
});

test("a busca acha pelo título, pela descrição e pelo local", async () => {
  await create();
  for (const q of ["BR-116", "Pelotas", "MAN 1/2027"]) expect((await listBills(db, ana, { q })).map(billLabel)).toEqual(["MAN 1/2027"]);
});

test("projeto manual não vai para a fila de consulta das fontes oficiais", async () => {
  await create();
  const lookup = vi.fn();
  expect(await refreshPendingBills(db, lookup, 10)).toEqual({ updated: 0, failed: 0, notFound: 0 });
  expect(lookup).not.toHaveBeenCalled();
});

test("pauta lançada à mão num projeto manual não gera aviso nem pendência de votos", async () => {
  const a = await create();
  const r = await addManualAgendaItem(db, ana, { billId: a.id, body: "Audiência pública", startsAt: "2027-03-12T10:00:00-03:00" }, "2027-03-10");
  expect(r.ok).toBe(true);
  expect((await db.select().from(agendaItems))[0].house).toBe("manual");
  const send = vi.fn();
  expect(await notifyAgenda(db, { sendMail: send, today: "2027-03-10", appUrl: "https://x", failures: [] })).toEqual({ sent: 0, failed: 0 });
  expect(send).not.toHaveBeenCalled();
  expect(await listUnrecordedVotes(db, ana, "2027-03-20")).toEqual([]);
  // continua visível no projeto
  expect(await db.select().from(agendaItems).where(eq(agendaItems.billId, a.id))).toHaveLength(1);
});

test("duas inclusões ao mesmo tempo recebem números seguidos, sem pular", async () => {
  const rs = await Promise.all([
    createManualBill(db, ana, infra, "2027-03-10"),
    createManualBill(db, ana, { ...infra, title: "Outro" }, "2027-03-10"),
    createManualBill(db, ana, { ...infra, title: "Mais um" }, "2027-03-10"),
  ]);
  expect(rs.every((r) => r.ok)).toBe(true);
  expect((await db.select().from(bills)).map((b) => b.number).sort()).toEqual([1, 2, 3]);
});

test("responsável inválido vira erro de formulário, sem gastar número", async () => {
  expect(await createManualBill(db, ana, { ...infra, ownerId: "nao-e-uuid" }, "2027-03-10")).toEqual({ ok: false, errors: { _: "Responsável inválido." } });
  expect(await db.select().from(bills)).toHaveLength(0);
});

test("quebras de linha do navegador (\r\n) não estouram o limite da descrição", async () => {
  const text = `${"a".repeat(1999)}\r\n${"b".repeat(2000)}`;
  const r = await createManualBill(db, ana, { ...infra, description: text }, "2027-03-10");
  expect(r.ok).toBe(true);
  expect((await db.select().from(bills))[0].description).toBe(`${"a".repeat(1999)}\n${"b".repeat(2000)}`);
});

test("trocar Poder Executivo por Infraestrutura apaga a esfera", async () => {
  const e = await create({ kind: "executivo", sphere: "municipal" });
  expect(await updateManualBill(db, ana, e.id, { ...infra })).toEqual({ ok: true });
  expect((await getBill(db, ana, e.id))!.manualSphere).toBeNull();
});

test("MAN não entra como projeto de Casa legislativa, nem pela planilha", async () => {
  const lookup = vi.fn();
  expect(await addTrackedBill(db, ana, lookup, { house: "alrs", refText: "MAN 1/2027" })).toEqual({
    ok: false,
    error: "MAN é a numeração dos projetos manuais. Inclua-o pela aba Projeto manual.",
  });
  expect(lookup).not.toHaveBeenCalled();
  expect(parseBillsCsv("casa;projeto\nALRS;MAN 1/2027").errors[0].message).toMatch(/MAN é a numeração dos projetos manuais/);
});

test("projeto que deixou de ser acompanhado pode voltar", async () => {
  const a = await create();
  await untrackBill(db, ana, a.id);
  expect(await listBills(db, ana)).toHaveLength(0);
  await trackBill(db, ana, a.id);
  expect((await listBills(db, ana)).map(billLabel)).toEqual(["MAN 1/2027"]);
});

test("votação em projeto manual não aceita votos de parlamentares; só o resultado", async () => {
  const a = await create();
  const [leg] = await db.insert(legislators).values({ house: "alrs", officialId: "1", name: "Dep. X", party: "P", state: "RS" }).returning();
  const base = { billId: a.id, votedOn: "2027-03-09", body: "Câmara de Vereadores", subject: "", orientation: "sim" as const, result: "aprovado" as const };
  expect(await saveVoting(db, ana, { ...base, symbolic: false, votes: [{ legislatorId: leg.id, vote: "sim" }] }, "2027-03-10")).toEqual({
    ok: false,
    errors: { votes: "Projeto manual não tem parlamentares: registre só o resultado." },
  });
  expect((await saveVoting(db, ana, { ...base, symbolic: true, votes: [] }, "2027-03-10")).ok).toBe(true);
});

test("voto de parlamentar de outra Casa é recusado", async () => {
  const [pl] = await db.insert(bills).values({ house: "camara", type: "PL", number: 5, year: 2026 }).returning();
  const [leg] = await db.insert(legislators).values({ house: "alrs", officialId: "1", name: "Dep. X", party: "P", state: "RS" }).returning();
  const r = await saveVoting(
    db,
    ana,
    { billId: pl.id, votedOn: "2027-03-09", body: "Plenário", subject: "", orientation: "sim", result: "aprovado", symbolic: false, votes: [{ legislatorId: leg.id, vote: "sim" }] },
    "2027-03-10",
  );
  expect(r).toEqual({ ok: false, errors: { votes: "Há parlamentar de outra Casa entre os votos." } });
});
