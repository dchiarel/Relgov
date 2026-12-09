import { and, asc, eq, gte, ne } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, bills, messageTemplates, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { isUuid } from "@/lib/ids";
import { FIELDS, billContext, whatsappLink, type RenderContext } from "@/lib/mobilization/render";

export type Template = typeof messageTemplates.$inferSelect;
export type TemplateInput = {
  id?: string;
  name: string;
  kind: "livre" | "whatsapp";
  channels: string[];
  subject?: string | null;
  body: string;
  waName?: string | null;
  waLanguage?: string | null;
  waStatus?: "aprovado" | "em_analise" | "recusado" | null;
  waParams?: string[] | null;
};

export async function listTemplates(db: Db, opts: { includeArchived?: boolean } = {}): Promise<Template[]> {
  const rows = await db.select().from(messageTemplates).orderBy(asc(messageTemplates.name));
  return opts.includeArchived ? rows : rows.filter((t) => !t.archived);
}

export async function saveTemplate(db: Db, user: User, t: TemplateInput): Promise<Template> {
  const values = {
    name: t.name.trim(),
    kind: t.kind,
    channels: t.channels,
    subject: t.subject ?? null,
    body: t.body,
    waName: t.waName ?? null,
    waLanguage: t.waLanguage ?? null,
    waStatus: t.waStatus ?? null,
    waParams: t.waParams ?? null,
    updatedAt: new Date(),
  };
  if (!values.name) throw new Error("Dê um nome ao modelo.");
  if (t.id) {
    const [row] = await db.update(messageTemplates).set(values).where(eq(messageTemplates.id, t.id)).returning();
    if (!row) throw new Error("Modelo não encontrado.");
    return row;
  }
  const [row] = await db.insert(messageTemplates).values({ ...values, createdBy: user.id }).returning();
  return row;
}

export async function archiveTemplate(db: Db, id: string): Promise<void> {
  await db.update(messageTemplates).set({ archived: true, updatedAt: new Date() }).where(eq(messageTemplates.id, id));
}

const DEFAULTS: Omit<TemplateInput, "kind" | "channels">[] = [
  {
    name: "Fale com os deputados",
    subject: "{{projeto}}: sua empresa pode ser ouvida",
    body:
      "Olá, {{pessoa}}.\n\n" +
      "O projeto {{projeto}} ({{numero}}) afeta o dia a dia de empresas como a {{empresa}}. " +
      "Pedimos que sua empresa entre em contato com os parlamentares abaixo e apresente a sua posição:\n\n" +
      "{{parlamentares}}\n\n" +
      "Mais informações sobre o projeto: {{link}}\n\n" +
      "Fecomércio-RS",
  },
  {
    name: "Projeto em pauta",
    subject: "{{projeto}} em pauta em {{pauta_data}}",
    body:
      "Olá, {{pessoa}}.\n\n" +
      "O projeto {{projeto}} {{numero}} está em pauta em {{pauta_data}}, na {{pauta_comissao}}.\n\n" +
      "Acompanhe: {{link}}\n\n" +
      "Fecomércio-RS",
  },
  {
    name: "Receba os alertas no WhatsApp",
    subject: "Receba os alertas da Fecomércio-RS no WhatsApp",
    body:
      "Olá, {{pessoa}}.\n\n" +
      "Para receber no WhatsApp os alertas sobre os projetos que afetam o comércio, serviços e turismo, basta enviar uma mensagem pelo link:\n\n" +
      "{{link_whatsapp}}\n\n" +
      "Fecomércio-RS",
  },
];

/** Cria os modelos iniciais que ainda não existem (pelo nome). */
export async function seedDefaultTemplates(db: Db, user: User): Promise<void> {
  const have = new Set((await listTemplates(db, { includeArchived: true })).map((t) => t.name));
  for (const d of DEFAULTS) {
    if (have.has(d.name)) continue;
    await saveTemplate(db, user, { ...d, kind: "livre", channels: ["email", "whatsapp", "push"] });
  }
}

/**
 * Cria os modelos iniciais na primeira vez em que alguém abre Modelos ou Novo disparo: só quando não existe
 * nenhum modelo livre, nem arquivado (modelos do WhatsApp não contam; arquivar todos não os faz voltar).
 */
export async function ensureDefaultTemplates(db: Db, user: User): Promise<void> {
  const [free] = await db.select({ id: messageTemplates.id }).from(messageTemplates).where(eq(messageTemplates.kind, "livre")).limit(1);
  if (!free) await seedDefaultTemplates(db, user);
}

const WA_STATUS: Record<string, "aprovado" | "em_analise" | "recusado"> = {
  APPROVED: "aprovado",
  PENDING: "em_analise",
  REJECTED: "recusado",
};

type MetaTemplate = { name: string; language: string; status: string; components?: { type: string; text?: string }[] };

/**
 * Lê os modelos do WhatsApp na Meta e grava/atualiza (chave: nome + idioma).
 * Os parâmetros {{1}}, {{2}}... ficam vazios para a equipe mapear; o mapeamento é mantido se a contagem não mudou.
 */
export async function syncWhatsappTemplates(db: Db, fetchFn: typeof fetch = fetch): Promise<{ total: number }> {
  const account = process.env.WA_BUSINESS_ACCOUNT_ID;
  const token = process.env.WA_TOKEN;
  if (!account || !token) throw new Error("WhatsApp não configurado");
  const res = await fetchFn(`https://graph.facebook.com/v21.0/${account}/message_templates?limit=200`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`A Meta respondeu ${res.status} ao listar os modelos do WhatsApp.`);
  const { data = [] } = (await res.json()) as { data?: MetaTemplate[] };

  const existing = await listTemplates(db, { includeArchived: true });
  // A sincronização não tem usuário: o admin mais antigo assina os modelos novos; sem admin, o usuário mais antigo.
  const [admin] = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).orderBy(asc(users.createdAt)).limit(1);
  const [creator] = admin ? [admin] : await db.select({ id: users.id }).from(users).orderBy(asc(users.createdAt)).limit(1);
  if (!creator && data.length) throw new Error("Nenhum usuário cadastrado para assinar os modelos.");
  for (const m of data) {
    const body = m.components?.find((c) => c.type === "BODY")?.text ?? "";
    const count = new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((x) => x[1])).size;
    const waStatus = WA_STATUS[m.status] ?? "em_analise";
    const found = existing.find((t) => t.kind === "whatsapp" && t.waName === m.name && t.waLanguage === m.language);
    if (found) {
      const keep = found.waParams && found.waParams.length === count ? found.waParams : Array(count).fill("");
      await db
        .update(messageTemplates)
        .set({ body, waStatus, waParams: keep, updatedAt: new Date() })
        .where(eq(messageTemplates.id, found.id));
    } else {
      await db.insert(messageTemplates).values({
        name: m.name,
        kind: "whatsapp",
        channels: ["whatsapp"],
        body,
        waName: m.name,
        waLanguage: m.language,
        waStatus,
        waParams: Array(count).fill(""),
        createdBy: creator.id,
      });
    }
  }
  return { total: data.length };
}

export async function getTemplate(db: Db, id: string): Promise<Template | null> {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(messageTemplates).where(eq(messageTemplates.id, id));
  return row ?? null;
}

/**
 * Grava qual campo preenche cada {{1}}, {{2}}... de um modelo do WhatsApp.
 * A quantidade tem de ser a do modelo; "" deixa o parâmetro sem campo.
 */
export async function setWhatsappParams(db: Db, id: string, params: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTemplate(db, id);
  if (!t || t.kind !== "whatsapp") return { ok: false, error: "Modelo do WhatsApp não encontrado." };
  const expected = t.waParams?.length ?? 0;
  if (params.length !== expected) return { ok: false, error: "O modelo mudou na Meta. Recarregue a página e tente de novo." };
  if (params.some((p) => p !== "" && !(FIELDS as readonly string[]).includes(p))) return { ok: false, error: "Campo desconhecido." };
  await db.update(messageTemplates).set({ waParams: params, updatedAt: new Date() }).where(eq(messageTemplates.id, id));
  return { ok: true };
}

/** Valores de exemplo para a prévia, usados onde o projeto de exemplo não tem dado. */
const SAMPLE: Required<RenderContext> = {
  empresa: "Empresa Exemplo Ltda",
  pessoa: "Maria",
  projeto: "Escala 6x1",
  numero: "PL 123/2026",
  situacao: "Aguardando parecer na comissão",
  pauta_data: "15/12/2026 às 10h00",
  pauta_comissao: "Comissão de Constituição e Justiça",
  link: "https://representa.fecomercio-rs.org.br/projects/exemplo",
  parlamentares: "Dep. Fulano de Tal\nDep. Beltrana Souza",
  link_whatsapp: "https://wa.me/5551999999999?text=Quero%20receber%20os%20alertas",
};

/**
 * Contexto da prévia dos modelos: um projeto acompanhado (de preferência o próximo em pauta)
 * com empresa e pessoa de exemplo. Campos sem dado ficam com o valor de exemplo.
 */
export async function previewContext(db: Db, now: Date = new Date()): Promise<{ ctx: Required<RenderContext>; billId: string | null }> {
  const [onAgenda] = await db
    .select({ id: bills.id })
    .from(bills)
    .innerJoin(agendaItems, eq(agendaItems.billId, bills.id))
    .where(and(eq(bills.tracked, true), eq(agendaItems.status, "scheduled"), gte(agendaItems.startsAt, now)))
    .orderBy(asc(agendaItems.startsAt))
    .limit(1);
  const [any] = onAgenda
    ? [onAgenda]
    : await db
        .select({ id: bills.id })
        .from(bills)
        .where(and(eq(bills.tracked, true), ne(bills.house, "manual")))
        .orderBy(asc(bills.createdAt), asc(bills.id))
        .limit(1);
  const fromBill = any ? await billContext(db, any.id, now) : {};
  const ctx = { ...SAMPLE };
  for (const k of FIELDS) {
    const v = fromBill[k];
    if (v) ctx[k] = v;
  }
  return { ctx, billId: any?.id ?? null };
}

/**
 * Contexto da prévia de um disparo: os dados reais do projeto escolhido (campo sem dado fica vazio,
 * como sairá no envio) e empresa e pessoa de exemplo. Sem projeto, só os campos que não dependem dele.
 */
export async function dispatchPreviewContext(db: Db, billId: string | null, now: Date = new Date()): Promise<RenderContext> {
  const fromBill = billId && isUuid(billId) ? await billContext(db, billId, now) : {};
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return {
    ...Object.fromEntries(FIELDS.map((k) => [k, ""])),
    ...fromBill,
    empresa: SAMPLE.empresa,
    pessoa: SAMPLE.pessoa,
    // No envio, {{link}} vira o endereço de clique de cada pessoa.
    link: `${base}/m/c/…`,
    link_whatsapp: whatsappLink(),
  };
}
