import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, legislatorPhotos, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { syncLegislators, syncPhotos } from "@/lib/data/legislators";
import { refreshHistory, refreshStaleHistories } from "@/lib/data/timeline";
import { newestFirst, type Source } from "@/lib/sources";

let db: Db;
let ana: User;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
});

const res = (body: string, type: string, init: ResponseInit = {}) => new Response(body, { status: 200, ...init, headers: { "content-type": type, ...(init.headers ?? {}) } });

test("foto só de endereço oficial em https e só formatos de imagem comuns (nada de SVG)", async () => {
  await syncLegislators(db, "camara", [
    { house: "camara", officialId: "1", name: "A", party: "", state: "", photoUrl: "https://www.camara.leg.br/1.jpg" },
    { house: "camara", officialId: "2", name: "B", party: "", state: "", photoUrl: "https://www.camara.leg.br/2.svg" },
    { house: "camara", officialId: "3", name: "C", party: "", state: "", photoUrl: "https://evil.example.com/3.jpg" },
    { house: "camara", officialId: "4", name: "D", party: "", state: "", photoUrl: "http://127.0.0.1:3000/4.jpg" },
    { house: "camara", officialId: "5", name: "E", party: "", state: "", photoUrl: "https://www.camara.leg.br/5.jpg" },
  ]);
  const fetchImpl = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.endsWith("2.svg")) return res("<svg onload=alert(1)>", "image/svg+xml");
    if (u.endsWith("5.jpg")) return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } });
    return res("JPG", "image/jpeg");
  }) as unknown as typeof fetch;
  expect(await syncPhotos(db, fetchImpl)).toEqual({ saved: 1, failed: 4 });
  // endereços fora das Casas nem são pedidos; redirecionamento não é seguido
  const asked = (fetchImpl as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;
  expect(asked.map((c) => String(c[0])).sort()).toEqual(["https://www.camara.leg.br/1.jpg", "https://www.camara.leg.br/2.svg", "https://www.camara.leg.br/5.jpg"]);
  expect(asked.every((c) => c[1].redirect === "manual")).toBe(true);
  expect(await db.select({ t: legislatorPhotos.contentType }).from(legislatorPhotos)).toEqual([{ t: "image/jpeg" }]);
});

test("foto anunciada maior que o limite é recusada antes de baixar", async () => {
  await syncLegislators(db, "senado", [{ house: "senado", officialId: "1", name: "A", party: "", state: "", photoUrl: "https://www.senado.leg.br/1.jpg" }]);
  const fetchImpl = vi.fn(async () => res("x", "image/jpeg", { headers: { "content-length": "50000000" } })) as unknown as typeof fetch;
  expect(await syncPhotos(db, fetchImpl)).toEqual({ saved: 0, failed: 1 });
});

const hist = (events: { at: string; body: string; title: string; text: string }[], status = "Em tramitação") => ({ ok: true as const, data: { status, events } });
const ev = { at: "2026-11-10T10:00:00-03:00", body: "CCJC", title: "Designação de Relator", text: "" };

test("resposta vazia da fonte não apaga a tramitação já guardada", async () => {
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2026, officialId: "9" }).returning();
  const fetchHistory = vi.fn().mockResolvedValueOnce(hist([ev])).mockResolvedValueOnce(hist([], ""));
  const src = { fetchHistory } as unknown as Source;
  await refreshHistory(db, ana, b.id, () => src, new Date("2026-11-18T12:00:00Z"));
  expect(await refreshHistory(db, ana, b.id, () => src, new Date("2026-11-19T12:00:00Z"))).toEqual({ ok: false, error: "A fonte devolveu a tramitação vazia; a anterior foi mantida." });
  const [after] = await db.select().from(bills).where(eq(bills.id, b.id));
  expect(after).toMatchObject({ history: [ev], statusText: "Em tramitação" });
});

test("a fila da rotina começa pelos nunca lidos, e quem falha vai para o fim", async () => {
  const [ok1, bad, novo] = await db
    .insert(bills)
    .values([
      { house: "camara", type: "PL", number: 1, year: 2026, officialId: "1" },
      { house: "camara", type: "PL", number: 2, year: 2026, officialId: "2" },
      { house: "camara", type: "PL", number: 3, year: 2026, officialId: "3" },
    ])
    .returning();
  const asked: string[] = [];
  const src = {
    fetchHistory: vi.fn(async (_r: unknown, id: string) => {
      asked.push(id);
      return id === "2" ? { ok: false as const, error: "HTTP 404" } : hist([ev]);
    }),
  } as unknown as Source;
  // primeira rodada: limite 2 → lê 1 e 2 (2 falha)
  await db.update(bills).set({ historyCheckedAt: new Date("2026-11-01T00:00:00Z") }).where(eq(bills.id, ok1.id));
  await db.update(bills).set({ historyCheckedAt: new Date("2026-11-02T00:00:00Z") }).where(eq(bills.id, bad.id));
  await refreshStaleHistories(db, () => src, new Date("2026-11-18T12:00:00Z"), 2);
  expect(asked).toEqual(["3", "1"]); // o nunca lido (3) vem antes
  asked.length = 0;
  await refreshStaleHistories(db, () => src, new Date("2026-11-19T12:00:00Z"), 1);
  expect(asked).toEqual(["2"]);
  asked.length = 0;
  await refreshStaleHistories(db, () => src, new Date("2026-11-20T12:00:00Z"), 1);
  expect(asked).not.toEqual(["2"]); // a falha de ontem foi para o fim da fila
  expect(novo.id).toBeTruthy();
});

test("a rotina para no prazo combinado", async () => {
  await db.insert(bills).values([1, 2, 3].map((n) => ({ house: "camara", type: "PL", number: n, year: 2026, officialId: String(n) })));
  const src = { fetchHistory: vi.fn(async () => hist([ev])) } as unknown as Source;
  const r = await refreshStaleHistories(db, () => src, new Date("2026-11-18T12:00:00Z"), 50, Date.now() - 1);
  expect(r).toEqual({ updated: 0, failed: 0 });
});

test("andamento com data ilegível é descartado em vez de quebrar a tela", () => {
  expect(newestFirst([ev, { ...ev, at: "30/03/2026T00:00:00-03:00" }, { ...ev, at: "2026-11-12T10:00:00-03:00" }]).map((e) => e.at)).toEqual([
    "2026-11-12T10:00:00-03:00",
    "2026-11-10T10:00:00-03:00",
  ]);
});
