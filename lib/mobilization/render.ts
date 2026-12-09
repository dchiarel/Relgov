import { and, asc, eq, gte } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { agendaItems, bills, legislators } from "@/db/schema";
import type { Mail } from "@/lib/mail";
import { escapeHtml } from "@/lib/agenda/email";
import { billLabel, formatDateTime } from "@/lib/labels";

export const FIELDS = [
  "empresa",
  "pessoa",
  "projeto",
  "numero",
  "situacao",
  "pauta_data",
  "pauta_comissao",
  "link",
  "parlamentares",
  "link_whatsapp",
] as const;

export type RenderContext = Partial<Record<(typeof FIELDS)[number], string>>;

const FIELD_RX = /\{\{(\w+)\}\}/g;

/** Troca {{campo}} pelo valor. Campo conhecido sem valor vira ""; campo desconhecido fica como está. */
export function renderText(body: string, ctx: RenderContext): string {
  return body.replace(FIELD_RX, (whole, name: string) => {
    if (!(FIELDS as readonly string[]).includes(name)) return whole;
    return ctx[name as (typeof FIELDS)[number]] ?? "";
  });
}

const LINK_MARK = "\u0001LINK\u0001";
const FOOTER = "Você recebe este aviso porque se cadastrou no Representa+. Para não receber mais:";

export function renderEmail(
  subject: string,
  body: string,
  ctx: RenderContext,
  links: { click: string; unsubscribe: string },
): Mail {
  const filled = { ...ctx, link: links.click };
  const text = renderText(body, filled).trim();
  // O endereço de clique vira link no html: entra por uma marca que o escape não toca.
  const click = escapeHtml(links.click);
  const anchor = `<a href="${click}">${click}</a>`;
  const htmlText = renderText(body, { ...ctx, link: LINK_MARK }).trim();
  const paragraphs = htmlText
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replaceAll("\n", "<br>").replaceAll(LINK_MARK, anchor)}</p>`)
    .join("\n");
  const unsub = escapeHtml(links.unsubscribe);
  return {
    subject: renderText(subject, filled).replace(/\s+/g, " ").trim(),
    text: `${text}\n\n--\n${FOOTER} ${links.unsubscribe}`,
    html: `${paragraphs}\n<p style="color:#666;font-size:12px">${escapeHtml(FOOTER)} <a href="${unsub}">${unsub}</a></p>`,
  };
}

const REPRESENTA_BASE = "https://representa.fecomercio-rs.org.br/projects/";

export function representaUrl(cmsId: string | null): string | null {
  return cmsId ? REPRESENTA_BASE + cmsId.toLowerCase() : null;
}

/** Endereço de conversa com o número público do WhatsApp; "" sem WA_PUBLIC_NUMBER. */
export function whatsappLink(): string {
  const n = process.env.WA_PUBLIC_NUMBER;
  return n ? `https://wa.me/${n}?text=Quero%20receber%20os%20alertas` : "";
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/**
 * Campos que dependem do projeto. Próxima pauta = o item mais próximo a partir de `now`.
 * Parlamentares (melhor esforço): o relator da pauta e quem tem a comissão da pauta entre as suas.
 */
export async function billContext(db: Db, billId: string, now: Date = new Date()): Promise<RenderContext> {
  const [bill] = await db.select().from(bills).where(eq(bills.id, billId));
  if (!bill) return {};
  const [next] = await db
    .select()
    .from(agendaItems)
    .where(and(eq(agendaItems.billId, billId), eq(agendaItems.status, "scheduled"), gte(agendaItems.startsAt, now)))
    .orderBy(asc(agendaItems.startsAt))
    .limit(1);

  let parlamentares = "";
  if (next) {
    const all = await db
      .select()
      .from(legislators)
      .where(and(eq(legislators.house, next.house), eq(legislators.active, true)));
    const body = norm(next.body);
    const picked = new Map<string, (typeof all)[number]>();
    if (next.rapporteur) {
      const r = norm(next.rapporteur);
      const hit = all.find((l) => norm(l.name) === r);
      if (hit) picked.set(hit.id, hit);
    }
    for (const l of all) {
      if (l.committees?.some((c) => norm(c.acronym) === body || norm(c.name) === body)) picked.set(l.id, l);
    }
    const lines = [...picked.values()].map((l) => (l.email ? `${l.name} — ${l.email}` : l.name));
    // Quem o relator não achou no cadastro entra só pelo nome.
    if (next.rapporteur && ![...picked.values()].some((l) => norm(l.name) === norm(next.rapporteur!))) lines.unshift(next.rapporteur);
    parlamentares = lines.join("\n");
  }

  return {
    projeto: bill.nickname || billLabel(bill),
    numero: billLabel(bill),
    situacao: bill.statusText,
    pauta_data: next ? formatDateTime(next.startsAt) : "",
    pauta_comissao: next?.body ?? "",
    link: representaUrl(bill.cmsId) ?? "",
    parlamentares,
    link_whatsapp: whatsappLink(),
  };
}
