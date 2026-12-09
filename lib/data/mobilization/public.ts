import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, deliveries, dispatches, waMessages } from "@/db/schema";
import { unsubscribe } from "@/lib/data/mobilization/companies";
import { representaUrl } from "@/lib/mobilization/render";
import type { InboundMessage, StatusUpdate } from "@/lib/mobilization/meta";

export const HOME_URL = "https://representa.fecomercio-rs.org.br";
/** Token dos links do "enviar teste para mim": não pertence a nenhuma entrega. */
export const TEST_TOKEN = "teste";

/** Grava o primeiro clique e devolve para onde redirecionar. Nunca falha por token desconhecido. */
export async function recordClick(db: Db, token: string, now: Date, record = true): Promise<string> {
  if (token === TEST_TOKEN) return HOME_URL;
  const [row] = await db
    .select({ id: deliveries.id, cmsId: bills.cmsId })
    .from(deliveries)
    .innerJoin(dispatches, eq(dispatches.id, deliveries.dispatchId))
    .leftJoin(bills, eq(bills.id, dispatches.billId))
    .where(eq(deliveries.token, token));
  if (!row) return HOME_URL;
  if (record)
    await db
      .update(deliveries)
      .set({ clickedAt: sql`coalesce(${deliveries.clickedAt}, ${now})` })
      .where(eq(deliveries.id, row.id));
  return representaUrl(row.cmsId) ?? HOME_URL;
}

export type UnsubscribeView = { kind: "invalido" } | { kind: "teste" } | { kind: "ok"; channel: string; done: boolean };

/** Só leitura: é o que a página mostra no GET. */
export async function describeUnsubscribe(db: Db, token: string): Promise<UnsubscribeView> {
  if (token === TEST_TOKEN) return { kind: "teste" };
  const [d] = await db.select({ channel: deliveries.channel, at: deliveries.unsubscribedAt }).from(deliveries).where(eq(deliveries.token, token));
  return d ? { kind: "ok", channel: d.channel, done: d.at != null } : { kind: "invalido" };
}

/** Revoga o consentimento do canal da entrega ("canal") ou de todos ("todos"). */
export async function unsubscribeByToken(db: Db, token: string, scope: "canal" | "todos", now: Date): Promise<"ok" | "teste" | "invalido"> {
  if (token === TEST_TOKEN) return "teste";
  const [d] = await db.select({ id: deliveries.id, personId: deliveries.personId, channel: deliveries.channel }).from(deliveries).where(eq(deliveries.token, token));
  if (!d) return "invalido";
  await unsubscribe(db, d.personId, scope === "todos" ? "todos" : (d.channel as "whatsapp" | "email" | "push"), "descadastro");
  await db
    .update(deliveries)
    .set({ unsubscribedAt: sql`coalesce(${deliveries.unsubscribedAt}, ${now})` })
    .where(eq(deliveries.id, d.id));
  return "ok";
}

type DeliveryStatus = "na_fila" | "enviado" | "entregue" | "lido" | "falhou";
const FROM: Record<StatusUpdate["status"], DeliveryStatus[]> = {
  sent: ["na_fila"],
  delivered: ["na_fila", "enviado"],
  read: ["na_fila", "enviado", "entregue"],
  failed: ["na_fila", "enviado"],
};

/** Atualiza as entregas pela id da Meta, sem nunca andar para trás (enviado < entregue < lido). */
export async function applyStatuses(db: Db, statuses: StatusUpdate[], now: Date): Promise<void> {
  for (const s of statuses) {
    const allowed = and(eq(deliveries.providerId, s.id), inArray(deliveries.status, FROM[s.status]));
    if (s.status === "sent") {
      await db.update(deliveries).set({ status: "enviado", sentAt: sql`coalesce(${deliveries.sentAt}, ${now})` }).where(allowed);
    } else if (s.status === "delivered") {
      await db.update(deliveries).set({ status: "entregue", deliveredAt: now }).where(allowed);
    } else if (s.status === "read") {
      await db
        .update(deliveries)
        .set({ status: "lido", readAt: now, deliveredAt: sql`coalesce(${deliveries.deliveredAt}, ${now})` })
        .where(allowed);
    } else {
      await db.update(deliveries).set({ status: "falhou", error: s.error ?? "Falha informada pela Meta." }).where(allowed);
    }
  }
}

/** Grava as mensagens recebidas e devolve só as novas (a Meta repete entregas). */
export async function recordInbound(db: Db, messages: InboundMessage[]): Promise<InboundMessage[]> {
  if (!messages.length) return [];
  const unique = [...new Map(messages.map((m) => [m.id, m])).values()];
  const inserted = await db
    .insert(waMessages)
    .values(unique.map((m) => ({ phone: m.from, direction: "in", waMessageId: m.id, body: m.text, at: m.at })))
    .onConflictDoNothing({ target: waMessages.waMessageId })
    .returning({ id: waMessages.waMessageId });
  const fresh = new Set(inserted.map((r) => r.id));
  return unique.filter((m) => fresh.has(m.id));
}
