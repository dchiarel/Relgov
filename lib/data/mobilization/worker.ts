import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { companies, companyPeople, deliveries, dispatches, messageTemplates, pushSubscriptions } from "@/db/schema";
import type { Channel } from "@/lib/data/mobilization/audience";
import { currentConsent } from "@/lib/data/mobilization/companies";
import { billContext, renderEmail, renderText, type RenderContext } from "@/lib/mobilization/render";
import type { ChannelSet, OutboundMessage, SendResult } from "@/lib/mobilization/channels";

type Delivery = typeof deliveries.$inferSelect;
type Dispatch = typeof dispatches.$inferSelect;
type Template = typeof messageTemplates.$inferSelect;

export type WorkerDeps = { channels: ChannelSet; now: Date; appUrl: string; limits?: Partial<Record<Channel, number>> };
export type WorkerReport = { sent: number; failed: number; retried: number; skipped: number };

/** Por execução (uma por minuto): o WhatsApp tem limite de vazão da Meta, o e-mail do SMTP. */
const DEFAULT_LIMITS: Record<Channel, number> = { email: 200, whatsapp: 60, push: 300 };
const CHANNELS: Channel[] = ["email", "whatsapp", "push"];
const LOCK_MS = 5 * 60_000;
const MAX_ATTEMPTS = 3;

/** Trava até `limit` entregas do canal; outra execução ao mesmo tempo pula as travadas. */
async function claim(db: Db, channel: Channel, limit: number, now: Date): Promise<Delivery[]> {
  const at = now.toISOString();
  const until = new Date(now.getTime() + LOCK_MS).toISOString();
  const res = (await db.execute(sql`
    update deliveries set locked_until = ${until}::timestamptz
    where id in (
      select id from deliveries
      where status = 'na_fila' and channel = ${channel} and next_attempt_at <= ${at}::timestamptz
        and (locked_until is null or locked_until < ${at}::timestamptz)
      order by next_attempt_at
      limit ${limit}
      for update skip locked
    )
    returning id`)) as unknown as { rows: { id: string }[] };
  const ids = res.rows.map((r) => r.id);
  if (!ids.length) return [];
  return db.select().from(deliveries).where(inArray(deliveries.id, ids)).orderBy(deliveries.nextAttemptAt);
}

/** Atualização final de uma entrega: só vale se ela ainda estiver na fila (um cancelamento vence). */
async function finish(db: Db, id: string, values: Partial<typeof deliveries.$inferInsert>): Promise<boolean> {
  const rows = await db
    .update(deliveries)
    .set({ ...values, lockedUntil: null })
    .where(and(eq(deliveries.id, id), eq(deliveries.status, "na_fila")))
    .returning({ id: deliveries.id });
  return rows.length > 0;
}

function waApproved(t: Template | null): t is Template & { waName: string; waLanguage: string } {
  return !!t && t.kind === "whatsapp" && t.waStatus === "aprovado" && !!t.waName && !!t.waLanguage;
}

/**
 * Esvazia a fila de envio: por canal com remetente configurado, trava um lote, confere de novo
 * consentimento e situação, envia e registra o resultado. Depois atualiza a situação dos disparos.
 */
export async function runDeliveryWorker(db: Db, deps: WorkerDeps): Promise<WorkerReport> {
  const report: WorkerReport = { sent: 0, failed: 0, retried: 0, skipped: 0 };
  const { now, appUrl } = deps;
  const limits = { ...DEFAULT_LIMITS, ...deps.limits };
  const billCtx = new Map<string, RenderContext>();
  const templates = new Map<string, Template | null>();

  const contextFor = async (d: Dispatch): Promise<RenderContext> => {
    if (!d.billId) return {};
    if (!billCtx.has(d.billId)) billCtx.set(d.billId, await billContext(db, d.billId, now));
    return billCtx.get(d.billId)!;
  };
  const templateFor = async (id: string | null): Promise<Template | null> => {
    if (!id) return null;
    if (!templates.has(id)) templates.set(id, (await db.select().from(messageTemplates).where(eq(messageTemplates.id, id)))[0] ?? null);
    return templates.get(id)!;
  };

  const skip = async (id: string, error: string) => {
    if (await finish(db, id, { status: "cancelado", error })) report.skipped++;
  };
  const fail = async (id: string, attempts: number, error: string) => {
    if (await finish(db, id, { status: "falhou", attempts, error })) report.failed++;
  };

  for (const channel of CHANNELS) {
    const sender = deps.channels[channel];
    if (!sender) continue;
    const batch = await claim(db, channel, limits[channel], now);
    for (const del of batch) {
      // Relido a cada entrega: o disparo pode ter sido cancelado enquanto o lote estava travado.
      const [dispatch] = await db.select().from(dispatches).where(eq(dispatches.id, del.dispatchId));
      if (!dispatch || dispatch.status === "cancelado") {
        await skip(del.id, "disparo cancelado");
        continue;
      }
      const [person] = await db.select().from(companyPeople).where(eq(companyPeople.id, del.personId));
      const [company] = await db.select().from(companies).where(eq(companies.id, del.companyId));
      if (!person || !company || company.status === "descadastrado") {
        await skip(del.id, "empresa descadastrada");
        continue;
      }
      if (!(await currentConsent(db, del.personId, channel))) {
        await skip(del.id, "consentimento revogado");
        continue;
      }

      const click = `${appUrl}/m/c/${del.token}`;
      const unsubscribe = `${appUrl}/m/sair/${del.token}`;
      const ctx: RenderContext = { ...(await contextFor(dispatch)), empresa: company.tradeName || company.legalName, pessoa: person.name };
      const attempts = del.attempts + 1;

      let messages: OutboundMessage[];
      let subscriptionIds: string[] = [];
      try {
        if (channel === "email") {
          if (!person.email || person.invalidEmail) {
            await skip(del.id, "e-mail inválido");
            continue;
          }
          const mail = renderEmail(dispatch.subject ?? "", dispatch.body, ctx, { click, unsubscribe });
          messages = [
            {
              channel,
              to: person.email,
              subject: mail.subject,
              text: mail.text,
              html: mail.html,
              headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
            },
          ];
        } else if (channel === "whatsapp") {
          if (!person.phone || person.invalidPhone) {
            await skip(del.id, "telefone inválido");
            continue;
          }
          const t = await templateFor(dispatch.templateId);
          if (!waApproved(t)) {
            await fail(del.id, attempts, "modelo do WhatsApp não aprovado");
            continue;
          }
          const filled = { ...ctx, link: click };
          messages = [
            {
              channel,
              to: person.phone,
              text: renderText(dispatch.body, filled),
              waTemplate: { name: t.waName, language: t.waLanguage, params: (t.waParams ?? []).map((f) => filled[f as keyof RenderContext] ?? "") },
            },
          ];
        } else {
          const subs = await db
            .select()
            .from(pushSubscriptions)
            .where(and(eq(pushSubscriptions.companyId, del.companyId), eq(pushSubscriptions.active, true)));
          if (!subs.length) {
            await skip(del.id, "nenhuma inscrição de notificação ativa");
            continue;
          }
          const filled = { ...ctx, link: click };
          const title = renderText(dispatch.subject || "Fecomércio-RS", filled).replace(/\s+/g, " ").trim();
          const text = renderText(dispatch.body, filled).trim();
          subscriptionIds = subs.map((s) => s.id);
          messages = subs.map((s) => ({
            channel,
            to: JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }),
            subject: title,
            text,
            url: click,
          }));
        }
      } catch (err) {
        // Erro ao montar a mensagem: trata como falha temporária.
        await retryOrFail(del.id, attempts, `erro ao montar a mensagem: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }

      const results: SendResult[] = [];
      for (const m of messages) {
        try {
          results.push(await sender.send(m));
        } catch (err) {
          results.push({ ok: false, permanent: false, error: err instanceof Error ? err.message : String(err) });
        }
      }

      // Push: a inscrição que sumiu é desativada, qualquer que seja o resultado das outras.
      if (channel === "push") {
        const gone = subscriptionIds.filter((_, i) => {
          const r = results[i];
          return !r.ok && r.permanent && r.invalidRecipient;
        });
        if (gone.length) await db.update(pushSubscriptions).set({ active: false }).where(inArray(pushSubscriptions.id, gone));
      }

      const ok = results.find((r) => r.ok);
      if (ok) {
        if (await finish(db, del.id, { status: "enviado", attempts, sentAt: now, providerId: ok.providerId ?? null, error: null })) report.sent++;
        continue;
      }
      const failures = results.filter((r): r is Extract<SendResult, { ok: false }> => !r.ok);
      const temporary = failures.find((r) => !r.permanent);
      if (temporary) {
        await retryOrFail(del.id, attempts, temporary.error);
        continue;
      }
      const first = failures[0];
      await fail(del.id, attempts, first.error);
      // Só a falha que é do endereço o invalida; um erro de conteúdo ou de conta não.
      if (first.invalidRecipient && channel === "email") await db.update(companyPeople).set({ invalidEmail: true }).where(eq(companyPeople.id, person.id));
      if (first.invalidRecipient && channel === "whatsapp") await db.update(companyPeople).set({ invalidPhone: true }).where(eq(companyPeople.id, person.id));
    }
  }

  async function retryOrFail(id: string, attempts: number, error: string) {
    if (attempts >= MAX_ATTEMPTS) return fail(id, attempts, error);
    const nextAttemptAt = new Date(now.getTime() + 2 ** attempts * 60_000);
    if (await finish(db, id, { attempts, nextAttemptAt, error })) report.retried++;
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
