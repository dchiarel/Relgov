import { boolean, customType, date, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid, check } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

export const allowedEmails = pgTable(
  'allowed_emails',
  {
    email: text('email').primaryKey(),
    role: text('role').notNull().default('team'),
    // Pode aprovar notas técnicas (etapa 3). Independe do perfil.
    canApprove: boolean('can_approve').notNull().default(false),
  },
  (t) => [check('allowed_emails_role_check', sql`${t.role} in ('team','admin')`)],
)

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    role: text('role').notNull(),
    // Só o hash scrypt (lib/auth/password.ts). Nulo: a pessoa ainda não tem senha e não entra.
    passwordHash: text('password_hash'),
    // Senha provisória (cadastro ou redefinição): troca obrigatória no próximo acesso.
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('users_role_check', sql`${t.role} in ('team','admin')`)],
)

export const sessions = pgTable('sessions', {
  idHash: text('id_hash').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
})

const HOUSE_CHECK = (col: unknown) => sql`${col} in ('alrs','camara','senado')`
// Projetos e pauta aceitam também 'manual': projetos MAN n/ano, sem Casa legislativa.
const BILL_HOUSE_CHECK = (col: unknown) => sql`${col} in ('alrs','camara','senado','manual')`

export const legislators = pgTable(
  'legislators',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    house: text('house').notNull(),
    officialId: text('official_id').notNull(),
    name: text('name').notNull(),
    party: text('party').notNull().default(''),
    state: text('state').notNull().default(''),
    active: boolean('active').notNull().default(true),
    // Foto oficial (endereço na fonte; a imagem fica em legislator_photos) e e-mail do gabinete.
    photoUrl: text('photo_url'),
    email: text('email').notNull().default(''),
    // Comissões atuais, lidas da fonte e guardadas por alguns dias (Câmara e Senado).
    committees: jsonb('committees').$type<{ acronym: string; name: string; role: string }[]>(),
    committeesAt: timestamp('committees_at', { withTimezone: true }),
    // Aniversário: da fonte (Câmara e Senado) ou lançado à mão (ALRS, que não publica).
    birthDay: smallint('birth_day'),
    birthMonth: smallint('birth_month'),
    birthYear: smallint('birth_year'),
    // Última consulta da data na fonte, para não perguntar toda semana por quem a fonte não informa.
    birthCheckedAt: timestamp('birth_checked_at', { withTimezone: true }),
  },
  (t) => [
    unique('legislators_house_official_id').on(t.house, t.officialId),
    check('legislators_house_check', HOUSE_CHECK(t.house)),
    check(
      'legislators_birth_check',
      sql`(${t.birthDay} is null and ${t.birthMonth} is null and ${t.birthYear} is null) or (${t.birthDay} between 1 and 31 and ${t.birthMonth} between 1 and 12)`,
    ),
  ],
)

export const bills = pgTable(
  'bills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    house: text('house').notNull(),
    type: text('type').notNull(),
    number: integer('number').notNull(),
    year: integer('year').notNull(),
    officialId: text('official_id'),
    summary: text('summary').notNull().default(''),
    author: text('author').notNull().default(''),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    tracked: boolean('tracked').notNull().default(true),
    // Quando a fonte oficial disse que o projeto não existe (número provavelmente errado na planilha).
    notFoundAt: timestamp('not_found_at', { withTimezone: true }),
    // Posição da Fecomércio-RS: favor, favor_reservas, contra, none.
    position: text('position').notNull().default('none'),
    positionUpdatedAt: timestamp('position_updated_at', { withTimezone: true }),
    positionUpdatedBy: uuid('position_updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // Só nos projetos manuais (house = 'manual'): tipo, esfera (Poder Executivo), descrição e local ou órgão.
    // O título fica em summary, que faz o papel da ementa no resto do aplicativo.
    manualKind: text('manual_kind'),
    manualSphere: text('manual_sphere'),
    description: text('description').notNull().default(''),
    place: text('place').notNull().default(''),
    // Tramitação oficial (andamentos, do mais recente ao mais antigo), situação atual e quando foi lida.
    history: jsonb('history').$type<{ at: string; body: string; title: string; text: string }[]>(),
    statusText: text('status_text').notNull().default(''),
    historyAt: timestamp('history_at', { withTimezone: true }),
    // Última tentativa de leitura (com ou sem sucesso): ordena a fila da rotina.
    historyCheckedAt: timestamp('history_checked_at', { withTimezone: true }),
    // Código do projeto no CMS antigo (importação): torna seguro importar de novo uma exportação mais nova.
    cmsId: text('cms_id').unique(),
    // Nome curto pelo qual a equipe conhece o projeto ("Escala 6x1"). Entra na busca.
    nickname: text('nickname').notNull().default(''),
  },
  (t) => [
    unique('bills_house_type_number_year').on(t.house, t.type, t.number, t.year),
    check('bills_house_check', BILL_HOUSE_CHECK(t.house)),
    check('bills_manual_kind_check', sql`(${t.house} = 'manual') = (${t.manualKind} is not null) and (${t.manualKind} is null or ${t.manualKind} in ('infraestrutura','executivo','camara_municipal'))`),
    check('bills_manual_sphere_check', sql`(${t.manualKind} = 'executivo') = (${t.manualSphere} is not null) and (${t.manualSphere} is null or ${t.manualSphere} in ('municipal','estadual','federal'))`),
    check('bills_position_check', sql`${t.position} in ('favor','favor_reservas','contra','none')`),
  ],
)

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })

/** Foto oficial guardada no próprio sistema: as telas não dependem do site da Casa. */
export const legislatorPhotos = pgTable('legislator_photos', {
  legislatorId: uuid('legislator_id')
    .primaryKey()
    .references(() => legislators.id, { onDelete: 'cascade' }),
  contentType: text('content_type').notNull(),
  data: bytea('data').notNull(),
  sourceUrl: text('source_url').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
})

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    contactDate: date('contact_date', { mode: 'string' }).notNull(),
    content: text('content').notNull(),
    status: text('status').notNull().default('done'),
    result: text('result'),
    nextAction: text('next_action'),
    dueDate: date('due_date', { mode: 'string' }),
    // Pedido feito nesta conversa (tipos em lib/requests/kinds.ts); o resultado fica em cada pessoa.
    requestKind: text('request_kind'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id),
  },
  (t) => [
    check('contacts_status_check', sql`${t.status} in ('open','done','cancelled')`),
    check('contacts_request_kind_check', sql`${t.requestKind} is null or ${t.requestKind} in ('voto_comissao','voto_plenario','parecer','vista','relatoria','emenda','tramitacao','pauta','evento','outro')`),
    index('contacts_author_created').on(t.authorId, t.createdAt),
    index('contacts_contact_date').on(t.contactDate),
  ],
)

export const contactBills = pgTable(
  'contact_bills',
  {
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id),
  },
  (t) => [primaryKey({ columns: [t.contactId, t.billId] }), index('contact_bills_bill').on(t.billId)],
)

export const contactParties = pgTable(
  'contact_parties',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    legislatorId: uuid('legislator_id').references(() => legislators.id),
    stakeholderId: uuid('stakeholder_id').references(() => stakeholders.id),
    viaAide: boolean('via_aide').notNull().default(false),
    aideName: text('aide_name'),
    otherName: text('other_name'),
    otherRole: text('other_role'),
    // Resultado do pedido do registro para esta pessoa (nulo quando o registro não tem pedido).
    requestResult: text('request_result'),
    requestResultAt: timestamp('request_result_at', { withTimezone: true }),
    requestResultBy: uuid('request_result_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    check('contact_parties_request_result_check', sql`${t.requestResult} is null or ${t.requestResult} in ('aguardando','atendeu','nao_atendeu')`),
    check('contact_parties_who_check', sql`num_nonnulls(${t.legislatorId}, ${t.stakeholderId}, ${t.otherName}) = 1`),
    index('contact_parties_contact').on(t.contactId),
    index('contact_parties_legislator').on(t.legislatorId),
    index('contact_parties_stakeholder').on(t.stakeholderId),
  ],
)

export const agendaItems = pgTable(
  'agenda_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    house: text('house').notNull(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id),
    body: text('body').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    rapporteur: text('rapporteur'),
    source: text('source').notNull(),
    sourceKey: text('source_key').notNull().unique(),
    status: text('status').notNull().default('scheduled'),
    // Assinatura atual (quando e onde) e a última que foi avisada por e-mail.
    signature: text('signature').notNull(),
    notifiedSignature: text('notified_signature'),
    removedOn: date('removed_on', { mode: 'string' }),
    // "Não houve votação": encerra a pendência de votos deste item (adiado, retirado, vista, outro).
    noVoteReason: text('no_vote_reason'),
    noVoteBy: uuid('no_vote_by').references(() => users.id, { onDelete: 'set null' }),
    noVoteAt: timestamp('no_vote_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('agenda_items_house_check', BILL_HOUSE_CHECK(t.house)),
    check('agenda_items_source_check', sql`${t.source} in ('auto','manual')`),
    check('agenda_items_status_check', sql`${t.status} in ('scheduled','removed')`),
    index('agenda_items_bill').on(t.billId),
    index('agenda_items_starts_at').on(t.startsAt),
  ],
)

export const collectorRuns = pgTable('collector_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  house: text('house').notNull(),
  ranAt: timestamp('ran_at', { withTimezone: true }).notNull().defaultNow(),
  ok: boolean('ok').notNull(),
  message: text('message').notNull().default(''),
})

/** Último aviso de falha enviado por rotina: rotinas frequentes avisam no máximo uma vez por intervalo. */
export const routineAlerts = pgTable('routine_alerts', {
  routine: text('routine').primaryKey(),
  lastAlertAt: timestamp('last_alert_at', { withTimezone: true }).notNull(),
})

export const votings = pgTable(
  'votings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id),
    // Item de pauta que gerou a votação (opcional). Um item tem no máximo uma votação.
    agendaItemId: uuid('agenda_item_id')
      .unique()
      .references(() => agendaItems.id, { onDelete: 'set null' }),
    votedOn: date('voted_on', { mode: 'string' }).notNull(),
    body: text('body').notNull(),
    subject: text('subject').notNull().default(''),
    orientation: text('orientation').notNull(),
    result: text('result').notNull(),
    symbolic: boolean('symbolic').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('votings_orientation_check', sql`${t.orientation} in ('sim','nao','liberado')`),
    check('votings_result_check', sql`${t.result} in ('aprovado','rejeitado','sem_resultado')`),
    index('votings_bill').on(t.billId),
  ],
)

export const votes = pgTable(
  'votes',
  {
    votingId: uuid('voting_id')
      .notNull()
      .references(() => votings.id, { onDelete: 'cascade' }),
    legislatorId: uuid('legislator_id')
      .notNull()
      .references(() => legislators.id),
    vote: text('vote').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.votingId, t.legislatorId] }),
    check('votes_vote_check', sql`${t.vote} in ('sim','nao','abstencao','ausente')`),
    index('votes_legislator').on(t.legislatorId),
  ],
)

export const noteVersions = pgTable(
  'note_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id),
    version: integer('version').notNull(),
    // draft (no máximo um por projeto), approved (a mais recente vale), superseded.
    status: text('status').notNull().default('draft'),
    shortName: text('short_name').notNull().default(''),
    summary: text('summary').notNull().default(''),
    position: text('position').notNull().default('none'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    // 'cms': nota trazida do CMS antigo (sem aprovador; approved_at = data da exportação).
    source: text('source').notNull().default('relgov'),
  },
  (t) => [
    unique('note_versions_bill_version').on(t.billId, t.version),
    uniqueIndex('note_versions_one_draft').on(t.billId).where(sql`${t.status} = 'draft'`),
    uniqueIndex('note_versions_one_approved').on(t.billId).where(sql`${t.status} = 'approved'`),
    check('note_versions_status_check', sql`${t.status} in ('draft','approved','superseded')`),
    check('note_versions_source_check', sql`${t.source} in ('relgov','cms')`),
    check('note_versions_position_check', sql`${t.position} in ('favor','favor_reservas','contra','none')`),
  ],
)

/** Imagem de figura de argumento. Não muda depois de gravada: versões e cópias apontam para a mesma. */
export const noteFigures = pgTable('note_figures', {
  id: uuid('id').primaryKey().defaultRandom(),
  contentType: text('content_type').notNull(),
  data: bytea('data').notNull(),
  size: integer('size').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const noteArguments = pgTable(
  'note_arguments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id')
      .notNull()
      .references(() => noteVersions.id, { onDelete: 'cascade' }),
    ord: integer('ord').notNull(),
    icon: text('icon').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    // Figura opcional (gráfico, fluxograma…), antes ou depois do texto.
    figureId: uuid('figure_id').references(() => noteFigures.id),
    figureCaption: text('figure_caption'),
    figurePosition: text('figure_position'),
  },
  (t) => [
    index('note_arguments_version_ord').on(t.versionId, t.ord),
    check('note_arguments_figure_position_check', sql`${t.figurePosition} is null or ${t.figurePosition} in ('antes','depois')`),
  ],
)

/** Pessoas de fora do Legislativo (secretários, ministros, governadores, prefeitos…), cadastradas à mão. */
export const stakeholders = pgTable(
  'stakeholders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    role: text('role').notNull(),
    organization: text('organization').notNull().default(''),
    sphere: text('sphere'),
    city: text('city').notNull().default(''),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    notes: text('notes').notNull().default(''),
    // Aniversário: dia e mês; o ano é opcional (muitas vezes não se sabe).
    birthDay: smallint('birth_day'),
    birthMonth: smallint('birth_month'),
    birthYear: smallint('birth_year'),
    // Desativado (deixou o cargo): some da @ e das listas; a página e o histórico ficam.
    active: boolean('active').notNull().default(true),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('stakeholders_sphere_check', sql`${t.sphere} is null or ${t.sphere} in ('municipal','estadual','federal')`),
    check(
      'stakeholders_birth_check',
      sql`(${t.birthDay} is null and ${t.birthMonth} is null and ${t.birthYear} is null) or (${t.birthDay} between 1 and 31 and ${t.birthMonth} between 1 and 12)`,
    ),
  ],
)

/** Conversa da equipe na página do projeto. */
export const billComments = pgTable(
  'bill_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [index('bill_comments_bill_created').on(t.billId, t.createdAt)],
)

export const commentMentions = pgTable(
  'comment_mentions',
  {
    commentId: uuid('comment_id')
      .notNull()
      .references(() => billComments.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId] })],
)

/** Tarefas do quadro (A fazer → Fazendo → Feito). */
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    details: text('details').notNull().default(''),
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    billId: uuid('bill_id').references(() => bills.id),
    dueDate: date('due_date', { mode: 'string' }),
    status: text('status').notNull().default('todo'),
    ord: integer('ord').notNull().default(0),
    commentId: uuid('comment_id').references(() => billComments.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp('done_at', { withTimezone: true }),
  },
  (t) => [
    check('tasks_status_check', sql`${t.status} in ('todo','doing','done')`),
    index('tasks_status_ord').on(t.status, t.ord),
    index('tasks_assignee').on(t.assigneeId),
    index('tasks_bill').on(t.billId),
  ],
)

/** Lembretes pessoais dentro do projeto: só o dono vê. */
export const reminders = pgTable(
  'reminders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id),
    text: text('text').notNull(),
    eventDate: date('event_date', { mode: 'string' }).notNull(),
    eventTime: text('event_time'),
    advance: text('advance').notNull(),
    notifyAt: timestamp('notify_at', { withTimezone: true }).notNull(),
    agendaItemId: uuid('agenda_item_id').references(() => agendaItems.id),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('reminders_advance_check', sql`${t.advance} in ('same_day','1d','7d')`),
    index('reminders_user_notify').on(t.userId, t.notifyAt),
  ],
)

/** Sino: menções, tarefas recebidas e lembretes vencendo. */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    billId: uuid('bill_id').references(() => bills.id),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    commentId: uuid('comment_id').references(() => billComments.id, { onDelete: 'cascade' }),
    reminderId: uuid('reminder_id').references(() => reminders.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
    // Reservado para o aviso por e-mail, quando houver SMTP.
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
  },
  (t) => [
    check('notifications_kind_check', sql`${t.kind} in ('mention','task_assigned','reminder')`),
    uniqueIndex('notifications_one_per_reminder').on(t.reminderId).where(sql`${t.kind} = 'reminder'`),
    index('notifications_user_read').on(t.userId, t.readAt),
  ],
)

/**
 * Ações registradas no CMS antigo (exportação "Por Ação"). Histórico só de leitura: a importação
 * substitui tudo. Sem projeto quando o projeto não entrou no RelGov (eventos, reuniões).
 */
export const cmsActions = pgTable(
  'cms_actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id').references(() => bills.id, { onDelete: 'set null' }),
    houseText: text('house_text').notNull(),
    type: text('type').notNull(),
    number: integer('number').notNull(),
    year: integer('year').notNull(),
    actionDate: date('action_date', { mode: 'string' }).notNull(),
    description: text('description').notNull().default(''),
    officialKind: text('official_kind').notNull().default(''),
    officialName: text('official_name').notNull().default(''),
    committee: text('committee').notNull().default(''),
    // Contagens de parlamentares, como o CMS mostrava.
    pending: integer('pending').notNull().default(0),
    yes: integer('yes').notNull().default(0),
    no: integer('no').notNull().default(0),
    // Preenchidos por linkCmsRequests: tipo do pedido (pela descrição) e o parlamentar, quando há um só.
    requestKind: text('request_kind'),
    legislatorId: uuid('legislator_id').references(() => legislators.id, { onDelete: 'set null' }),
    importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cms_actions_bill').on(t.billId), index('cms_actions_legislator').on(t.legislatorId)],
)

// ---------------------------------------------------------------------------------------------
// Mobilização: empresas (Representa+ e WhatsApp), consentimentos, interesses, modelos, disparos,
// envios e conversas do robô de WhatsApp.
// ---------------------------------------------------------------------------------------------

/** Empresa a mobilizar. CNPJ só com os 14 dígitos. */
export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cnpj: text('cnpj').notNull().unique(),
    legalName: text('legal_name').notNull(),
    tradeName: text('trade_name'),
    city: text('city'),
    uf: text('uf'),
    cnae: text('cnae'),
    status: text('status').notNull().default('nao_confirmado'),
    origin: text('origin').notNull(),
    // Código da empresa no Representa+ (quando veio de lá).
    representaId: text('representa_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    // Houve mudança aqui que ainda não voltou para o Representa+.
    pendingRepresentaSync: boolean('pending_representa_sync').notNull().default(false),
  },
  (t) => [
    check('companies_cnpj_check', sql`${t.cnpj} ~ '^[0-9]{14}$'`),
    check('companies_status_check', sql`${t.status} in ('nao_confirmado','em_conferencia','confirmado','descadastrado')`),
    check('companies_origin_check', sql`${t.origin} in ('representa','whatsapp','manual','demonstracao')`),
  ],
)

/** Pessoa de contato de uma empresa. Telefone em E.164 sem o "+". */
export const companyPeople = pgTable(
  'company_people',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    role: text('role'),
    email: text('email'),
    phone: text('phone'),
    origin: text('origin').notNull(),
    representaUserId: text('representa_user_id').unique(),
    invalidEmail: boolean('invalid_email').notNull().default(false),
    invalidPhone: boolean('invalid_phone').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('company_people_origin_check', sql`${t.origin} in ('representa','whatsapp','manual','demonstracao')`),
    index('company_people_company').on(t.companyId),
  ],
)

/** Histórico de consentimentos: vale o registro mais recente por (pessoa, canal). */
export const consents = pgTable(
  'consents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    personId: uuid('person_id')
      .notNull()
      .references(() => companyPeople.id, { onDelete: 'restrict' }),
    channel: text('channel').notNull(),
    granted: boolean('granted').notNull(),
    source: text('source').notNull(),
    textVersion: text('text_version').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('consents_channel_check', sql`${t.channel} in ('whatsapp','email','push')`),
    check('consents_source_check', sql`${t.source} in ('robo','representa','manual','descadastro')`),
    index('consents_person_channel_at').on(t.personId, t.channel, t.at.desc()),
  ],
)

/** Textos de consentimento, por versão. */
export const consentTexts = pgTable('consent_texts', {
  version: text('version').primaryKey(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Temas de interesse das empresas. */
export const topics = pgTable('topics', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
})

export const companyTopics = pgTable(
  'company_topics',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.topicId] })],
)

/** Situação atual do interesse da empresa em um projeto. */
export const billInterests = pgTable(
  'bill_interests',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    following: boolean('following').notNull().default(false),
    stance: text('stance'),
    relevance: smallint('relevance'),
    source: text('source').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.billId] }),
    check('bill_interests_stance_check', sql`${t.stance} is null or ${t.stance} in ('apoia','nao_apoia')`),
    check('bill_interests_relevance_check', sql`${t.relevance} is null or ${t.relevance} between 1 and 5`),
    index('bill_interests_bill').on(t.billId),
  ],
)

/** Histórico de cada mudança de interesse. */
export const billInterestEvents = pgTable(
  'bill_interest_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    following: boolean('following').notNull(),
    stance: text('stance'),
    relevance: smallint('relevance'),
    source: text('source').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('bill_interest_events_stance_check', sql`${t.stance} is null or ${t.stance} in ('apoia','nao_apoia')`),
    check('bill_interest_events_relevance_check', sql`${t.relevance} is null or ${t.relevance} between 1 and 5`),
    index('bill_interest_events_company_bill').on(t.companyId, t.billId, t.at),
  ],
)

/** Inscrições de notificação push (navegador). */
export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Modelos de mensagem: texto livre ou modelo do WhatsApp (aprovado pela Meta). */
export const messageTemplates = pgTable(
  'message_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    channels: text('channels').array().notNull(),
    subject: text('subject'),
    body: text('body').notNull(),
    waName: text('wa_name'),
    waLanguage: text('wa_language'),
    waStatus: text('wa_status'),
    // Campos que preenchem {{1}}, {{2}}... na ordem.
    waParams: jsonb('wa_params').$type<string[]>(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archived: boolean('archived').notNull().default(false),
  },
  (t) => [
    check('message_templates_kind_check', sql`${t.kind} in ('livre','whatsapp')`),
    check('message_templates_wa_status_check', sql`${t.waStatus} is null or ${t.waStatus} in ('aprovado','em_analise','recusado')`),
  ],
)

/** Disparo às empresas. `audience` guarda o AudienceFilter; `counts`, os números por canal na confirmação. */
export const dispatches = pgTable(
  'dispatches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id').references(() => bills.id, { onDelete: 'set null' }),
    templateId: uuid('template_id').references(() => messageTemplates.id, { onDelete: 'set null' }),
    channels: text('channels').array().notNull(),
    audience: jsonb('audience').notNull(),
    subject: text('subject'),
    body: text('body').notNull(),
    status: text('status').notNull().default('rascunho'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    sentBy: uuid('sent_by').references(() => users.id),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    counts: jsonb('counts').notNull().default(sql`'{}'::jsonb`),
  },
  (t) => [
    check('dispatches_status_check', sql`${t.status} in ('rascunho','na_fila','enviando','concluido','cancelado')`),
    index('dispatches_bill').on(t.billId),
  ],
)

/** Um envio: uma pessoa, um canal, um disparo. É também a fila de envio. */
export const deliveries = pgTable(
  'deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dispatchId: uuid('dispatch_id')
      .notNull()
      .references(() => dispatches.id, { onDelete: 'cascade' }),
    personId: uuid('person_id')
      .notNull()
      .references(() => companyPeople.id, { onDelete: 'restrict' }),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    channel: text('channel').notNull(),
    // Identifica o envio no link de clique e no de descadastro.
    token: text('token').notNull().unique(),
    status: text('status').notNull().default('na_fila'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    // Id da Meta (WhatsApp) ou Message-ID (e-mail).
    providerId: text('provider_id'),
    error: text('error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    clickedAt: timestamp('clicked_at', { withTimezone: true }),
    unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true }),
  },
  (t) => [
    unique('deliveries_dispatch_person_channel').on(t.dispatchId, t.personId, t.channel),
    check('deliveries_channel_check', sql`${t.channel} in ('whatsapp','email','push')`),
    check('deliveries_status_check', sql`${t.status} in ('na_fila','enviado','entregue','lido','falhou','cancelado')`),
    index('deliveries_status_next').on(t.status, t.nextAttemptAt),
    index('deliveries_provider').on(t.providerId),
  ],
)

/** Estado da conversa com o robô de WhatsApp, por telefone. */
export const waConversations = pgTable('wa_conversations', {
  phone: text('phone').primaryKey(),
  step: text('step').notNull(),
  data: jsonb('data').notNull().default(sql`'{}'::jsonb`),
  // Fim da janela de 24 h em que se pode responder com texto livre.
  windowUntil: timestamp('window_until', { withTimezone: true }).notNull(),
  failedTries: integer('failed_tries').notNull().default(0),
  needsHuman: boolean('needs_human').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const waMessages = pgTable(
  'wa_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phone: text('phone').notNull(),
    direction: text('direction').notNull(),
    waMessageId: text('wa_message_id').unique(),
    body: text('body').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('wa_messages_direction_check', sql`${t.direction} in ('in','out')`),
    index('wa_messages_phone_at').on(t.phone, t.at),
  ],
)
