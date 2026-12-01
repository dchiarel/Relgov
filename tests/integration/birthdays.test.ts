import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { contactParties, contacts, legislators, stakeholders, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import type { Source } from "@/lib/sources/types";
import { listUpcomingBirthdays, setLegislatorBirth, syncBirthdates } from "@/lib/data/birthdays";

const TODAY = "2026-12-01";
const NOW = new Date("2026-12-01T12:00:00Z");
let db: Db;
let ana: User;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false, canApprove: false };
});

let n = 0;
async function leg(house: string, name: string, opts: { state?: string; active?: boolean; birth?: [number, number, number | null] } = {}) {
  const [d, m, y] = opts.birth ?? [null, null, null];
  const [row] = await db
    .insert(legislators)
    .values({ house, officialId: String(++n), name, party: "PX", state: opts.state ?? "RS", active: opts.active ?? true, birthDay: d, birthMonth: m, birthYear: y })
    .returning();
  return row;
}

function fakeSource(dates: Record<string, string | null | "erro">) {
  const calls: string[] = [];
  const src = {
    fetchBirthdate: async (id: string) => {
      calls.push(id);
      const v = dates[id];
      return v === "erro" ? { ok: false as const, error: "HTTP 500" } : { ok: true as const, data: v ?? null };
    },
  } as unknown as Source;
  return { src, calls };
}

test("busca semanal: só Câmara e Senado do RS (ou com contato), sem data ainda; não pergunta de novo por 30 dias", async () => {
  const fed = await leg("camara", "Dep. Federal RS");
  const sen = await leg("senado", "Sen. RS");
  const sp = await leg("camara", "Dep. SP", { state: "SP" });
  const spContato = await leg("camara", "Dep. SP contato", { state: "SP" });
  const semData = await leg("camara", "Dep. Sem data");
  const falha = await leg("senado", "Sen. Falha");
  await leg("camara", "Dep. Já tem", { birth: [1, 1, 1960] });
  await leg("camara", "Dep. Saiu", { active: false });
  await leg("alrs", "Dep. Estadual");
  const [c] = await db.insert(contacts).values({ authorId: ana.id, contactDate: "2026-11-01", content: "x" }).returning();
  await db.insert(contactParties).values({ contactId: c.id, legislatorId: spContato.id });

  const camara = fakeSource({ [fed.officialId]: "1965-02-13", [spContato.officialId]: "1980-12-05", [semData.officialId]: null });
  const senado = fakeSource({ [sen.officialId]: "1972-11-06", [falha.officialId]: "erro" });
  const r = await syncBirthdates(db, { camara: camara.src, senado: senado.src }, NOW);
  expect(r).toEqual({ updated: 3, failed: 1 });
  expect(camara.calls.sort()).toEqual([fed.officialId, spContato.officialId, semData.officialId].sort());
  expect(camara.calls).not.toContain(sp.officialId);

  const [f] = await db.select().from(legislators).where(eq(legislators.id, fed.id));
  expect(f).toMatchObject({ birthDay: 13, birthMonth: 2, birthYear: 1965 });

  // Segunda rodada: quem a fonte não informou fica para daqui a 30 dias; quem falhou é tentado de novo
  const camara2 = fakeSource({});
  const senado2 = fakeSource({ [falha.officialId]: "1950-03-03" });
  expect(await syncBirthdates(db, { camara: camara2.src, senado: senado2.src }, new Date("2026-12-08T12:00:00Z"))).toEqual({ updated: 1, failed: 0 });
  expect(camara2.calls).toEqual([]);
  const camara3 = fakeSource({});
  await syncBirthdates(db, { camara: camara3.src, senado: fakeSource({}).src }, new Date("2027-01-02T12:00:00Z"));
  expect(camara3.calls).toEqual([semData.officialId]);
});

test("data à mão só para deputado estadual, com a mesma validação", async () => {
  const est = await leg("alrs", "Dep. Estadual");
  const fed = await leg("camara", "Dep. Federal");
  expect(await setLegislatorBirth(db, ana, est.id, { birthDay: "7", birthMonth: "12", birthYear: "1975" }, TODAY)).toEqual({ ok: true });
  const [e] = await db.select().from(legislators).where(eq(legislators.id, est.id));
  expect(e).toMatchObject({ birthDay: 7, birthMonth: 12, birthYear: 1975 });
  expect(await setLegislatorBirth(db, ana, est.id, {}, TODAY)).toEqual({ ok: true }); // apagar
  expect((await db.select().from(legislators).where(eq(legislators.id, est.id)))[0].birthDay).toBeNull();
  expect((await setLegislatorBirth(db, ana, est.id, { birthDay: "31", birthMonth: "4" }, TODAY)).ok).toBe(false);
  expect((await setLegislatorBirth(db, ana, fed.id, { birthDay: "1", birthMonth: "1" }, TODAY)).ok).toBe(false);
  expect((await setLegislatorBirth(db, ana, "nao-e-uuid", { birthDay: "1", birthMonth: "1" }, TODAY)).ok).toBe(false);
});

test("aniversariantes: stakeholders e parlamentares do mesmo grupo do Relacionamento", async () => {
  await db.insert(stakeholders).values({ name: "Sec. Ana", role: "Secretária", organization: "Governo", birthDay: 5, birthMonth: 12 });
  await db.insert(stakeholders).values({ name: "Sec. Saiu", role: "Secretário", active: false, birthDay: 2, birthMonth: 12 });
  const est = await leg("alrs", "Dep. Estadual", { birth: [3, 12, 1970] });
  await leg("camara", "Dep. SP", { state: "SP", birth: [4, 12, 1970] });
  await leg("senado", "Sen. RS", { birth: [1, 12, null] });
  await leg("camara", "Dep. Longe", { birth: [1, 6, 1970] });

  const list = await listUpcomingBirthdays(db, ana, TODAY);
  expect(list.map((b) => [b.name, b.inDays, b.turning])).toEqual([
    ["Sen. RS", 0, null],
    ["Dep. Estadual", 2, 56],
    ["Sec. Ana", 4, null],
  ]);
  expect(list[1]).toMatchObject({ href: `/parlamentares/${est.id}`, photo: true, sub: "PX-RS · ALRS" });
  expect(list[2]).toMatchObject({ photo: false, sub: "Secretária · Governo" });
});

test("um erro ao gravar não derruba a rodada inteira", async () => {
  const a = await leg("camara", "Dep. A");
  const b = await leg("camara", "Dep. B");
  const camara = fakeSource({ [a.officialId]: "1965-02-13", [b.officialId]: "1966-03-14" });
  let first = true;
  const flaky = new Proxy(db, {
    get(target, prop, recv) {
      if (prop === "update" && first) {
        first = false;
        return () => {
          throw new Error("falha no banco");
        };
      }
      return Reflect.get(target, prop, recv);
    },
  }) as Db;
  expect(await syncBirthdates(flaky, { camara: camara.src, senado: fakeSource({}).src }, NOW, 1)).toEqual({ updated: 1, failed: 1 });
});
