// Importa a base de empresas do Representa+ (CSV entregue pela TI) e devolve à fila as que a TI já criou lá.
//
// Uso:
//   npm run importar-empresas -- .data/empresas/representa.csv              (simula: nada é gravado)
//   npm run importar-empresas -- .data/empresas/representa.csv --gravar     (grava)
//   npm run importar-empresas -- --sincronizadas .data/empresas/criadas.csv [--gravar]
//       a TI confirma que criou no Representa+ as empresas da planilha "Empresas para criar no Representa+"
//       (primeira coluna: CNPJ; pode ser a própria planilha baixada); elas saem da fila.
//
// Layout do CSV de empresas (`;` ou `,`, cabeçalho por nome, em qualquer ordem):
//   CNPJ; Razão social; Nome; Cargo; E-mail; Telefone; Município; UF; Projetos acompanhados; Aceite
//   obrigatórias: CNPJ e Razão social. Projetos acompanhados: códigos do CMS separados por "|". Aceite: DD/MM/AAAA.
//
// Pode rodar de novo com um arquivo mais novo: junta, não substitui, e não desfaz o que foi decidido no RelGov.
//   - situação e origem da empresa nunca mudam; nada é apagado;
//   - a pessoa é reconhecida pelo e-mail OU pelo telefone; se os dois mudaram no arquivo, entra como pessoa nova;
//   - o Nome do arquivo só vale para pessoa nova (nome corrigido aqui fica);
//   - o Aceite só vira consentimento onde a pessoa não tem registro naquele canal: revogação vale, e um aceite já
//     registrado não ganha data nova; versão do texto: "representa-termos";
//   - projeto acompanhado só entra onde a empresa não tem interesse registrado.
// CNPJ que o Excel encurtou para 13 dígitos (zero à esquerda) é recuperado; em notação científica, vira erro.
// O relatório completo vai para .data/empresas/relatorio-<data>.txt.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { getDb, type Db } from "@/lib/db";
import { cnpjFromCell, parseCompaniesCsv, type CsvIssue } from "@/lib/import/companies-csv";
import { importCompanies, markRepresentaSynced } from "@/lib/data/mobilization/import";
import { isOrigin } from "@/lib/data/mobilization/companies";

const args = process.argv.slice(2);
const write = args.includes("--gravar");
const valueOf = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const synced = valueOf("--sincronizadas");
const origin = valueOf("--origem") ?? "representa";
const file = synced ?? args.find((a, i) => !a.startsWith("--") && !["--origem", "--sincronizadas"].includes(args[i - 1]));
if (!file || !existsSync(file)) {
  console.error("Informe o arquivo CSV. Ex.: npm run importar-empresas -- .data/empresas/representa.csv [--gravar]");
  process.exit(1);
}
if (!isOrigin(origin) || origin === "demonstracao" || origin === "whatsapp") {
  console.error("--origem aceita representa (padrão) ou manual.");
  process.exit(1);
}

/** UTF-8 (com ou sem BOM); se não for, Latin-1 (CSV salvo pelo Excel em português). */
function readText(path: string): string {
  const buf = readFileSync(path);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

/** Simulação: tudo numa transação desfeita no fim, para os números serem os mesmos da gravação. */
const ROLLBACK = new Error("simulação");
async function run<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const db = getDb();
  if (write) return fn(db);
  let out: T | undefined;
  try {
    await db.transaction(async (tx) => {
      out = await fn(tx as unknown as Db);
      throw ROLLBACK;
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  return out as T;
}

const mode = write ? "GRAVADA" : "SIMULAÇÃO (nada foi gravado; use --gravar)";
const issues = (title: string, list: CsvIssue[]) => (list.length ? ["", `${title} (${list.length})`, ...list.map((e) => `  linha ${e.line}: ${e.message}`)] : []);
let lines: string[];

if (synced) {
  const cnpjs = readText(file)
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.split(/[;,]/)[0].replace(/"/g, "").trim())
    // Cabeçalho e linhas sem número nenhum ficam de fora.
    .filter((c) => /\d/.test(c));
  // Excel: zero à esquerda perdido é recuperado; notação científica, não.
  const cells = cnpjs.map((c) => ({ raw: c, read: cnpjFromCell(c) }));
  const unreadable = cells.flatMap((c) => ("error" in c.read ? [c.read.error] : []));
  const r = await run((db) => markRepresentaSynced(db, cells.flatMap((c) => ("cnpj" in c.read ? [c.read.cnpj] : []))));
  lines = [
    `Empresas criadas no Representa+ — ${mode}`,
    `Arquivo: ${basename(file)}`,
    "",
    `CNPJs no arquivo: ${cnpjs.length}`,
    `Saíram da fila: ${r.matched}`,
    `Não encontrados no RelGov: ${r.notFound.length}`,
    `Inválidos: ${unreadable.length}`,
    ...(r.notFound.length ? ["", "Não encontrados:", ...r.notFound.map((c) => `  ${c}`)] : []),
    ...(unreadable.length ? ["", "Inválidos:", ...unreadable.map((c) => `  ${c}`)] : []),
  ];
} else {
  const parsed = parseCompaniesCsv(readText(file));
  const r = await run((db) => importCompanies(db, parsed.rows, origin));
  lines = [
    `Importação de empresas (origem: ${origin}) — ${mode}`,
    `Arquivo: ${basename(file)}`,
    "",
    `Linhas válidas: ${parsed.rows.length}`,
    `Linhas com erro (fora da importação): ${parsed.errors.length + r.errors.length}`,
    `Empresas novas: ${r.created}`,
    `Empresas que já estavam no RelGov (dados completados): ${r.updated}`,
    `Pessoas de contato: ${r.people}`,
    `Consentimentos novos (aceite do Representa+, e-mail e notificação): ${r.consents}`,
    `Projetos acompanhados novos: ${r.interests}`,
    `Avisos: ${parsed.warnings.length + r.warnings.length}`,
    ...issues("Erros", [...parsed.errors, ...r.errors].sort((a, b) => a.line - b.line)),
    ...issues("Avisos", [...parsed.warnings, ...r.warnings].sort((a, b) => a.line - b.line)),
  ];
}

mkdirSync(".data/empresas", { recursive: true });
const stamp = new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(/[ :]/g, "-");
const reportFile = `.data/empresas/relatorio-${synced ? "sincronizadas-" : ""}${stamp}${write ? "" : "-simulacao"}.txt`;
writeFileSync(reportFile, lines.join("\n") + "\n");
console.log(lines.slice(0, 14).join("\n"));
console.log(`\nRelatório completo: ${reportFile}`);
process.exit(0);
