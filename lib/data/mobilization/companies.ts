import { and, asc, desc, eq, getTableColumns, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { billInterests, bills, companies, companyPeople, companyTopics, consentTexts, consents, deliveries, dispatches, topics } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { formatCnpj, normalizeCnpj, normalizePhone } from "@/lib/mobilization/ids";
import { toCsv } from "@/lib/export/csv";
import { isUuid } from "@/lib/ids";

export type Status = "nao_confirmado" | "em_conferencia" | "confirmado" | "descadastrado";
export type Origin = "representa" | "whatsapp" | "manual" | "demonstracao";
export type Channel = "whatsapp" | "email" | "push";
export type ConsentSource = "robo" | "representa" | "manual" | "descadastro";

export const STATUSES: Status[] = ["nao_confirmado", "em_conferencia", "confirmado", "descadastrado"];
export const ORIGINS: Origin[] = ["representa", "whatsapp", "manual", "demonstracao"];
const CHANNELS: Channel[] = ["whatsapp", "email", "push"];
export const COMPANIES_PAGE_SIZE = 50;
/** Mais empresas que isto com o mesmo telefone ou e-mail vão para conferência. */
const MAX_COMPANIES_PER_CONTACT = 3;

export const STATUS_LABEL: Record<Status, string> = {
  nao_confirmado: "Não confirmada",
  em_conferencia: "Em conferência",
  confirmado: "Confirmada",
  descadastrado: "Descadastrada",
};
export const ORIGIN_LABEL: Record<Origin, string> = { representa: "Representa+", whatsapp: "WhatsApp", manual: "Manual", demonstracao: "Demonstração" };

export const isStatus = (s: string): s is Status => (STATUSES as string[]).includes(s);
export const isOrigin = (s: string): s is Origin => (ORIGINS as string[]).includes(s);

export const CONSENT_TEXT_VERSION = "2026-12-v1";
const CONSENT_TEXT_BODY =
  "Autorizo a Fecomércio-RS a me enviar, por WhatsApp, e-mail e notificação no celular, alertas sobre os projetos de lei que acompanha e pedidos de mobilização do setor. " +
  "Posso deixar de receber a qualquer momento: no WhatsApp, respondendo SAIR; no e-mail e nas notificações, pelo link de descadastro.";

/** Grava o texto de consentimento da versão atual, se ainda não existir. */
export async function ensureConsentText(db: Db): Promise<void> {
  await db.insert(consentTexts).values({ version: CONSENT_TEXT_VERSION, body: CONSENT_TEXT_BODY }).onConflictDoNothing();
}

/** Aceite dos termos do Representa+, trazido pela importação (não é o texto do RelGov). */
export const REPRESENTA_TERMS_VERSION = "representa-termos";
const REPRESENTA_TERMS_BODY =
  "Aceite dos termos de uso do Representa+, registrado no Representa+ e trazido pela importação da base. " +
  "O texto exato dos termos aceitos ainda será fornecido pela TI.";

/** Grava o registro dos termos do Representa+, se ainda não existir. */
export async function ensureRepresentaTermsText(db: Db): Promise<void> {
  await db.insert(consentTexts).values({ version: REPRESENTA_TERMS_VERSION, body: REPRESENTA_TERMS_BODY }).onConflictDoNothing();
}

// Sem acento e em minúsculas, nos dois lados da comparação (funciona sem a extensão unaccent).
const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const PLAIN = "aaaaaeeeeiiiiooooouuuucn";
const fold = (s: string) => s.normalize("NFC").toLowerCase().replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, (c) => PLAIN[ACCENTED.indexOf(c)]);
const folded = (col: SQL | typeof companies.legalName) => sql`translate(lower(${col}), ${ACCENTED}, ${PLAIN})`;

const clean = (s: string | null | undefined) => s?.trim() || null;

export async function upsertCompany(
  db: Db,
  input: { cnpj: string; legalName: string; tradeName?: string; city?: string; uf?: string; cnae?: string; origin: Origin; representaId?: string },
): Promise<{ id: string; created: boolean }> {
  const cnpj = normalizeCnpj(input.cnpj);
  if (!cnpj) throw new Error("CNPJ inválido.");
  const data = {
    legalName: input.legalName.trim(),
    tradeName: clean(input.tradeName),
    city: clean(input.city),
    uf: clean(input.uf)?.toUpperCase() ?? null,
    cnae: clean(input.cnae),
  };
  const [existing] = await db.select({ id: companies.id }).from(companies).where(eq(companies.cnpj, cnpj));
  if (existing) {
    // Situação e origem ficam como estão; só completa os dados cadastrais.
    await db
      .update(companies)
      .set({
        legalName: data.legalName,
        ...(data.tradeName && { tradeName: data.tradeName }),
        ...(data.city && { city: data.city }),
        ...(data.uf && { uf: data.uf }),
        ...(data.cnae && { cnae: data.cnae }),
        ...(input.representaId && { representaId: input.representaId }),
      })
      .where(eq(companies.id, existing.id));
    return { id: existing.id, created: false };
  }
  const [row] = await db
    .insert(companies)
    .values({ cnpj, ...data, origin: input.origin, representaId: input.representaId ?? null })
    .returning({ id: companies.id });
  return { id: row.id, created: true };
}

export async function addPerson(
  db: Db,
  companyId: string,
  p: { name: string; role?: string; email?: string; phone?: string; origin: Origin; representaUserId?: string },
  /**
   * keepName: pessoa já existente mantém o nome que tem aqui (a importação não desfaz correções feitas no RelGov).
   * keepEmail: pessoa já existente que tem outro e-mail mantém o dela (o e-mail não passa de uma pessoa para outra).
   */
  opts: { matchBy?: "any" | "phone"; keepName?: boolean; keepEmail?: boolean } = {},
): Promise<string> {
  let email = clean(p.email)?.toLowerCase() ?? null;
  const rawPhone = clean(p.phone);
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  const byPhone = opts.matchBy === "phone";
  const same: SQL[] = [];
  if (email && !byPhone) same.push(sql`lower(${companyPeople.email}) = ${email}`);
  if (phone) same.push(eq(companyPeople.phone, phone));
  const [found] = same.length
    ? await db
        .select({ id: companyPeople.id, email: companyPeople.email })
        .from(companyPeople)
        .where(and(eq(companyPeople.companyId, companyId), or(...same)))
        .orderBy(asc(companyPeople.createdAt))
        .limit(1)
    : [];
  // Só pelo telefone (verificado pela Meta): um e-mail que já é de outra pessoa da empresa não é gravado.
  if (byPhone && email) {
    const [owner] = await db
      .select({ id: companyPeople.id })
      .from(companyPeople)
      .where(and(eq(companyPeople.companyId, companyId), sql`lower(${companyPeople.email}) = ${email}`))
      .limit(1);
    if (owner && owner.id !== found?.id) email = null;
  }
  if (found && opts.keepEmail && email && found.email && found.email.toLowerCase() !== email) email = null;
  if (found) {
    await db
      .update(companyPeople)
      .set({
        ...(!opts.keepName && { name: p.name.trim() }),
        ...(clean(p.role) && { role: clean(p.role) }),
        ...(email && { email }),
        ...(phone && { phone }),
      })
      .where(eq(companyPeople.id, found.id));
    return found.id;
  }
  const [row] = await db
    .insert(companyPeople)
    .values({
      companyId,
      name: p.name.trim(),
      role: clean(p.role),
      email,
      phone,
      invalidPhone: !!rawPhone && !phone,
      origin: p.origin,
      representaUserId: p.representaUserId ?? null,
    })
    .returning({ id: companyPeople.id });
  return row.id;
}

/** Sempre insere: o histórico de consentimentos nunca é alterado. */
export async function setConsent(
  db: Db,
  personId: string,
  channel: Channel,
  granted: boolean,
  source: ConsentSource,
  textVersion: string = CONSENT_TEXT_VERSION,
): Promise<void> {
  // Sempre depois do registro anterior (o relógio pode ter resolução de milissegundo), para o "mais recente" não empatar.
  const at = sql`greatest(clock_timestamp(), coalesce((select max(c.at) + interval '1 microsecond' from consents c where c.person_id = ${personId} and c.channel = ${channel}), clock_timestamp()))`;
  await db.insert(consents).values({ personId, channel, granted, source, textVersion, at });
}

export async function currentConsent(db: Db, personId: string, channel: Channel): Promise<boolean> {
  const [row] = await db
    .select({ granted: consents.granted })
    .from(consents)
    .where(and(eq(consents.personId, personId), eq(consents.channel, channel)))
    .orderBy(desc(consents.at), desc(consents.id))
    .limit(1);
  return row?.granted ?? false;
}

/** Consentimento vigente por canal, de cada pessoa informada. */
async function currentConsents(db: Db, personIds: string[]): Promise<Map<string, Record<Channel, boolean>>> {
  const out = new Map<string, Record<Channel, boolean>>(personIds.map((id) => [id, { whatsapp: false, email: false, push: false }]));
  if (!personIds.length) return out;
  const rows = await db
    .selectDistinctOn([consents.personId, consents.channel], { personId: consents.personId, channel: consents.channel, granted: consents.granted })
    .from(consents)
    .where(inArray(consents.personId, personIds))
    .orderBy(consents.personId, consents.channel, desc(consents.at), desc(consents.id));
  for (const r of rows) out.get(r.personId)![r.channel as Channel] = r.granted;
  return out;
}

/** `review`: a empresa fica em conferência (a equipe decide) em vez de confirmada. */
export async function confirmCompany(
  db: Db,
  companyId: string,
  by: { phone?: string; email?: string },
  now: Date,
  opts: { review?: boolean } = {},
): Promise<void> {
  await db
    .update(companies)
    .set(opts.review ? { status: "em_conferencia" } : { status: "confirmado", confirmedAt: now })
    .where(eq(companies.id, companyId));
  const phone = by.phone ? (normalizePhone(by.phone) ?? by.phone.replace(/\D/g, "")) : null;
  const email = clean(by.email)?.toLowerCase() ?? null;
  // Mesmo telefone ou e-mail em empresas demais: todas passam por conferência.
  for (const same of [phone && eq(companyPeople.phone, phone), email && sql`lower(${companyPeople.email}) = ${email}`]) {
    if (!same) continue;
    const rows = await db
      .selectDistinct({ id: companies.id })
      .from(companies)
      .innerJoin(companyPeople, eq(companyPeople.companyId, companies.id))
      .where(and(inArray(companies.status, ["confirmado", "em_conferencia"]), same));
    const ids = [...new Set([...rows.map((r) => r.id), companyId])];
    if (ids.length > MAX_COMPANIES_PER_CONTACT) await db.update(companies).set({ status: "em_conferencia" }).where(inArray(companies.id, ids));
  }
}

/**
 * Decisão da equipe sobre uma empresa em conferência. Só vale enquanto ela ainda está em conferência:
 * um "Aprovar" de uma tela desatualizada não reconfirma empresa que já foi descadastrada.
 * Devolve false quando a empresa não estava mais em conferência (nada mudou).
 */
export async function reviewCompany(db: Db, companyId: string, decision: "aprovar" | "descadastrar", _user: User): Promise<boolean> {
  const where = and(eq(companies.id, companyId), eq(companies.status, "em_conferencia"));
  const rows =
    decision === "aprovar"
      ? await db
          .update(companies)
          .set({
            status: "confirmado",
            confirmedAt: sql`coalesce(${companies.confirmedAt}, now())`,
            // Empresa que veio do robô só volta ao Representa+ depois que a equipe aprova.
            pendingRepresentaSync: sql`${companies.pendingRepresentaSync} or ${companies.origin} = 'whatsapp'`,
          })
          .where(where)
          .returning({ id: companies.id })
      : await db.update(companies).set({ status: "descadastrado" }).where(where).returning({ id: companies.id });
  // Descadastrar é decisão da equipe que tem de ficar: os consentimentos de todos da empresa são revogados.
  if (rows.length && decision === "descadastrar") await revokeCompanyConsents(db, companyId, "manual");
  return rows.length > 0;
}

export async function markCompanyUnsubscribed(db: Db, companyId: string, _user: User): Promise<void> {
  await db.update(companies).set({ status: "descadastrado" }).where(eq(companies.id, companyId));
  await revokeCompanyConsents(db, companyId, "manual");
}

/**
 * Revoga todos os canais de todas as pessoas da empresa (acrescenta registros; nada é apagado). Vale só para esta
 * empresa: a decisão é sobre a empresa, não sobre o endereço da pessoa.
 */
async function revokeCompanyConsents(db: Db, companyId: string, source: ConsentSource): Promise<void> {
  const people = await db.select({ id: companyPeople.id }).from(companyPeople).where(eq(companyPeople.companyId, companyId));
  const state = await currentConsents(db, people.map((p) => p.id));
  for (const p of people) {
    for (const ch of CHANNELS) if (state.get(p.id)![ch]) await setConsent(db, p.id, ch, false, source);
  }
}

/**
 * Pessoas que compartilham o endereço do canal com `personId` (ela inclusa), em qualquer empresa:
 * e-mail pelo endereço sem diferenciar maiúsculas, WhatsApp pelo telefone. Push é da empresa: só a própria pessoa.
 */
export async function peopleSharingAddress(db: Db, personId: string, channel: Channel): Promise<{ id: string; companyId: string }[]> {
  const [p] = await db
    .select({ id: companyPeople.id, companyId: companyPeople.companyId, email: companyPeople.email, phone: companyPeople.phone })
    .from(companyPeople)
    .where(eq(companyPeople.id, personId));
  if (!p) return [];
  const self = [{ id: p.id, companyId: p.companyId }];
  const email = clean(p.email)?.toLowerCase();
  const same = channel === "email" && email ? sql`lower(${companyPeople.email}) = ${email}` : channel === "whatsapp" && clean(p.phone) ? eq(companyPeople.phone, p.phone!) : null;
  if (!same) return self;
  const rows = await db.select({ id: companyPeople.id, companyId: companyPeople.companyId }).from(companyPeople).where(same);
  return rows.some((r) => r.id === p.id) ? rows : [...self, ...rows];
}

/**
 * Revoga o consentimento da pessoa e de todas as que têm o mesmo endereço no canal (o mesmo e-mail ou telefone em
 * outras empresas): quem pediu para sair não volta a receber por outra linha do cadastro. Sempre acrescenta registros,
 * com a mesma origem e versão. Empresa em que ninguém mais consente em canal algum é descadastrada.
 */
export async function unsubscribe(
  db: Db,
  personId: string,
  channel: Channel | "todos",
  source: ConsentSource = "descadastro",
  textVersion: string = CONSENT_TEXT_VERSION,
): Promise<void> {
  const [person] = await db.select({ companyId: companyPeople.companyId }).from(companyPeople).where(eq(companyPeople.id, personId));
  if (!person) return;
  const touched = new Set<string>([person.companyId]);
  for (const ch of channel === "todos" ? CHANNELS : [channel]) {
    for (const p of await peopleSharingAddress(db, personId, ch)) {
      if (await currentConsent(db, p.id, ch)) {
        await setConsent(db, p.id, ch, false, source, textVersion);
        touched.add(p.companyId);
      }
    }
  }
  for (const companyId of touched) {
    const people = await db.select({ id: companyPeople.id }).from(companyPeople).where(eq(companyPeople.companyId, companyId));
    const state = await currentConsents(db, people.map((p) => p.id));
    const anyone = [...state.values()].some((c) => CHANNELS.some((ch) => c[ch]));
    if (!anyone) await db.update(companies).set({ status: "descadastrado" }).where(eq(companies.id, companyId));
  }
}

export type CompanyFilters = { q?: string; status?: Status; origin?: Origin; topicId?: string; city?: string; page?: number };
export type CompanyRow = {
  id: string;
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  city: string | null;
  uf: string | null;
  status: Status;
  origin: Origin;
  confirmedAt: Date | null;
};

function where(f: CompanyFilters): SQL | undefined {
  const conds: (SQL | undefined)[] = [];
  const q = f.q?.trim();
  if (q) {
    const words = fold(q).replace(/[%_\\]/g, " ").split(/\s+/).filter(Boolean);
    const text = folded(sql`${companies.legalName} || ' ' || coalesce(${companies.tradeName}, '')`);
    const byName = and(...words.map((w) => sql`${text} like ${"%" + w + "%"}`));
    // Só números e pontuação: procura também pelo CNPJ.
    const digits = /^[\d.\-/\s]+$/.test(q) ? q.replace(/\D/g, "") : "";
    conds.push(digits ? or(byName, sql`${companies.cnpj} like ${"%" + digits + "%"}`) : byName);
  }
  if (f.status) conds.push(eq(companies.status, f.status));
  if (f.origin) conds.push(eq(companies.origin, f.origin));
  if (f.city?.trim()) conds.push(sql`${folded(sql`coalesce(${companies.city}, '')`)} = ${fold(f.city.trim())}`);
  if (f.topicId) conds.push(topicFilter(f.topicId));
  return and(...conds);
}
// Subconsulta que só descreve o filtro.
function topicFilter(topicId: string) {
  return sql`exists (select 1 from ${companyTopics} where ${companyTopics.companyId} = ${companies.id} and ${companyTopics.topicId} = ${topicId})`;
}

const ROW_COLUMNS = {
  id: companies.id,
  cnpj: companies.cnpj,
  legalName: companies.legalName,
  tradeName: companies.tradeName,
  city: companies.city,
  uf: companies.uf,
  status: companies.status,
  origin: companies.origin,
  confirmedAt: companies.confirmedAt,
};

export async function listCompanies(db: Db, f: CompanyFilters): Promise<{ rows: CompanyRow[]; total: number }> {
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const w = where(f);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(companies).where(w);
  const rows = await db
    .select(ROW_COLUMNS)
    .from(companies)
    .where(w)
    .orderBy(asc(sql`lower(${companies.legalName})`), asc(companies.id))
    .limit(COMPANIES_PAGE_SIZE)
    .offset((page - 1) * COMPANIES_PAGE_SIZE);
  return { rows: rows as CompanyRow[], total: n };
}

export type ConsentInfo = { granted: boolean; at: Date; source: ConsentSource };

/** Registro vigente (o mais recente) por canal, com data e origem; null onde nunca houve registro. */
async function currentConsentDetails(db: Db, personIds: string[]): Promise<Map<string, Record<Channel, ConsentInfo | null>>> {
  const out = new Map<string, Record<Channel, ConsentInfo | null>>(personIds.map((id) => [id, { whatsapp: null, email: null, push: null }]));
  if (!personIds.length) return out;
  const rows = await db
    .selectDistinctOn([consents.personId, consents.channel], {
      personId: consents.personId,
      channel: consents.channel,
      granted: consents.granted,
      source: consents.source,
      at: consents.at,
    })
    .from(consents)
    .where(inArray(consents.personId, personIds))
    .orderBy(consents.personId, consents.channel, desc(consents.at), desc(consents.id));
  for (const r of rows) out.get(r.personId)![r.channel as Channel] = { granted: r.granted, at: r.at, source: r.source as ConsentSource };
  return out;
}

export async function getCompany(db: Db, id: string) {
  if (!isUuid(id)) return null;
  const [company] = await db.select().from(companies).where(eq(companies.id, id));
  if (!company) return null;
  const peopleRows = await db.select().from(companyPeople).where(eq(companyPeople.companyId, id)).orderBy(asc(companyPeople.createdAt));
  const ids = peopleRows.map((p) => p.id);
  const [state, details] = await Promise.all([currentConsents(db, ids), currentConsentDetails(db, ids)]);
  const people = peopleRows.map((p) => ({ ...p, consents: state.get(p.id)!, consentInfo: details.get(p.id)! }));
  const interests = await db
    .select({
      billId: billInterests.billId,
      type: bills.type,
      number: bills.number,
      year: bills.year,
      nickname: bills.nickname,
      following: billInterests.following,
      stance: billInterests.stance,
      relevance: billInterests.relevance,
      source: billInterests.source,
      updatedAt: billInterests.updatedAt,
    })
    .from(billInterests)
    .innerJoin(bills, eq(bills.id, billInterests.billId))
    .where(eq(billInterests.companyId, id))
    .orderBy(desc(billInterests.updatedAt));
  const recent = await db
    .select({
      ...getTableColumns(deliveries),
      personName: companyPeople.name,
      subject: dispatches.subject,
      billType: bills.type,
      billNumber: bills.number,
      billYear: bills.year,
      billNickname: bills.nickname,
    })
    .from(deliveries)
    .innerJoin(companyPeople, eq(companyPeople.id, deliveries.personId))
    .innerJoin(dispatches, eq(dispatches.id, deliveries.dispatchId))
    .leftJoin(bills, eq(bills.id, dispatches.billId))
    .where(eq(deliveries.companyId, id))
    .orderBy(desc(sql`coalesce(${deliveries.sentAt}, ${deliveries.nextAttemptAt})`))
    .limit(20);
  return { company, people, interests, deliveries: recent };
}

/** Temas de interesse, em ordem alfabética (inclui os desativados, para o filtro). */
export async function listTopics(db: Db): Promise<{ id: string; name: string; active: boolean }[]> {
  const rows = await db.select({ id: topics.id, name: topics.name, active: topics.active }).from(topics);
  return rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Municípios que aparecem no cadastro de empresas, sem repetição, em ordem alfabética. */
export async function listCompanyCities(db: Db): Promise<string[]> {
  const rows = await db.selectDistinct({ city: companies.city }).from(companies).where(sql`coalesce(trim(${companies.city}), '') <> ''`);
  const seen = new Map<string, string>();
  for (const r of rows) {
    const key = fold(r.city!.trim());
    if (!seen.has(key)) seen.set(key, r.city!.trim());
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export async function companiesCsv(db: Db, f: CompanyFilters): Promise<string> {
  const rows = await db.select(ROW_COLUMNS).from(companies).where(where(f)).orderBy(asc(sql`lower(${companies.legalName})`), asc(companies.id));
  return toCsv(
    rows.map((r) => ({
      cnpj: formatCnpj(r.cnpj),
      legalName: r.legalName,
      city: r.city,
      uf: r.uf,
      status: STATUS_LABEL[r.status as Status] ?? r.status,
      origin: ORIGIN_LABEL[r.origin as Origin] ?? r.origin,
      confirmedAt: r.confirmedAt?.toISOString().slice(0, 10),
    })),
    [
      { key: "cnpj", header: "CNPJ" },
      { key: "legalName", header: "Razão social" },
      { key: "city", header: "Município" },
      { key: "uf", header: "UF" },
      { key: "status", header: "Situação" },
      { key: "origin", header: "Origem" },
      { key: "confirmedAt", header: "Confirmada em" },
    ],
  );
}

export async function mobilizationSummary(db: Db): Promise<{
  byStatus: Record<Status, number>;
  confirmedByMonth: { month: string; n: number }[];
  byOrigin: Record<Origin, number>;
}> {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  const byOrigin = Object.fromEntries(ORIGINS.map((o) => [o, 0])) as Record<Origin, number>;
  const grouped = await db
    .select({ status: companies.status, origin: companies.origin, n: sql<number>`count(*)::int` })
    .from(companies)
    .groupBy(companies.status, companies.origin);
  for (const g of grouped) {
    byStatus[g.status as Status] += g.n;
    byOrigin[g.origin as Origin] += g.n;
  }
  // Mês de Porto Alegre, o mesmo de lastMonths (uma confirmação às 23h30 do dia 30/11 é de novembro).
  const month = sql<string>`to_char(${companies.confirmedAt} at time zone 'America/Sao_Paulo', 'YYYY-MM')`;
  const confirmedByMonth = await db
    .select({ month, n: sql<number>`count(*)::int` })
    .from(companies)
    .where(sql`${companies.confirmedAt} is not null`)
    .groupBy(month)
    .orderBy(month);
  return { byStatus, confirmedByMonth, byOrigin };
}
