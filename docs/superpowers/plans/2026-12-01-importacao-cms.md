# Importação do CMS — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Script `npm run importar-cms` que lê a exportação `STG_FATO_RELGOV_PROJETOS_*.csv` do CMS, simula e (com `--gravar`) grava projetos, projetos MAN, responsáveis, posições e notas aprovadas "Importadas do CMS", podendo rodar de novo só acrescentando.

**Architecture:** Funções puras em `lib/import/cms/*` (ler CSV, limpar HTML, agrupar linhas, decidir o destino de cada projeto, casar responsável, resolver Casa) e uma função de gravação em `lib/data/cms-import.ts` que recebe o banco e devolve um relatório. O script só junta arquivo, fontes, cache e relatório.

**Tech Stack:** TypeScript, Drizzle (Postgres/PGlite), Vitest, tsx.

**Spec:** `docs/superpowers/specs/2026-12-01-importacao-cms-design.md`

## Global Constraints

- Nada dos arquivos reais do CMS entra no git nem nos testes; testes usam CSV fictício escrito no próprio teste.
- Arquivos de trabalho do script em `.data/cms/` (já ignorado pelo git).
- Sem dependência nova (CSV lido por parser próprio).
- Segunda rodada só acrescenta: nunca altera ementa, posição, responsável ou nota que já existam.
- Limites atuais: título MAN 200, resumo e argumento 4.000 (corta com "[…]" e registra no relatório).
- Mensagens e relatório em português.

## Review Focus

1. Campo entre aspas com vírgula, aspas duplicadas (`""`) e quebra de linha dentro — deve virar um campo só.
2. Mesmo projeto em linhas repetidas com argumentos e coautores diferentes — argumentos distintos, na ordem da primeira aparição, sem repetir.
3. Rodar duas vezes com o mesmo arquivo — zero inserções na segunda, relatório diz "já importado".
4. Projeto já cadastrado à mão no RelGov com o mesmo número — não duplica; recebe `cms_id`; não perde a nota feita no RelGov.
5. Fonte oficial fora do ar durante a resolução de Casa — projeto vai para "não resolvido (fonte indisponível)", não para "não encontrado", e não é gravado no cache.

---

### Task 1: Leitura do CSV e limpeza de HTML

**Files:** Create `lib/import/cms/csv.ts`, `lib/import/cms/html.ts`; Test `tests/unit/cms-csv.test.ts`

**Interfaces — Produces:**
- `parseCsv(text: string): Record<string, string>[]` (primeira linha = cabeçalho; remove BOM; RFC 4180: aspas, `""`, CR/LF dentro de aspas).
- `htmlToText(html: string): string` (`</p>`, `<br>` → `\n`; demais marcas fora; entidades `&amp; &lt; &gt; &quot; &#39; &nbsp;` e numéricas decodificadas; espaços repetidos e linhas vazias em excesso reduzidos; trim).

- [ ] Teste: `parseCsv('"A","B"\n1,"x, ""y""\nz"\n')` → `[{A:"1",B:'x, "y"\nz'}]`; BOM ignorado; linha final vazia ignorada.
- [ ] Teste: `htmlToText('<p class="q"><span style="c">Um &amp; dois</span></p><p><br></p><p>Três</p>')` → `"Um & dois\n\nTrês"`; texto sem HTML volta igual (trim).
- [ ] Rodar `npx vitest run tests/unit/cms-csv.test.ts` → FAIL; implementar; → PASS. Commit.

### Task 2: Agrupar e classificar projetos

**Files:** Create `lib/import/cms/projects.ts`; Test `tests/unit/cms-projects.test.ts`

**Interfaces — Produces:**
```ts
export type CmsArgument = { title: string; body: string };
export type CmsProject = {
  cmsId: string; type: string; number: number; year: number; status: string; houseText: string;
  summary: string; nickname: string; assessor: string; position: "favor" | "favor_reservas" | "contra" | "none";
  resume: string; initialArgument: string; arguments: CmsArgument[];
};
export function groupProjects(rows: Record<string, string>[]): CmsProject[];
export type Plan =
  | { kind: "bill"; house: "camara" | "senado" | "alrs" | null; tracked: boolean } // null = resolver pelas fontes
  | { kind: "manual"; manualKind: "infraestrutura" | "executivo" | "camara_municipal"; sphere: "municipal" | "estadual" | "federal" | null; sphereGuessed: boolean; tracked: boolean }
  | { kind: "skip"; reason: string };
export function planFor(p: CmsProject): Plan;
export function hasNote(p: CmsProject): boolean; // posição ≠ none, resumo, argumentação inicial ou argumentos
```
- `nickname`: `TITULO_PROJETO` sem prefixo; se vier vazio, vem de `PROJETO_CONSOLIDADO` entre parênteses; corta em 80.
- Posição: "Apoia"→favor, "Com Ressalvas"→favor_reservas, "Não Apoia"→contra, outro→none.
- `planFor`: regras do spec (TRAMITANDO→tracked; outros só com nota → tracked false; sem nota → skip "arquivado sem nota"; `Eventos/Reuniões`, `INDICAÇÃO`, tipo vazio → skip; INFRAESTRUTURA/EXECUTIVO/LEGISLATIVO/Câmara de Vereadores/Municipal → manual; CÂMARA DEPUTADOS/SENADO/ASSEMBLEIA → casa; CONGRESSO/vazio → null).
- Esfera do EXECUTIVO: Assembleia→estadual, Congresso→federal, vazio→estadual com `sphereGuessed: true`.

- [ ] Testes: duas linhas do mesmo `ID_PROJETO` com argumentos A,B e coautores diferentes + terceira linha repetindo A → 1 projeto com `[A,B]`; resumo e argumento sem HTML.
- [ ] Testes de `planFor` (um por regra acima, incluindo esfera presumida e skip de eventos).
- [ ] FAIL → implementar → PASS. Commit.

### Task 3: Banco — `cms_id`, nome curto e nota importada

**Files:** Modify `db/schema.ts` (bills: `cmsId text unique`, `nickname text not null default ''`; noteVersions: `source text not null default 'relgov'` com check in ('relgov','cms')); Create migração com `npm run db:generate` (0013); Modify `lib/data/bills.ts` (busca `listBills` também em `nickname`; `withOwner` seleciona `nickname`), `lib/labels.ts` ou componentes que mostram o projeto (nome curto ao lado do número na lista e no título da página), `app/imprimir/notas/[id]/page.tsx` e a nota aprovada (`source='cms'` → "Importada do CMS em dd/mm/aaaa" no lugar de "Aprovada por").
Test: `tests/integration/cms-schema.test.ts`

- [ ] Teste: projeto com `nickname: "Escala 6x1"` é achado por `listBills(db,u,{q:"6x1"})` e por `globalSearch`.
- [ ] Teste: `cms_id` repetido é recusado pelo banco (único).
- [ ] FAIL → schema + migração + busca → PASS; telas conferidas no navegador (lista, projeto, impressão). Suite inteira verde. Commit.

### Task 4: Responsável e Casa

**Files:** Create `lib/import/cms/match.ts`; Test `tests/unit/cms-match.test.ts`

**Interfaces — Produces:**
- `matchAssessor(name: string, team: { id: string; name: string }[]): string | null` — casa quando **todas** as palavras do nome do usuário (sem acento, minúsculas) aparecem no nome do CMS, e só um usuário casa.
- `type Resolved = { ok: true; house: House; officialId: string; summary: string; author: string } | { ok: false; reason: "não encontrado" | "ambíguo" | "fonte indisponível" }`
- `resolveHouse(p: CmsProject, houses: House[], fetchBill: (h: House, ref) => Promise<SourceResult<SourceBill>>): Promise<Resolved>` — consulta cada Casa; um achado → ele; vários → maior semelhança de ementa (Jaccard das palavras com 4+ letras, sem acento); diferença < 0,05 ou ementa do CMS vazia → ambíguo; algum erro que não seja `NOT_FOUND` e nenhum achado → "fonte indisponível".
- `housesFor(houseText: string): House[]` — CONGRESSO → camara, senado; vazio → camara, senado, alrs.

- [ ] Testes: "JESSICA MACIEL OLIVEIRA"→Jéssica Oliveira; "EDUARDO PEREIRA DA SILVA"→Eduardo Pereira; "ANGELO CURTINAZ SCHMITT"→null; nome que casa dois usuários→null.
- [ ] Testes de `resolveHouse` com `fetchBill` falso: só Câmara; os dois com ementas diferentes (escolhe a parecida); empate → ambíguo; Senado 503 e Câmara não encontrado → fonte indisponível.
- [ ] FAIL → implementar → PASS. Commit.

### Task 5: Gravação e relatório

**Files:** Create `lib/data/cms-import.ts`; Test `tests/integration/cms-import.test.ts`

**Interfaces — Consumes:** Tasks 2–4. **Produces:**
```ts
export type ImportOptions = { write: boolean; exportDate: Date; today: string;
  resolve: (p: CmsProject) => Promise<Resolved> };
export type ImportReport = {
  counts: { tracked: number; untracked: number; manual: number; notes: number; arguments: number; owners: number; alreadyThere: number; skipped: number };
  lines: { cmsId: string; label: string; issue: string }[]; // motivos: casa não identificada, ambíguo, fonte indisponível, responsável fora da equipe, texto cortado, esfera presumida, pulado (motivo)
};
export async function importCms(db: Db, projects: CmsProject[], opts: ImportOptions): Promise<ImportReport>;
```
- Por projeto, numa transação: acha por `cms_id`; senão por casa/tipo/número/ano (grava `cms_id`); senão insere (bill: `summary` = ementa da fonte se resolvida, senão do CMS; `officialId` da resolução; MAN: número sequencial do ano de `today`, `validateManual`). Sem `write`, nada é gravado mas o relatório é o mesmo (rollback ou caminho seco).
- Responsável só se o projeto está sem responsável. Posição do projeto só se `none`.
- Nota só se o projeto não tem nenhuma versão: `note_versions` versão 1, `status 'approved'`, `source 'cms'`, `approvedAt = exportDate`, `shortName = nickname`, `summary = resume` (cortado), argumentos: "Argumentação inicial" + os demais, `icon = DEFAULT_NOTE_ICON`, cada um cortado em 4.000.
- Usuário do sistema: `createdBy`/`approvedBy` nulos.

- [ ] Testes: novo acompanhado com nota e 3 argumentos; arquivado com nota entra não acompanhado; arquivado sem nota pulado; MAN numerado 1,2 no ano; segunda rodada → `alreadyThere` = todos e nenhuma linha nova no banco; projeto cadastrado à mão com nota própria → ganha `cms_id`, mantém a nota; projeto sem responsável ganha; com responsável mantém; simulação (`write:false`) não grava nada; resolução "ambíguo" não grava e aparece nas linhas.
- [ ] FAIL → implementar → PASS; suite inteira verde. Commit.

### Task 6: Script e cache

**Files:** Create `scripts/importar-cms.mts`; Modify `package.json` (`"importar-cms": "node --env-file=.env.local --import tsx scripts/importar-cms.mts"` — conferir com o padrão de `demo.mjs` para rodar .mts com tsx); Modify `docs/decisoes-etapa-1.md` (rulings).

- Uso: `npm run importar-cms -- <arquivo.csv> [--gravar] [--data AAAA-MM-DD]`; data da exportação padrão = `_AAAAMMDDhhmm` do nome do arquivo.
- Equipe lida de `users`; `resolve` usa `sourceFor` com pausa de 300 ms entre consultas e cache em `.data/cms/casas.json` (só resultados `ok` ou "não encontrado"; "fonte indisponível" não é guardado).
- Relatório em `.data/cms/relatorio-<AAAA-MM-DD-hhmm>.txt` e resumo no console.

- [ ] Verificação manual: copiar o arquivo real para `.data/cms/`, rodar **sem** `--gravar` contra a base local (`.data/dev`), ler o relatório; conferir que a base não mudou (contagem de `bills` antes/depois). Commit do script (sem arquivo real).
