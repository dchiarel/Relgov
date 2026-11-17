# Etapa 1 — Registro pelo celular e alerta de pauta: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aplicativo web instalável no celular em que a equipe registra contatos com parlamentares vinculados a projetos e recebe alerta por e-mail quando um projeto acompanhado entra em pauta.

**Architecture:** Next.js (App Router) com PostgreSQL, tudo numa VPS da Hostinger. O login por link é feito no próprio aplicativo, e a autorização é verificada no servidor em toda leitura e escrita (`lib/auth/guard.ts` + `lib/data/**`). Toda a lógica de fontes oficiais, cruzamento de pauta e montagem de e-mail fica em funções puras em `lib/`, testadas sem rede. Uma rota de cron diária chama o coletor; as telas usam Server Actions.

**Tech Stack:** Next.js 16, TypeScript, PostgreSQL, Drizzle ORM (`drizzle-kit` para migrações), Tailwind CSS, Vitest, PGlite (Postgres em memória para os testes de integração, sem Docker), Playwright (um teste de fumaça), nodemailer (e-mail por SMTP), VPS Hostinger KVM 1 com Ubuntu 24.04, Node.js 24 LTS, Caddy (HTTPS automático), systemd e crontab.

**Spec:** `2026-11-16-registro-e-alertas-design.md` (seções "Etapa 1", "Saída dos dados", "Como será construído", "Riscos"). As etapas 2 e 3 têm planos próprios e não entram aqui.

## Global Constraints

- Interface e textos em português do Brasil. Identificadores de código e de banco em inglês.
- Todo dado exige login. Só entram e-mails presentes em `allowed_emails`.
- Datas "de hoje" são calculadas no fuso `America/Sao_Paulo`.
- Casas: `alrs`, `camara`, `senado`. Sem câmaras municipais.
- Cada projeto e cada parlamentar guarda o identificador oficial da fonte (`official_id`).
- Fontes oficiais: só APIs e páginas públicas, respeitando `robots.txt` e qualquer recusa do servidor. Proibido disfarçar o cliente como navegador ou contornar bloqueio. Recusa da ALRS = pauta manual.
- Perfis nesta etapa: `team` e `admin`.
- Canal de alerta: e-mail. Sem WhatsApp, sem push.
- Hospedagem: uma VPS da Hostinger (KVM 1). Sem Supabase e sem Vercel. O envio de e-mail usa um servidor SMTP externo, configurado por variáveis de ambiente.
- Nenhuma função de `lib/data/**` é chamada sem um usuário vindo de `requireUser()`, exceto as do coletor, chamadas só pelas rotas de cron.
- Tela de registro usável com uma mão em 375 px de largura; alvos de toque de pelo menos 44 px.
- Nome provisório do aplicativo: **Acompanha** (decisão do plano; trocar é uma linha em `app/manifest.ts` e no layout).

## Review Focus

1. **Projeto digitado fora do padrão** ("pl 418-2026", "PLP 12/26", "PEC nº 8 de 2025"): deve ser reconhecido ou recusado com mensagem clara, nunca gravar número errado. → Task 3.
2. **Mesmo item de pauta coletado de novo no dia seguinte:** não envia segundo e-mail; mudança de data ou retirada envia um novo. → Task 7.
3. **Uma Casa fora do ar durante a coleta:** as outras duas seguem, e a tela "Em pauta" e o e-mail mostram a falha. → Tasks 7 e 8.
4. **E-mail não autorizado tentando entrar:** recebe a mesma mensagem de quem é autorizado, não recebe link e não lê nenhuma linha. → Task 2.
5. **Registro salvo às 23h50 ou 00h10:** a data pré-preenchida é a de São Paulo, não a UTC. → Task 5.

---

## File Structure

```
spike/                         # Task 1, descartável
docs/spike-pauta.md            # achados do teste de pauta
db/schema.ts                   # todas as tabelas (Drizzle)
db/migrations/                 # geradas pelo drizzle-kit
deploy/                        # Caddyfile, serviço systemd, crontab, backup, setup.md
lib/dates.ts                   # todayInSaoPaulo
lib/billref.ts                 # parseBillRef, formatBillRef
lib/sources/types.ts           # House, BillRef, SourceResult, SourceBill, SourceLegislator, AgendaEntry
lib/sources/camara.ts
lib/sources/senado.ts
lib/sources/alrs.ts
lib/sources/index.ts           # sourceFor(house)
lib/agenda/match.ts            # matchAgenda
lib/agenda/diff.ts             # diffAgenda
lib/agenda/email.ts            # buildAlertEmail
lib/agenda/run.ts              # runAgendaCollection
lib/export/csv.ts              # toCsv
lib/db.ts                      # conexão (pg em produção, PGlite nos testes)
lib/auth/{tokens,session,guard}.ts
lib/data/**                    # acesso a dados; toda função recebe o usuário
app/manifest.ts
app/login/                     # pedir link
app/(app)/layout.tsx           # exige sessão; navegação inferior
app/(app)/page.tsx             # início: pendências + em pauta
app/(app)/registros/novo/      # tela de registro
app/(app)/projetos/            # lista, novo, [id] (histórico)
app/(app)/parlamentares/[id]/  # histórico
app/(app)/pauta/               # "Em pauta" + lançamento manual
app/(app)/admin/               # acessos, responsáveis, importação, exportação
app/api/cron/agenda/route.ts
app/api/cron/legislators/route.ts
tests/unit/**                  # Vitest
tests/integration/**           # Vitest + PGlite
tests/e2e/smoke.spec.ts
```

---

### Task 1: Teste de leitura de pauta das três Casas (spike)

Descartável. Sem testes automatizados. Responde ao risco nº 1 do spec antes de qualquer tela.

**Files:**
- Create: `spike/camara.ts`, `spike/senado.ts`, `spike/alrs.ts`, `docs/spike-pauta.md`

**Interfaces:**
- Produces: `docs/spike-pauta.md` com, por Casa: URL exata usada para pauta de comissões e de plenário; exemplo real de resposta; como a proposição aparece (campos de tipo, número, ano, id); antecedência observada entre publicação e reunião; o que `robots.txt` diz; veredito `auto` ou `manual`. As Tasks 3 e 7 leem este arquivo.

- [ ] **Step 1:** Em `spike/camara.ts`, consultar `https://dadosabertos.camara.leg.br/api/v2/eventos` com `dataInicio`/`dataFim` dos próximos 7 dias e, para um evento, `/eventos/{id}/pauta`. Imprimir os campos da proposição de cada item.
- [ ] **Step 2:** Em `spike/senado.ts`, localizar na documentação de `https://legis.senado.leg.br/dadosabertos/` os serviços de agenda de plenário e de comissões, consultar os próximos 7 dias em JSON e imprimir as matérias de cada reunião.
- [ ] **Step 3:** Em `spike/alrs.ts`, ler o `robots.txt` do site da ALRS; localizar as páginas de pauta de comissões e de plenário; tentar uma leitura simples com cliente identificado (`User-Agent: acompanha-fecomercio-rs/0.1`). Se houver recusa (403, 400, bloqueio, `Disallow`), parar e registrar `manual`. Não tentar contornar.
- [ ] **Step 4:** Rodar os três com `npx tsx spike/<casa>.ts` e escrever `docs/spike-pauta.md` no formato acima.
- [ ] **Step 5:** Commit: `chore: spike de leitura de pauta das três Casas`

**Portão:** se o veredito da ALRS for `manual`, as Tasks 3 e 7 implementam `alrs.ts` devolvendo `{ ok: false, error: 'manual' }` para pauta, e a tela "Em pauta" mostra "Pauta da ALRS: lançamento manual". O resto do plano não muda.

---

### Task 2: Base do aplicativo, banco, login por link e acesso restrito

**Files:**
- Create: projeto Next.js na raiz; `db/schema.ts`; `drizzle.config.ts`; `lib/db.ts`; `lib/auth/{tokens,session,guard}.ts`; `lib/mail.ts`; `tests/helpers/db.ts`; `app/login/{page.tsx,actions.ts}`; `app/auth/confirm/route.ts`; `app/(app)/layout.tsx`; `app/manifest.ts`; `middleware.ts`
- Test: `tests/unit/login.test.ts`, `tests/integration/auth.test.ts`

**Interfaces:**
- Produces:
  - Tabelas: `allowed_emails(email text pk, role text check in ('team','admin'))`; `users(id uuid pk, email text unique, name text, role text)`; `login_tokens(token_hash text pk, email text, expires_at timestamptz, used_at timestamptz null, created_at)`; `sessions(id_hash text pk, user_id → users, expires_at timestamptz)`.
  - `type User = { id: string; email: string; name: string; role: 'team' | 'admin' }`
  - `requestLogin(email: string): Promise<{ message: string }>` em `app/login/actions.ts`.
  - `createLoginToken(db, email, now): Promise<string>` — 32 bytes aleatórios em base64url; grava só o SHA-256; validade de 15 minutos.
  - `consumeLoginToken(db, token, now): Promise<{ ok: true; user: User } | { ok: false }>` — uso único; cria o `users` no primeiro acesso copiando `role` de `allowed_emails`; recusa se o e-mail saiu de `allowed_emails`.
  - `createSession(db, userId, now): Promise<string>` e `getSessionUser(db, cookieValue, now): Promise<User | null>` — sessão de 30 dias; cookie `session`, `httpOnly`, `secure`, `sameSite: 'lax'`; guarda só o hash; devolve `null` se o e-mail saiu de `allowed_emails`.
  - `requireUser(): Promise<User>` (sem sessão → redireciona para `/login`) e `requireAdmin(): Promise<User>` (não admin → 403), em `lib/auth/guard.ts`.
  - `db` em `lib/db.ts`; `createTestDb(): Promise<Db>` em `tests/helpers/db.ts` (PGlite com as migrações aplicadas).
  - `sendMail(to: string[], mail: { subject: string; text: string; html: string }): Promise<void>` em `lib/mail.ts` — nodemailer, lendo `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `MAIL_FROM`.

- [ ] **Step 1:** Criar o projeto (`create-next-app` com TypeScript, App Router, Tailwind). Instalar `drizzle-orm`, `pg`, `drizzle-kit`, `@electric-sql/pglite`, `nodemailer`, `vitest`. `git init`.
- [ ] **Step 2: Teste que falha** (`tests/unit/login.test.ts`), com dependências injetadas:

```ts
const MSG = 'Se este e-mail estiver autorizado, você receberá um link de acesso.'
test('autorizado: envia link e responde a mensagem padrão', async () => {
  const sendLink = vi.fn()
  const r = await requestLoginWith({ isAllowed: async () => true, recentRequests: async () => 0, sendLink })(' Ana@Fecomercio-RS.org.br ')
  expect(sendLink).toHaveBeenCalledWith('ana@fecomercio-rs.org.br')
  expect(r.message).toBe(MSG)
})
test('não autorizado: não envia link e responde a mesma mensagem', async () => {
  const sendLink = vi.fn()
  const r = await requestLoginWith({ isAllowed: async () => false, recentRequests: async () => 0, sendLink })('x@gmail.com')
  expect(sendLink).not.toHaveBeenCalled()
  expect(r.message).toBe(MSG)
})
test('5 pedidos na última hora: não envia e responde a mesma mensagem', async () => {
  const sendLink = vi.fn()
  const r = await requestLoginWith({ isAllowed: async () => true, recentRequests: async () => 5, sendLink })('ana@fecomercio-rs.org.br')
  expect(sendLink).not.toHaveBeenCalled()
  expect(r.message).toBe(MSG)
})
```

- [ ] **Step 3:** Rodar `npx vitest run tests/unit/login.test.ts`. Esperado: FAIL, `requestLoginWith` não existe. Implementar `requestLoginWith(deps)(email)`. Rodar. Esperado: PASS.
- [ ] **Step 4:** Escrever as quatro tabelas em `db/schema.ts`, gerar a migração (`npx drizzle-kit generate`) e escrever `createTestDb()`.
- [ ] **Step 5: Testes de integração que falham** (`tests/integration/auth.test.ts`, com `createTestDb()`):

```ts
test('link válido entra e cria o usuário com o perfil de allowed_emails', async () => { /* role 'admin' em allowed_emails ⇒ user.role === 'admin' */ })
test('link usado duas vezes: a segunda é recusada', async () => { /* consumeLoginToken duas vezes ⇒ { ok: true }, depois { ok: false } */ })
test('link vencido é recusado', async () => { /* now = criação + 16 min ⇒ { ok: false } */ })
test('token inexistente é recusado', async () => { /* { ok: false } */ })
test('e-mail removido de allowed_emails perde a sessão', async () => { /* getSessionUser ⇒ null */ })
test('sessão vencida não vale', async () => { /* now = criação + 31 dias ⇒ null */ })
test('o banco guarda o hash, não o token', async () => { /* nenhuma linha de login_tokens ou sessions contém o valor entregue */ })
```

- [ ] **Step 6:** Rodar (FAIL). Implementar `lib/auth/{tokens,session}.ts`. Rodar `npx vitest run tests/integration/auth.test.ts`. Esperado: PASS.
- [ ] **Step 7:** `lib/mail.ts`; `requestLogin` (envia o link `${APP_URL}/auth/confirm?token=…`); `app/auth/confirm/route.ts` (consome o token, grava o cookie, redireciona para `/`; token inválido → `/login?erro=link`, com a mensagem "Este link não vale mais. Peça um novo."); `lib/auth/guard.ts`; `middleware.ts` (sem cookie → `/login`); `app/(app)/layout.tsx` chamando `requireUser()` e com barra inferior: Início, Registrar, Em pauta, Projetos. `app/manifest.ts` com `name: 'Acompanha'`, `display: 'standalone'`, `lang: 'pt-BR'`, ícones 192 e 512.
- [ ] **Step 8:** Em desenvolvimento, sem `SMTP_HOST` definido, `sendMail` escreve o e-mail no console em vez de enviar. Conferir à mão: pedir link, abrir o endereço do console, cair no Início.
- [ ] **Step 9:** Commit: `feat: base, banco, login por link e acesso restrito`

---

### Task 3: Referência de projeto, fontes oficiais e parlamentares

**Files:**
- Create: `lib/billref.ts`, `lib/sources/{types,camara,senado,alrs,index}.ts`, `db/schema.ts` (tabelas `bills` e `legislators`), `lib/data/{bills,legislators}.ts`, `app/api/cron/legislators/route.ts`
- Test: `tests/unit/billref.test.ts`, `tests/unit/sources/{camara,senado,alrs}.test.ts` com respostas gravadas em `tests/fixtures/`

**Interfaces:**
- Consumes: `docs/spike-pauta.md` (URLs e formatos reais); `requireUser()`.
- Produces:

```ts
type House = 'alrs' | 'camara' | 'senado'
type BillRef = { house: House; type: string; number: number; year: number }
type SourceResult<T> = { ok: true; data: T } | { ok: false; error: string }
type SourceBill = BillRef & { officialId: string; summary: string; author: string }
type SourceLegislator = { house: House; officialId: string; name: string; party: string; state: string }
type AgendaEntry = { house: House; ref: Omit<BillRef, 'house'>; body: string; startsAt: string /* ISO */; rapporteur?: string; sourceKey: string }
interface Source {
  fetchBill(ref: Omit<BillRef, 'house'>): Promise<SourceResult<SourceBill>>
  fetchLegislators(): Promise<SourceResult<SourceLegislator[]>>
  fetchAgenda(fromISO: string, toISO: string): Promise<SourceResult<AgendaEntry[]>>
}
function sourceFor(house: House, fetchImpl?: typeof fetch): Source
function parseBillRef(text: string): { type: string; number: number; year: number } | null
function formatBillRef(ref: Omit<BillRef, 'house'>): string   // "PL 418/2026"
```

  - Tabelas `legislators(id, house, official_id, name, party, state, active, unique(house, official_id))` e `bills(id, house, type, number, year, official_id, summary, author, owner_id → users null, tracked boolean default true, created_by, created_at, unique(house, type, number, year))`. Leitura e escrita por qualquer usuário autenticado.
  - `sourceKey` é estável por item de pauta: `${house}:${idDoEvento}:${type}-${number}-${year}`.

- [ ] **Step 1: Teste que falha** (`tests/unit/billref.test.ts`):

```ts
test.each([
  ['PL 418/2026',        { type: 'PL',  number: 418, year: 2026 }],
  ['pl 418-2026',        { type: 'PL',  number: 418, year: 2026 }],
  ['PLP 12/26',          { type: 'PLP', number: 12,  year: 2026 }],
  ['PEC nº 8 de 2025',   { type: 'PEC', number: 8,   year: 2025 }],
  ['  mpv 1357 / 2026 ', { type: 'MPV', number: 1357, year: 2026 }],
])('reconhece %s', (t, exp) => expect(parseBillRef(t)).toEqual(exp))
test.each(['418', 'PL 418', 'PL abc/2026', '', 'PL 0/2026'])('recusa %s', (t) => expect(parseBillRef(t)).toBeNull())
test('formata', () => expect(formatBillRef({ type: 'PL', number: 418, year: 2026 })).toBe('PL 418/2026'))
```

- [ ] **Step 2:** Rodar. Esperado: FAIL. Implementar `parseBillRef` (ano de dois dígitos vira 20xx) e `formatBillRef`. Rodar. Esperado: PASS.
- [ ] **Step 3:** Gravar em `tests/fixtures/` uma resposta real de cada serviço usado (proposição, lista de parlamentares) por Casa, a partir do spike.
- [ ] **Step 4: Testes que falham** por Casa, com `fetchImpl` falso devolvendo o fixture: `fetchBill` devolve `ok: true` com `officialId`, `summary` e `author` não vazios; `fetchLegislators` devolve só parlamentares em exercício, de todos os estados (sem filtrar por RS); resposta HTTP 500 devolve `{ ok: false, error }` sem lançar exceção; proposição inexistente devolve `{ ok: false, error: 'Projeto não encontrado na fonte oficial.' }`.
- [ ] **Step 5:** Implementar as três fontes para `fetchBill` e `fetchLegislators`. `fetchAgenda` fica para a Task 7. Rodar. Esperado: PASS.
- [ ] **Step 6:** Acrescentar as tabelas a `db/schema.ts` e gerar a migração com `npx drizzle-kit generate`. Rota `app/api/cron/legislators/route.ts`: exige cabeçalho `Authorization: Bearer ${CRON_SECRET}`; faz upsert por `(house, official_id)` e marca `active = false` em quem saiu da lista; se uma Casa falhar, não desativa ninguém daquela Casa.
- [ ] **Step 7:** Commit: `feat: referência de projeto, fontes oficiais e parlamentares`

---

### Task 4: Projetos acompanhados

**Files:**
- Create: `app/(app)/projetos/page.tsx`, `app/(app)/projetos/novo/{page.tsx,actions.ts}`, `app/(app)/projetos/[id]/page.tsx`, `app/(app)/admin/importar/{page.tsx,actions.ts}`, `lib/import/bills.ts`
- Test: `tests/unit/import-bills.test.ts`

**Interfaces:**
- Consumes: `parseBillRef`, `sourceFor`, tabela `bills`, `requireUser()`, `requireAdmin()`.
- Produces:
  - `addTrackedBill(input: { house: House; refText: string; ownerId?: string }): Promise<{ ok: true; billId: string } | { ok: false; error: string }>`
  - `parseBillsCsv(csv: string): { rows: { house: House; type: string; number: number; year: number; ownerEmail?: string }[]; errors: { line: number; message: string }[] }` — colunas `casa;projeto;responsavel`, separador `;`, `casa` aceita `ALRS`, `Câmara`, `Senado` sem diferenciar maiúsculas ou acento.

- [ ] **Step 1: Teste que falha** para `parseBillsCsv`: linha válida vira row; linha com projeto ilegível vai para `errors` com o número da linha e a mensagem `Projeto não reconhecido: "<texto>"`; casa desconhecida vai para `errors`; linhas em branco são ignoradas; BOM no início é tolerado.
- [ ] **Step 2:** Rodar (FAIL), implementar, rodar (PASS).
- [ ] **Step 3:** `addTrackedBill`: valida com `parseBillRef` (erro: `Não entendi o projeto. Use o formato PL 418/2026.`); se já existe, devolve o `billId` existente e marca `tracked = true`; busca na fonte; se a fonte falhar, grava mesmo assim com `summary` vazia e `official_id` nulo, e a página do projeto mostra "Ementa pendente: fonte indisponível".
- [ ] **Step 4:** Telas: lista com busca por número e ementa e filtro "meus"; novo projeto (casa, texto do projeto, responsável); página do projeto com ementa, responsável editável e histórico (preenchido na Task 5). Importação (só `admin`): mostra prévia com erros por linha antes de confirmar.
- [ ] **Step 5:** Commit: `feat: projetos acompanhados e importação inicial`

---

### Task 5: Registro de contato pelo celular

**Files:**
- Create: `db/schema.ts` (tabelas de contatos), `lib/data/contacts.ts`, `lib/dates.ts`, `lib/contacts/validate.ts`, `app/(app)/registros/novo/{page.tsx,form.tsx,actions.ts}`, `app/(app)/registros/[id]/editar/page.tsx`, `app/(app)/parlamentares/[id]/page.tsx`, `components/{bill-picker,legislator-picker}.tsx`
- Modify: `app/(app)/projetos/[id]/page.tsx` (histórico)
- Test: `tests/unit/dates.test.ts`, `tests/unit/contact-validate.test.ts`, `tests/integration/contacts.test.ts`

**Interfaces:**
- Consumes: `bills`, `legislators`, `users`, `requireUser()`, `createTestDb()`.
- Produces:
  - `todayInSaoPaulo(now?: Date): string` → `'YYYY-MM-DD'`.
  - Tabelas: `contacts(id, author_id, contact_date date, content text, status text check in ('open','done','cancelled') default 'done', result text, next_action text, due_date date, created_at, updated_at, updated_by)`; `contact_bills(contact_id, bill_id)`; `contact_parties(id, contact_id, legislator_id null, via_aide boolean default false, aide_name text, other_name text, other_role text)`.
  - `type ContactInput = { billIds: string[]; parties: ({ legislatorId: string; viaAide: boolean; aideName?: string } | { otherName: string; otherRole: string })[]; date: string; content: string; status?: 'open' | 'done' | 'cancelled'; result?: string; nextAction?: string; dueDate?: string }`
  - `validateContact(input: ContactInput, today: string): { ok: true } | { ok: false; errors: Record<string, string> }`
  - `saveContact(input: ContactInput): Promise<{ ok: true; id: string } | { ok: false; errors: Record<string, string> }>`
  - `listContactsForBill(billId, limit?)`, `listContactsForLegislator(legislatorId, limit?)` — mais recentes primeiro.

- [ ] **Step 1: Testes que falham:**

```ts
test('hoje em São Paulo às 23h50 locais', () =>
  expect(todayInSaoPaulo(new Date('2026-11-18T02:50:00Z'))).toBe('2026-11-17'))
test('hoje em São Paulo às 00h10 locais', () =>
  expect(todayInSaoPaulo(new Date('2026-11-18T03:10:00Z'))).toBe('2026-11-18'))

const base = { billIds: ['b1'], parties: [{ legislatorId: 'l1', viaAide: false }], date: '2026-11-17', content: 'Conversa sobre o PL.' }
test('mínimo válido', () => expect(validateContact(base, '2026-11-17')).toEqual({ ok: true }))
test('sem projeto', () => expect(validateContact({ ...base, billIds: [] }, '2026-11-17')).toMatchObject({ ok: false, errors: { billIds: 'Escolha ao menos um projeto.' } }))
test('sem interlocutor', () => expect(validateContact({ ...base, parties: [] }, '2026-11-17')).toMatchObject({ ok: false, errors: { parties: 'Informe com quem você falou.' } }))
test('conteúdo vazio', () => expect(validateContact({ ...base, content: '  ' }, '2026-11-17')).toMatchObject({ ok: false, errors: { content: 'Escreva o assunto.' } }))
test('data futura', () => expect(validateContact({ ...base, date: '2026-11-18' }, '2026-11-17')).toMatchObject({ ok: false, errors: { date: 'A data não pode ser futura.' } }))
test('prazo sem próxima ação', () => expect(validateContact({ ...base, dueDate: '2026-11-20' }, '2026-11-17')).toMatchObject({ ok: false, errors: { nextAction: 'Descreva a próxima ação do prazo.' } }))
```

- [ ] **Step 2:** Rodar (FAIL), implementar `lib/dates.ts` e `lib/contacts/validate.ts`, rodar (PASS).
- [ ] **Step 3:** Acrescentar as tabelas a `db/schema.ts` e gerar a migração. Em `lib/data/contacts.ts`, `updateContact(db, user, id, input)` recusa com `{ ok: false, errors: { _: 'Só o autor pode editar este registro.' } }` quando `author_id ≠ user.id`, e preenche `updated_at` e `updated_by`; não existe função de exclusão. Teste de integração (`tests/integration/contacts.test.ts`, com `createTestDb()`): o autor edita; outro usuário `team` é recusado e o registro não muda; `saveContact` grava as linhas de `contact_bills` e `contact_parties` na mesma transação. Rodar `npx vitest run tests/integration/contacts.test.ts`. Esperado: PASS.
- [ ] **Step 4:** Tela `registros/novo`: ordem dos campos Projeto, Com quem, "Falei com assessor" (por parlamentar, revela nome do assessor), Data (pré-preenchida com `todayInSaoPaulo()`), Assunto (textarea com `autoFocus` desligado e sem bloquear o ditado do teclado); "Mais detalhes" recolhido com Status, Resultado, Próxima ação, Prazo. `bill-picker`: mostra primeiro os projetos dos últimos registros do usuário e os de que ele é responsável; busca por número e ementa. `legislator-picker`: busca por nome sem acento; opção "Outro" com nome e cargo. Aceita `?projeto=<id>` e `?parlamentar=<id>` para vir pré-preenchido.
- [ ] **Step 5:** Históricos em `projetos/[id]` e `parlamentares/[id]`: data, com quem (com a marca "via assessor: Nome"), autor, conteúdo, e botão "Registrar contato" já com o vínculo. Edição só aparece para o autor; mostra "Editado por X em dd/mm/aaaa" quando `updated_at ≠ created_at`.
- [ ] **Step 6:** Commit: `feat: registro de contato pelo celular e históricos`

---

### Task 6: Pendências

**Files:**
- Create: `lib/contacts/pending.ts`, `components/pending-list.tsx`
- Modify: `app/(app)/page.tsx`
- Test: `tests/unit/pending.test.ts`

**Interfaces:**
- Consumes: `contacts`.
- Produces: `sortPending(rows: { id: string; nextAction: string; dueDate: string | null; status: string }[], today: string): { id: string; nextAction: string; dueDate: string | null; overdue: boolean }[]` — só `status === 'open'` com `nextAction` não vazia; vencidas primeiro, depois por prazo crescente, sem prazo por último.

- [ ] **Step 1: Teste que falha:** dada a lista [sem prazo, vence 20/11, vencida 10/11, concluída com prazo], com hoje 17/11, devolve [vencida 10/11 (`overdue: true`), 20/11, sem prazo] e exclui a concluída.
- [ ] **Step 2:** Rodar (FAIL), implementar, rodar (PASS).
- [ ] **Step 3:** Início mostra "Minhas pendências" (do usuário logado) com botão "Concluir", que muda o status para `done`. Como só o autor edita, a lista é a dos registros do próprio autor.
- [ ] **Step 4:** Commit: `feat: lista de pendências`

---

### Task 7: Coleta e cruzamento de pauta, tela "Em pauta"

**Files:**
- Create: `db/schema.ts` (tabelas de pauta), `lib/data/agenda.ts`, `lib/agenda/{match,diff,run}.ts`, `app/(app)/pauta/{page.tsx,actions.ts}`
- Modify: `lib/sources/{camara,senado,alrs}.ts` (`fetchAgenda`)
- Test: `tests/unit/agenda/{match,diff,run}.test.ts`, `tests/unit/sources/*-agenda.test.ts`

**Interfaces:**
- Consumes: `AgendaEntry`, `Source`, `bills`, `docs/spike-pauta.md`.
- Produces:
  - Tabelas: `agenda_items(id, house, bill_id, body text, starts_at timestamptz, rapporteur text, source text check in ('auto','manual'), source_key text unique, status text check in ('scheduled','removed') default 'scheduled', notified_signature text, created_by, created_at)`; `collector_runs(id, house, ran_at, ok boolean, message text)`.
  - `matchAgenda(entries: AgendaEntry[], tracked: { id: string; house: House; type: string; number: number; year: number }[]): (AgendaEntry & { billId: string })[]`
  - `signature(e: { startsAt: string; body: string }): string`
  - `diffAgenda(existing: { sourceKey: string; signature: string; status: 'scheduled' | 'removed' }[], incoming: { sourceKey: string; signature: string }[], collectedHouses: House[], houseOf: (sourceKey: string) => House): { added: string[]; changed: string[]; removed: string[] }`
  - `runAgendaCollection(deps: { sources: Record<House, Source>; loadTracked; loadExisting; save; logRun; today: string }): Promise<{ added: AgendaChange[]; changed: AgendaChange[]; removed: AgendaChange[]; failures: { house: House; error: string }[] }>` com `type AgendaChange = { itemId: string; billId: string; kind: 'added' | 'changed' | 'removed' }`. Janela de coleta: de hoje a hoje + 14 dias.

- [ ] **Step 1: Testes que falham:**

```ts
// match: tipo sem diferenciar maiúsculas; só cruza na mesma Casa
test('cruza na mesma Casa', () => { /* PL 418/2026 da ALRS acompanhado; entrada da Câmara com mesmo número não cruza; da ALRS cruza */ })

// diff
test('item já conhecido com a mesma assinatura não entra em nada', () => {
  const r = diffAgenda([{ sourceKey: 'k1', signature: 's1', status: 'scheduled' }], [{ sourceKey: 'k1', signature: 's1' }], ['camara'], () => 'camara')
  expect(r).toEqual({ added: [], changed: [], removed: [] })
})
test('mudança de data entra em changed', () => { /* k1 s1 → k1 s2 ⇒ changed: ['k1'] */ })
test('sumiu da fonte entra em removed', () => { /* existing k1, incoming [] com camara coletada ⇒ removed: ['k1'] */ })
test('Casa que falhou não gera removed', () => { /* existing k1 (senado), incoming [], collectedHouses ['camara'] ⇒ removed: [] */ })
test('item removido que volta entra em added', () => { /* existing k1 status removed, incoming k1 ⇒ added: ['k1'] */ })
test('item manual nunca é removido pela coleta', () => { /* runAgendaCollection ignora source = manual no diff */ })

// run
test('uma Casa fora do ar não impede as outras', async () => {
  // senado devolve { ok: false, error: 'HTTP 503' }; camara devolve 1 entrada cruzada
  // espera: added.length === 1; failures === [{ house: 'senado', error: 'HTTP 503' }]; logRun chamado 3 vezes
})
```

- [ ] **Step 2:** Rodar (FAIL). Implementar `match`, `diff`, `run`. Rodar (PASS).
- [ ] **Step 3:** `fetchAgenda` por Casa, com teste sobre fixture gravado do spike: cada entrada tem `ref`, `body`, `startsAt` em ISO com fuso e `sourceKey` no formato da Task 3. Para Casa com veredito `manual`, devolver `{ ok: false, error: 'manual' }` e testar isso.
- [ ] **Step 4:** Acrescentar as tabelas a `db/schema.ts` e gerar a migração. Em `lib/data/agenda.ts`: `addManualAgendaItem(db, user, input)` sempre grava `source = 'manual'` e `created_by = user.id`; as funções usadas pelo coletor (`loadExisting`, `save`, `logRun`) não recebem usuário e só são chamadas pela rota de cron.
- [ ] **Step 5:** Tela `pauta`: itens `scheduled` dos próximos 14 dias agrupados por dia, com projeto, Casa, comissão ou plenário, hora, relator e link para o projeto; itens retirados aparecem riscados por 2 dias. No topo, uma linha por Casa com o resultado da última coleta: "Câmara: atualizada hoje às 06h05", "Senado: falha na última leitura (HTTP 503)" ou "ALRS: lançamento manual". Formulário "Lançar item de pauta": projeto, comissão ou plenário, data e hora, relator.
- [ ] **Step 6:** Commit: `feat: coleta e cruzamento de pauta e tela Em pauta`

---

### Task 8: E-mail de alerta e rotina diária

**Files:**
- Create: `lib/agenda/email.ts`, `lib/agenda/recipients.ts`, `app/api/cron/agenda/route.ts`, `deploy/crontab`
- Test: `tests/unit/agenda/{email,recipients}.test.ts`

**Interfaces:**
- Consumes: `runAgendaCollection`, `AgendaChange`, `listContactsForBill`, `formatBillRef`.
- Produces:
  - `recipientsFor(bill: { ownerEmail: string | null }, teamEmails: string[]): string[]` — o responsável; sem responsável, toda a equipe.
  - `buildAlertEmail(input: { kind: 'added' | 'changed' | 'removed'; billLabel: string; summary: string; houseLabel: string; body: string; startsAtLocal: string; rapporteur?: string; lastContacts: { date: string; who: string; excerpt: string }[]; failures: { houseLabel: string }[]; appUrl: string }): { subject: string; text: string; html: string }`
  - `sendMail(to: string[], mail: { subject: string; text: string; html: string }): Promise<void>` — já criado na Task 2 (nodemailer por SMTP); aqui ele só é usado.
  - `deploy/crontab`, com `CRON_TZ=America/Sao_Paulo`: `0 6 * * *` chama `/api/cron/agenda` e `0 5 * * 1` chama `/api/cron/legislators`, ambos por `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/...`.

- [ ] **Step 1: Testes que falham:**

```ts
test('responsável recebe sozinho', () => expect(recipientsFor({ ownerEmail: 'a@x' }, ['a@x', 'b@x'])).toEqual(['a@x']))
test('sem responsável vai para toda a equipe', () => expect(recipientsFor({ ownerEmail: null }, ['a@x', 'b@x'])).toEqual(['a@x', 'b@x']))

const base = { billLabel: 'PL 418/2026', summary: 'Altera…', houseLabel: 'ALRS', body: 'Comissão de Finanças', startsAtLocal: '19/11/2026 às 09h00', lastContacts: [], failures: [], appUrl: 'https://app/projetos/1' }
test('assunto de entrada em pauta', () => expect(buildAlertEmail({ ...base, kind: 'added' }).subject).toBe('Em pauta: PL 418/2026 — Comissão de Finanças, 19/11/2026 às 09h00'))
test('assunto de mudança', () => expect(buildAlertEmail({ ...base, kind: 'changed' }).subject).toMatch(/^Pauta alterada: PL 418\/2026/))
test('assunto de retirada', () => expect(buildAlertEmail({ ...base, kind: 'removed' }).subject).toMatch(/^Retirado de pauta: PL 418\/2026/))
test('mostra no máximo os três últimos contatos', () => { /* 5 contatos na entrada ⇒ o texto contém os 3 primeiros e não o 4º */ })
test('sem contatos diz isso', () => expect(buildAlertEmail({ ...base, kind: 'added' }).text).toContain('Nenhum contato registrado sobre este projeto.'))
test('falha de outra Casa aparece no rodapé', () => expect(buildAlertEmail({ ...base, kind: 'added', failures: [{ houseLabel: 'Senado' }] }).text).toContain('Atenção: a leitura da pauta do Senado falhou hoje.'))
test('escapa HTML do conteúdo', () => { /* excerpt com <script> não aparece cru em html */ })
```

- [ ] **Step 2:** Rodar (FAIL), implementar, rodar (PASS).
- [ ] **Step 3:** Rota `app/api/cron/agenda/route.ts`: exige `Authorization: Bearer ${CRON_SECRET}` (401 caso contrário); chama `runAgendaCollection`; para cada mudança, monta e envia o e-mail e só então grava `notified_signature` — se o envio falhar, a assinatura não é gravada e o item é reenviado na próxima execução. Se todas as Casas falharem e não houver mudança, envia aos `admin` um e-mail "Leitura de pauta falhou hoje em todas as Casas".
- [ ] **Step 4:** Rodar localmente `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/agenda` duas vezes com um projeto acompanhado que esteja em pauta. Esperado: 1 e-mail na primeira, 0 na segunda.
- [ ] **Step 5:** Commit: `feat: e-mail de alerta de pauta e rotina diária`

---

### Task 9: Exportação em planilha

**Files:**
- Create: `lib/export/csv.ts`, `app/(app)/admin/exportar/{page.tsx,route.ts}`
- Test: `tests/unit/csv.test.ts`

**Interfaces:**
- Produces: `toCsv(rows: Record<string, unknown>[], columns: { key: string; header: string }[]): string` — separador `;`, BOM UTF-8 no início, `\r\n`, aspas dobradas, datas como vieram.
- Arquivos: `projetos.csv`, `parlamentares.csv`, `registros.csv` (uma linha por par registro × interlocutor × projeto, com `official_id` do projeto e do parlamentar, e as colunas `data;projeto;casa;interlocutor;via_assessor;assessor;conteudo;status;resultado;proxima_acao;prazo;autor`), `pauta.csv`.

- [ ] **Step 1: Teste que falha:** valor com `;`, com aspas e com quebra de linha sai entre aspas e com aspas dobradas; `null` vira vazio; acentos preservados; o texto começa com `﻿`.
- [ ] **Step 2:** Rodar (FAIL), implementar, rodar (PASS).
- [ ] **Step 3:** Página de exportação (qualquer usuário autorizado) com um botão por arquivo.
- [ ] **Step 4:** Commit: `feat: exportação em planilha`

---

### Task 10: Publicação na VPS e teste de fumaça

**Files:**
- Create: `tests/e2e/smoke.spec.ts`, `README.md`, `.env.example`, `deploy/{setup.md,Caddyfile,acompanha.service,crontab,backup.sh,deploy.sh}`

- [ ] **Step 1: Teste de fumaça** (Playwright, viewport 375×812, contra um PostgreSQL local de teste, com usuário e sessão criados direto no banco): acompanha um projeto (fonte simulada por variável `SOURCES_FIXTURE=1`), registra um contato escolhendo projeto e parlamentar e marcando "falei com assessor", e vê o registro no histórico do projeto e no do parlamentar com a marca "via assessor".
- [ ] **Step 2:** Rodar `npx playwright test`. Esperado: 1 passed.
- [ ] **Step 3:** `README.md` e `.env.example` com as variáveis `DATABASE_URL`, `APP_URL`, `CRON_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`; como rodar local; como autorizar o primeiro `admin` (inserir em `allowed_emails`); formato da planilha de carga inicial.
- [ ] **Step 4:** Arquivos de `deploy/`:
  - `setup.md`: passo a passo para uma VPS Ubuntu 24.04 limpa — usuário sem privilégios `acompanha`; acesso SSH só por chave, sem senha e sem root; `ufw` liberando só 22, 80 e 443; `unattended-upgrades` ligado; Node.js 24 LTS; PostgreSQL do repositório do Ubuntu, escutando só em `localhost`, com banco e usuário próprios; Caddy.
  - `Caddyfile`: o domínio escolhido com `reverse_proxy 127.0.0.1:3000`.
  - `acompanha.service`: `next start` na porta 3000, em `127.0.0.1`, como usuário `acompanha`, lendo `/etc/acompanha.env` (permissão 600), `Restart=always`.
  - `crontab`: as duas linhas da Task 8 e `30 3 * * *` para `backup.sh`.
  - `backup.sh`: `pg_dump` compactado em `/var/backups/acompanha/AAAA-MM-DD.sql.gz`, apagando os de mais de 14 dias; sai com erro se o arquivo gerado estiver vazio.
  - `deploy.sh`: `git pull`, `npm ci`, `npm run build`, `npx drizzle-kit migrate`, `systemctl restart acompanha`.
- [ ] **Step 5: Requer o Djonathan:** contratar a VPS; apontar um domínio ou subdomínio para o IP dela; fornecer os dados de um servidor SMTP (serviço de envio ou caixa de e-mail existente). Sem esses três itens, a task para aqui.
- [ ] **Step 6:** Executar `deploy/setup.md` na VPS e rodar `deploy.sh`. Conferir: `https://<domínio>` abre com cadeado; a porta 5432 não responde de fora; `systemctl status acompanha` está ativo.
- [ ] **Step 7:** Em produção: entrar pelo celular, instalar na tela inicial, registrar um contato, disparar o cron uma vez com `curl` e conferir a tela "Em pauta" e o e-mail. Rodar `backup.sh` e restaurar o arquivo num banco vazio para provar que o backup serve.
- [ ] **Step 8:** Commit: `chore: publicação na VPS e teste de fumaça`
