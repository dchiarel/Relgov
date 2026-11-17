# Etapa 3 — Nota técnica: Implementation Plan

> Execução nesta sessão (superpowers:executing-plans), TDD em cada tarefa.

**Goal:** Montar a nota técnica de cada projeto argumento por argumento, aprová-la e imprimi-la num documento único no formato do Representa+.

**Architecture:** Versões de nota por projeto (`note_versions`) com argumentos ordenados (`note_arguments`). No máximo um rascunho por projeto; a versão aprovada mais recente vale até outra ser aprovada. Regras puras em `lib/notes/`, dados em `lib/data/notes.ts`, telas em `app/(app)/projetos/[id]/nota/`, impressão em `app/imprimir/notas/[id]/` (fora da moldura do aplicativo).

**Spec:** `2026-11-16-registro-e-alertas-design.md`, seção "Etapa 3".

## Decisões deste plano (a conferir pelo Djonathan)

- Aprovador é uma marcação por pessoa (`allowed_emails.can_approve`), ligada pelo administrador em Acessos; não é um terceiro perfil.
- Documento único = página de impressão com CSS de impressão; "Salvar como PDF" do navegador gera o arquivo.
- Ordem dos argumentos por botões de subir e descer.
- Galeria de 53 ícones Tabler de traço, em grupos temáticos; a nota guarda a chave do ícone (`IconScale`).
- Posição na nota: a mesma lista da etapa 2; aprovar a nota grava a posição no projeto.

## Global Constraints

- Tudo das etapas anteriores: `requireUser()` em toda ação, português sem travessão, padrão de DESIGN.md, alvos de toque ≥ 44 px.
- Estados de versão: `draft`, `approved`, `superseded`. Um rascunho por projeto no máximo.
- Aprovar exige `can_approve` e que o aprovador não seja o autor do rascunho.
- Editar uma nota aprovada cria um rascunho copiado dela; a aprovada continua valendo.
- Rascunho impresso leva a marca "RASCUNHO". A nota impressa não mostra autor nem aprovador.

## Review Focus

1. Dois rascunhos do mesmo projeto não podem existir, nem com duas abas abertas. → Task 2.
2. Aprovar por quem é autor, ou sem `can_approve`, é recusado no servidor. → Task 2.
3. Aprovar com zero argumentos ou sem resumo é recusado. → Task 1.
4. Reordenar no limite (primeiro para cima, último para baixo) não faz nada nem quebra a ordem. → Task 2.
5. Ícone fora da galeria é recusado. → Task 1.

### Task 1: Regras puras
`lib/notes/icons.ts` (galeria e grupos, `isNoteIcon`), `lib/notes/validate.ts` (`validateArgument`, `validateForApproval`). Testes de unidade.

### Task 2: Dados
Esquema (`note_versions`, `note_arguments`, `allowed_emails.can_approve`), `lib/data/notes.ts`: `getNoteState(billId)` (aprovada vigente + rascunho), `startDraft`, `updateDraftHeader`, `addArgument`, `updateArgument`, `removeArgument`, `moveArgument`, `copyArgument`, `searchArguments`, `approveDraft`, `discardDraft`, `getVersionForPrint`. Testes de integração com o Review Focus 1, 2 e 4.

### Task 3: Aprovador em Acessos
`setAccessApprover`, marcação na tela, `User.canApprove` vindo da sessão. Testes.

### Task 4: Editor
Painel "Nota técnica" no projeto; página `/projetos/[id]/nota` com cabeçalho (nome curto, posição, resumo), lista de argumentos (símbolo, título, texto, subir, descer, editar, remover), galeria, busca de argumentos de outras notas, aprovar, descartar rascunho.

### Task 5: Impressão
`/imprimir/notas/[id]`: página A4 no arranjo do exemplo (nome curto, projeto e Casa, faixa da posição, Resumo, Análise com os argumentos), marca "RASCUNHO", botão de imprimir escondido na impressão.

### Task 6: Ponta a ponta e revisão
`tests/e2e/nota.spec.ts`: monta uma nota com dois argumentos, reordena, tenta aprovar como autor (recusado), aprova como outra pessoa, abre a impressão. Suíte, build, conferência visual, revisão independente.
