// Cadastra a equipe de uma vez a partir de uma planilha CSV (separada por ponto e vírgula):
//
//   nome;email;perfil;aprova
//   Fulana de Tal;fulana@fecomercio-rs.org.br;admin;sim
//   Beltrano;beltrano@fecomercio-rs.org.br;equipe;nao
//
// Uso:
//   node --env-file=.env.local scripts/cadastrar-equipe.mjs .data/equipe.csv .data/senhas-provisorias.txt
//
// Quem ainda não tem acesso recebe uma senha provisória (trocada no primeiro acesso). As senhas vão
// só para o arquivo de saída, nunca para a tela: entregue cada uma à pessoa e apague o arquivo.
// Quem já tem acesso tem perfil e permissão de aprovar atualizados, sem mexer na senha.
// Guarde a planilha fora do git (a pasta .data já é ignorada): ela tem os e-mails da equipe.
import { readFileSync, writeFileSync } from "node:fs";
import { hashPassword, suggestPassword } from "./hash-password.mjs";

const [input, output] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url || !input || !output) {
  console.error("Uso: DATABASE_URL=... node scripts/cadastrar-equipe.mjs equipe.csv senhas.txt");
  process.exit(1);
}

const rows = readFileSync(input, "utf8")
  .replace(/^﻿/, "")
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter(Boolean)
  .slice(1)
  .map((line, i) => {
    const [name, email, perfil, aprova] = line.split(";").map((c) => (c ?? "").trim());
    const role = { admin: "admin", administrador: "admin", equipe: "team", team: "team" }[perfil.toLowerCase()];
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !role) throw new Error(`Linha ${i + 2} inválida: ${line}`);
    return { name, email: email.toLowerCase(), role, canApprove: /^(sim|s|yes|1)$/i.test(aprova) };
  });

let query;
let close;
if (url.startsWith("pglite:")) {
  const { PGlite } = await import("@electric-sql/pglite");
  const client = new PGlite(url.slice("pglite:".length));
  query = (sql, params) => client.query(sql, params);
  close = () => client.close();
} else {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url });
  query = (sql, params) => pool.query(sql, params);
  close = () => pool.end();
}

const created = [];
const updated = [];
for (const r of rows) {
  const { rows: had } = await query("select 1 from allowed_emails where email = $1", [r.email]);
  await query(
    `insert into allowed_emails (email, role, can_approve) values ($1, $2, $3)
     on conflict (email) do update set role = $2, can_approve = $3`,
    [r.email, r.role, r.canApprove],
  );
  if (had.length) {
    await query("update users set role = $2, name = $3 where email = $1", [r.email, r.role, r.name]);
    updated.push(r);
    continue;
  }
  const temp = suggestPassword();
  await query(
    `insert into users (email, name, role, password_hash, must_change_password) values ($1, $2, $3, $4, true)
     on conflict (email) do update set name = $2, role = $3, password_hash = $4, must_change_password = true, failed_logins = 0, locked_until = null`,
    [r.email, r.name, r.role, hashPassword(temp)],
  );
  created.push({ ...r, temp });
}
await close();

if (created.length) {
  writeFileSync(
    output,
    ["Senhas provisórias do RelGov Fecomércio-RS. Entregue cada uma à pessoa e apague este arquivo.", "", ...created.map((c) => `${c.name} <${c.email}>: ${c.temp}`), ""].join("\n"),
  );
}
const fmt = (r) => `${r.name} (${r.role === "admin" ? "administrador" : "equipe"}${r.canApprove ? ", aprova notas" : ""})`;
console.log(`Cadastradas: ${created.length}${created.length ? ` — ${created.map(fmt).join("; ")}` : ""}`);
console.log(`Atualizadas: ${updated.length}${updated.length ? ` — ${updated.map(fmt).join("; ")}` : ""}`);
if (created.length) console.log(`Senhas provisórias gravadas em ${output}.`);
