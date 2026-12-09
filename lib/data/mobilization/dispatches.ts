import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { alias } from "drizzle-orm/pg-core";
import { billInterests, bills, deliveries, dispatches, messageTemplates, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { resolveAudience, type AudienceFilter, type Channel } from "@/lib/data/mobilization/audience";
import { billContext, renderEmail, renderText, whatsappLink, type RenderContext } from "@/lib/mobilization/render";
import type { ChannelSet, ChannelState, OutboundMessage } from "@/lib/mobilization/channels";

type Template = typeof messageTemplates.$inferSelect;
export type DraftInput = {
  id?: string;
  billId?: string | null;
  templateId?: string | null;
  channels: Channel[];
  audience: AudienceFilter;
  subject?: string | null;
  body: string;
};
const CHANNELS: Channel[] = ["whatsapp", "email", "push"];
const CHANNEL_NAME: Record<Channel, string> = { whatsapp: "WhatsApp", email: "E-mail", push: "Notificação" };
export const MAX_BODY = 4000;
export const MAX_SUBJECT = 200;
const PAGE_SIZE = 20;

/** Erro esperado, com mensagem própria para a tela. Qualquer outro erro vira texto genérico. */
export class DispatchError extends Error {
  constructor(
    public code: "nao_rascunho" | "nao_cancelavel" | "mudou" | "invalido" | "nao_encontrado",
    message: string,
    public messages: string[] = [message],
  ) {
    super(message);
    this.name = "DispatchError";
  }
}

/** JSON com as chaves em ordem, para o mesmo conteúdo dar sempre o mesmo texto. */
function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Impressão digital do conteúdo revisado: canais, público, assunto, texto, modelo e projeto. */
export function dispatchFingerprint(d: {
  channels: string[];
  audience: unknown;
  subject: string | null;
  body: string;
  templateId: string | null;
  billId: string | null;
}): string {
  const content = {
    channels: [...d.channels].sort(),
    audience: d.audience ?? null,
    subject: d.subject ?? null,
    body: d.body,
    templateId: d.templateId ?? null,
    billId: d.billId ?? null,
  };
  return createHash("sha256").update(stableJson(content)).digest("hex");
}

/** Cria ou atualiza um rascunho; devolve o id. Só rascunhos podem ser editados. */
export async function saveDraft(db: Db, user: User, d: DraftInput): Promise<string> {
  const values = {
    billId: d.billId ?? null,
    templateId: d.templateId ?? null,
    channels: d.channels,
    audience: d.audience,
    subject: d.subject ?? null,
    body: d.body,
  };
  if (d.id) {
    const [row] = await db
      .update(dispatches)
      .set(values)
      .where(and(eq(dispatches.id, d.id), eq(dispatches.status, "rascunho")))
      .returning({ id: dispatches.id });
    if (!row) throw new DispatchError("nao_rascunho", "Só é possível editar um disparo que ainda é rascunho.");
    return row.id;
  }
  const [row] = await db.insert(dispatches).values({ ...values, createdBy: user.id }).returning({ id: dispatches.id });
  return row.id;
}

const BILL_FIELDS: string[] = ["projeto", "numero", "situacao", "pauta_data", "pauta_comissao", "link", "parlamentares"];
/** Campos que vêm do contexto do disparo e podem estar vazios ({{link}} é sempre o endereço de clique de cada pessoa). */
const CONTEXT_FIELDS: string[] = ["projeto", "numero", "situacao", "pauta_data", "pauta_comissao", "parlamentares", "link_whatsapp"];

/** Os dados que o trabalhador vai usar no envio (projeto e link do WhatsApp), para conferir campos vazios. */
export async function validationContext(db: Db, billId: string | null | undefined, now: Date = new Date()): Promise<RenderContext> {
  return billId ? billContext(db, billId, now) : { link_whatsapp: whatsappLink() };
}

/**
 * Mensagens de erro (em português) que impedem o envio; vazio = pode enviar.
 * `ctx` (de validationContext): com ele, parâmetro do modelo do WhatsApp cujo campo está vazio também bloqueia.
 */
export function validateDispatch(
  d: { channels: Channel[]; subject?: string | null; body: string; templateId?: string | null; billId?: string | null },
  templates: Template[],
  status: Record<Channel, ChannelState>,
  ctx?: RenderContext,
): string[] {
  const errors: string[] = [];
  if (!d.channels.length) errors.push("Escolha ao menos um canal.");
  if (!d.body.trim()) errors.push("Escreva o texto da mensagem.");
  if (d.body.length > MAX_BODY) errors.push(`O texto passa de ${MAX_BODY} caracteres.`);
  if (d.channels.includes("email")) {
    if (!d.subject?.trim()) errors.push("Informe o assunto do e-mail.");
    else if (d.subject.length > MAX_SUBJECT) errors.push(`O assunto passa de ${MAX_SUBJECT} caracteres.`);
  }
  if (d.channels.includes("whatsapp")) {
    const t = d.templateId ? templates.find((x) => x.id === d.templateId) : undefined;
    if (!t || t.kind !== "whatsapp") errors.push("Escolha um modelo de WhatsApp aprovado pela Meta.");
    else if (t.waStatus !== "aprovado") errors.push("O modelo de WhatsApp ainda não foi aprovado pela Meta.");
    else {
      // A Meta recusa parâmetro vazio, e um campo sem dado deixaria a frase pela metade.
      for (const [i, field] of (t.waParams ?? []).entries()) {
        const n = `{{${i + 1}}}`;
        if (!field) errors.push(`O parâmetro ${n} do modelo do WhatsApp está sem dado.`);
        // Sem projeto, campo do projeto já cai no erro geral logo abaixo.
        else if (ctx && CONTEXT_FIELDS.includes(field) && (d.billId || !BILL_FIELDS.includes(field)) && !ctx[field as keyof RenderContext]?.trim()) {
          errors.push(`O parâmetro ${n} do modelo do WhatsApp está sem dado: o campo {{${field}}} está vazio${d.billId ? " para este projeto" : ""}.`);
        }
      }
    }
  }
  // Sem projeto, os campos dele saem vazios ("{{projeto}}: teste" viraria ": teste").
  if (!d.billId) {
    const t = d.channels.includes("whatsapp") && d.templateId ? templates.find((x) => x.id === d.templateId) : undefined;
    const inText = (x: string) => [...x.matchAll(/\{\{(\w+)\}\}/g)].some((m) => BILL_FIELDS.includes(m[1]));
    // Os parâmetros do modelo do WhatsApp guardam o nome do campo, sem chaves.
    const usesBill = inText(d.subject ?? "") || inText(d.body) || (t?.waParams ?? []).some((f) => BILL_FIELDS.includes(f));
    if (usesBill) errors.push("O texto usa dados do projeto ({{projeto}}…), mas nenhum projeto foi escolhido.");
  }
  for (const c of CHANNELS) {
    if (d.channels.includes(c) && status[c] !== "pronto") errors.push(`O canal ${CHANNEL_NAME[c]} ainda não está configurado.`);
  }
  return errors;
}

/**
 * Confirma o disparo: rascunho -> na_fila e cria uma entrega por (pessoa, canal).
 * A troca de status é condicional, então duas confirmações ao mesmo tempo enfileiram uma só vez.
 */
export async function confirmDispatch(
  db: Db,
  user: User,
  id: string,
  now: Date,
  expected?: { fingerprint: string; status: Record<Channel, ChannelState> },
): Promise<{ queued: number }> {
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const [claimed] = await t
      .update(dispatches)
      .set({ status: "na_fila", sentBy: user.id, sentAt: now })
      .where(and(eq(dispatches.id, id), eq(dispatches.status, "rascunho")))
      .returning();
    if (!claimed) throw new DispatchError("nao_rascunho", "Este disparo já foi enviado.");
    if (expected) {
      // O que sai tem de ser exatamente o que foi revisto, e ainda válido; senão a transação desfaz a troca de status.
      if (dispatchFingerprint(claimed) !== expected.fingerprint) {
        throw new DispatchError("mudou", "O rascunho mudou depois da revisão; confira de novo.");
      }
      const templates = await t.select().from(messageTemplates);
      const errors = validateDispatch(
        { channels: claimed.channels as Channel[], subject: claimed.subject, body: claimed.body, templateId: claimed.templateId, billId: claimed.billId },
        templates,
        expected.status,
        await validationContext(t, claimed.billId, now),
      );
      if (errors.length) throw new DispatchError("invalido", errors.join(" "), errors);
    }

    const channels = claimed.channels as Channel[];
    const filter = claimed.audience as AudienceFilter;
    const recipients = await resolveAudience(t, filter, channels);
    let queued = 0;
    for (let i = 0; i < recipients.length; i += 500) {
      const chunk = recipients.slice(i, i + 500).map((r) => ({
        dispatchId: id,
        personId: r.personId,
        companyId: r.companyId,
        channel: r.channel,
        token: randomBytes(32).toString("base64url"),
        nextAttemptAt: now,
      }));
      const inserted = await t.insert(deliveries).values(chunk).onConflictDoNothing().returning({ id: deliveries.id });
      queued += inserted.length;
    }
    const byChannel: Record<Channel, number> = { whatsapp: 0, email: 0, push: 0 };
    for (const r of recipients) byChannel[r.channel]++;
    const counts = { companies: new Set(recipients.map((r) => r.companyId)).size, byChannel, total: queued };
    // Sem destinatários não há o que enviar: o disparo já nasce concluído.
    await t
      .update(dispatches)
      .set(queued === 0 ? { counts, status: "concluido" } : { counts })
      .where(eq(dispatches.id, id));
    return { queued };
  });
}

/** Cancela o que ainda está na fila; o que já foi enviado fica como está. */
export async function cancelDispatch(db: Db, id: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const [row] = await t
      .update(dispatches)
      .set({ status: "cancelado", cancelledAt: now })
      .where(and(eq(dispatches.id, id), sql`${dispatches.status} in ('rascunho','na_fila','enviando')`))
      .returning({ id: dispatches.id });
    if (!row) throw new DispatchError("nao_cancelavel", "Este disparo não pode mais ser cancelado.");
    await t
      .update(deliveries)
      .set({ status: "cancelado", lockedUntil: null })
      .where(and(eq(deliveries.dispatchId, id), eq(deliveries.status, "na_fila")));
  });
}

/** Envia o disparo só ao próprio usuário (e-mail dele; WhatsApp só com WA_TEST_PHONE). Não cria entregas. */
export async function sendTest(
  db: Db,
  user: User,
  id: string,
  deps: { channels: ChannelSet },
): Promise<{ sent: Channel[]; skipped: Channel[] }> {
  const [d] = await db.select().from(dispatches).where(eq(dispatches.id, id));
  if (!d) throw new DispatchError("nao_encontrado", "Disparo não encontrado.");
  const ctx: RenderContext = {
    ...(d.billId ? await billContext(db, d.billId) : {}),
    empresa: "Empresa de teste",
    pessoa: user.name,
  };
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const sent: Channel[] = [];
  const skipped: Channel[] = [];
  for (const channel of d.channels as Channel[]) {
    const sender = deps.channels[channel];
    let msg: OutboundMessage | null = null;
    if (channel === "email" && sender) {
      const mail = renderEmail(d.subject ?? "", d.body, ctx, { click: `${base}/m/c/teste`, unsubscribe: `${base}/m/sair/teste` });
      msg = { channel, to: user.email, subject: `[TESTE] ${mail.subject}`, text: mail.text, html: mail.html };
    } else if (channel === "whatsapp" && sender && process.env.WA_TEST_PHONE) {
      const [t] = d.templateId ? await db.select().from(messageTemplates).where(eq(messageTemplates.id, d.templateId)) : [];
      msg = {
        channel,
        to: process.env.WA_TEST_PHONE,
        text: `[TESTE] ${renderText(d.body, ctx)}`,
        ...(t?.kind === "whatsapp" && t.waName && t.waLanguage
          ? { waTemplate: { name: t.waName, language: t.waLanguage, params: (t.waParams ?? []).map((f) => ctx[f as keyof RenderContext]?.trim() || "—") } }
          : {}),
      };
    }
    if (!msg) {
      skipped.push(channel);
      continue;
    }
    const res = await sender!.send(msg);
    if (!res.ok) throw new Error(`Falha no teste por ${CHANNEL_NAME[channel]}: ${res.error}`);
    sent.push(channel);
  }
  return { sent, skipped };
}

export type DispatchRow = Awaited<ReturnType<typeof listDispatches>>["rows"][number];

/** Histórico, do mais recente ao mais antigo; `billId` filtra pelo projeto. */
export async function listDispatches(db: Db, { page = 1, billId, limit = PAGE_SIZE }: { page?: number; billId?: string; limit?: number }) {
  const p = Math.max(1, page);
  const creator = alias(users, "creator");
  const where = billId ? eq(dispatches.billId, billId) : undefined;
  const rows = await db
    .select({
      id: dispatches.id,
      billId: dispatches.billId,
      channels: dispatches.channels,
      subject: dispatches.subject,
      status: dispatches.status,
      createdAt: dispatches.createdAt,
      sentAt: dispatches.sentAt,
      sentByName: users.name,
      createdByName: creator.name,
      counts: dispatches.counts,
      billType: bills.type,
      billNumber: bills.number,
      billYear: bills.year,
      billNickname: bills.nickname,
    })
    .from(dispatches)
    .leftJoin(users, eq(users.id, dispatches.sentBy))
    .leftJoin(creator, eq(creator.id, dispatches.createdBy))
    .leftJoin(bills, eq(bills.id, dispatches.billId))
    .where(where)
    .orderBy(desc(dispatches.createdAt), desc(dispatches.id))
    .limit(limit)
    .offset((p - 1) * limit);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(dispatches).where(where);
  return { rows, total: n, pageSize: limit };
}

/** Projetos que já têm disparo, para o filtro do histórico. */
export async function dispatchBills(db: Db) {
  return db
    .selectDistinct({ id: bills.id, type: bills.type, number: bills.number, year: bills.year, nickname: bills.nickname })
    .from(dispatches)
    .innerJoin(bills, eq(bills.id, dispatches.billId))
    .orderBy(bills.year, bills.type, bills.number);
}

export type ChannelReport = {
  na_fila: number;
  enviado: number;
  entregue: number;
  lido: number;
  clicado: number;
  falhou: number;
  cancelado: number;
  motivos: { motivo: string; total: number }[];
};

/**
 * Relatório por canal. Os números do funil são acumulados: enviado inclui entregue e lido,
 * entregue inclui lido. `clicado` é independente do status (quem clicou, em qualquer estado).
 */
export async function getDispatchReport(db: Db, id: string) {
  const [d] = await db.select().from(dispatches).where(eq(dispatches.id, id));
  if (!d) throw new Error("Disparo não encontrado.");
  const channels = Object.fromEntries(
    CHANNELS.map((c) => [c, { na_fila: 0, enviado: 0, entregue: 0, lido: 0, clicado: 0, falhou: 0, cancelado: 0, motivos: [] } as ChannelReport]),
  ) as Record<Channel, ChannelReport>;

  const rows = (await db.execute(sql`
    select channel, status, count(*)::int as n,
      count(clicked_at)::int as clicked, count(unsubscribed_at)::int as unsub
    from deliveries where dispatch_id = ${id} group by channel, status`)) as unknown as {
    rows: { channel: Channel; status: string; n: number; clicked: number; unsub: number }[];
  };
  let descadastros = 0;
  for (const r of rows.rows) {
    const c = channels[r.channel];
    if (!c) continue;
    c.clicado += r.clicked;
    descadastros += r.unsub;
    if (r.status === "na_fila") c.na_fila += r.n;
    else if (r.status === "falhou") c.falhou += r.n;
    else if (r.status === "cancelado") c.cancelado += r.n;
    else {
      c.enviado += r.n;
      if (r.status === "entregue" || r.status === "lido") c.entregue += r.n;
      if (r.status === "lido") c.lido += r.n;
    }
  }
  const why = (await db.execute(sql`
    select channel, coalesce(error, 'Motivo não informado') as motivo, count(*)::int as total
    from deliveries where dispatch_id = ${id} and status = 'falhou'
    group by channel, 2 order by total desc, motivo`)) as unknown as { rows: { channel: Channel; motivo: string; total: number }[] };
  for (const r of why.rows) channels[r.channel]?.motivos.push({ motivo: r.motivo, total: r.total });

  let votaramDepois = 0;
  if (d.billId && d.sentAt) {
    const res = (await db.execute(sql`
      select count(distinct e.company_id)::int as n
      from bill_interest_events e
      where e.bill_id = ${d.billId} and e.at > ${d.sentAt}
        and e.company_id in (select company_id from deliveries where dispatch_id = ${id})`)) as unknown as { rows: { n: number }[] };
    votaramDepois = res.rows[0]?.n ?? 0;
  }
  return { dispatch: d, channels, descadastros, votaramDepois };
}

/** Resumo da mobilização de um projeto: interesses das empresas e os disparos já feitos. */
export async function billMobilization(db: Db, billId: string) {
  const [s] = await db
    .select({
      following: sql<number>`count(*) filter (where ${billInterests.following})::int`,
      apoia: sql<number>`count(*) filter (where ${billInterests.stance} = 'apoia')::int`,
      naoApoia: sql<number>`count(*) filter (where ${billInterests.stance} = 'nao_apoia')::int`,
      media: sql<string | null>`avg(${billInterests.relevance})`,
    })
    .from(billInterests)
    .where(eq(billInterests.billId, billId));
  const sentRows = await db
    .select({ id: dispatches.id, sentAt: dispatches.sentAt, sentBy: users.name, channels: dispatches.channels })
    .from(dispatches)
    .leftJoin(users, eq(users.id, dispatches.sentBy))
    .where(and(eq(dispatches.billId, billId), isNotNull(dispatches.sentAt)))
    .orderBy(desc(dispatches.sentAt));
  return {
    following: s.following,
    apoia: s.apoia,
    naoApoia: s.naoApoia,
    relevanciaMedia: s.media === null ? null : Math.round(Number(s.media) * 10) / 10,
    dispatches: sentRows.map((r) => ({ id: r.id, sentAt: r.sentAt, sentBy: r.sentBy, channels: r.channels })),
  };
}
