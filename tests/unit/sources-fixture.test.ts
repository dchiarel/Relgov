import { afterEach, expect, test, vi } from "vitest";
import { sourceFor } from "@/lib/sources";

afterEach(() => vi.unstubAllEnvs());

const explode = (async () => {
  throw new Error("não deveria chamar a rede");
}) as unknown as typeof fetch;

test("com SOURCES_FIXTURE=1 fora de produção, as fontes respondem sem rede", async () => {
  vi.stubEnv("SOURCES_FIXTURE", "1");
  vi.stubEnv("NODE_ENV", "test");
  const s = sourceFor("camara", explode);
  expect(await s.fetchBill({ type: "PL", number: 418, year: 2026 })).toEqual({
    ok: true,
    data: { house: "camara", type: "PL", number: 418, year: 2026, officialId: "fixture-camara-PL-418-2026", summary: "Ementa de teste do PL 418/2026.", author: "Autor de teste" },
  });
  expect(await s.fetchAgenda("2026-11-17", "2026-12-01")).toEqual({ ok: true, data: [] });
  expect(await s.fetchLegislators()).toEqual({ ok: true, data: [] });
});

test("em produção a variável é ignorada", async () => {
  vi.stubEnv("SOURCES_FIXTURE", "1");
  vi.stubEnv("NODE_ENV", "production");
  const r = await sourceFor("camara", explode).fetchBill({ type: "PL", number: 418, year: 2026 });
  expect(r).toEqual({ ok: false, error: "não deveria chamar a rede" });
});
