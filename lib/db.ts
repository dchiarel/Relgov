import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/** Tipo comum à conexão de produção (pg) e à embutida (PGlite), usada em testes e no desenvolvimento local. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Guardado em globalThis para sobreviver ao recarregamento de módulos do `next dev`.
const holder = globalThis as unknown as { __acompanhaDb?: Db };

/**
 * DATABASE_URL:
 * - `postgres://…`  → PostgreSQL (produção, na VPS);
 * - `pglite:./pasta` → Postgres embutido em arquivo, sem instalar nada (desenvolvimento local).
 */
export function getDb(): Db {
  if (!holder.__acompanhaDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não definida.");
    holder.__acompanhaDb = url.startsWith("pglite:")
      ? (drizzlePglite(new PGlite(url.slice("pglite:".length)), { schema }) as unknown as Db)
      : (drizzlePg(new Pool({ connectionString: url }), { schema }) as unknown as Db);
  }
  return holder.__acompanhaDb;
}
