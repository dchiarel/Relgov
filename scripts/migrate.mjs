// Aplica as migrações de db/migrations no banco de DATABASE_URL.
//
// Uso:
//   node --env-file=.env.local scripts/migrate.mjs
//   node --env-file=.env.local scripts/migrate.mjs --admin email@exemplo.org --name "Nome"
//
// Com --admin, autoriza a pessoa como administradora e define uma senha provisória, mostrada
// uma única vez aqui. Ela troca a senha no primeiro acesso. Serve também para recuperar o
// acesso de um administrador que esqueceu a senha.
import { hashPassword, suggestPassword } from "./hash-password.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL não definida.");
  process.exit(1);
}
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const folder = { migrationsFolder: "./db/migrations" };
const admin = arg("--admin")?.trim().toLowerCase();
const name = arg("--name")?.trim() || admin?.split("@")[0];
if (process.argv.includes("--allow")) {
  console.error("A opção --allow foi trocada por --admin email --name \"Nome\".");
  process.exit(1);
}

let query;
let close;
if (url.startsWith("pglite:")) {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = url.slice("pglite:".length);
  (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  await migrate(drizzle(client), folder);
  query = (sql, params) => client.query(sql, params);
  close = () => client.close();
} else {
  const { default: pg } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const pool = new pg.Pool({ connectionString: url });
  await migrate(drizzle(pool), folder);
  query = (sql, params) => pool.query(sql, params);
  close = () => pool.end();
}
console.log("Migrações aplicadas.");

if (admin) {
  const temp = suggestPassword();
  await query("insert into allowed_emails (email, role) values ($1, 'admin') on conflict (email) do update set role = 'admin'", [admin]);
  await query(
    `insert into users (email, name, role, password_hash, must_change_password)
     values ($1, $2, 'admin', $3, true)
     on conflict (email) do update set role = 'admin', password_hash = $3, must_change_password = true, failed_logins = 0, locked_until = null`,
    [admin, name, hashPassword(temp)],
  );
  await query("delete from sessions where user_id = (select id from users where email = $1)", [admin]);
  console.log(`\nAdministrador: ${admin}\nSenha provisória: ${temp}\n(será pedida a troca no primeiro acesso; esta senha não fica gravada em lugar nenhum)`);
}
await close();
