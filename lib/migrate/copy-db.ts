/**
 * Copia todos os dados de um banco para outro com o mesmo esquema (o PGlite deste computador para o
 * PostgreSQL da produção). Cada valor viaja como texto e é convertido de volta no destino com o
 * tipo da coluna: datas, fotos (bytea) e tramitações (jsonb) chegam idênticos.
 */

/** O que PGlite e o Client do `pg` têm em comum. */
export type Queryable = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };

export type CopyReport = { tables: { table: string; source: number; copied: number }[]; skipped: string[] };

/** Sessões de login não viajam: quem usa entra de novo no endereço novo. */
const SKIP = new Set(["sessions", "__drizzle_migrations"]);
const BATCH = 100;

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

async function tables(db: Queryable): Promise<string[]> {
  return (await db.query<{ t: string }>(`select tablename t from pg_tables where schemaname = 'public' order by tablename`)).rows.map((r) => r.t);
}

/** Ordem em que as tabelas podem ser preenchidas sem ferir chave estrangeira. */
async function fillOrder(db: Queryable, names: string[]): Promise<string[]> {
  const deps = (
    await db.query<{ child: string; parent: string }>(`
      select c.relname child, p.relname parent
      from pg_constraint k
      join pg_class c on c.oid = k.conrelid
      join pg_class p on p.oid = k.confrelid
      join pg_namespace n on n.oid = c.relnamespace
      where k.contype = 'f' and n.nspname = 'public' and c.relname <> p.relname`)
  ).rows;
  const pending = new Set(names);
  const order: string[] = [];
  while (pending.size) {
    const ready = [...pending].filter((t) => !deps.some((d) => d.child === t && pending.has(d.parent)));
    if (ready.length === 0) throw new Error(`Ciclo de chaves estrangeiras entre: ${[...pending].join(", ")}`);
    for (const t of ready.sort()) {
      order.push(t);
      pending.delete(t);
    }
  }
  return order;
}

async function columns(db: Queryable, table: string) {
  return (
    await db.query<{ name: string; type: string }>(
      `select a.attname as name, format_type(a.atttypid, a.atttypmod) as type
       from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = $1 and a.attnum > 0 and not a.attisdropped
       order by a.attnum`,
      [table],
    )
  ).rows;
}

async function count(db: Queryable, table: string): Promise<number> {
  return Number((await db.query<{ n: string | number }>(`select count(*) as n from ${quote(table)}`)).rows[0].n);
}

export async function copyDatabase(src: Queryable, dst: Queryable, log: (line: string) => void = () => {}): Promise<CopyReport> {
  const srcTables = (await tables(src)).filter((t) => !SKIP.has(t));
  const dstTables = new Set(await tables(dst));
  const missing = srcTables.filter((t) => !dstTables.has(t));
  if (missing.length) throw new Error(`O destino não tem as tabelas ${missing.join(", ")}. Aplique as migrações nele antes (scripts/migrate.mjs).`);
  for (const t of srcTables) {
    if ((await count(dst, t)) > 0) throw new Error(`O destino já tem dados (tabela ${t}). A cópia só vai para um banco recém-criado.`);
  }

  const order = await fillOrder(src, srcTables);
  const report: CopyReport = { tables: [], skipped: [...SKIP].filter((t) => t !== "__drizzle_migrations") };
  await dst.query("begin");
  try {
    for (const table of order) {
      const cols = await columns(src, table);
      const dstCols = new Set((await columns(dst, table)).map((c) => c.name));
      const absent = cols.filter((c) => !dstCols.has(c.name));
      if (absent.length) throw new Error(`Coluna ${table}.${absent[0].name} não existe no destino: as migrações dos dois bancos são diferentes.`);
      const select = `select ${cols.map((c) => `${quote(c.name)}::text as ${quote(c.name)}`).join(", ")} from ${quote(table)}`;
      const rows = (await src.query<Record<string, string | null>>(select)).rows;
      for (let i = 0; i < rows.length; i += BATCH) {
        const chunk = rows.slice(i, i + BATCH);
        const params: (string | null)[] = [];
        const values = chunk
          // Parâmetro sempre como texto, convertido para o tipo da coluna dentro do banco.
          .map((r) => `(${cols.map((c) => (params.push(r[c.name]), `($${params.length}::text)::${c.type}`)).join(", ")})`)
          .join(", ");
        await dst.query(`insert into ${quote(table)} (${cols.map((c) => quote(c.name)).join(", ")}) values ${values}`, params);
      }
      const copied = await count(dst, table);
      report.tables.push({ table, source: rows.length, copied });
      log(`${table}: ${copied}`);
      if (copied !== rows.length) throw new Error(`Tabela ${table}: ${rows.length} na origem, ${copied} no destino.`);
    }
    await dst.query("commit");
  } catch (e) {
    await dst.query("rollback");
    throw e;
  }
  await dst.query("analyze");
  return report;
}
