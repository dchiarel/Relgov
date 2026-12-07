// Importa a exportação de projetos do CMS antigo (STG_FATO_RELGOV_PROJETOS_*.csv).
//
// Uso:
//   npm run importar-cms -- .data/cms/STG_FATO_RELGOV_PROJETOS_202607011649.csv            (simula)
//   npm run importar-cms -- .data/cms/STG_FATO_RELGOV_PROJETOS_202607011649.csv --gravar   (grava)
//   … --data 2026-07-01   (data da exportação, se o nome do arquivo não trouxer)
//
// Só acrescenta: pode rodar de novo com uma exportação mais nova para trazer o que faltou.
// Projetos sem Casa definida (CONGRESSO ou vazio) são procurados nas fontes oficiais; as respostas
// ficam em .data/cms/casas.json para a próxima rodada não repetir as consultas.
// O relatório vai para .data/cms/relatorio-<data>.txt.
//
// Projetos criados depois da exportação completa: no CMS, Projetos & Ações → Visão "Por Projeto" →
// botão XLS (uma planilha por casa; filtre também o status se sair vazia) e junte com
//   … --lista <pasta das planilhas>
// Entram só os que o CSV não tem, sem nota (a lista não traz nota nem responsável).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { getDb } from "@/lib/db";
import { importCms, type ImportReport } from "@/lib/data/cms-import";
import { parseCsv } from "@/lib/import/cms/csv";
import { groupProjects, planFor, type CmsProject } from "@/lib/import/cms/projects";
import { mergeProjectList, parseProjectList } from "@/lib/import/cms/project-list";
import { readXlsxRows } from "@/lib/import/cms/xlsx";
import { housesFor, resolveHouse, type Resolved } from "@/lib/import/cms/match";
import { todayInSaoPaulo } from "@/lib/dates";
import { sourceFor } from "@/lib/sources";
import { newestFirst } from "@/lib/sources/types";

const args = process.argv.slice(2);
const valueOf = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const file = args.find((a, i) => !a.startsWith("--") && !["--data", "--lista"].includes(args[i - 1]));
const listDir = valueOf("--lista");
if (listDir !== undefined && !existsSync(listDir)) {
  console.error(`Pasta da lista não encontrada: ${listDir}`);
  process.exit(1);
}
const write = args.includes("--gravar");
const dateArg = args[args.indexOf("--data") + 1];
if (!file || !existsSync(file)) {
  console.error("Informe o arquivo CSV exportado do CMS. Ex.: npm run importar-cms -- .data/cms/STG_FATO_RELGOV_PROJETOS_….csv");
  process.exit(1);
}

const m = /_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\.csv$/i.exec(basename(file));
const exportDate = args.includes("--data")
  ? new Date(`${dateArg}T12:00:00-03:00`)
  : m
    ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00-03:00`)
    : null;
if (!exportDate || Number.isNaN(exportDate.getTime())) {
  console.error("Não achei a data da exportação no nome do arquivo. Use --data AAAA-MM-DD.");
  process.exit(1);
}

mkdirSync(".data/cms", { recursive: true });
const cacheFile = ".data/cms/casas.json";
const cache: Record<string, Resolved> = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

let asked = 0;
async function resolve(p: CmsProject): Promise<Resolved> {
  const key = `${p.houseText}|${p.type} ${p.number}/${p.year}`;
  // "Ambíguo" de rodadas antigas é consultado de novo: agora o último andamento desempata.
  if (cache[key] && !(cache[key].ok === false && cache[key].reason === "ambíguo")) return cache[key];
  const r = await resolveHouse(
    p,
    housesFor(p.houseText),
    async (house, ref) => {
      await pause(300);
      return sourceFor(house).fetchBill(ref);
    },
    async (bill) => {
      await pause(300);
      const h = await sourceFor(bill.house).fetchHistory?.(bill, bill.officialId);
      return h?.ok ? (newestFirst(h.data.events)[0]?.at ?? null) : null;
    },
  );
  // "Fonte indisponível" não é guardado: a próxima rodada tenta de novo.
  if (r.ok || r.reason !== "fonte indisponível") {
    cache[key] = r;
    writeFileSync(cacheFile, JSON.stringify(cache));
  }
  if (++asked % 25 === 0) console.log(`  ${asked} projetos procurados nas fontes…`);
  return r;
}

const fromCsv = groupProjects(parseCsv(readFileSync(file, "utf8")));
const listed = listDir
  ? readdirSync(listDir)
      .filter((f) => f.toLowerCase().endsWith(".xlsx"))
      .flatMap((f) => parseProjectList(readXlsxRows(readFileSync(join(listDir, f)))))
  : [];
const projects = mergeProjectList(fromCsv, listed);
if (listDir) console.log(`Lista: ${listed.length} projetos, ${projects.length - fromCsv.length} que o CSV não tem.`);
console.log(`${projects.length} projetos no arquivo. ${write ? "GRAVANDO" : "Simulando (nada será gravado)"}…`);

// Antes de abrir o banco: procura nas fontes, 4 projetos por vez, os que não têm Casa definida.
const pending = projects.filter((p) => {
  const plan = planFor(p);
  return plan.kind === "bill" && plan.house === null;
});
console.log(`${pending.length} projetos sem Casa definida serão procurados nas fontes (os já procurados vêm do cache).`);
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < pending.length) await resolve(pending[next++]);
  }),
);
const report = await importCms(getDb(), projects, { write, exportDate, today: todayInSaoPaulo(), resolve });

function render(r: ImportReport): string {
  const c = r.counts;
  const out = [
    `Importação do CMS — ${write ? "GRAVADA" : "SIMULAÇÃO (nada foi gravado)"}`,
    `Arquivo: ${basename(file!)} · exportação de ${exportDate!.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    "",
    `Projetos no arquivo: ${projects.length}`,
    `Novos acompanhados: ${c.tracked}`,
    `Novos não acompanhados (encerrados, como arquivo): ${c.untracked}`,
    `Novos projetos MAN: ${c.manual}`,
    `Já estavam no RelGov: ${c.alreadyThere}`,
    `Fora (pulados ou sem Casa): ${c.skipped}`,
    `Notas importadas: ${c.notes} (${c.arguments} argumentos)`,
    `Responsáveis definidos: ${c.owners}`,
  ];
  const groups = new Map<string, string[]>();
  for (const l of r.lines) {
    const kind = l.issue.split(":")[0];
    const list = groups.get(kind) ?? [];
    list.push(`  ${l.label} [${l.cmsId}] — ${l.issue}`);
    groups.set(kind, list);
  }
  for (const [kind, list] of groups) out.push("", `${kind} (${list.length})`, ...list);
  return out.join("\n") + "\n";
}

const stamp = new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(/[ :]/g, "-");
const reportFile = `.data/cms/relatorio-${stamp}${write ? "" : "-simulacao"}.txt`;
const text = render(report);
writeFileSync(reportFile, text);
console.log(text.split("\n").slice(0, 12).join("\n"));
console.log(`Relatório completo: ${reportFile}`);
process.exit(0);
