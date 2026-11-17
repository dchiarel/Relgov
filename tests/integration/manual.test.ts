import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { agendaItems, allowedEmails, bills, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { createManualBill, updateManualBill } from "@/lib/data/manual";
import { getBill, listBills, refreshPendingBills } from "@/lib/data/bills";
import { addManualAgendaItem } from "@/lib/data/agenda";
import { notifyAgenda } from "@/lib/data/notify";
import { listUnrecordedVotes } from "@/lib/data/votes";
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
