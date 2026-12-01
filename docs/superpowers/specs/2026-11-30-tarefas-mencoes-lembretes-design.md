# Tarefas, menções, lembretes e busca por argumentos — desenho

Data: 2026-11-30. Sistema: RelGov Fecomércio-RS (Next.js 16, Drizzle, Postgres/PGlite, Tailwind 4, Tabler).

## Por quê

A equipe de Relações Governamentais precisa **distribuir trabalho** sobre os projetos acompanhados sem sair do sistema
(hoje isso acontece por WhatsApp e e-mail e se perde), cada pessoa precisa **lembrar de datas** que ela já sabe que vêm
(votação, comissão, audiência pública) e quem escreve nota quer **achar argumentos já usados** pela busca do topo.
Tudo isso reforça o argumento para os gestores: um só sistema, no celular, em vez de várias ferramentas soltas.

## Objetivos

1. **Tarefas** com responsável, prazo opcional e projeto opcional, num **quadro Kanban** (A fazer → Fazendo → Feito).
2. **Conversa da equipe** em cada projeto, com **@menção** de colegas; uma mensagem pode virar tarefa.
3. **Sino de avisos** para quem foi mencionado, recebeu tarefa ou tem lembrete vencendo.
4. **Lembretes pessoais** dentro do projeto, com antecedência escolhida, e opção de lançar também na pauta da equipe.
5. **Busca por argumento** na busca rápida do topo, levando à nota do projeto.

## Fora do escopo (não-objetivos)

- Colunas personalizáveis, subtarefas, anexos, etiquetas, tarefas recorrentes, lembretes recorrentes.
- Editar mensagem da conversa (só apagar a própria).
- @menção fora da conversa do projeto (registros, notas, votações continuam sem menção — decisão do usuário).
- Atualização em tempo real (websocket). A tela atualiza após cada ação e ao recarregar.
- Aviso por e-mail. Fica para quando houver VPS com SMTP; o modelo já guarda o que for preciso (ver Avisos).
- Integração com Asana/Monday (descartada: dados fora do sistema, licenças por pessoa).

## Antiobjetivos (seria fracasso mesmo funcionando)

- O histórico oficial de contatos (registros) misturado com conversa interna.
- Lembrete pessoal aparecer para outras pessoas.
- Quadro que no celular só funciona arrastando.
- Sino barulhento: avisar a pessoa das próprias ações.

## Restrições

- Celular primeiro (375 px), alvos de toque ≥ 44 px, mesma linguagem visual atual (Panel, ButtonLink, Field, Tabler traço 1.75).
- Horário de Brasília fixo (`Etc/GMT+3`), como o resto do sistema.
- Server Actions + `keepFormOnSubmit` para formulários (React 19 reseta formulário).
- Toda leitura/escrita passa por funções em `lib/data/*` que recebem `(db, user, …)` e são testadas com PGlite.
- Ids de entrada validados com `isUuid`; textos com limite de tamanho; nada de HTML do usuário (texto puro, quebras de linha preservadas).
- Uma dependência nova permitida: `@dnd-kit/core` + `@dnd-kit/sortable` (versões estáveis atuais, fixadas).

## Abordagens consideradas

1. **Tudo dentro do RelGov, arrastar com dnd-kit** — escolhida (recomendação aceita pelo usuário por omissão; ele pode trocar).
   Mesmo banco e padrões; dnd-kit dá toque, teclado e leitor de tela prontos.
2. Tudo sob medida, arrastar programado à mão — mais enxuto, mas toque/rolagem/acessibilidade dão trabalho e risco.
3. Asana/Monday externo — descartado (ver não-objetivos).

## Decisões do usuário

- Cartão do Kanban = **tarefa** (não projeto).
- @menção **só na conversa do projeto**.
- Lembrete pessoal **dentro do projeto**, para datas que a pessoa já sabe (votação, comissão, audiência).
- Escrever o desenho completo com o pacote: tarefas + quadro, conversa com @, sino, lembretes, busca por argumentos.

## Desenho

### Modelo de dados (migração 0013)

**`tasks`**
- `id uuid`, `title text` (1–200), `details text` (0–2000, padrão ''),
- `assignee_id uuid null → users` (sem responsável é permitido, aparece como "Sem responsável"),
- `bill_id uuid null → bills`, `due_date date null`,
- `status text` em (`todo`,`doing`,`done`), `ord integer` (posição dentro da coluna),
- `created_by uuid → users (set null)`, `created_at`, `updated_at`, `done_at timestamptz null`,
- `comment_id uuid null → bill_comments` (mensagem que originou a tarefa).

**`bill_comments`** (conversa)
- `id`, `bill_id → bills (not null)`, `author_id → users (set null)`, `body text` (1–2000), `created_at`, `deleted_at null`.

**`comment_mentions`** — `(comment_id, user_id)` PK.

**`reminders`** (pessoais)
- `id`, `user_id → users cascade (not null)`, `bill_id → bills (not null)`, `text` (1–300),
- `event_date date`, `event_time text null` ('HH:MM'), `advance text` em (`same_day`,`1d`,`7d`),
- `notify_at timestamptz` (calculado: dia do aviso às 08:00 de Brasília; se `same_day` e houver hora anterior às 08:00, usa 2 h antes da hora),
- `agenda_item_id uuid null → agenda_items` (quando também foi para a pauta), `dismissed_at null`, `created_at`.

**`notifications`**
- `id`, `user_id → users cascade`, `kind` em (`mention`,`task_assigned`,`reminder`), `actor_id null`,
- `bill_id null`, `task_id null`, `comment_id null`, `reminder_id null`,
- `created_at`, `read_at null`, `emailed_at null` (reservado para o SMTP futuro).
- Índice único parcial `(reminder_id)` where kind='reminder' — um aviso por lembrete.

### Regras

**Tarefas**
- Qualquer pessoa da equipe vê, cria, edita e move qualquer tarefa (equipe pequena, mesma regra dos registros).
  Apagar: quem criou ou admin.
- Atribuir a alguém (criação ou troca de responsável) gera aviso `task_assigned` para o novo responsável, **exceto** se ele mesmo fez a ação.
- Mover para `done` grava `done_at`; sair de `done` limpa. No quadro, "Feito" mostra só os concluídos nos últimos 30 dias;
  na página do projeto aparecem todos.
- Ordem: ao soltar, a coluna de destino é renumerada (`ord` 0..n) numa transação. Conflito simultâneo: vence a última gravação (aceito).
- Atrasada = `due_date < hoje (Brasília)` e status ≠ done → destaque vermelho.

**Conversa e menções**
- Caixa "Conversa da equipe" na página do projeto, mensagens da mais antiga para a mais nova, últimas 50 + "Ver anteriores".
- Ao digitar `@`, abre lista de colegas (usuários com e-mail ainda permitido), filtrada pelo que se digita; escolher insere `@Nome Completo`.
  O cliente envia os ids escolhidos num campo oculto; o servidor só aceita ids de usuários existentes **cujo `@Nome Completo` ainda está no texto** (quem apagou a menção do texto não é avisado).
- Cada mencionado (≠ autor) recebe aviso `mention`.
- Opção **"Criar como tarefa"**: exige exatamente uma menção (erro: "Uma tarefa tem um responsável. Mencione só uma pessoa.");
  mostra campo de prazo opcional; cria a tarefa com título = texto sem o `@Nome`, aparado, cortado em 200;
  responsável = mencionado; projeto = este; `comment_id` = a mensagem. O mencionado recebe só o aviso `task_assigned` (não dois).
  Menção a si mesmo com tarefa é permitida (sem aviso).
- Apagar mensagem: só o autor (ou admin); some do texto ("Mensagem apagada"), a tarefa criada por ela continua.

**Lembretes**
- Botão "Lembrar-me" na página do projeto: data, hora (opcional), texto, antecedência (no dia / 1 dia antes / 1 semana antes).
- Visíveis **só para o dono** em todas as consultas (filtro por `user_id` dentro de `lib/data/reminders.ts`; nenhuma rota expõe lembrete de outro).
- Opção "Incluir também na pauta da equipe": mostra o campo "Onde" (obrigatório nesse caso) e cria, na mesma transação,
  um item de pauta manual pela função já existente em `lib/data/agenda.ts` (que dispara os alertas normais da pauta). Projetos MAN também aceitam.
- Aviso: quando `notify_at <= agora`, cria-se a notificação `reminder` (idempotente pelo índice único). Isso roda
  (a) na rota de cron existente `app/api/cron/agenda` e (b) ao carregar o layout do usuário (só os dele), para funcionar mesmo sem cron no ambiente local.
- Dispensar ("Feito") grava `dismissed_at`. Apagar o lembrete não apaga o item de pauta criado junto.
- Na linha do tempo do projeto, os lembretes **futuros e não dispensados do próprio usuário** aparecem como tipo `lembrete`.

**Avisos (sino)**
- Ícone de sino no cabeçalho do celular e na barra lateral do computador, com contador de não lidos (máx. "9+").
- Página `/avisos`: lista dos últimos 60 dias, não lidos primeiro; tocar abre o destino (tarefa → quadro com o cartão aberto; menção → `/projetos/{id}#conversa`; lembrete → projeto) e marca como lido; botão "Marcar todos como lidos".

### Telas

- **`/tarefas`** (nova entrada na navegação; na barra inferior do celular vira o 5º item — minha decisão; 5 itens cabem em 375 px):
  - Filtros: "Minhas" (padrão), "Todas", por pessoa, por projeto.
  - Celular: três abas (A fazer · Fazendo · Feito) com contagem, lista de cartões, cada um com menu "Mover para…".
  - Computador (≥ lg): três colunas lado a lado, arrastar com dnd-kit (teclado incluso), e o mesmo menu.
  - Cartão: título, projeto (rótulo), responsável (avatar de iniciais), prazo (vermelho se atrasado). Tocar abre edição.
  - "Nova tarefa": título, detalhes, responsável, projeto (SearchPicker existente), prazo.
- **Página do projeto**: novos painéis "Tarefas" (abertas deste projeto + botão nova tarefa já com o projeto) e "Conversa da equipe"; botão "Lembrar-me".
- **Início**: painéis "Suas tarefas" (abertas, atrasadas primeiro, até 5) e "Seus lembretes" (avisos vencidos não dispensados + próximos 7 dias).
- **Busca rápida**: novo grupo "Argumentos" (até 5), usando `searchArguments` (só notas aprovadas, título ou texto do argumento);
  resultado mostra título do argumento e o projeto; leva a `/projetos/{billId}/nota#arg-{id}` (a página da nota ganha âncoras por argumento).
  A busca continua sensível a acento como o resto (pendência já registrada em `docs/decisoes-etapa-1.md`).

### Demonstração

`scripts/demo-seed.mts` ganha tarefas nas três colunas, uma conversa com menção, um lembrete do usuário demo e avisos não lidos, para a apresentação aos gestores.

### Testes

- Integração (PGlite) para cada regra acima: avisos não vão para o autor; tarefa por menção exige uma menção; menção removida do texto não avisa;
  lembrete invisível a outro usuário; aviso de lembrete idempotente; pauta criada junto; renumeração de `ord`; "Feito" com 30 dias; argumentos de rascunho fora da busca.
- e2e (375 px): mencionar colega e criar tarefa pela conversa → aparece em "Tarefas" do colega e no sino; mover pelo menu; criar lembrete com pauta; buscar argumento.

## Chamadas minhas após a revisão do construtor

1. **Destino do resultado de argumento**: a página da nota mostra o rascunho quando existe um, e o id do argumento aprovado não estaria lá.
   O resultado leva à **versão aprovada na página de impressão** (`/imprimir/notas/{versionId}#arg-{id}`), que é somente leitura; a página ganha âncoras por argumento.
2. **Lembrete que vai para a pauta**: a pauta exige data e hora, então marcar "Incluir também na pauta" torna a **hora obrigatória** e a data não pode ser passada (mesma regra da pauta manual).
   Na linha do tempo, o lembrete ligado a um item de pauta **não aparece duplicado** (só o item de pauta).
3. **Ordem com filtro**: `ord` é único por coluna (para todos). Ao soltar um cartão numa visão filtrada, ele entra **imediatamente antes do cartão visível sobre o qual caiu** (ou no fim da coluna); a coluna inteira é renumerada. Celular e computador ordenam por `ord`.
4. **Data do lembrete**: data do evento no passado é recusada. Se a antecedência já passou (evento em 3 dias, "1 semana antes"), o aviso sai **na hora** (`notify_at = agora`) e a tela diz isso.
5. **Sino atualizado ao navegar**: o contador é um componente do cliente que consulta `/api/avisos/contagem` a cada mudança de página (e ao voltar o foco à aba). A geração dos avisos de lembrete roda nessa mesma rota, só para o usuário, além do cron.
6. **Pessoa que perde o acesso**: as tarefas continuam no nome dela, marcadas "(sem acesso)", e ela some da lista de menção e de responsável; alguém reatribui.

## Deixado para quem constrói

- Nomes exatos de componentes e arquivos, desde que sigam a organização atual (`lib/data/tasks.ts`, `comments.ts`, `reminders.ts`, `notifications.ts`; `app/(app)/tarefas`, `app/(app)/avisos`).
- Visual dos cartões e do sino dentro da linguagem existente.
- Paginação "Ver anteriores" da conversa.
