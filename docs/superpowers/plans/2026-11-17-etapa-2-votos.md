# Etapa 2 — Posição, votos e aderência: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (escolhido: execução nesta sessão). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A equipe registra a posição da Fecomércio-RS por projeto, lança à mão os votos de cada votação, é lembrada das votações sem registro e vê a aderência de cada parlamentar.

**Architecture:** Mesmo padrão da etapa 1. Regras puras em `lib/votes/` (testes de unidade), acesso a dados em `lib/data/votes.ts` (testes de integração com PGlite), telas em `app/(app)/` com os componentes de `components/ui/`. O lembrete semanal entra na rota de cron existente.

**Tech Stack:** a da etapa 1 (Next.js 16, Drizzle, PGlite nos testes, Vitest, Playwright, Tabler Icons).

**Spec:** `2026-11-16-registro-e-alertas-design.md`, seção "Etapa 2" (revisada em 17/11/2026).

## Global Constraints

- Tudo da etapa 1 continua valendo: toda função de `lib/data/**` recebe o usuário vindo de `requireUser()`, exceto as chamadas só pelo cron; textos em português, sem travessão; padrão visual de DESIGN.md.
- Posições: `favor` (favorável), `favor_reservas` (favorável com ressalvas), `contra` (não favorável), `none` (sem posição). Padrão `none`.
- Orientação por votação: `sim`, `nao`, `liberado`. Padrão derivado da posição: `favor`/`favor_reservas` → `sim`; `contra` → `nao`; `none` → `liberado`.
- Votos: `sim`, `nao`, `abstencao`, `ausente`. Resultado: `aprovado`, `rejeitado`, `sem_resultado`.
- Aderência: conta só votações com orientação `sim`/`nao` e votos `sim`/`nao`; alinhado quando voto = orientação.
- Pendência de votos: item de pauta com data anterior a hoje (Brasília), status `scheduled`, projeto acompanhado, sem votação ligada e sem "não houve votação".
- Lembrete por e-mail às segundas-feiras, dentro da rotina diária.

## Review Focus

1. **Votação com orientação Liberado ou simbólica** não pode entrar na conta de aderência. → Task 2.
2. **Item de pauta retirado ou de projeto que deixou de ser acompanhado** não abre pendência de votos. → Task 4.
3. **Parlamentar repetido na mesma votação** grava um voto só (o último marcado). → Task 3.
4. **Editar uma votação** substitui os votos sem deixar órfãos e mantém o vínculo com o item de pauta. → Task 3.
5. **Lembrete de segunda** não sai em outros dias e não sai vazio. → Task 6.

---

### Task 1: Posição por projeto

**Files:** `db/schema.ts` (colunas em `bills`), `lib/votes/position.ts`, `lib/data/bills.ts` (`setBillPosition`), página do projeto.
**Interfaces:**
- `type Position = "favor" | "favor_reservas" | "contra" | "none"`, `POSITION_LABEL`, `orientationFor(p): Orientation`.
- `setBillPosition(db, user, billId, position): Promise<{ ok: true } | { ok: false; error: string }>` grava `position`, `positionUpdatedAt`, `positionUpdatedBy`.

- [ ] Testes de unidade de `orientationFor` (4 casos) e de integração de `setBillPosition` (grava, guarda quem e quando, recusa valor inválido). Ver falhar.
- [ ] Implementar; migração; painel "Posição da Fecomércio" na página do projeto (seleção + quem/quando). Ver passar. Commit.

### Task 2: Regras puras de votação e aderência

**Files:** `lib/votes/validate.ts`, `lib/votes/adherence.ts`.
**Interfaces:**
- `type VotingInput = { billId: string; agendaItemId?: string | null; votedOn: string; body: string; subject: string; orientation: Orientation; result: Result; symbolic: boolean; votes: { legislatorId: string; vote: Vote }[] }`
- `validateVoting(input, today): { ok: true } | { ok: false; errors: Record<string, string> }` — data válida e não futura; colegiado obrigatório; simbólica não leva votos; não simbólica exige ao menos um voto; valores dentro das listas.
- `adherence(rows: { orientation: Orientation; vote: Vote; symbolic: boolean }[]): { aligned: number; counted: number }`.

- [ ] Testes (Review Focus 1 incluído). Ver falhar. Implementar. Ver passar. Commit.

### Task 3: Gravar e ler votações

**Files:** `db/schema.ts` (`votings`, `votes`), `lib/data/votes.ts`.
**Interfaces:** `saveVoting(db, user, input, today)`, `updateVoting(db, user, id, input, today)`, `getVoting(db, user, id)`, `listVotingsForBill(db, user, billId)`; votos repetidos colapsam no último; `agendaItemId` único por votação.

- [ ] Testes de integração: grava com votos na mesma transação; repetido vira um; edição troca os votos; item de pauta inexistente é recusado; duas votações no mesmo item de pauta são recusadas. Ver falhar. Implementar. Ver passar. Commit.

### Task 4: Pendência "votos não registrados"

**Files:** `db/schema.ts` (`agenda_items.no_vote_reason/no_vote_by/no_vote_at`), `lib/data/votes.ts`.
**Interfaces:** `listUnrecordedVotes(db, user, today, opts?: { ownerId?: string })`, `markNoVote(db, user, agendaItemId, reason)`; motivos `adiado`, `retirado`, `vista`, `outro`.

- [ ] Testes (Review Focus 2 incluído): abre quando a data passa; some com votação ligada; some com "não houve votação"; ignora retirados, futuros e não acompanhados; filtro por responsável inclui sem responsável. Ver falhar. Implementar. Ver passar. Commit.

### Task 5: Telas de votação e aderência

**Files:** `app/(app)/votacoes/{nova,[id]/editar}/page.tsx`, `app/(app)/votacoes/{form.tsx,actions.ts}`, `app/(app)/aderencia/page.tsx`, `lib/data/votes.ts` (`legislatorAdherence`, `adherenceBoard`), página do projeto, página do parlamentar, Início, navegação.

- [ ] Testes de integração de `legislatorAdherence` e `adherenceBoard` (filtros, ordenação, contagem). Ver falhar. Implementar. Ver passar.
- [ ] Telas: formulário de votação (projeto, data, colegiado, o que foi votado, orientação, resultado, simbólica, escolha de parlamentares com "Todos Sim"/"Todos Não"); painel de votações no projeto; aderência na página do parlamentar; quadro geral `/aderencia`; pendências de votos no Início com "Registrar votos" e "Não houve votação". Commit.

### Task 6: Lembrete semanal e exportação

**Files:** `lib/data/notify.ts` (`remindUnrecordedVotes`), `lib/agenda/email.ts` (`buildVotesReminderEmail`), `app/api/cron/agenda/route.ts`, `lib/data/export.ts`.

- [ ] Testes: lembrete só às segundas, um e-mail por destinatário com a lista dele, nada quando vazio (Review Focus 5); exportações `votacoes` e `votos` com identificadores oficiais. Ver falhar. Implementar. Ver passar. Commit.

### Task 7: Ponta a ponta e revisão

- [ ] `tests/e2e/votos.spec.ts`: define a posição, lança uma votação com dois parlamentares e "Todos Sim", confere a aderência na página do parlamentar.
- [ ] Suíte completa, build, conferência visual em 375 e 1280 px, revisão independente do branch.
