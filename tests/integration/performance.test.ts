import { expect, test, vi } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import { importCms } from "@/lib/data/cms-import";
import { groupProjects } from "@/lib/import/cms/projects";
import type { Resolved } from "@/lib/import/cms/match";

const rows = async (db: Awaited<ReturnType<typeof createTestDb>>, q: ReturnType<typeof sql>) =>
  ((await db.execute(q)) as unknown as { rows: Record<string, unknown>[] }).rows;

// As ligações lidas a cada tela precisam de índice: o Postgres não cria índice para chave estrangeira.
test("índices nas ligações usadas pelas telas e pela busca", async () => {
  const db = await createTestDb();
  const defs = (await rows(db, sql`select indexdef from pg_indexes where schemaname = 'public'`)).map((r) => String(r.indexdef));
  const has = (table: string, cols: string) => defs.some((d) => d.includes(` ON public.${table} `) && d.includes(`(${cols})`));
  expect(has("note_arguments", "version_id, ord")).toBe(true);
  expect(has("contact_bills", "bill_id")).toBe(true);
  expect(has("contact_parties", "contact_id")).toBe(true);
  expect(has("contact_parties", "legislator_id")).toBe(true);
  expect(has("contact_parties", "stakeholder_id")).toBe(true);
  expect(has("contacts", "author_id, created_at")).toBe(true);
  expect(has("contacts", "contact_date")).toBe(true);
  expect(has("agenda_items", "bill_id")).toBe(true);
  expect(has("agenda_items", "starts_at")).toBe(true);
  expect(has("votings", "bill_id")).toBe(true);
  expect(has("votes", "legislator_id")).toBe(true);
});

// Sem estatísticas, o banco achou que havia 1 nota aprovada (eram 759) e a busca levou 17,6 s.
test("a importação gravada deixa as estatísticas do banco atualizadas", async () => {
  const db = await createTestDb();
  const before = await rows(db, sql`select reltuples from pg_class where relname = 'note_arguments'`);
  expect(Number(before[0].reltuples)).toBeLessThan(0); // nunca analisada
  const project = groupProjects([
    { ID_PROJETO: "P1", TIPO: "PL", NUMERO: "10", ANO: "2025", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "CÂMARA DEPUTADOS", EMENTA: "Algo.", "PROJETO FECOMERCIO": "Apoia", TITULO_CLASSE: "Custo", ANALISE_DE_IMPACTO_CLASSE: "Caro" },
  ]);
  await importCms(db, project, {
    write: true,
    exportDate: new Date("2026-07-01T16:49:00-03:00"),
    today: "2026-12-01",
    resolve: vi.fn(async (): Promise<Resolved> => ({ ok: false, reason: "não encontrado" })),
  });
  const after = await rows(db, sql`select reltuples from pg_class where relname = 'note_arguments'`);
  expect(Number(after[0].reltuples)).toBeGreaterThanOrEqual(0);
});
