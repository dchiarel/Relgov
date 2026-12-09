# Mobilização Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** base de empresas, modelos, disparos com fila e histórico (e-mail funcionando; WhatsApp e notificação prontos e desligados até a configuração) e o robô de cadastro no WhatsApp, dentro do RelGov.

**Architecture:** tabelas novas em `db/schema.ts`; regras puras em `lib/mobilization/` (CNPJ, telefone, modelos, público, robô); acesso ao banco em `lib/data/mobilization/`; canais de envio atrás de uma interface única (`Channel`), escolhidos pelo ambiente; um trabalhador chamado pelo cron a cada minuto esvazia a fila; rotas públicas sem login só para webhook da Meta, clique e descadastro.

**Tech Stack:** Next.js 16 (ler `node_modules/next/dist/docs/` antes de rotas e Server Actions), Drizzle + PGlite/Postgres, nodemailer, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-mobilizacao-design.md`

## Global Constraints

- **Nenhum disparo sai sem uma pessoa confirmar na tela.** Nada de envio automático; o aviso de pauta só ganha um atalho.
- WhatsApp: só para quem tem consentimento vigente **no WhatsApp**; fora da janela de 24 h, só modelo aprovado pela Meta.
- Ninguém `descadastrado` recebe nada; em cada canal, só quem tem consentimento vigente naquele canal; uma mensagem por pessoa por canal por disparo.
- Base antiga não confirmada recebe e-mail e notificação (aceite dos termos do Representa+); "só confirmados" vem ligado por padrão no filtro.
- Consentimento nunca é apagado nem editado: revogar cria registro novo; guarda canal, quando, origem e versão do texto.
- Segredos (Meta, e-mail de mobilização, VAPID) só no ambiente (`/etc/relgov.env`, `.env.local`), nunca no banco nem na tela.
- E-mail de mobilização usa configuração própria (`MOB_SMTP_*`, `MOB_MAIL_FROM`), separada de `SMTP_*`; sem ela, fora de produção, escreve no console.
- Todo e-mail leva link de descadastro e cabeçalho `List-Unsubscribe`.
- Regra de conferência: telefone ou e-mail que confirma **mais de 3** CNPJs → essas empresas ficam `em_conferencia`.
- Link do projeto no PWA: `https://representa.fecomercio-rs.org.br/projects/<cms_id em minúsculas>`; projeto sem `cms_id` não leva link.
- Texto em português direto, sóbrio (PRODUCT.md, DESIGN.md); celular primeiro (375 px, sem rolagem horizontal).
- Nenhum disparo enviado é apagado.

## Review Focus

- CNPJ digitado com pontuação, espaços ou dígito verificador errado no robô: aceita o válido em qualquer formato, recusa o inválido explicando, sem avançar.
- A mesma pessoa em duas empresas, ou empresa com vários interesses no mesmo projeto: um envio só por pessoa e canal.
- Trabalhador rodando duas vezes ao mesmo tempo (cron atrasado): nenhum envio sai em dobro.
- Pessoa que revoga o consentimento depois de o disparo entrar na fila e antes de sair: não recebe.
- Webhook com assinatura inválida ou corpo repetido pela Meta: recusado / sem efeito em dobro.

---

### Task 1: Tabelas da mobilização

**Files:**
- Modify: `db/schema.ts` (final do arquivo)
- Create: migração gerada em `db/migrations/` (`npm run db:generate`)
- Test: `tests/integration/mobilization-schema.test.ts`

**Interfaces:**
- Produces (tabelas Drizzle exportadas):
  - `companies`: `id uuid`, `cnpj text unique` (14 dígitos), `legalName`, `tradeName?`, `city?`, `uf?`, `cnae?`, `status` (`nao_confirmado|em_conferencia|confirmado|descadastrado`, default `nao_confirmado`), `origin` (`representa|whatsapp|manual|demonstracao`), `representaId? unique`, `createdAt`, `confirmedAt?`, `pendingRepresentaSync boolean default false`.
  - `companyPeople`: `id`, `companyId → companies cascade`, `name`, `role?`, `email?`, `phone?` (E.164 sem `+`), `origin`, `representaUserId? unique`, `invalidEmail boolean`, `invalidPhone boolean`, `createdAt`.
  - `consents`: `id`, `personId → companyPeople cascade`, `channel` (`whatsapp|email|push`), `granted boolean`, `source` (`robo|representa|manual|descadastro`), `textVersion text`, `at timestamptz`. Índice `(personId, channel, at desc)`.
  - `consentTexts`: `version text pk`, `body text`, `createdAt`.
  - `topics`: `id`, `name unique`, `active boolean`. `companyTopics`: pk `(companyId, topicId)`.
  - `billInterests`: pk `(companyId, billId)`, `following boolean`, `stance` (`apoia|nao_apoia|null`), `relevance smallint null` (1–5, check), `source`, `updatedAt`. `billInterestEvents`: `id`, `companyId`, `billId`, `following`, `stance`, `relevance`, `source`, `at` (histórico de cada mudança).
  - `pushSubscriptions`: `id`, `companyId?`, `endpoint unique`, `p256dh`, `auth`, `active boolean`, `createdAt`.
  - `messageTemplates`: `id`, `name`, `kind` (`livre|whatsapp`), `channels text[]`, `subject?`, `body`, `waName?`, `waLanguage?`, `waStatus?` (`aprovado|em_analise|recusado`), `waParams jsonb?` (lista de campos na ordem dos `{{n}}`), `createdBy → users`, `updatedAt`, `archived boolean`.
  - `dispatches`: `id`, `billId?`, `templateId?`, `channels text[]`, `audience jsonb` (`AudienceFilter`), `subject?`, `body`, `status` (`rascunho|na_fila|enviando|concluido|cancelado`), `createdBy`, `createdAt`, `sentBy?`, `sentAt?`, `cancelledAt?`, `counts jsonb` (números por canal no momento da confirmação).
  - `deliveries`: `id`, `dispatchId → dispatches cascade`, `personId`, `companyId`, `channel`, `token text unique` (clique/descadastro), `status` (`na_fila|enviado|entregue|lido|falhou|cancelado`), `attempts int`, `nextAttemptAt`, `lockedUntil?`, `providerId?` (id da Meta / Message-ID), `error?`, `sentAt?`, `deliveredAt?`, `readAt?`, `clickedAt?`, `unsubscribedAt?`. Unique `(dispatchId, personId, channel)`. Índice `(status, nextAttemptAt)`.
  - `waConversations`: `phone text pk`, `step text`, `data jsonb`, `windowUntil timestamptz`, `failedTries int`, `needsHuman boolean`, `updatedAt`. `waMessages`: `id`, `phone`, `direction` (`in|out`), `waMessageId? unique`, `body`, `at`.

- [ ] **Step 1: teste** — `createTestDb()`; insere empresa `cnpj: "11222333000181"`; segunda com o mesmo CNPJ lança; `billInterests` com `relevance: 6` lança; `deliveries` repetindo `(dispatchId, personId, channel)` lança.
- [ ] **Step 2:** `npx vitest run tests/integration/mobilization-schema.test.ts` → FAIL (tabelas não existem).
- [ ] **Step 3:** escrever as tabelas e `npm run db:generate`; conferir o SQL gerado (checks e índices).
- [ ] **Step 4:** teste → PASS; `npm test` inteiro verde (o copiador de banco `lib/migrate/copy-db.ts` pega tabelas novas sozinho).
- [ ] **Step 5:** commit `feat: tabelas da mobilização (empresas, consentimentos, interesses, modelos, disparos, envios, conversas do WhatsApp)`.

### Task 2: CNPJ, telefone e consulta da Receita

**Files:** Create `lib/mobilization/ids.ts`, `lib/mobilization/receita.ts`; Test `tests/unit/mobilization-ids.test.ts`

**Interfaces — Produces:**
- `normalizeCnpj(input: string): string | null` — só dígitos; 14 dígitos e DV válidos, senão `null`; recusa todos iguais.
- `formatCnpj(cnpj: string): string` → `11.222.333/0001-81`.
- `normalizePhone(input: string): string | null` — Brasil: aceita com/sem `+55`, com/sem 9º dígito, devolve `55DDNNNNNNNNN`; `null` se impossível.
- `lookupCnpj(cnpj, fetchFn = fetch): Promise<{ legalName; tradeName?; city?; uf?; cnae? } | null>` — `GET https://brasilapi.com.br/api/cnpj/v1/{cnpj}`, timeout 8 s, `null` em erro ou 404 (nunca lança).

- [ ] **Step 1: testes** — `normalizeCnpj("11.222.333/0001-81") === "11222333000181"`; `"11222333000182"` → null; `"00000000000000"` → null; `normalizePhone("(51) 99999-1234") === "5551999991234"`; `normalizePhone("+55 51 99999 1234")` igual; `normalizePhone("123")` null; `lookupCnpj` com `tests/helpers/fake-fetch.ts`: 200 mapeia `razao_social`, `nome_fantasia`, `municipio`, `uf`, `cnae_fiscal_descricao`; 500 → null.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** rodar → PASS. **Step 5:** commit.

### Task 3: Empresas, pessoas e consentimento

**Files:** Create `lib/data/mobilization/companies.ts`; Test `tests/integration/mobilization-companies.test.ts`

**Interfaces:**
- Consumes: tabelas da Task 1; `normalizeCnpj`, `normalizePhone`.
- Produces:
  - `CONSENT_TEXT_VERSION = "2026-12-v1"` e `ensureConsentText(db)` (grava o texto da spec se não existir).
  - `upsertCompany(db, input: { cnpj; legalName; tradeName?; city?; uf?; cnae?; origin; representaId? }): Promise<{ id: string; created: boolean }>` — não rebaixa `confirmado`/`descadastrado`.
  - `addPerson(db, companyId, p: { name; role?; email?; phone?; origin; representaUserId? }): Promise<string>` — mesma empresa + mesmo e-mail ou telefone reaproveita a pessoa (atualiza nome/cargo).
  - `setConsent(db, personId, channel, granted, source, textVersion?)` — sempre insere.
  - `currentConsent(db, personId, channel): Promise<boolean>` — o registro mais recente.
  - `confirmCompany(db, companyId, by: { phone?: string; email?: string }, now)` — vira `confirmado`, `confirmedAt = now`; depois aplica a regra de conferência: se o telefone ou o e-mail aparecer em pessoas de **mais de 3** empresas confirmadas/em conferência, todas essas viram `em_conferencia`.
  - `reviewCompany(db, companyId, decision: "aprovar" | "descadastrar", user)`.
  - `unsubscribe(db, personId, channel | "todos", source = "descadastro")` — revoga; se nenhuma pessoa da empresa tiver consentimento vigente em canal algum → empresa `descadastrado`.
  - `markCompanyUnsubscribed(db, companyId, user)` — manual.
  - `listCompanies(db, f: { q?; status?; origin?; topicId?; city?; page? }): Promise<{ rows: CompanyRow[]; total: number }>` (busca sem acento por nome e por CNPJ com ou sem pontuação; 50 por página).
  - `getCompany(db, id)` → empresa, pessoas com consentimento vigente por canal, interesses (com apelido do projeto), últimas 20 entregas.
  - `companiesCsv(db, f): Promise<string>` — colunas `CNPJ;Razão social;Município;UF;Situação;Origem;Confirmada em`.
  - `mobilizationSummary(db): Promise<{ byStatus: Record<Status, number>; confirmedByMonth: { month: string; n: number }[]; byOrigin: Record<Origin, number> }>`.

- [ ] **Step 1: testes** — upsert do mesmo CNPJ devolve `created:false` e não rebaixa `confirmado`; `currentConsent` após conceder e revogar = false e há 2 linhas; 4 empresas confirmadas pelo mesmo telefone → as 4 `em_conferencia`, 3 → todas `confirmado`; `unsubscribe` da única pessoa em "todos" → empresa `descadastrado`, com outra pessoa ainda consentindo → empresa segue; busca `"11.222.333"` acha a empresa; CSV tem cabeçalho exato e a linha.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** commit.

### Task 4: Modelos e preenchimento dos campos

**Files:** Create `lib/mobilization/render.ts`, `lib/data/mobilization/templates.ts`; Test `tests/unit/mobilization-render.test.ts`, `tests/integration/mobilization-templates.test.ts`

**Interfaces — Produces:**
- `FIELDS = ["empresa","pessoa","projeto","numero","situacao","pauta_data","pauta_comissao","link","parlamentares"] as const`; campos no texto como `{{empresa}}`.
- `type RenderContext = Partial<Record<(typeof FIELDS)[number], string>>`.
- `renderText(body, ctx): string` — campo ausente vira `""`; campo desconhecido fica como está.
- `renderEmail(subject, body, ctx, links: { click: string; unsubscribe: string }): Mail` — `text` e `html` (corpo escapado, quebras em `<p>`/`<br>`, `{{link}}` vira o endereço de clique), rodapé fixo "Você recebe este aviso porque se cadastrou no Representa+. Para não receber mais: <link>".
- `representaUrl(cmsId: string | null): string | null` (constraint do link).
- `billContext(db, billId): Promise<RenderContext>` — apelido, número/ano, situação, próxima pauta (data e comissão) e `parlamentares`: relator da pauta e membros da comissão quando conhecidos, uma linha por pessoa com e-mail/telefone do gabinete; vazio se não souber.
- `listTemplates(db, { includeArchived? })`, `saveTemplate(db, user, t)`, `archiveTemplate(db, id)`.
- `seedDefaultTemplates(db, user)` — cria, se não existirem, "Fale com os deputados", "Projeto em pauta", "Receba os alertas no WhatsApp" (texto deste último com `{{link_whatsapp}}`, que é `https://wa.me/<WA_PUBLIC_NUMBER>?text=Quero%20receber%20os%20alertas`; campo acrescentado a `FIELDS`).
- `syncWhatsappTemplates(db, fetchFn)` — `GET https://graph.facebook.com/v21.0/{WA_BUSINESS_ACCOUNT_ID}/message_templates` com `WA_TOKEN`; grava/atualiza `kind = "whatsapp"` com `waStatus` (APPROVED → aprovado, PENDING → em_analise, REJECTED → recusado) e `waParams` lidos do componente BODY. Sem as variáveis de ambiente: lança `"WhatsApp não configurado"`.

- [ ] **Step 1: testes** — `renderText("Olá {{empresa}} {{x}}", {empresa:"A&B"})` = `"Olá A&B {{x}}"`; `renderEmail` escapa `<script>` no html, leva o rodapé e o link de descadastro em `text` e `html`; `representaUrl("B8114A28-6788-4B4F-A439-1CB09E442DD5")` = `https://representa.fecomercio-rs.org.br/projects/b8114a28-6788-4b4f-a439-1cb09e442dd5`, `null` → null; `seedDefaultTemplates` duas vezes cria 3; `syncWhatsappTemplates` com fake-fetch grava status e parâmetros.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** commit.

### Task 5: Público do disparo

**Files:** Create `lib/data/mobilization/audience.ts`; Test `tests/integration/mobilization-audience.test.ts`

**Interfaces — Produces:**
- `type Channel = "whatsapp" | "email" | "push"`.
- `type AudienceFilter = { billId?: string; following?: boolean; stance?: "apoia" | "nao_apoia"; minRelevance?: number; topicIds?: string[]; cities?: string[]; onlyConfirmed: boolean }` — sem `billId`, as condições de interesse são ignoradas.
- `type Recipient = { personId; companyId; channel: Channel }`.
- `resolveAudience(db, f, channels: Channel[]): Promise<Recipient[]>` — aplica sempre: empresa não `descadastrado` (e não `em_conferencia` quando `onlyConfirmed`); consentimento vigente no canal; e-mail exige `email` e `!invalidEmail`; WhatsApp exige `phone`, `!invalidPhone` e consentimento **whatsapp**; push exige assinatura ativa da empresa (destinatário = pessoa principal, a primeira criada); um por `(personId, channel)`.
- `countAudience(db, f, channels): Promise<{ companies: number; byChannel: Record<Channel, number> }>`.

- [ ] **Step 1: testes** — base com 5 empresas cobrindo: descadastrada (fora), sem consentimento de e-mail (fora do e-mail), consentimento só de e-mail (fora do WhatsApp), `em_conferencia` (fora com `onlyConfirmed`, dentro sem), não confirmada com consentimento de e-mail importado (dentro quando `onlyConfirmed:false`); `stance:"apoia"` e `minRelevance:4` filtram; pessoa com dois interesses no projeto aparece uma vez; e-mail inválido fica fora.
- [ ] **Step 2–4:** FAIL → implementar (uma consulta SQL com `distinct on`) → PASS. **Step 5:** commit.

### Task 6: Disparo — rascunho, teste, confirmação e cancelamento

**Files:** Create `lib/data/mobilization/dispatches.ts`; Test `tests/integration/mobilization-dispatches.test.ts`

**Interfaces:**
- Consumes: `resolveAudience`, `countAudience`, `renderText`.
- Produces:
  - `saveDraft(db, user, d: { id?; billId?; templateId?; channels; audience; subject?; body }): Promise<string>`.
  - `validateDispatch(d, templates): string[]` — mensagens de erro em português: sem canal; texto vazio; e-mail sem assunto; WhatsApp sem modelo `aprovado`; canal não configurado (`channelStatus` da Task 7).
  - `confirmDispatch(db, user, id, now): Promise<{ queued: number }>` — só de `rascunho`; grava `counts`, `sentBy`, `sentAt`, status `na_fila`, insere `deliveries` (token aleatório de 32 bytes base64url, `nextAttemptAt = now`) com `on conflict do nothing`.
  - `sendTest(db, user, id, deps: { channels: ChannelSet })` — envia ao próprio usuário (e-mail dele; WhatsApp só se `WA_TEST_PHONE`), sem criar `deliveries`, assunto prefixado `[TESTE]`.
  - `cancelDispatch(db, id, now)` — entregas `na_fila` viram `cancelado`; disparo `cancelado`.
  - `listDispatches(db, { page })`, `getDispatchReport(db, id)` → por canal: `na_fila, enviado, entregue, lido, clicado, falhou` (com motivos agrupados), `descadastros`, e `votaramDepois` (interesses com `billInterestEvents.at > sentAt` entre os destinatários; 0 sem projeto).
  - `billMobilization(db, billId)` → `{ following, apoia, naoApoia, relevanciaMedia, dispatches: { id; sentAt; sentBy; channels }[] }`.

- [ ] **Step 1: testes** — confirmar duas vezes: a segunda lança e não duplica entregas; rascunho com WhatsApp e modelo `em_analise` → `validateDispatch` devolve "O modelo de WhatsApp ainda não foi aprovado pela Meta."; cancelar deixa `na_fila` → `cancelado` e preserva `enviado`; relatório conta `clicado` e `votaramDepois`; disparos nunca são removidos por nenhuma função.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** commit.

### Task 7: Canais e trabalhador da fila

**Files:** Create `lib/mobilization/channels.ts`, `lib/data/mobilization/worker.ts`, `app/api/cron/mobilizacao/route.ts`; Modify `deploy/crontab`, `.env.example`; Test `tests/integration/mobilization-worker.test.ts`

**Interfaces:**
- Produces:
  - `type SendResult = { ok: true; providerId?: string } | { ok: false; permanent: boolean; error: string }`.
  - `interface ChannelSender { send(msg: OutboundMessage): Promise<SendResult> }`; `OutboundMessage = { channel; to: string; subject?; text; html?; headers?; waTemplate?: { name; language; params: string[] } }`.
  - `type ChannelSet = Partial<Record<Channel, ChannelSender>>`; `channelsFromEnv(): ChannelSet` — e-mail sempre (console fora de produção sem `MOB_SMTP_HOST`); WhatsApp só com `WA_PHONE_NUMBER_ID` + `WA_TOKEN` (POST `https://graph.facebook.com/v21.0/{id}/messages`, tipo `template`; erros 131026/131047/100 e número inválido = permanentes); push só com `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (biblioteca `web-push`; 404/410 = permanente e desativa a assinatura).
  - `channelStatus(): Record<Channel, "pronto" | "aguardando configuração">`.
  - `runDeliveryWorker(db, deps: { channels: ChannelSet; now: Date; appUrl: string; limits?: Partial<Record<Channel, number>> }): Promise<{ sent; failed; retried; skipped }>` — por canal pega até `limits[channel]` (padrão: e-mail 200, WhatsApp 60, push 300 por execução) entregas `na_fila` com `nextAttemptAt <= now` e `lockedUntil` nulo ou vencido, travando com `update … where id in (select … for update skip locked) returning`, `lockedUntil = now + 5 min`; antes de enviar, confere de novo consentimento e situação da empresa (revogado → `cancelado`, `error = "consentimento revogado"`); monta a mensagem com `renderEmail`/`renderText` e o contexto (`billContext` + empresa + pessoa), links `${appUrl}/m/c/${token}` e `${appUrl}/m/sair/${token}`, cabeçalhos `List-Unsubscribe: <${appUrl}/m/sair/${token}>` e `List-Unsubscribe-Post: List-Unsubscribe=One-Click`; falha temporária: `attempts++`, `nextAttemptAt = now + 2^attempts min`, após a 3ª → `falhou`; permanente: `falhou` e marca `invalidEmail`/`invalidPhone`; disparo vira `enviando` e, sem entregas `na_fila`, `concluido`.
  - Rota `GET /api/cron/mobilizacao` com `isCronAuthorized`; erro → `reportRoutineFailure(..., "mobilização", err)`.
  - Crontab: `* * * * * /opt/relgov/deploy/cron.sh mobilizacao 55 >> /var/log/relgov/cron.log 2>&1`.
  - `.env.example`: `MOB_SMTP_HOST`, `MOB_SMTP_PORT`, `MOB_SMTP_USER`, `MOB_SMTP_PASS`, `MOB_MAIL_FROM`, `WA_PHONE_NUMBER_ID`, `WA_BUSINESS_ACCOUNT_ID`, `WA_TOKEN`, `WA_APP_SECRET`, `WA_VERIFY_TOKEN`, `WA_PUBLIC_NUMBER`, `WA_TEST_PHONE`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, comentados.

- [ ] **Step 1: testes** (canais falsos que registram chamadas) — dois `runDeliveryWorker` em paralelo (`Promise.all`) sobre 10 entregas → 10 envios, nenhum repetido; revogar consentimento depois de confirmar → entrega `cancelado`, nada enviado; falha temporária 3 vezes → `falhou` com `attempts = 3`; permanente → `falhou` na 1ª e `invalidEmail = true`; o e-mail enviado leva `List-Unsubscribe` e o link `/m/c/`; último envio → disparo `concluido`; limite de 2 por canal envia 2 e deixa o resto.
- [ ] **Step 2–4:** FAIL → implementar → PASS. `npm i web-push @types/web-push` (dependência nova; justificar no commit).
- [ ] **Step 5:** commit.

### Task 8: Rotas públicas — clique, descadastro e webhook da Meta

**Files:** Create `app/m/c/[token]/route.ts`, `app/m/sair/[token]/page.tsx`, `app/m/sair/[token]/actions.ts`, `app/api/whatsapp/webhook/route.ts`, `lib/mobilization/meta.ts`; Modify `proxy.ts` (matcher exclui `m/` e `api/whatsapp/`); Test `tests/integration/mobilization-public.test.ts`, `tests/unit/meta-signature.test.ts`

**Interfaces:**
- Consumes: `unsubscribe`, `handleInbound` (Task 9).
- Produces:
  - Clique: grava `clickedAt` (só a primeira vez) e redireciona 302 para `representaUrl(bill.cmsId)` ou, sem projeto/sem `cmsId`, para `https://representa.fecomercio-rs.org.br`; token desconhecido → mesma página inicial, sem erro.
  - Descadastro: página sem login, com a marca, "Não receber mais por e-mail" / "Não receber mais nada"; POST de um clique (`List-Unsubscribe-Post`) revoga o canal da entrega; grava `unsubscribedAt`. Token desconhecido → "Link inválido ou expirado".
  - `verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean` — HMAC-SHA256, `timingSafeEqual`.
  - `parseWebhook(body): { messages: { from; id; text; at }[]; statuses: { id; status: "sent"|"delivered"|"read"|"failed"; error? }[] }`.
  - Webhook `GET`: `hub.mode=subscribe` e `hub.verify_token === WA_VERIFY_TOKEN` → devolve `hub.challenge`, senão 403. `POST`: assinatura inválida → 401; mensagem com `waMessageId` já gravado → ignorada; status atualiza a entrega por `providerId` (`delivered → entregue`, `read → lido`, `failed → falhou`); responde 200 rápido.

- [ ] **Step 1: testes** — assinatura certa/errada/ausente; `parseWebhook` com um corpo real da documentação da Meta (texto + status); clique duas vezes mantém o primeiro `clickedAt`; descadastro "só e-mail" deixa o WhatsApp vigente; mesma mensagem entregue duas vezes ao webhook gera uma resposta só.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** commit.

### Task 9: Robô de cadastro

**Files:** Create `lib/mobilization/bot.ts` (máquina de estados pura), `lib/data/mobilization/bot.ts` (aplica efeitos); Test `tests/unit/mobilization-bot.test.ts`, `tests/integration/mobilization-bot.test.ts`

**Interfaces:**
- Produces:
  - `type BotStep = "inicio" | "cnpj" | "confirma_empresa" | "nome" | "cargo" | "email" | "temas" | "consentimento" | "fim"`.
  - `type BotState = { step: BotStep; data: { cnpj?; company?: { legalName; city? }; known?: boolean; name?; role?; email?; topicIds?: string[]; consents?: Channel[] }; failedTries: number }`.
  - `type BotEffect = { kind: "lookup"; cnpj } | { kind: "save" } | { kind: "unsubscribe" } | { kind: "human" }`.
  - `nextTurn(state: BotState, text: string, ctx: { topics: { id; name }[]; lookup?: { legalName; city? } | null; known?: boolean }): { state: BotState; replies: string[]; effects: BotEffect[] }` — comandos globais `SAIR` (descadastra, encerra) e `AJUDA`; resposta não entendida repete a pergunta, na 3ª tentativa emite `human`; temas por números separados por vírgula ("1, 3"); consentimento com três respostas: "1 Todos (WhatsApp, e-mail e notificação)", "2 Só WhatsApp", "3 Só e-mail"; e-mail validado por forma; mensagem final com o link do PWA.
  - `handleInbound(db, msg: { from; id; text; at }, deps: { send: (phone, text) => Promise<void>; lookup: typeof lookupCnpj; now: Date })` — carrega/cria `waConversations`, grava `waMessages`, abre a janela (`windowUntil = at + 24 h`), roda `nextTurn` (fazendo `lookup` quando pedido e re-entrando), aplica `save`: `upsertCompany` (origem `whatsapp` se nova, `pendingRepresentaSync = true`), `addPerson` com o telefone, `companyTopics`, `setConsent(..., "robo", CONSENT_TEXT_VERSION)` por canal escolhido (sempre `whatsapp` quando escolheu 1 ou 2), `confirmCompany`; envia as respostas e grava como `out`.
  - Textos do robô em constantes no topo de `lib/mobilization/bot.ts` (sóbrios, curtos, tratando por "você").

- [ ] **Step 1: testes** — roteiro completo empresa nova → empresa `confirmado`, origem `whatsapp`, `pendingRepresentaSync`, consentimentos gravados com a versão; CNPJ já na base → pergunta "É esta empresa?" com os dados que temos e confirma; CNPJ `"11.222.333/0001-82"` → "Esse CNPJ não parece válido…" e continua em `cnpj`; três respostas sem sentido → `human` e `needsHuman = true`; `SAIR` no meio → consentimentos revogados (se houver pessoa) e conversa `fim`; Receita fora do ar → segue pedindo a razão social.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** commit.

### Task 10: Telas — Empresas e Modelos

**Files:** Create `app/(app)/mobilizacao/layout.tsx` (abas: Painel, Disparos, Empresas, Modelos), `app/(app)/mobilizacao/empresas/page.tsx`, `app/(app)/mobilizacao/empresas/[id]/page.tsx`, `app/(app)/mobilizacao/empresas/actions.ts`, `app/(app)/mobilizacao/empresas/exportar/route.ts`, `app/(app)/mobilizacao/modelos/page.tsx`, `app/(app)/mobilizacao/modelos/[id]/page.tsx`, `app/(app)/mobilizacao/modelos/actions.ts`; Modify `components/nav.tsx` (EXTRA: `{ href: "/mobilizacao", label: "Mobilização", icon: IconSpeakerphone }`)

- Empresas: busca, filtros por `?situacao=&origem=&tema=&municipio=`, lista (razão social, CNPJ formatado, município, situação como texto + bolinha), paginação, botão "Exportar CSV" (mesmos filtros); seção "Em conferência" no topo quando houver, com "Aprovar" / "Descadastrar".
- Página da empresa: dados, pessoas com consentimento por canal ("WhatsApp: sim desde 12/12/2026, pelo robô"), interesses (projeto, acompanha, posição, relevância), últimas mensagens, "Descadastrar empresa" com confirmação.
- Modelos: lista separada "Modelos livres" / "Modelos do WhatsApp" (com situação); editor com nome, canais, assunto, corpo, lista clicável dos campos que insere `{{campo}}` no cursor, prévia renderizada com um projeto de exemplo; WhatsApp só leitura + botão "Atualizar da Meta" (admins; mostra "WhatsApp: aguardando configuração" sem variáveis).
- Todas as páginas: `requireUser()`; ações de admin com `requireAdmin()`.

- [ ] **Step 1:** implementar; `npx tsc --noEmit` e `npm run lint` limpos.
- [ ] **Step 2:** conferir no preview em 375 px e em desktop (sem rolagem horizontal; contraste).
- [ ] **Step 3:** commit.

### Task 11: Telas — Novo disparo, histórico, painel e ligações

**Files:** Create `app/(app)/mobilizacao/page.tsx` (painel), `app/(app)/mobilizacao/disparos/page.tsx`, `app/(app)/mobilizacao/disparos/novo/page.tsx`, `app/(app)/mobilizacao/disparos/novo/dispatch-form.tsx` (cliente), `app/(app)/mobilizacao/disparos/[id]/page.tsx`, `app/(app)/mobilizacao/disparos/actions.ts`, `app/(app)/admin/mobilizacao/page.tsx`; Modify `app/(app)/projetos/[id]/page.tsx` (Panel "Mobilização" com `billMobilization` e "Preparar disparo" → `/mobilizacao/disparos/novo?projeto=<id>`), `lib/agenda/email.ts` (linha "Preparar disparo às empresas: <url>" no aviso de pauta, só link)

- Novo disparo, uma tela de cima para baixo: projeto (busca; opcional), público (acompanha / apoia / não apoia / relevância mínima / temas / município / "Só cadastros confirmados" ligado), contagem ao vivo por canal (Server Action `countAudience`, com espera de 400 ms), canais (desabilitado com "aguardando configuração"), modelo ou texto livre, prévia por canal, "Salvar rascunho", "Enviar teste para mim", "Revisar e enviar" → tela de confirmação com "Vai para N empresas: X por e-mail, Y por WhatsApp, Z por notificação", prévia e "Confirmar envio" (botão primário) / "Voltar"; erros de `validateDispatch` em linha.
- Histórico: data, quem, projeto, canais, números; filtro por projeto. Página do disparo: texto, filtro usado em linguagem comum, tabela por canal (Task 6), motivos de falha, "Cancelar envios pendentes" enquanto houver fila; atualiza a cada 10 s enquanto `enviando`.
- Painel: empresas por situação, confirmadas por mês (barras simples, seguindo a skill de visualização), por origem, últimos 5 disparos, link `wa.me` e QR code (SVG gerado no servidor; biblioteca `qrcode`) para divulgação.
- Painel, seção "Conversas aguardando a equipe" (`waConversations.needsHuman`): últimas mensagens e caixa de resposta que envia texto livre pelo WhatsApp **só se `windowUntil > agora`** (senão mostra "A janela de 24 horas fechou; a empresa precisa escrever de novo") e "Marcar como resolvida". Usa `replyInWindow(db, phone, text, user, deps)` em `lib/data/mobilization/bot.ts` (grava `waMessages` `out`).
- Admin → Mobilização: `channelStatus()`, número público, textos de consentimento (versão atual e nova versão), limites por canal (somente leitura do ambiente).

- [ ] **Step 1:** implementar; `tsc` e `lint` limpos.
- [ ] **Step 2:** conferir no preview (fluxo completo com o canal de e-mail em console: o e-mail aparece no log do servidor).
- [ ] **Step 3:** commit.

### Task 12: Importador de empresas e dados de demonstração

**Files:** Create `lib/import/companies-csv.ts`, `scripts/importar-empresas.mts`, `scripts/demo-mobilizacao.mts`; Modify `package.json` (scripts `importar-empresas`, `demo:mobilizacao`); Test `tests/unit/companies-csv.test.ts`

**Interfaces — Produces:**
- `parseCompaniesCsv(text: string): { rows: CompanyCsvRow[]; errors: { line; message }[] }` — `;` ou `,`, cabeçalho por nome (`CNPJ`, `Razão social`, `E-mail`, `Telefone`, `Município`, `UF`, `Projetos acompanhados` com códigos do CMS separados por `|`, `Aceite` em data), CNPJ inválido vira erro da linha.
- `importCompanies(db, rows, origin)` — `upsertCompany` + `addPerson` + consentimento `email`/`push` de origem `representa` quando houver aceite + `billInterests` (`following`) casando `cms_id`; repetível (Global Constraints e decisões da spec: não desfaz o que nasceu no RelGov).
- `pendingRepresentaCsv(db): Promise<string>` e botão "Empresas para criar no Representa+" (admin, em Empresas) — CSV `CNPJ;Razão social;Nome;E-mail;Telefone;Cadastrada em` das empresas com `pendingRepresentaSync`, que a TI carrega enquanto não houver API; `markRepresentaSynced(db, cnpjs[])` quando a TI confirmar (script `importar-empresas --sincronizadas <arquivo>`).
- Demo: ~40 empresas com CNPJs válidos gerados, razão social prefixada "[DEMO]", origem `demonstracao`, interesses em 3 projetos acompanhados de verdade, 2 disparos já concluídos com resultados variados; recusa rodar se `DEMO_MODE !== "1"` e a base tiver empresas de outra origem.

- [ ] **Step 1: testes** — CSV com cabeçalho em outra ordem, CNPJ com pontuação, linha inválida reportada sem derrubar as outras; importar duas vezes não duplica e não rebaixa `confirmado`.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** commit.

### Task 13: Fluxo de ponta a ponta e documentação

**Files:** Create `tests/e2e/mobilizacao.spec.ts`; Modify `scripts/e2e-seed.mjs` (3 empresas de teste com consentimento de e-mail e interesse num projeto do seed), `deploy/setup.md` (seção "Mobilização": variáveis, crontab, webhook `https://<domínio>/api/whatsapp/webhook`, assinatura do app na Meta, SPF/DKIM do remetente), `docs/pendencias.md` (dependências externas da spec)

- E2E: entrar → Mobilização → Novo disparo → projeto do seed → contagem "3" no e-mail → modelo "Projeto em pauta" → Revisar → Confirmar → histórico mostra o disparo com 3 na fila → chamar a rota do cron com `CRON_SECRET` → página do disparo mostra 3 enviados; abrir `/m/sair/<token>` de uma entrega → "Não receber mais por e-mail" → a empresa mostra e-mail "não".
- [ ] **Step 1:** escrever; `npx playwright test tests/e2e/mobilizacao.spec.ts` → PASS.
- [ ] **Step 2:** `npm test`, `npx tsc --noEmit`, `npm run lint` limpos.
- [ ] **Step 3:** commit.
