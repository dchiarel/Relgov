import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, noteArguments, noteVersions, users } from "@/db/schema";
import { importCms, type ImportOptions } from "@/lib/data/cms-import";
import { groupProjects } from "@/lib/import/cms/projects";
import type { Resolved } from "@/lib/import/cms/match";

let db: Db;
let jessica: string;

beforeEach(async () => {
  db = await createTestDb();
  [{ id: jessica }] = await db.insert(users).values({ email: "j@x.org", name: "Jéssica Oliveira", role: "team" }).returning();
});

const row = (o: Record<string, string> = {}): Record<string, string> => ({
  ID_PROJETO: "P1",
  TIPO: "PL",
  NUMERO: "10",
  ANO: "2025",
  STATUS: "TRAMITANDO",
  "CASA LEGISLATIVA": "CÂMARA DEPUTADOS",
  EMENTA: "Dispõe sobre algo.",
  "PROJETO FECOMERCIO": "",
  TITULO_PROJETO: "",
  ...o,
});

const opts = (o: Partial<ImportOptions> = {}): ImportOptions => ({
  write: true,
  exportDate: new Date("2026-07-01T16:49:00-03:00"),
  today: "2026-12-01",
  resolve: vi.fn(async (): Promise<Resolved> => ({ ok: false, reason: "não encontrado" })),
  ...o,
});

const noted = [
  row({ "PROJETO FECOMERCIO": "Não Apoia", TITULO_PROJETO: "Escala 6x1", RESUMO: "<p>Resumo</p>", ARGUMENTACAO_INICIAL: "Início", TITULO_CLASSE: "Custo", ANALISE_DE_IMPACTO_CLASSE: "<p>Caro</p>", ASSESSOR_RESPONSAVEL: "JESSICA MACIEL OLIVEIRA" }),
  row({ TITULO_CLASSE: "Emprego", ANALISE_DE_IMPACTO_CLASSE: "Menos vagas" }),
];

test("projeto em tramitação entra acompanhado, com responsável, posição e nota importada", async () => {
  const r = await importCms(db, groupProjects(noted), opts());
  expect(r.counts).toMatchObject({ tracked: 1, notes: 1, arguments: 3, owners: 1 });
  const [b] = await db.select().from(bills);
  expect(b).toMatchObject({ house: "camara", type: "PL", number: 10, year: 2025, cmsId: "P1", nickname: "Escala 6x1", tracked: true, ownerId: jessica, position: "contra", summary: "Dispõe sobre algo." });
  const [n] = await db.select().from(noteVersions);
  expect(n).toMatchObject({ billId: b.id, version: 1, status: "approved", source: "cms", shortName: "Escala 6x1", summary: "Resumo", position: "contra", approvedBy: null });
  expect(n.approvedAt?.toISOString()).toBe("2026-07-01T19:49:00.000Z");
  const args = await db.select().from(noteArguments).where(eq(noteArguments.versionId, n.id)).orderBy(noteArguments.ord);
  expect(args.map((a) => [a.title, a.body])).toEqual([
    ["Argumentação inicial", "Início"],
    ["Custo", "Caro"],
    ["Emprego", "Menos vagas"],
  ]);
});

test("encerrado com nota entra não acompanhado; sem nota fica fora", async () => {
  const r = await importCms(
    db,
    groupProjects([row({ STATUS: "ARQUIVADO", "PROJETO FECOMERCIO": "Apoia" }), row({ ID_PROJETO: "P2", NUMERO: "11", STATUS: "APROVADO" })]),
    opts(),
  );
  expect(r.counts).toMatchObject({ tracked: 0, untracked: 1, skipped: 1 });
  expect(r.lines).toContainEqual({ cmsId: "P2", label: "PL 11/2025", issue: "pulado: encerrado sem nota" });
  expect((await db.select().from(bills)).map((b) => b.tracked)).toEqual([false]);
});

test("projetos manuais recebem MAN sequencial do ano e esfera presumida vai para o relatório", async () => {
  const r = await importCms(
    db,
    groupProjects([
      row({ ID_PROJETO: "M1", TIPO: "INFRAESTRUTURA", "CASA LEGISLATIVA": "", TITULO_PROJETO: "Conclusão da BR 392", EMENTA: "Obra longa." }),
      row({ ID_PROJETO: "M2", TIPO: "EXECUTIVO", NUMERO: "0", "CASA LEGISLATIVA": "", TITULO_PROJETO: "GIA Simples" }),
    ]),
    opts(),
  );
  expect(r.counts.manual).toBe(2);
  const rows = await db.select().from(bills).orderBy(bills.number);
  expect(rows.map((b) => [b.type, b.number, b.year, b.manualKind, b.manualSphere, b.summary, b.description])).toEqual([
    ["MAN", 1, 2026, "infraestrutura", null, "Conclusão da BR 392", "Obra longa."],
    ["MAN", 2, 2026, "executivo", "estadual", "GIA Simples", "Dispõe sobre algo."],
  ]);
  expect(r.lines).toContainEqual(expect.objectContaining({ cmsId: "M2", issue: "esfera presumida: estadual" }));
});

test("Congresso é resolvido pelas fontes; o não resolvido não grava e aparece no relatório", async () => {
  const resolve = vi.fn(async (p: { cmsId: string }): Promise<Resolved> =>
    p.cmsId === "C1" ? { ok: true, house: "senado", officialId: "s-1", summary: "Ementa oficial.", author: "Sen. X" } : { ok: false, reason: "ambíguo" },
  );
  const r = await importCms(
    db,
    groupProjects([row({ ID_PROJETO: "C1", "CASA LEGISLATIVA": "CONGRESSO" }), row({ ID_PROJETO: "C2", NUMERO: "12", "CASA LEGISLATIVA": "CONGRESSO" })]),
    opts({ resolve }),
  );
  expect(resolve).toHaveBeenCalledTimes(2);
  expect(await db.select({ h: bills.house, o: bills.officialId, s: bills.summary, a: bills.author }).from(bills)).toEqual([{ h: "senado", o: "s-1", s: "Ementa oficial.", a: "Sen. X" }]);
  expect(r.lines).toContainEqual({ cmsId: "C2", label: "PL 12/2025", issue: "Casa não identificada: ambíguo" });
});

test("responsável fora da equipe vai para o relatório", async () => {
  const r = await importCms(db, groupProjects([row({ ASSESSOR_RESPONSAVEL: "ANGELO CURTINAZ SCHMITT" })]), opts());
  expect(r.lines).toContainEqual(expect.objectContaining({ issue: "responsável fora da equipe: ANGELO CURTINAZ SCHMITT" }));
  expect((await db.select().from(bills))[0].ownerId).toBeNull();
});

test("texto acima do limite é cortado e avisado", async () => {
  const r = await importCms(db, groupProjects([row({ "PROJETO FECOMERCIO": "Apoia", RESUMO: "a".repeat(4100) })]), opts());
  const [n] = await db.select().from(noteVersions);
  expect(n.summary.length).toBeLessThanOrEqual(4000);
  expect(n.summary.endsWith("[…]")).toBe(true);
  expect(r.lines).toContainEqual(expect.objectContaining({ issue: "texto cortado: resumo" }));
});

test("simulação não grava nada e dá o mesmo relatório", async () => {
  const dry = await importCms(db, groupProjects(noted), opts({ write: false }));
  expect(await db.select().from(bills)).toEqual([]);
  const real = await importCms(db, groupProjects(noted), opts());
  expect(dry).toEqual(real);
});

test("segunda rodada com o mesmo arquivo não acrescenta nada", async () => {
  await importCms(db, groupProjects(noted), opts());
  const again = await importCms(db, groupProjects(noted), opts());
  expect(again.counts).toMatchObject({ tracked: 0, untracked: 0, manual: 0, notes: 0, arguments: 0, owners: 0, alreadyThere: 1 });
  expect(await db.select().from(bills)).toHaveLength(1);
  expect(await db.select().from(noteVersions)).toHaveLength(1);
});

test("projeto cadastrado à mão: recebe o código do CMS e mantém nota, responsável e posição próprios", async () => {
  const [mine] = await db.insert(users).values({ email: "m@x.org", name: "Marcia Lang", role: "team" }).returning();
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: 10, year: 2025, ownerId: mine.id, position: "favor" }).returning();
  await db.insert(noteVersions).values({ billId: b.id, version: 1, status: "approved", shortName: "Própria", approvedAt: new Date() });
  const r = await importCms(db, groupProjects(noted), opts());
  expect(r.counts).toMatchObject({ alreadyThere: 1, notes: 0, owners: 0 });
  const [after] = await db.select().from(bills);
  expect(after).toMatchObject({ cmsId: "P1", ownerId: mine.id, position: "favor" });
  expect((await db.select().from(noteVersions)).map((n) => n.shortName)).toEqual(["Própria"]);
});

test("projeto existente sem responsável nem nota recebe os do CMS numa rodada posterior", async () => {
  await importCms(db, groupProjects([row()]), opts());
  const r = await importCms(db, groupProjects(noted), opts());
  expect(r.counts).toMatchObject({ alreadyThere: 1, notes: 1, owners: 1 });
  expect((await db.select().from(bills))[0]).toMatchObject({ ownerId: jessica, position: "contra" });
});

test("dois códigos do CMS para o mesmo projeto: o segundo vai ao relatório como duplicado", async () => {
  const r = await importCms(db, groupProjects([row({ ID_PROJETO: "D1" }), row({ ID_PROJETO: "D2", "PROJETO FECOMERCIO": "Apoia" })]), opts());
  expect(r.lines).toContainEqual({ cmsId: "D2", label: "PL 10/2025", issue: "duplicado de D1" });
  expect(await db.select().from(bills)).toHaveLength(1);
});
