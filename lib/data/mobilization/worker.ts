import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { companies, companyPeople, deliveries, dispatches, messageTemplates, pushSubscriptions } from "@/db/schema";
import type { Channel } from "@/lib/data/mobilization/audience";
import { currentConsent } from "@/lib/data/mobilization/companies";
import { billContext, renderEmail, renderText, whatsappLink, type RenderContext } from "@/lib/mobilization/render";
import type { ChannelSender, ChannelSet, OutboundMessage, SendResult } from "@/lib/mobilization/channels";

type Delivery = typeof deliveries.$inferSelect;
type Dispatch = typeof dispatches.$inferSelect;
type Template = typeof messageTemplates.$inferSelect;
/** Entrega em processamento e a trava que esta execução detém (atualizada a cada renovação). */
type Held = { id: string; lock: string };
/** Entrega travada por esta execução; `lock` é o locked_until gravado, em texto (precisão de microssegundo). */
type Claimed = { row: Delivery; lock: string };

export type WorkerDeps = {
  channels: ChannelSet;
  /** Hora de referência da fila (nextAttemptAt, sentAt, nova tentativa). As travas usam o relógio do banco. */
  now: Date;
  appUrl: string;
  limits?: Partial<Record<Channel, number>>;
  /** Tempo máximo da execução, em ms (padrão 45 s; a rotina roda a cada minuto e o crontab corta em 55 s). */
  budgetMs?: number;
  /** Relógio real para o orçamento de tempo (testes). */
  clock?: () => number;
};
export type WorkerReport = { sent: number; failed: number; retried: number; skipped: number };

/** Por execução (uma por minuto): o WhatsApp tem limite de vazão da Meta, o e-mail do SMTP. */
export const DEFAULT_LIMITS: Record<Channel, number> = { email: 200, whatsapp: 60, push: 300 };
const CHANNELS: Channel[] = ["email", "whatsapp", "push"];
const MAX_ATTEMPTS = 3;
const DEFAULT_BUDGET_MS = 45_000;
const MAX_PUSH_SUBSCRIPTIONS = 10;
// A trava (5 min) precisa ser maior que o orçamento da execução (45 s) mais o prazo de um envio
// (remetentes desistem em 20–30 s); é renovada antes de cada envio. Se mudar um, revise os outros.
const LOCK_SQL = sql`date_trunc('milliseconds', clock_timestamp()) + interval '5 minutes'`;

/** Trava até `limit` entregas do canal; outra execução ao mesmo tempo pula as travadas. */
async function claim(db: Db, channel: Channel, limit: number, now: Date): Promise<Claimed[]> {
  const res = (await db.execute(sql`
    update deliveries set locked_until = ${LOCK_SQL}
    where id in (
      select id from deliveries
      where status = 'na_fila' and channel = ${channel} and next_attempt_at <= ${now.toISOString()}::timestamptz
        and (locked_until is null or locked_until < clock_timestamp())
      order by next_attempt_at
      limit ${limit}
      for update skip locked
    )
    returning id, locked_until::text as lock`)) as unknown as { rows: { id: string; lock: string }[] };
  if (!res.rows.length) return [];
  const lockById = new Map(res.rows.map((r) => [r.id, r.lock]));
  const rows = await db.select().from(deliveries).where(inArray(deliveries.id, [...lockById.keys()])).orderBy(deliveries.nextAttemptAt);
  return rows.map((row) => ({ row, lock: lockById.get(row.id)! }));
}

/**
 * Logo antes de enviar: confirma que a trava ainda é desta execução e a renova.
 * Se outra execução pegou a entrega (trava vencida) ou ela saiu da fila, devolve null e não se envia.
 */
async function renew(db: Db, h: Held): Promise<string | null> {
  const res = (await db.execute(sql`
    update deliveries set locked_until = ${LOCK_SQL}
    where id = ${h.id} and status = 'na_fila' and locked_until = ${h.lock}::timestamptz
    returning locked_until::text as lock`)) as unknown as { rows: { lock: string }[] };
  return res.rows[0]?.lock ?? null;
}

/** Solta a trava de quem foi travado mas não chegou a ser processado (fim do orçamento de tempo). */
async function release(db: Db, c: Claimed): Promise<void> {
  await db.execute(sql`
    update deliveries set locked_until = null
    where id = ${c.row.id} and status = 'na_fila' and locked_until = ${c.lock}::timestamptz`);
}

/**
 * Atualização final (exceto sucesso): só vale se a entrega ainda estiver na fila (um cancelamento vence)
 * e a trava ainda for desta execução (outra que a assumiu não é atropelada).
 */
async function finish(db: Db, h: Held, values: Partial<typeof deliveries.$inferInsert>): Promise<boolean> {
  const rows = await db
    .update(deliveries)
    .set({ ...values, lockedUntil: null })
    .where(and(eq(deliveries.id, h.id), eq(deliveries.status, "na_fila"), sql`${deliveries.lockedUntil} = ${h.lock}::timestamptz`))
    .returning({ id: deliveries.id });
  return rows.length > 0;
}

/**
 * Registro de um envio feito. Vale também para entrega cancelada no meio do envio: a mensagem saiu,
 * então fica `enviado` (sent_at nulo impede gravar duas vezes).
 */
async function finishSent(db: Db, id: string, now: Date, attempts: number, providerId: string | null): Promise<boolean> {
  const rows = await db
    .update(deliveries)
    .set({ status: "enviado", attempts, sentAt: now, providerId, error: null, lockedUntil: null })
    .where(and(eq(deliveries.id, id), inArray(deliveries.status, ["na_fila", "cancelado"]), isNull(deliveries.sentAt)))
    .returning({ id: deliveries.id });
  return rows.length > 0;
}

function waApproved(t: Template | null): t is Template & { waName: string; waLanguage: string } {
  return !!t && t.kind === "whatsapp" && t.waStatus === "aprovado" && !!t.waName && !!t.waLanguage;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Esvazia a fila de envio: por canal com remetente configurado, trava um lote, confere de novo
 * cancelamento, consentimento e situação, envia e registra o resultado. Uma entrega com erro não
 * derruba as outras. Ao fim, atualiza a situação dos disparos.
 */
export async function runDeliveryWorker(db: Db, deps: WorkerDeps): Promise<WorkerReport> {
  const report: WorkerReport = { sent: 0, failed: 0, retried: 0, skipped: 0 };
  const { now, appUrl } = deps;
  const limits = { ...DEFAULT_LIMITS, ...deps.limits };
  const clock = deps.clock ?? Date.now;
  const deadline = clock() + (deps.budgetMs ?? DEFAULT_BUDGET_MS);
  const billCtx = new Map<string, RenderContext>();
  const templates = new Map<string, Template | null>();

  const contextFor = async (d: Dispatch): Promise<RenderContext> => {
    // Sem projeto, só o que não depende dele (o mesmo da prévia).
    if (!d.billId) return { link_whatsapp: whatsappLink() };
    if (!billCtx.has(d.billId)) billCtx.set(d.billId, await billContext(db, d.billId, now));
    return billCtx.get(d.billId)!;
  };
  const templateFor = async (id: string | null): Promise<Template | null> => {
    if (!id) return null;
    if (!templates.has(id)) templates.set(id, (await db.select().from(messageTemplates).where(eq(messageTemplates.id, id)))[0] ?? null);
    return templates.get(id)!;
  };

  const skip = async (h: Held, error: string) => {
    if (await finish(db, h, { status: "cancelado", error })) report.skipped++;
  };
  const fail = async (h: Held, attempts: number, error: string) => {
    if (await finish(db, h, { status: "falhou", attempts, error })) report.failed++;
  };
  const retryOrFail = async (h: Held, attempts: number, error: string) => {
    if (attempts >= MAX_ATTEMPTS) return fail(h, attempts, error);
    const nextAttemptAt = new Date(now.getTime() + 2 ** attempts * 60_000);
    if (await finish(db, h, { attempts, nextAttemptAt, error })) report.retried++;
  };

  /**
   * Envio feito: grava o resultado, com até 3 tentativas. Se ainda assim não gravar, tenta marcar
   * `falhou` com "envio feito, registro falhou" para a entrega não voltar à fila (e não sair de novo).
   * Se nem isso gravar (banco fora), registra o id no log: a trava vence em 5 min e ela pode sair outra vez.
   */
  const recordSent = async (id: string, attempts: number, providerId: string | null) => {
    for (let i = 0; i < 3; i++) {
      try {
        if (await finishSent(db, id, now, attempts, providerId)) report.sent++;
        return;
      } catch (err) {
        if (i === 2) console.error(`Mobilização: entrega ${id} enviada, mas o registro falhou:`, err);
      }
    }
    try {
      await db
        .update(deliveries)
        .set({ status: "falhou", attempts, providerId, error: "envio feito, registro falhou", lockedUntil: null })
        .where(and(eq(deliveries.id, id), inArray(deliveries.status, ["na_fila", "cancelado"])));
    } catch (err) {
      console.error(`Mobilização: entrega ${id} SUSPEITA (enviada e sem registro; pode sair de novo):`, err);
    }
  };

  /** Monta as mensagens de uma entrega; null = já resolvida sem enviar. */
  const build = async (del: Delivery, h: Held, channel: Channel, attempts: number): Promise<{ messages: OutboundMessage[]; subscriptionIds: string[]; personId: string } | null> => {
    // Relido a cada entrega: o disparo pode ter sido cancelado enquanto o lote estava travado.
    const [dispatch] = await db.select().from(dispatches).where(eq(dispatches.id, del.dispatchId));
    if (!dispatch || dispatch.status === "cancelado") {
      await skip(h, "disparo cancelado");
      return null;
    }
    const [person] = await db.select().from(companyPeople).where(eq(companyPeople.id, del.personId));
    const [company] = await db.select().from(companies).where(eq(companies.id, del.companyId));
    if (!person || !company || company.status === "descadastrado") {
      await skip(h, "empresa descadastrada");
      return null;
    }
    if (!(await currentConsent(db, del.personId, channel))) {
      await skip(h, "consentimento revogado");
      return null;
    }

    const click = `${appUrl}/m/c/${del.token}`;
    const unsubscribe = `${appUrl}/m/sair/${del.token}`;
    const ctx: RenderContext = { ...(await contextFor(dispatch)), empresa: company.tradeName || company.legalName, pessoa: person.name };
    const filled = { ...ctx, link: click };

    if (channel === "email") {
      if (!person.email || person.invalidEmail) {
        await skip(h, "e-mail inválido");
        return null;
      }
      const mail = renderEmail(dispatch.subject ?? "", dispatch.body, ctx, { click, unsubscribe });
      return {
        personId: person.id,
        subscriptionIds: [],
        messages: [
          {
            channel,
            to: person.email,
            subject: mail.subject,
            text: mail.text,
            html: mail.html,
            headers: { "List-Unsubscribe": `<${unsubscribe}/um-clique>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
          },
        ],
      };
    }
    if (channel === "whatsapp") {
      if (!person.phone || person.invalidPhone) {
        await skip(h, "telefone inválido");
        return null;
      }
      const t = await templateFor(dispatch.templateId);
      if (!waApproved(t)) {
        await fail(h, attempts, "modelo do WhatsApp não aprovado");
        return null;
      }
      return {
        personId: person.id,
        subscriptionIds: [],
        messages: [
          {
            channel,
            to: person.phone,
            text: renderText(dispatch.body, filled),
            // A Meta recusa parâmetro vazio: campo sem dado sai como travessão (a validação já barra o caso comum).
            waTemplate: { name: t.waName, language: t.waLanguage, params: (t.waParams ?? []).map((f) => filled[f as keyof RenderContext]?.trim() || "—") },
          },
        ],
      };
    }
    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.companyId, del.companyId), eq(pushSubscriptions.active, true)))
      // No máximo as 10 mais recentes: cada uma é um envio de até 20 s dentro da mesma entrega.
      .orderBy(desc(pushSubscriptions.createdAt), desc(pushSubscriptions.id))
      .limit(MAX_PUSH_SUBSCRIPTIONS);
    if (!subs.length) {
      await skip(h, "nenhuma inscrição de notificação ativa");
      return null;
    }
    const title = renderText(dispatch.subject || "Fecomércio-RS", filled).replace(/\s+/g, " ").trim();
    const text = renderText(dispatch.body, filled).trim();
    return {
      personId: person.id,
      subscriptionIds: subs.map((s) => s.id),
      messages: subs.map((s) => ({
        channel,
        to: JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }),
        subject: title,
        text,
        url: click,
      })),
    };
  };

  const processOne = async (c: Claimed, channel: Channel, sender: ChannelSender) => {
    const del = c.row;
    const h: Held = { id: del.id, lock: c.lock };
    const attempts = del.attempts + 1;
    let sent = false;
    try {
      const built = await build(del, h, channel, attempts);
      if (!built) return;
      // Renova a trava antes de CADA mensagem (o push manda uma por inscrição). Se outra execução
      // assumiu a entrega ou ela saiu da fila, para aqui: o que já saiu é registrado, o resto não sai.
      const results: SendResult[] = [];
      let lost = false;
      for (const m of built.messages) {
        const renewed = await renew(db, h).catch(() => null);
        if (!renewed) {
          lost = true;
          break;
        }
        h.lock = renewed;
        try {
          results.push(await sender.send(m));
        } catch (err) {
          results.push({ ok: false, permanent: false, error: message(err) });
        }
        if (results.at(-1)!.ok) sent = true;
      }

      const ok = results.find((r) => r.ok);
      if (ok) await recordSent(del.id, attempts, ok.providerId ?? null);

      // Push: a inscrição que sumiu é desativada, qualquer que seja o resultado das outras.
      if (channel === "push") {
        const gone = built.subscriptionIds.filter((_, i) => {
          const r = results[i];
          return !!r && !r.ok && r.permanent && r.invalidRecipient;
        });
        if (gone.length) await db.update(pushSubscriptions).set({ active: false }).where(inArray(pushSubscriptions.id, gone));
      }
      if (ok || lost) return; // sem a trava, quem a tem decide o destino da entrega

      const failures = results.filter((r): r is Extract<SendResult, { ok: false }> => !r.ok);
      const temporary = failures.find((r) => !r.permanent);
      if (temporary) return await retryOrFail(h, attempts, temporary.error);
      const first = failures[0];
      await fail(h, attempts, first.error);
      // Só a falha que é do endereço o invalida; um erro de conteúdo ou de conta não.
      if (first.invalidRecipient && channel === "email") await db.update(companyPeople).set({ invalidEmail: true }).where(eq(companyPeople.id, built.personId));
      if (first.invalidRecipient && channel === "whatsapp") await db.update(companyPeople).set({ invalidPhone: true }).where(eq(companyPeople.id, built.personId));
    } catch (err) {
      // Erro inesperado nesta entrega (montagem, banco...): falha temporária, e as outras seguem.
      // Depois de um envio feito, nunca volta à fila por aqui (recordSent já tratou o registro).
      if (sent) return console.error(`Mobilização: erro depois do envio da entrega ${del.id}:`, err);
      try {
        await retryOrFail(h, attempts, `erro interno: ${message(err)}`);
      } catch (inner) {
        console.error(`Mobilização: não foi possível registrar a falha da entrega ${del.id}:`, inner);
      }
    }
  };

  for (const channel of CHANNELS) {
    const sender = deps.channels[channel];
    if (!sender || clock() >= deadline) continue;
    const batch = await claim(db, channel, limits[channel], now);
    for (let i = 0; i < batch.length; i++) {
      if (clock() >= deadline) {
        // Fim do orçamento: o resto do lote volta para a fila na hora, para a próxima execução.
        for (const rest of batch.slice(i)) await release(db, rest);
        break;
      }
      await processOne(batch[i], channel, sender);
    }
  }

  await updateDispatches(db);
  return report;
}

/** na_fila com alguma entrega já processada -> enviando; sem nada na fila -> concluido. */
async function updateDispatches(db: Db): Promise<void> {
  await db.execute(sql`
    update dispatches d set status = 'enviando'
    where d.status = 'na_fila'
      and exists (select 1 from deliveries e where e.dispatch_id = d.id and e.status <> 'na_fila')`);
  await db.execute(sql`
    update dispatches d set status = 'concluido'
    where d.status in ('na_fila', 'enviando')
      and not exists (select 1 from deliveries e where e.dispatch_id = d.id and e.status = 'na_fila')`);
}
