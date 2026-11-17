import { expect, test, vi } from "vitest";
import { matchAgenda } from "@/lib/agenda/match";
import { diffAgenda, signature } from "@/lib/agenda/diff";
import { runAgendaCollection, type AgendaDeps, type ExistingItem } from "@/lib/agenda/run";
import type { AgendaEntry, House, Source, SourceResult } from "@/lib/sources";

const entry = (house: House, type: string, number: number, year: number, over: Partial<AgendaEntry> = {}): AgendaEntry => ({
  house,
  ref: { type, number, year },
  body: "Comissão de Finanças",
  startsAt: "2026-11-19T09:00:00-03:00",
  sourceKey: `${house}:1:${type}-${number}-${year}`,
  ...over,
});

// ---------- match ----------

test("cruza só na mesma Casa, sem diferenciar maiúsculas no tipo", () => {
  const tracked = [{ id: "b1", house: "alrs" as House, type: "PL", number: 418, year: 2026 }];
  const r = matchAgenda([entry("camara", "PL", 418, 2026), entry("alrs", "pl", 418, 2026), entry("alrs", "PL", 419, 2026), entry("alrs", "PL", 418, 2025)], tracked);
  expect(r.map((e) => [e.house, e.billId])).toEqual([["alrs", "b1"]]);
});

test("o mesmo projeto em duas reuniões gera dois itens", () => {
  const tracked = [{ id: "b1", house: "camara" as House, type: "PL", number: 1, year: 2026 }];
  const r = matchAgenda([entry("camara", "PL", 1, 2026, { sourceKey: "camara:1:PL-1-2026" }), entry("camara", "PL", 1, 2026, { sourceKey: "camara:2:PL-1-2026" })], tracked);
  expect(r).toHaveLength(2);
});

// ---------- diff ----------

const houseOf = (key: string) => key.split(":")[0] as House;
const ex = (sourceKey: string, sig: string, status: "scheduled" | "removed" = "scheduled") => ({ sourceKey, signature: sig, status });

test("assinatura muda com a data ou com o colegiado, e só com eles", () => {
  const a = signature({ startsAt: "2026-11-19T09:00:00-03:00", body: "CFT" });
  expect(signature({ startsAt: "2026-11-19T09:00:00-03:00", body: "CFT" })).toBe(a);
  expect(signature({ startsAt: "2026-11-20T09:00:00-03:00", body: "CFT" })).not.toBe(a);
  expect(signature({ startsAt: "2026-11-19T09:00:00-03:00", body: "CCJ" })).not.toBe(a);
});

test("item já conhecido com a mesma assinatura não entra em nada", () => {
  expect(diffAgenda([ex("camara:1:x", "s1")], [{ sourceKey: "camara:1:x", signature: "s1" }], ["camara"], houseOf)).toEqual({ added: [], changed: [], removed: [] });
});
test("item novo entra em added", () => {
  expect(diffAgenda([], [{ sourceKey: "camara:1:x", signature: "s1" }], ["camara"], houseOf).added).toEqual(["camara:1:x"]);
});
test("mudança de data entra em changed", () => {
  expect(diffAgenda([ex("camara:1:x", "s1")], [{ sourceKey: "camara:1:x", signature: "s2" }], ["camara"], houseOf)).toEqual({ added: [], changed: ["camara:1:x"], removed: [] });
});
test("sumiu da fonte entra em removed", () => {
  expect(diffAgenda([ex("camara:1:x", "s1")], [], ["camara"], houseOf).removed).toEqual(["camara:1:x"]);
});
test("Casa que falhou não gera removed", () => {
  expect(diffAgenda([ex("senado:1:x", "s1")], [], ["camara"], houseOf).removed).toEqual([]);
});
test("item removido que volta entra em added", () => {
  expect(diffAgenda([ex("camara:1:x", "s1", "removed")], [{ sourceKey: "camara:1:x", signature: "s1" }], ["camara"], houseOf)).toEqual({ added: ["camara:1:x"], changed: [], removed: [] });
});
test("item já removido que continua ausente não entra de novo em removed", () => {
  expect(diffAgenda([ex("camara:1:x", "s1", "removed")], [], ["camara"], houseOf).removed).toEqual([]);
});

// ---------- run ----------

const src = (agenda: SourceResult<AgendaEntry[]>): Source => ({
  fetchBill: async () => ({ ok: false, error: "n/a" }),
  fetchLegislators: async () => ({ ok: false, error: "n/a" }),
  fetchAgenda: async () => agenda,
});

function deps(over: Partial<AgendaDeps> & { existing?: ExistingItem[] } = {}) {
  const upsert = vi.fn(async (e: { sourceKey: string }) => `id-${e.sourceKey}`);
  const markRemoved = vi.fn(async (_sourceKey: string) => undefined);
  const logRun = vi.fn(async (_house: House, _ok: boolean, _message: string) => undefined);
  const d: AgendaDeps = {
    sources: { alrs: src({ ok: true, data: [] }), camara: src({ ok: true, data: [] }), senado: src({ ok: true, data: [] }) },
    loadTracked: async () => [{ id: "b1", house: "camara", type: "PL", number: 1, year: 2026 }],
    loadExisting: async () => over.existing ?? [],
    upsert,
    markRemoved,
    logRun,
    today: "2026-11-17",
    ...over,
  };
  return { d, upsert, markRemoved, logRun };
}

test("janela de coleta: de hoje a hoje + 14 dias", async () => {
  const fetchAgenda = vi.fn(async () => ({ ok: true as const, data: [] }));
  const s: Source = { ...src({ ok: true, data: [] }), fetchAgenda };
  const { d } = deps({ sources: { alrs: s, camara: s, senado: s } });
  await runAgendaCollection(d);
  expect(fetchAgenda).toHaveBeenCalledWith("2026-11-17", "2026-12-01");
});

test("grava o item novo de projeto acompanhado e ignora os outros projetos", async () => {
  const { d, upsert } = deps({
    sources: { alrs: src({ ok: true, data: [] }), senado: src({ ok: true, data: [] }), camara: src({ ok: true, data: [entry("camara", "PL", 1, 2026), entry("camara", "PL", 2, 2026)] }) },
  });
  const r = await runAgendaCollection(d);
  expect(r).toEqual({ added: 1, changed: 0, removed: 0, failures: [] });
  expect(upsert).toHaveBeenCalledTimes(1);
  expect(upsert.mock.calls[0][0]).toMatchObject({ billId: "b1", sourceKey: "camara:1:PL-1-2026", signature: signature(entry("camara", "PL", 1, 2026)) });
});

test("item inalterado não é regravado", async () => {
  const e = entry("camara", "PL", 1, 2026);
  const { d, upsert } = deps({
    existing: [{ house: "camara", sourceKey: e.sourceKey, signature: signature(e), status: "scheduled" }],
    sources: { alrs: src({ ok: true, data: [] }), senado: src({ ok: true, data: [] }), camara: src({ ok: true, data: [e] }) },
  });
  expect(await runAgendaCollection(d)).toEqual({ added: 0, changed: 0, removed: 0, failures: [] });
  expect(upsert).not.toHaveBeenCalled();
});

test("uma Casa fora do ar não impede as outras, e não retira os itens dela", async () => {
  const { d, upsert, markRemoved, logRun } = deps({
    existing: [{ house: "senado", sourceKey: "senado:9:PL-7-2026", signature: "s", status: "scheduled" }],
    sources: { alrs: src({ ok: true, data: [] }), senado: src({ ok: false, error: "HTTP 503" }), camara: src({ ok: true, data: [entry("camara", "PL", 1, 2026)] }) },
  });
  const r = await runAgendaCollection(d);
  expect(r).toEqual({ added: 1, changed: 0, removed: 0, failures: [{ house: "senado", error: "HTTP 503" }] });
  expect(upsert).toHaveBeenCalledTimes(1);
  expect(markRemoved).not.toHaveBeenCalled();
  expect(logRun).toHaveBeenCalledTimes(3);
  expect(logRun).toHaveBeenCalledWith("senado", false, "HTTP 503");
  expect(logRun).toHaveBeenCalledWith("camara", true, "1 item(ns) de projetos acompanhados");
});

test("item que sumiu da fonte é marcado como retirado", async () => {
  const { d, markRemoved } = deps({ existing: [{ house: "camara", sourceKey: "camara:1:PL-1-2026", signature: "s", status: "scheduled" }] });
  expect(await runAgendaCollection(d)).toEqual({ added: 0, changed: 0, removed: 1, failures: [] });
  expect(markRemoved).toHaveBeenCalledWith("camara:1:PL-1-2026");
});

test("exceção inesperada numa fonte vira falha daquela Casa", async () => {
  const boom: Source = {
    ...src({ ok: true, data: [] }),
    fetchAgenda: async () => {
      throw new Error("explodiu");
    },
  };
  const { d } = deps({ sources: { alrs: boom, camara: src({ ok: true, data: [] }), senado: src({ ok: true, data: [] }) } });
  expect((await runAgendaCollection(d)).failures).toEqual([{ house: "alrs", error: "explodiu" }]);
});
