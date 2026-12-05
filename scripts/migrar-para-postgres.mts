// Leva todos os dados do banco deste computador (PGlite) para o PostgreSQL da produção.
//
// 1. Crie o banco vazio no servidor e aplique as migrações nele:
//      DATABASE_URL=postgres://… node scripts/migrate.mjs
// 2. Feche o aplicativo local (o PGlite aceita um processo só) e rode:
//      npx tsx --tsconfig tsconfig.json scripts/migrar-para-postgres.mts pglite:./.data/dev postgres://relgov:SENHA@host:5432/relgov
//
// O destino precisa estar vazio: a cópia é feita numa transação só e conferida tabela por tabela.
// Sessões de login não viajam: cada pessoa entra de novo no endereço novo.
// Para ensaiar sem servidor, o destino pode ser outro PGlite: pglite:./.data/ensaio
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { copyDatabase, type Queryable } from "@/lib/migrate/copy-db";

const [from, to] = process.argv.slice(2);
if (!from?.startsWith("pglite:") || !(to?.startsWith("postgres") || to?.startsWith("pglite:"))) {
  console.error("Uso: migrar-para-postgres.mts pglite:./.data/dev postgres://usuario:senha@host:5432/banco");
  process.exit(1);
}

async function open(url: string): Promise<{ db: Queryable; close: () => Promise<void> }> {
  if (url.startsWith("pglite:")) {
    const db = new PGlite(url.slice("pglite:".length));
    return { db, close: () => db.close() };
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return { db: client as unknown as Queryable, close: () => client.end() };
}

const src = await open(from);
const dst = await open(to);
try {
  const started = Date.now();
  const report = await copyDatabase(src.db, dst.db, (line) => console.log(`  ${line}`));
  const total = report.tables.reduce((n, t) => n + t.copied, 0);
  console.log(`\nCopiadas ${report.tables.length} tabelas, ${total} linhas, conferidas uma a uma, em ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  console.log(`Não copiadas: ${report.skipped.join(", ")} (cada pessoa entra de novo).`);
} catch (e) {
  console.error(`\nNada foi gravado no destino. ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  await src.close();
  await dst.close();
}
