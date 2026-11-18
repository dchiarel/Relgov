import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { legislatorPhotos, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { getCommittees, getLegislatorPhoto, syncLegislators, syncPhotos } from "@/lib/data/legislators";
import type { Source } from "@/lib/sources";

let db: Db;
let ana: User;
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  await syncLegislators(db, "camara", [
    { house: "camara", officialId: "1", name: "Dep. A", party: "P", state: "RS", photoUrl: "https://www.camara.leg.br/foto/1.jpg", email: "a@camara.leg.br" },
    { house: "camara", officialId: "2", name: "Dep. B", party: "P", state: "RS", photoUrl: "https://www.camara.leg.br/foto/2.jpg" },
    { house: "camara", officialId: "3", name: "Dep. C", party: "P", state: "RS" },
  ]);
});

const img = (body: Uint8Array | string, type = "image/jpeg", status = 200) => new Response(body as BodyInit, { status, headers: { "content-type": type } });

test("baixa as fotos que faltam; foto que não é imagem não é guardada", async () => {
  const fetchImpl = vi.fn(async (url: string | URL | Request) => (String(url).endsWith("1.jpg") ? img(JPG) : img("<html>", "text/html"))) as unknown as typeof fetch;
  expect(await syncPhotos(db, fetchImpl)).toEqual({ saved: 1, failed: 1 });
  const [a] = await db.select().from(legislators).where(eq(legislators.officialId, "1"));
  expect(a.email).toBe("a@camara.leg.br");
  const photo = await getLegislatorPhoto(db, ana, a.id);
  expect(photo?.contentType).toBe("image/jpeg");
  expect(new Uint8Array(photo!.data)).toEqual(JPG);
  // Na próxima rodada, só tenta de novo quem falhou
  expect(await syncPhotos(db, fetchImpl)).toEqual({ saved: 0, failed: 1 });
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

test("foto trocada na fonte é baixada de novo", async () => {
  const fetchImpl = vi.fn(async () => img(JPG)) as unknown as typeof fetch;
  await syncPhotos(db, fetchImpl);
  await syncLegislators(db, "camara", [{ house: "camara", officialId: "1", name: "Dep. A", party: "P", state: "RS", photoUrl: "https://www.camara.leg.br/foto/1-nova.jpg" }]);
  expect(await syncPhotos(db, fetchImpl)).toEqual({ saved: 1, failed: 0 });
  expect((await db.select().from(legislatorPhotos)).map((p) => p.sourceUrl).sort()).toEqual(["https://www.camara.leg.br/foto/1-nova.jpg", "https://www.camara.leg.br/foto/2.jpg"]);
});

test("comissões ficam guardadas por 7 dias; falha da fonte devolve o que havia", async () => {
  const [a] = await db.select().from(legislators).where(eq(legislators.officialId, "1"));
  const fetchCommittees = vi.fn(async () => ({ ok: true as const, data: [{ acronym: "CFT", name: "Comissão de Finanças e Tributação", role: "Titular" }] }));
  const src = { fetchCommittees } as unknown as Source;
  const now = new Date("2026-11-18T12:00:00Z");
  expect(await getCommittees(db, ana, a.id, () => src, now)).toEqual({ list: [{ acronym: "CFT", name: "Comissão de Finanças e Tributação", role: "Titular" }], supported: true });
  await getCommittees(db, ana, a.id, () => src, new Date("2026-11-20T12:00:00Z"));
  expect(fetchCommittees).toHaveBeenCalledTimes(1);
  fetchCommittees.mockResolvedValueOnce({ ok: false, error: "HTTP 503" } as never);
  expect((await getCommittees(db, ana, a.id, () => src, new Date("2026-12-01T12:00:00Z"))).list).toHaveLength(1);
  expect(await getCommittees(db, ana, a.id, () => ({}) as Source, now)).toEqual({ list: [], supported: false });
});
