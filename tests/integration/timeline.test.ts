import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { agendaItems, allowedEmails, bills, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { getTimeline, refreshHistory, refreshStaleHistories } from "@/lib/data/timeline";
import { saveContact } from "@/lib/data/contacts";
import { saveVoting } from "@/lib/data/votes";
import { addArgument, approveDraft, startDraft, updateDraftHeader } from "@/lib/data/notes";
import { createManualBill } from "@/lib/data/manual";
import type { Source } from "@/lib/sources";

let db: Db;
let ana: User;
let bia: User;
let billId: string;
const NOW = new Date("2026-11-18T12:00:00Z");
const history = { status: "Aguardando Parecer", events: [{ at: "2026-11-10T10:00:00-03:00", body: "CCJC", title: "Designação de Relator", text: "Designado relator." }] };
function src(impl = vi.fn(async () => ({ ok: true as const, data: history }) as unknown)) {
  return { src: { fetchHistory: impl } as unknown as Source, impl };
}

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values([
    { email: "ana@x.org", role: "team" },
    { email: "bia@x.org", role: "team", canApprove: true },
  ]);
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "team" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  bia = { id: b.id, email: b.email, name: b.name, role: "team", mustChangePassword: false, canApprove: true };
  billId = (await db.insert(bills).values({ house: "camara", type: "PEC", number: 8, year: 2025, officialId: "2485341" }).returning())[0].id;
});

test("tramitação é guardada com a situação atual e a data da leitura", async () => {
  expect(await refreshHistory(db, ana, billId, () => src().src, NOW)).toEqual({ ok: true });
  const [b] = await db.select().from(bills).where(eq(bills.id, billId));
  expect(b).toMatchObject({ statusText: "Aguardando Parecer", history: history.events });
  expect(b.historyAt?.toISOString()).toBe(NOW.toISOString());
});

test("falha da fonte mantém a tramitação anterior e diz o erro", async () => {
  await refreshHistory(db, ana, billId, () => src().src, NOW);
  const failing = src(vi.fn(async () => ({ ok: false as const, error: "HTTP 503" }) as unknown)).src;
  expect(await refreshHistory(db, ana, billId, () => failing, new Date("2026-11-19T12:00:00Z"))).toEqual({ ok: false, error: "HTTP 503" });
  const [b] = await db.select().from(bills).where(eq(bills.id, billId));
  expect(b.history).toHaveLength(1);
  expect(b.historyAt?.toISOString()).toBe(NOW.toISOString());
});

test("a rotina atualiza só os acompanhados com leitura vencida, nunca os manuais", async () => {
  const man = await createManualBill(db, ana, { kind: "infraestrutura", sphere: "", title: "Obra", description: "", place: "" }, "2026-11-18");
  expect(man.ok).toBe(true);
  const { src: s, impl } = src();
  expect(await refreshStaleHistories(db, () => s, NOW, 10)).toEqual({ updated: 1, failed: 0 });
  expect(await refreshStaleHistories(db, () => s, new Date("2026-11-18T18:00:00Z"), 10)).toEqual({ updated: 0, failed: 0 });
  expect(await refreshStaleHistories(db, () => s, new Date("2026-11-19T13:00:00Z"), 10)).toEqual({ updated: 1, failed: 0 });
  expect(impl).toHaveBeenCalledTimes(2);
});

test("a rotina lê vários projetos ao mesmo tempo, sem passar do limite de leituras simultâneas", async () => {
  for (let n = 1; n <= 9; n++) await db.insert(bills).values({ house: "camara", type: "PL", number: n, year: 2025, officialId: String(n) });
  let inFlight = 0;
  let peak = 0;
  const impl = vi.fn(async () => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 20));
    inFlight--;
    return { ok: true as const, data: history };
  });
  const s = { fetchHistory: impl } as unknown as Source;
  expect(await refreshStaleHistories(db, () => s, NOW, 50, Number.POSITIVE_INFINITY, 3)).toEqual({ updated: 10, failed: 0 });
  expect(peak).toBe(3);
});

test("prioridade: primeiro o que está em pauta, depois o que tem responsável, depois o mais antigo", async () => {
  const old = new Date("2026-10-01T12:00:00Z");
  await db.update(bills).set({ historyCheckedAt: new Date("2026-09-01T12:00:00Z") }).where(eq(bills.id, billId)); // o mais antigo
  const [owned] = await db.insert(bills).values({ house: "camara", type: "PL", number: 2, year: 2025, officialId: "2", ownerId: ana.id, historyCheckedAt: old }).returning();
  const [inAgenda] = await db.insert(bills).values({ house: "camara", type: "PL", number: 3, year: 2025, officialId: "3", historyCheckedAt: old }).returning();
  await db.insert(agendaItems).values({ house: "camara", billId: inAgenda.id, body: "CCJC", startsAt: new Date("2026-11-20T13:00:00Z"), source: "auto", sourceKey: "k1", signature: "s" });
  const order: string[] = [];
  const s = {
    fetchHistory: vi.fn(async (ref: { number: number }) => {
      order.push(String(ref.number));
      return { ok: true as const, data: history };
    }),
  } as unknown as Source;
  await refreshStaleHistories(db, () => s, NOW, 3, Number.POSITIVE_INFINITY, 1);
  expect(order).toEqual(["3", "2", "8"]);
});

test("linha do tempo junta tramitação, pauta, contatos, votações e notas, do mais recente ao mais antigo", async () => {
  await refreshHistory(db, ana, billId, () => src().src, NOW);
  const [leg] = await db.insert(legislators).values({ house: "camara", officialId: "1", name: "Dep. X", party: "P", state: "RS" }).returning();
  await db.insert(agendaItems).values({ house: "camara", billId, body: "Comissão de Finanças", startsAt: new Date("2026-11-12T13:00:00Z"), source: "manual", sourceKey: "manual:1", signature: "s" });
  await saveContact(db, ana, { billIds: [billId], parties: [{ legislatorId: leg.id, viaAide: false }], date: "2026-11-11", content: "Conversa sobre a jornada.", status: "done" }, "2026-11-18");
  await saveVoting(db, ana, { billId, votedOn: "2026-11-13", body: "CCJC", subject: "Parecer", orientation: "nao", result: "aprovado", symbolic: true, votes: [] }, "2026-11-18");
  const note = await startDraft(db, ana, billId);
  await updateDraftHeader(db, ana, note, { shortName: "Escala 6x1", summary: "Resumo.", position: "contra" });
  await addArgument(db, ana, note, { icon: "IconCoin", title: "Custo", body: "Texto." });
  await approveDraft(db, bia, note);

  const t = await getTimeline(db, ana, billId);
  expect(t.map((e) => [e.kind, e.title])).toEqual([
    ["nota", "Nota técnica aprovada: Escala 6x1"],
    ["votacao", "Votação em CCJC: aprovado"],
    ["pauta", "Em pauta: Comissão de Finanças"],
    ["contato", "Contato com Dep. X"],
    ["tramitacao", "Designação de Relator"],
  ]);
  expect(t.find((e) => e.kind === "contato")).toMatchObject({ text: "Conversa sobre a jornada.", by: "Ana" });
});
