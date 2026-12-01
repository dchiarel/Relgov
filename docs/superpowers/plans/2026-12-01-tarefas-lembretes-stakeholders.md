# Tarefas, conversa, lembretes, stakeholders e @menções — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quadro de tarefas, conversa da equipe com @colega no projeto, sino de avisos, lembretes pessoais, stakeholders com página e @pessoa no registro de contato, e argumentos na busca rápida.

**Architecture:** Regras em `lib/data/{notifications,tasks,comments,reminders,stakeholders}.ts` (funções `(db, user, …)` testadas com PGlite); telas em `app/(app)/{tarefas,avisos,stakeholders}` e painéis novos no projeto e no Início; um componente de texto com @ reaproveitado na conversa (colegas) e no registro (parlamentares e stakeholders). Arrastar no computador com dnd-kit; no celular, "Mover para…".

**Tech Stack:** Next.js 16 (Server Actions, `keepFormOnSubmit`), Drizzle, PGlite/Postgres, Tailwind 4, Tabler, Vitest, Playwright, `@dnd-kit/core` + `@dnd-kit/sortable` (nova dependência, versão exata fixada).

**Spec:** `docs/superpowers/specs/2026-11-30-tarefas-mencoes-lembretes-design.md` e `docs/superpowers/specs/2026-12-01-stakeholders-mencoes-registro-design.md`

## Global Constraints

- Celular primeiro (375 px), alvos ≥ 44 px, linguagem visual atual (Panel com `icon`, Field, Button, Badge, Tabler traço 1.75).
- Horário de Brasília fixo (`Etc/GMT+3` / `-03:00`); datas de dia em `AAAA-MM-DD` com `todayInSaoPaulo()`.
- Ids de entrada validados com `isUuid`; texto puro (sem HTML), com limites: tarefa título 200 / detalhes 2000; mensagem 2000; lembrete 300; stakeholder nome 120, cargo 120, órgão 160, cidade 80, observações 2000.
- Formulários com Server Actions + `keepFormOnSubmit`.
- Colega "ativo" = usuário cujo e-mail está em `allowed_emails`.
- Nenhum aviso para quem fez a própria ação.
- Lembrete só é visível ao dono — toda consulta filtra por `user_id`.
- `@` de colegas só na conversa do projeto; no registro, `@` lista só parlamentares em exercício e stakeholders ativos.

## Review Focus

1. Lembrete de outro usuário: nenhuma função/rota devolve, dispensa ou apaga lembrete alheio (id válido de outro dono → "não encontrado").
2. Menção cujo `@Nome Completo` foi apagado do texto antes de enviar → não avisa; id de quem não é colega ativo → ignorado.
3. Mover cartão numa visão filtrada ("Minhas") → entra antes do cartão visível onde caiu; a ordem da coluna para os outros continua coerente (0..n sem buracos nem repetição).
4. Aviso de lembrete gerado duas vezes (cron e contagem do sino ao mesmo tempo) → um único aviso (índice único).
5. Registro com stakeholder desativado continua aparecendo na página dele; desativado não aparece na `@` nem na busca de escolha.

---

### Task 1: Banco (migração 0014)

**Files:** Modify `db/schema.ts`; Create `db/migrations/0014_*.sql` via `npm run db:generate -- --name tarefas_stakeholders`; Test `tests/integration/schema-tarefas.test.ts`

Tabelas exatamente como nos specs, com estes nomes: `tasks`, `billComments` (`bill_comments`), `commentMentions` (`comment_mentions`), `reminders`, `notifications`, `stakeholders`; `contactParties.stakeholderId` (`stakeholder_id` → stakeholders). Checks:
- `tasks.status in ('todo','doing','done')`; `reminders.advance in ('same_day','1d','7d')`; `notifications.kind in ('mention','task_assigned','reminder')`; `stakeholders.sphere in ('municipal','estadual','federal')` ou nulo.
- `contact_parties_who_check` passa a: exatamente um de `legislator_id`, `stakeholder_id`, `other_name` não nulo.
- Índice único parcial `notifications(reminder_id) where kind = 'reminder'`.
- Índices: `tasks(status, ord)`, `tasks(assignee_id)`, `tasks(bill_id)`, `bill_comments(bill_id, created_at)`, `reminders(user_id, notify_at)`, `notifications(user_id, read_at)`.

- [ ] Teste: inserir parte com parlamentar **e** stakeholder → rejeitado; só stakeholder → aceito; dois avisos `reminder` para o mesmo lembrete → rejeitado.
- [ ] FAIL → schema + migração → PASS; suite verde. Commit.

### Task 2: Avisos

**Files:** Create `lib/data/notifications.ts`; Test `tests/integration/notifications.test.ts`

**Produces:**
```ts
export type NotificationKind = "mention" | "task_assigned" | "reminder";
export async function notify(tx: Db, n: { userId: string; actorId: string | null; kind: NotificationKind; billId?: string | null; taskId?: string | null; commentId?: string | null; reminderId?: string | null }): Promise<void>; // não grava se userId === actorId
export async function generateDueReminders(db: Db, now: Date, userId?: string): Promise<number>; // insert … on conflict do nothing
export async function unreadCount(db: Db, user: User, now: Date): Promise<number>; // chama generateDueReminders(db, now, user.id) antes
export type NotificationView = { id: string; kind: NotificationKind; text: string; href: string; createdAt: Date; read: boolean };
export async function listNotifications(db: Db, user: User): Promise<NotificationView[]>; // 60 dias, não lidos primeiro
export async function markRead(db: Db, user: User, id: string): Promise<void>;
export async function markAllRead(db: Db, user: User): Promise<void>;
```
- `text`: "Ana mencionou você em PL 10/2025", "Ana passou a tarefa “…” para você", "Lembrete: … (PL 10/2025, dd/mm)". `href`: tarefa → `/tarefas?tarefa=<id>`; menção → `/projetos/<billId>#conversa`; lembrete → `/projetos/<billId>`.
- Lembrete dispensado antes de vencer não gera aviso.

- [ ] Testes: autor não se avisa; `generateDueReminders` duas vezes → 1 aviso; não vencido → 0; dispensado → 0; `unreadCount`/`markRead`/`markAllRead` só mexem nos do próprio usuário.
- [ ] FAIL → implementar → PASS. Commit.

### Task 3: Tarefas

**Files:** Create `lib/data/tasks.ts`, `lib/tasks/validate.ts`; Test `tests/integration/tasks.test.ts`

**Produces:**
```ts
export type TaskStatus = "todo" | "doing" | "done";
export type TaskInput = { title: string; details?: string; assigneeId?: string | null; billId?: string | null; dueDate?: string | null };
export type TaskView = { id: string; title: string; details: string; status: TaskStatus; ord: number; dueDate: string | null; overdue: boolean;
  assignee: { id: string; name: string; active: boolean } | null; bill: { id: string; label: string } | null; createdById: string | null; doneAt: Date | null };
export async function createTask(db: Db, user: User, input: TaskInput, today: string, commentId?: string): Promise<{ ok: true; id: string } | { ok: false; errors: Record<string, string> }>;
export async function updateTask(db: Db, user: User, id: string, input: TaskInput, today: string): Promise<same>;
export async function moveTask(db: Db, user: User, id: string, status: TaskStatus, beforeId: string | null): Promise<boolean>;
export async function deleteTask(db: Db, user: User, id: string): Promise<boolean>; // criador ou admin
export type BoardFilter = { who: "mine" | "all" | string /* userId */; billId?: string };
export async function listBoard(db: Db, user: User, filter: BoardFilter, today: string): Promise<Record<TaskStatus, TaskView[]>>; // done: só últimos 30 dias
export async function listMyOpenTasks(db: Db, user: User, today: string, limit?: number): Promise<TaskView[]>; // atrasadas primeiro, depois prazo, depois sem prazo
export async function listTasksForBill(db: Db, user: User, billId: string, today: string): Promise<TaskView[]>;
```
- Nova tarefa entra no fim de "A fazer". `moveTask`: numa transação, tira o cartão da coluna de origem, insere antes de `beforeId` (ou no fim) e renumera origem e destino 0..n. `done_at` liga/desliga.
- Criar ou trocar responsável → `notify(task_assigned)` (exceto a si mesmo).
- Prazo: data válida; pode ser passada na edição (tarefa atrasada), mas não na criação.

- [ ] Testes: criação valida título e ids; aviso ao responsável e não a si; mover entre colunas renumera sem buracos; mover antes de um cartão específico; `done_at`; "Feito" com 31 dias some do quadro e fica em `listTasksForBill`; filtro "mine" e por pessoa; apagar só criador/admin; `overdue`.
- [ ] FAIL → implementar → PASS. Commit.

### Task 4: Conversa e menção de colegas

**Files:** Create `lib/data/comments.ts`, `lib/mentions.ts`; Test `tests/unit/mentions.test.ts`, `tests/integration/comments.test.ts`

**Produces:**
```ts
// lib/mentions.ts
export function mentionedIds(text: string, candidates: { id: string; name: string }[], claimed: string[]): string[]; // claimed ∩ (nome "@Nome Completo" presente no texto), sem repetição
export function stripMention(text: string, name: string): string; // tira "@Nome" e espaços sobrando
// lib/data/comments.ts
export async function activeColleagues(db: Db): Promise<{ id: string; name: string }[]>;
export type CommentInput = { body: string; mentionIds: string[]; asTask?: boolean; dueDate?: string | null };
export async function postComment(db: Db, user: User, billId: string, input: CommentInput, today: string): Promise<{ ok: true; id: string; taskId?: string } | { ok: false; errors: Record<string, string> }>;
export type CommentView = { id: string; authorId: string | null; authorName: string; body: string; createdAt: Date; deleted: boolean; taskId: string | null };
export async function listComments(db: Db, user: User, billId: string, opts?: { before?: Date; limit?: number }): Promise<{ items: CommentView[]; hasMore: boolean }>; // mais antigas primeiro, últimas 50
export async function deleteComment(db: Db, user: User, id: string): Promise<boolean>; // autor ou admin; marca deleted_at
```
- `asTask`: exige exatamente 1 menção válida (erro do spec), cria tarefa (título = `stripMention`, até 200), avisa só `task_assigned`. Sem `asTask`: `mention` para cada mencionado ≠ autor.

- [ ] Testes unitários de `mentionedIds` (nome apagado → fora; homônimo parcial "@Ana" não casa "Ana Paula"; acento indiferente) e `stripMention`.
- [ ] Testes de integração: menção avisa; mencionar a si não avisa; colega sem acesso é ignorado; `asTask` com 0 ou 2 menções → erro; com 1 → tarefa + 1 aviso; apagar mensagem mantém a tarefa; só autor/admin apaga.
- [ ] FAIL → implementar → PASS. Commit.

### Task 5: Lembretes

**Files:** Create `lib/data/reminders.ts`, `lib/reminders.ts`; Test `tests/unit/reminders.test.ts`, `tests/integration/reminders.test.ts`

**Produces:**
```ts
// lib/reminders.ts
export type Advance = "same_day" | "1d" | "7d";
export function notifyAtFor(eventDate: string, eventTime: string | null, advance: Advance, now: Date): { at: Date; immediate: boolean };
// 08:00 -03:00 do dia (evento − antecedência); same_day com hora < 10:00 → 2 h antes da hora; se já passou → now, immediate=true
// lib/data/reminders.ts
export type ReminderInput = { billId: string; text: string; eventDate: string; eventTime?: string | null; advance: Advance; toAgenda?: { body: string } | null };
export async function createReminder(db: Db, user: User, input: ReminderInput, today: string, now: Date): Promise<{ ok: true; id: string; immediate: boolean } | { ok: false; errors: Record<string, string> }>;
export async function dismissReminder(db: Db, user: User, id: string): Promise<boolean>;
export async function deleteReminder(db: Db, user: User, id: string): Promise<boolean>;
export type ReminderView = { id: string; billId: string; billLabel: string; text: string; eventDate: string; eventTime: string | null; due: boolean; agendaItemId: string | null };
export async function listMyReminders(db: Db, user: User, today: string, now: Date): Promise<ReminderView[]>; // vencidos não dispensados + eventos nos próximos 7 dias
export async function listMyRemindersForBill(db: Db, user: User, billId: string, today: string): Promise<ReminderView[]>; // futuros não dispensados
```
- Data passada → erro "A data já passou."; `toAgenda` exige hora ("Informe a hora para incluir na pauta.") e `body`; cria item pela `addManualAgendaItem` na mesma transação e grava `agenda_item_id`.
- Linha do tempo (`lib/data/timeline.ts`): `getTimeline` inclui `kind: "lembrete"` só do usuário, futuros, não dispensados e **sem** `agenda_item_id`.

- [ ] Unitários de `notifyAtFor` (os três avanços; same_day 07:30 → 05:30; antecedência já passada → immediate).
- [ ] Integração: data passada recusada; pauta sem hora recusada; pauta criada junto; outro usuário não vê/dispensa/apaga (Review Focus 1); timeline do dono mostra, de outro não; com pauta não duplica.
- [ ] FAIL → implementar → PASS. Commit.

### Task 6: Stakeholders, registro com stakeholder, exportação e busca

**Files:** Create `lib/data/stakeholders.ts`, `lib/stakeholders/validate.ts`; Modify `lib/contacts/validate.ts` (`StakeholderParty = { stakeholderId: string; viaAide: boolean; aideName?: string }`), `lib/data/contacts.ts` (writeLinks/loadViews com stakeholder; `parties[].stakeholderId`, `role` = cargo · órgão; `listContactsForStakeholder`), `lib/data/pickers.ts` (`people`: parlamentares + stakeholders ativos com `kind`), `lib/data/export.ts` (colunas `interlocutor_tipo`, `interlocutor_cargo`, `interlocutor_orgao`), `lib/data/search.ts` (grupos `stakeholders` e `arguments`); Test `tests/integration/stakeholders.test.ts`, ajustar `tests/integration/search*.test.ts` e export.

**Produces:**
```ts
export type StakeholderInput = { name: string; role: string; organization?: string; sphere?: string | null; city?: string; email?: string; phone?: string; notes?: string };
export async function createStakeholder(db: Db, user: User, input: StakeholderInput): Promise<{ ok: true; id: string } | { ok: false; errors: Record<string, string> }>;
export async function updateStakeholder(db: Db, user: User, id: string, input: StakeholderInput): Promise<same>;
export async function setStakeholderActive(db: Db, user: User, id: string, active: boolean): Promise<boolean>;
export async function getStakeholder(db: Db, user: User, id: string): Promise<StakeholderRow | null>;
export async function listStakeholders(db: Db, user: User, opts: { q?: string; sphere?: string; includeInactive?: boolean }): Promise<StakeholderRow[]>;
export async function listContactsForStakeholder(db: Db, user: User, id: string, limit?: number): Promise<ContactView[]>; // em contacts.ts
// search.ts: SearchResult ganha stakeholders: SearchHit[] e arguments: SearchHit[] (href `/imprimir/notas/<versionId>#arg-<argId>`)
```
- Busca rápida de argumentos usa `searchArguments` (aprovadas); a página de impressão ganha `id="arg-<id>"` em cada argumento.

- [ ] Testes: validações; desativado some de `pickerData().people` e de `listStakeholders` padrão, mas `listContactsForStakeholder` mostra o histórico; registro com stakeholder via assessor grava e lista; registro com parte sem ninguém → erro; exportação com colunas novas; busca acha stakeholder por cargo/órgão e argumento de nota aprovada (não de rascunho).
- [ ] FAIL → implementar → PASS; suite verde. Commit.

### Task 7: Texto com @ (componente)

**Files:** Create `components/mention-textarea.tsx`; usado nas Tasks 8–10.

**Produces:** `MentionTextarea({ name, label, candidates: { id; label; sub?; avatar?; kind? }[], onMention(id), defaultValue?, maxLength, rows? })` — `@` abre lista (até 6, filtro sem acento pelo que vem depois do `@`), setas/Enter/Esc, toque; escolher troca `@termo` por `@Nome ` e chama `onMention`. Lista posicionada acima do campo no celular; `role="listbox"`/`option`, `aria-activedescendant`.

- [ ] Verificado nas telas das Tasks 8 e 10 (e2e). Commit junto com a Task 8.

### Task 8: Projeto — conversa, tarefas e lembretes; sino e avisos

**Files:** Create `app/(app)/projetos/[id]/conversa.tsx` (cliente), `app/(app)/projetos/[id]/lembrete-form.tsx`, `app/(app)/avisos/page.tsx`, `app/(app)/avisos/actions.ts`, `app/api/avisos/contagem/route.ts`, `components/bell.tsx` (cliente: busca a contagem a cada mudança de rota e ao voltar o foco); Modify `app/(app)/projetos/[id]/page.tsx` (painéis "Tarefas", "Conversa da equipe" `id="conversa"`, botão "Lembrar-me", lembretes futuros), `app/(app)/projetos/actions.ts` ou novo `app/(app)/projetos/[id]/actions.ts`, `app/(app)/layout.tsx` (sino no cabeçalho e na barra lateral), `components/timeline.tsx` (tipo `lembrete`), `app/api/cron/agenda/route.ts` (`generateDueReminders(db, new Date())`).

- [ ] Conferir no navegador (375 px e 1280 px): enviar mensagem com @colega; "Criar como tarefa" com prazo; lembrete com e sem pauta; sino conta e `/avisos` abre o destino e marca lido.
- [ ] Suite verde; lint; commit.

### Task 9: Quadro de tarefas e Início

**Files:** `npm i -E @dnd-kit/core @dnd-kit/sortable`; Create `app/(app)/tarefas/{page.tsx,board.tsx,task-form.tsx,actions.ts,nova/page.tsx,[id]/page.tsx}`; Modify `components/nav.tsx` (Tarefas na barra inferior como 5º item e na lateral), `app/(app)/page.tsx` (painéis "Suas tarefas" e "Seus lembretes" com ícones).

- Celular: abas A fazer · Fazendo · Feito com contagem; cartão com menu "Mover para…". Computador (≥ lg): três colunas com dnd-kit (teclado incluso), soltar chama `moveTask` com o `beforeId` do cartão visível.
- Filtros: Minhas (padrão), Todas, pessoa, projeto. `?tarefa=<id>` abre a edição.

- [ ] Conferir no navegador (375 e 1280): mover pelo menu e arrastando; filtros; atrasada em vermelho; Início.
- [ ] Suite verde; lint; commit.

### Task 10: Stakeholders e @ no registro

**Files:** Create `app/(app)/stakeholders/{page.tsx,novo/page.tsx,[id]/page.tsx,[id]/editar/page.tsx,form.tsx,actions.ts}`; Modify `app/(app)/registros/form.tsx` (assunto vira `MentionTextarea` com `people`; escolha acrescenta em "Com quem"; stakeholder com "com assessor"; lista de busca atual mantida), `app/(app)/registros/actions.ts`, `components/contact-list.tsx` (`@Nome` destacado e link para a pessoa; stakeholder com link), `components/nav.tsx` (Stakeholders nos extras), `components/quick-search.tsx` (grupos Stakeholders e Argumentos).

- [ ] Conferir no navegador (375): cadastrar stakeholder; registrar contato com `@` parlamentar com assessor e `@` stakeholder; páginas mostram a ação; desativar some da `@`.
- [ ] Suite verde; lint; commit.

### Task 11: Demonstração e e2e

**Files:** Modify `scripts/demo-seed.mts` (tarefas nas três colunas, conversa com menção, lembrete do usuário demo, avisos não lidos, dois stakeholders com registro); Create `tests/e2e/tarefas.spec.ts`, `tests/e2e/stakeholders.spec.ts`; Modify `scripts/e2e-seed.mjs` se precisar de um segundo colega.

- e2e (375 px): conversa com @colega + "Criar como tarefa" → aparece em /tarefas (Todas) e mover pelo menu para Fazendo; lembrete com pauta → aparece em Em pauta; busca rápida acha argumento; stakeholder novo → registro com `@` e "com assessor" → página do stakeholder mostra.
- [ ] `npm run test:e2e` verde; `npm run build` verde; commit.
