# Figuras nos argumentos da nota técnica — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada argumento da nota técnica pode ter uma figura (imagem com legenda) antes ou depois do texto, na tela e na impressão.

**Architecture:** Imagens guardadas no banco (tabela nova, imutável, `bytea`, como `legislator_photos`), referenciadas pelo argumento (`figure_id`, `figure_caption`, `figure_position`). A validação do arquivo (tipo pelo conteúdo, tamanho) fica em `lib/notes/figure.ts`; gravação em `lib/data/notes.ts`; uma rota autenticada serve a imagem; um componente mostra a figura numerada na nota, no rascunho e na impressão.

**Tech Stack:** Next.js 16 (ler `node_modules/next/dist/docs` antes de mexer em rotas, ações ou `next.config`), Drizzle + Postgres/PGlite, Vitest, Playwright, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-09-figuras-nas-notas-design.md`

## Global Constraints

- Uma figura por argumento, opcional; posição `antes` ou `depois` do texto, padrão `depois`.
- Formatos PNG, JPG ou WebP, até 5 MB; tipo conferido pelos bytes iniciais, não pelo nome nem pelo `type` enviado pelo navegador. SVG, GIF, PDF: recusados.
- Legenda obrigatória quando há figura, até 200 caracteres; usada também como `alt`.
- Numeração na ordem da nota, só entre argumentos com figura: "Figura 1 — legenda".
- Imagem guardada não muda; nova versão da nota e "Reaproveitar" apontam para a mesma imagem.
- Só quem está logado vê a imagem. Edição só no rascunho, como o resto.
- Impressão: largura do texto, altura máxima ~10 cm, sem quebrar entre páginas.
- Mensagens em português, no tom das existentes ("Escolha um símbolo da galeria.").

## Review Focus

1. Editar título ou texto de um argumento com figura, sem escolher arquivo novo, mantém a figura, a legenda e a posição (o campo de arquivo vem vazio).
2. Arquivo com nome `.png` que é SVG, PDF ou texto é recusado com mensagem; arquivo entre 5 MB e o limite da requisição também; acima disso, o navegador avisa antes de enviar.
3. Aprovar e depois abrir nova versão mantém as figuras; a versão antiga, impressa, continua mostrando a sua.
4. A rota da imagem: sem login não entrega; id inexistente ou malformado dá 404.
5. Legenda preenchida sem imagem (e sem figura anterior) é ignorada: o argumento fica sem figura, sem erro.

---

### Task 1: Figuras no banco e na gravação dos argumentos

**Files:**
- Create: `lib/notes/figure.ts`, `tests/unit/note-figure.test.ts`, `tests/integration/note-figures.test.ts`
- Modify: `db/schema.ts` (tabela `note_figures`; colunas em `note_arguments`), `db/migrations/*` (via `npx drizzle-kit generate --name figuras_nas_notas`), `lib/notes/validate.ts`, `lib/data/notes.ts`

**Interfaces:**
- Produces:
  - `lib/notes/figure.ts`: `FIGURE_TYPES = ["image/png","image/jpeg","image/webp"] as const`; `type FigureType`; `MAX_FIGURE_BYTES = 5 * 1024 * 1024`; `MAX_CAPTION = 200`; `type FigurePosition = "antes" | "depois"`; `sniffImageType(bytes: Uint8Array): FigureType | null` (PNG `89 50 4E 47 0D 0A 1A 0A`; JPEG `FF D8 FF`; WebP `RIFF????WEBP`); `figureNumbers(args: { id: string; figure: unknown | null }[]): Map<string, number>`.
  - `ArgumentInput` ganha `figure?: { upload?: Uint8Array; caption: string; position: FigurePosition; remove?: boolean }`. `validateArgument` (síncrona) checa: `upload` vazio é tratado como ausente; `upload` com tipo nulo → `errors.figure = "A figura precisa ser uma imagem PNG, JPG ou WebP."`; maior que 5 MB → `"A figura passa de 5 MB."`; com figura (upload ou existente, ver abaixo) e legenda vazia → `errors.figureCaption = "Escreva a legenda da figura."`; legenda > 200 → `"A legenda passa de 200 caracteres."`. Para saber se há figura existente, `validateArgument(a, hasExisting = false)`.
  - `NoteArgument` ganha `figure: { id: string; caption: string; position: FigurePosition } | null` (também em `getVersion` e `getNoteState`).
  - `getNoteFigure(db, user, id: string): Promise<{ contentType: FigureType; data: Buffer } | null>` (id não UUID → null).
  - `addArgument`/`updateArgument`: com `upload` válido, grava uma linha nova em `note_figures` e aponta o argumento para ela; com `remove`, zera as três colunas; sem upload nem remove, mantém o `figure_id` e atualiza legenda e posição se já houver figura; sem figura e sem upload, a legenda é ignorada (Review Focus 5). `startDraft` e `copyArgument` copiam `figure_id`, `figure_caption`, `figure_position`.
- Schema: `note_figures(id uuid pk, content_type text not null, data bytea not null, size integer not null, created_by uuid → users set null, created_at timestamptz default now)`; `note_arguments.figure_id uuid → note_figures (sem cascade)`, `figure_caption text`, `figure_position text` com check `is null or in ('antes','depois')`.

- [ ] **Step 1: Write the failing tests**
  - unit `sniffImageType`: bytes de PNG, JPEG, WebP → tipo; `<svg`, `%PDF`, GIF (`47 49 46 38`), vazio → `null`.
  - unit `figureNumbers`: `[{id:"a",figure:{}},{id:"b",figure:null},{id:"c",figure:{}}]` → `a→1, c→2`, sem `b`.
  - unit `validateArgument`: os quatro erros acima com as mensagens exatas; legenda sem upload e sem existente → ok.
  - integração (usar `sharp` para gerar um PNG 20×10 em memória, como os testes geram dados):
    - "inclui argumento com figura e lê de volta" (figura com legenda e posição `antes`; `getNoteFigure` devolve `image/png` e os mesmos bytes).
    - "editar sem arquivo novo mantém a figura" (Review Focus 1; muda legenda e posição; mesmo `figure.id`).
    - "trocar a imagem cria outra figura; a antiga continua servida" e "remover tira a figura do argumento".
    - "nova versão e reaproveitar mantêm a figura" (Review Focus 3: aprovar, `startDraft`, comparar `figure.id`; `copyArgument` idem).
    - "legenda sem imagem é ignorada" (Review Focus 5).
    - "arquivo que não é imagem é recusado" (bytes de `%PDF-1.4`) com `errors.figure`.
- [ ] **Step 2: Run to verify they fail** — `npx vitest run tests/unit/note-figure.test.ts tests/integration/note-figures.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3: Implement** schema, migração, `lib/notes/figure.ts`, validação e gravação.
- [ ] **Step 4: Run to verify they pass**, mais `tests/integration/notes.test.ts` e `npx tsc --noEmit`.
- [ ] **Step 5: Commit** — `feat: figuras nos argumentos da nota (banco e gravação)`

### Task 2: Envio, exibição e impressão

**Files:**
- Create: `app/notas/figuras/[id]/route.ts`, `components/note-figure.tsx`, `tests/e2e/nota-figura.spec.ts`, `tests/fixtures/grafico.png` (PNG pequeno, gerado uma vez com `sharp`)
- Modify: `next.config.ts` (`experimental.serverActions.bodySizeLimit: "6mb"`, conforme `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md`), `app/(app)/projetos/[id]/nota/actions.ts`, `app/(app)/projetos/[id]/nota/forms.tsx`, `app/(app)/projetos/[id]/nota/page.tsx`, `app/imprimir/notas/[id]/page.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces: `NoteFigure({ figure, number, print? }: { figure: { id; caption; position }; number: number; print?: boolean })` — `<figure>` com `<img src="/notas/figuras/{id}" alt={caption}>` e `<figcaption>Figura {number} — {caption}</figcaption>`; no modo impressão, `max-height: 10cm`, `break-inside: avoid`.
- Rota: `GET /notas/figuras/[id]` com `requireUser()`; 404 para inexistente/malformado; cabeçalhos iguais aos da foto do parlamentar (`private, max-age=604800` — a imagem não muda — `nosniff`, CSP `default-src 'none'; sandbox`).
- Formulário do argumento: bloco "Figura (opcional)" com `<input type="file" name="figure" accept="image/png,image/jpeg,image/webp">` (no cliente, arquivo > 5 MB mostra "A figura passa de 5 MB." e não envia — Review Focus 2), prévia (`URL.createObjectURL`, ou a figura salva), `Legenda` (`name="figureCaption"`, maxLength 200), posição em dois botões de rádio "Antes do texto" / "Depois do texto" (`name="figurePosition"`), e, havendo figura salva, a caixa "Remover figura" (`name="figureRemove"`). Erros `figure` e `figureCaption` aparecem no bloco. A ação lê `formData.get("figure")` como `File` e passa `new Uint8Array(await file.arrayBuffer())` só quando `size > 0`.

- [ ] **Step 1: Write the failing e2e** `tests/e2e/nota-figura.spec.ts` (mesmo preparo de `nota.spec.ts`): no rascunho, novo argumento com título, texto, `setInputFiles("tests/fixtures/grafico.png")`, legenda "Evolução das vendas", posição "Antes do texto", incluir; na lista do rascunho aparece a imagem com `alt` "Evolução das vendas" e o texto "Figura 1 — Evolução das vendas"; a imagem carrega (`naturalWidth > 0`); editar o argumento só mudando o título mantém a figura (Review Focus 1); a página de impressão mostra a figura antes do texto do argumento; `request.get("/notas/figuras/<id>")` num contexto sem cookie não devolve a imagem e um UUID qualquer devolve 404 (Review Focus 4).
- [ ] **Step 2: Run to verify it fails.**
- [ ] **Step 3: Implement** a rota, o limite do `next.config`, a ação, o formulário e `NoteFigure` na nota aprovada, na lista do rascunho e na impressão, com a numeração de `figureNumbers`.
- [ ] **Step 4: Run** o e2e novo e `tests/e2e/nota.spec.ts`; `npx tsc --noEmit`.
- [ ] **Step 5: Commit** — `feat: figura no formulário, na nota e na impressão`

### Task 3: Exportação, demonstração e suíte

**Files:**
- Modify: `lib/data/export.ts` (coluna `figura_legenda` depois de `texto` no CSV de argumentos), `tests/integration/export.test.ts`, `scripts/demo-seed.mts`

- [ ] **Step 1: Write the failing test:** argumento com figura exporta `figura_legenda` com a legenda; sem figura, vazia; cabeçalho atualizado.
- [ ] **Step 2: Run to verify it fails.**
- [ ] **Step 3: Implement** a coluna; no seed, o primeiro argumento da nota aprovada de exemplo ganha um gráfico de barras simples gerado com `sharp` a partir de um SVG montado no script (cores da marca, rótulos "2023", "2024", "2025"), legenda "Exemplo: vendas do varejo por ano", posição `depois`. O rascunho fica sem figura, para o vídeo mostrar o envio; o mesmo PNG é salvo em `video/grafico-exemplo.png` para a gravação usar.
- [ ] **Step 4: Run** `npm run demo:seed` (servidor de demonstração parado) sem erro; `npx vitest run` e `npx playwright test` verdes.
- [ ] **Step 5: Commit** — `feat: figuras na exportação e na demonstração`
