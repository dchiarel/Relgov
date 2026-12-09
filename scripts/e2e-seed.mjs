// Prepara um banco novo para o teste de ponta a ponta: migra, cria um usuário com sessão
// e um parlamentar. Grava o valor do cookie de sessão em .data/e2e-session.txt.
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { hashPassword } from "./hash-password.mjs";

const dir = "./.data/e2e";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const client = new PGlite(dir);
await migrate(drizzle(client), { migrationsFolder: "./db/migrations" });

const email = "e2e@fecomercio-rs.org.br";
await client.query("insert into allowed_emails (email, role) values ($1, 'admin')", [email]);
const { rows } = await client.query("insert into users (email, name, role) values ($1, 'Equipe E2E', 'admin') returning id", [email]);
const session = randomBytes(32).toString("base64url");
await client.query("insert into sessions (id_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [
  createHash("sha256").update(session).digest("hex"),
  rows[0].id,
]);
await client.query("insert into legislators (house, official_id, name, party, state) values ('alrs', '9001', 'Deputada Teste Fulana', 'PX', 'RS'), ('alrs', '9002', 'Deputado Teste Beltrano', 'PY', 'RS')");

// Pessoa recém-cadastrada, com senha provisória, para o teste de login.
const nova = "nova@fecomercio-rs.org.br";
await client.query("insert into allowed_emails (email, role) values ($1, 'team')", [nova]);
await client.query("insert into users (email, name, role, password_hash, must_change_password) values ($1, 'Pessoa Nova', 'team', $2, true)", [
  nova,
  hashPassword("provisoria-e2e-123"),
]);
// Segunda pessoa, com permissão de aprovar notas técnicas, também com sessão aberta.
const aprova = "aprova@fecomercio-rs.org.br";
await client.query("insert into allowed_emails (email, role, can_approve) values ($1, 'team', true)", [aprova]);
const ap = await client.query("insert into users (email, name, role) values ($1, 'Aprovadora E2E', 'team') returning id", [aprova]);
const sessionAprova = randomBytes(32).toString("base64url");
await client.query("insert into sessions (id_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [
  createHash("sha256").update(sessionAprova).digest("hex"),
  ap.rows[0].id,
]);
// Mobilização: um projeto e três empresas com consentimento de e-mail e interesse nele.
const bill = await client.query(
  "insert into bills (house, type, number, year, summary) values ('camara', 'PL', 4242, 2026, 'Projeto de teste da mobilização') returning id",
);
await client.query("insert into consent_texts (version, body) values ('representa-termos', 'Termos do Representa+ (teste).') on conflict do nothing");
const cnpjs = ["11222333000181", "11444777000161", "45997418000153"];
for (let i = 0; i < cnpjs.length; i++) {
  const c = await client.query(
    "insert into companies (cnpj, legal_name, city, uf, status, origin) values ($1, $2, 'Porto Alegre', 'RS', 'confirmado', 'representa') returning id",
    [cnpjs[i], `Empresa Mobilização ${i + 1} Ltda`],
  );
  const person = await client.query(
    "insert into company_people (company_id, name, email, origin) values ($1, $2, $3, 'representa') returning id",
    [c.rows[0].id, `Pessoa Mobilização ${i + 1}`, `mob${i + 1}@exemplo.org.br`],
  );
  await client.query("insert into consents (person_id, channel, granted, source, text_version) values ($1, 'email', true, 'representa', 'representa-termos')", [person.rows[0].id]);
  await client.query("insert into bill_interests (company_id, bill_id, following, stance, relevance, source) values ($1, $2, true, 'apoia', 4, 'representa')", [c.rows[0].id, bill.rows[0].id]);
}
await client.close();
writeFileSync("./.data/e2e-session.txt", session);
writeFileSync("./.data/e2e-session-aprova.txt", sessionAprova);
console.log("Banco de teste pronto.");
