// Importa as ações do CMS antigo (tela Projetos & Ações → Visão "Por Ação" → botão XLS).
//
// No CMS, exporte uma planilha por casa (o botão sem filtro sai vazio) e dê a cada arquivo o nome
// da casa: senado.xlsx, camara.xlsx, assembleia.xlsx, congresso.xlsx, vereadores.xlsx, municipal.xlsx.
// A exportação de projetos (STG_FATO_RELGOV_PROJETOS_*.csv) liga cada ação ao projeto certo; rode
// antes `npm run importar-cms -- … --gravar` para os projetos estarem no banco.
//
// Uso:
//   npm run importar-acoes-cms -- <pasta das planilhas> <STG_FATO_RELGOV_PROJETOS_….csv>            (simula)
//   npm run importar-acoes-cms -- <pasta das planilhas> <STG_FATO_RELGOV_PROJETOS_….csv> --gravar   (grava)
//
// Com os projetos da lista "Por Projeto" (veja importar-cms), acrescente  --lista <pasta>.
//
// Substitui as ações importadas antes: pode rodar de novo com planilhas mais novas.
// O relatório vai para .data/cms/relatorio-acoes-<data>.txt.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { getDb } from "@/lib/db";
import { importCmsActions } from "@/lib/data/cms-actions-import";
import { parseActions, type CmsAction } from "@/lib/import/cms/actions";
import { readXlsxRows } from "@/lib/import/cms/xlsx";
import { parseCsv } from "@/lib/import/cms/csv";
import { groupProjects } from "@/lib/import/cms/projects";
import { mergeProjectList, parseProjectList } from "@/lib/import/cms/project-list";

const HOUSE_BY_FILE: Record<string, string> = {
  senado: "SENADO",
  camara: "CÂMARA DEPUTADOS",
  assembleia: "ASSEMBLEIA LEGISLATIVA",
  congresso: "CONGRESSO",
  vereadores: "CÂMARA DE VEREADORES",
  municipal: "CÂMARA MUNICIPAL",
};

const args = process.argv.slice(2);
const listDir = args.includes("--lista") ? args[args.indexOf("--lista") + 1] : undefined;
const [dir, projectsFile] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--lista");
const write = args.includes("--gravar");
if (!dir || !existsSync(dir) || !projectsFile || !existsSync(projectsFile)) {
  console.error("Uso: npm run importar-acoes-cms -- <pasta das planilhas> <STG_FATO_RELGOV_PROJETOS_….csv> [--gravar]");
  process.exit(1);
}

const actions: CmsAction[] = [];
const problems: string[] = [];
const perFile: string[] = [];
for (const file of readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".xlsx")).sort()) {
  const name = basename(file, ".xlsx").toLowerCase();
  const house = HOUSE_BY_FILE[name];
  if (!house) {
    console.log(`  ${file}: ignorado (o nome não é de uma casa: ${Object.keys(HOUSE_BY_FILE).join(", ")})`);
    continue;
  }
  const rows = readXlsxRows(readFileSync(join(dir, file)));
  if (rows.length === 0) {
    console.error(`${file} está vazio: a exportação falhou. Exporte de novo no CMS.`);
    process.exit(1);
  }
  const r = parseActions(rows, house);
  actions.push(...r.actions);
  problems.push(...r.problems.map((p) => `${file}, ${p}`));
  perFile.push(`  ${file} (${house}): ${r.actions.length} ações`);
}

const listed = listDir
  ? readdirSync(listDir)
      .filter((f) => f.toLowerCase().endsWith(".xlsx"))
      .flatMap((f) => parseProjectList(readXlsxRows(readFileSync(join(listDir, f)))))
  : [];
const projects = mergeProjectList(groupProjects(parseCsv(readFileSync(projectsFile, "utf8"))), listed);
console.log(`${actions.length} ações em ${perFile.length} planilhas. ${write ? "GRAVANDO" : "Simulando (nada será gravado)"}…`);
const report = await importCmsActions(getDb(), actions, projects, { write });

const out = [
  `Importação das ações do CMS — ${write ? "GRAVADA" : "SIMULAÇÃO (nada foi gravado)"}`,
  ...perFile,
  "",
  `Ações: ${report.total}`,
  `Ligadas a um projeto do RelGov: ${report.linked}`,
  `Guardadas sem projeto: ${report.total - report.linked} (em ${report.unlinked.length} projetos do CMS)`,
  `Linhas com problema (não importadas): ${problems.length}`,
];
if (problems.length) out.push("", "Linhas com problema", ...problems.map((p) => `  ${p}`));
if (report.unlinked.length) out.push("", "Projetos do CMS que não estão no RelGov (ações guardadas sem projeto)", ...report.unlinked.map((u) => `  ${u.label}: ${u.count}`));

mkdirSync(".data/cms", { recursive: true });
const stamp = new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(/[ :]/g, "-");
const reportFile = `.data/cms/relatorio-acoes-${stamp}${write ? "" : "-simulacao"}.txt`;
writeFileSync(reportFile, out.join("\n") + "\n");
console.log(out.slice(0, perFile.length + 6).join("\n"));
console.log(`Relatório completo: ${reportFile}`);
process.exit(0);
