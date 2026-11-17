// Aplica as migrações de db/migrations no banco de DATABASE_URL.
// Uso: node --env-file=.env.local scripts/migrate.mjs
//      node --env-file=.env.local scripts/migrate.mjs --allow admin@exemplo.org   (autoriza um administrador)
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL não definida.");
  process.exit(1);
}
const folder = { migrationsFolder: "./db/migrations" };
const allowIdx = process.argv.indexOf("--allow");
const allow = allowIdx > -1 ? process.argv[allowIdx + 1]?.trim().toLowerCase() : null;
const ALLOW_SQL = "insert into allowed_emails (email, role) values ($1, 'admin') on conflict (email) do update set role = 'admin'";

if (url.startsWith("pglite:")) {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = url.slice("pglite:".length);
  (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  await migrate(drizzle(client), folder);
  if (allow) await client.query(ALLOW_SQL, [allow]);
  await client.close();
} else {
  const { default: pg } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const pool = new pg.Pool({ connectionString: url });
  await migrate(drizzle(pool), folder);
  if (allow) await pool.query(ALLOW_SQL, [allow]);
  await pool.end();
}
console.log("Migrações aplicadas." + (allow ? ` Administrador autorizado: ${allow}` : ""));
