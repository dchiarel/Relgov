import type { ChannelSender, OutboundMessage, SendResult } from "@/lib/mobilization/channels";

const GRAPH = "https://graph.facebook.com/v21.0";
/** Prazo de cada chamada à Meta, bem abaixo da trava da fila (5 min). Esgotado = falha temporária. */
export const WA_TIMEOUT_MS = 20_000;
/** Erros da Meta que não se resolvem tentando de novo. */
const PERMANENT = new Set([131026, 131047, 100, 131030, 131021]);
/** Desses, os que dizem respeito ao número (não é WhatsApp, inválido ou não permitido). */
const BAD_NUMBER = new Set([131026, 131030, 131021]);

type Fetch = typeof fetch;

type Config = { phoneNumberId: string; token: string };

/** Uma chamada ao /messages da Meta, com prazo, classificação do erro e o token nunca na mensagem. */
async function postMessage(cfg: Config, body: object, fetchFn: Fetch): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetchFn(`${GRAPH}/${cfg.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WA_TIMEOUT_MS),
    });
  } catch (err) {
    // Sem a resposta da Meta: rede ou prazo esgotado. O token nunca entra na mensagem de erro.
    const name = err instanceof Error ? err.name : "erro";
    return { ok: false, permanent: false, error: name === "TimeoutError" || name === "AbortError" ? "tempo esgotado" : `falha de rede: ${name}` };
  }
  const json = (await res.json().catch(() => null)) as {
    messages?: { id: string }[];
    error?: { code?: number; message?: string };
  } | null;
  if (res.ok) {
    if (json?.messages?.[0]?.id) return { ok: true, providerId: json.messages[0].id };
    // 200 sem id: a Meta pode ter aceitado; tentar de novo arriscaria mensagem duplicada.
    return { ok: false, permanent: true, error: "resposta inesperada da Meta" };
  }
  const code = json?.error?.code;
  const error = `WhatsApp ${res.status}${code ? ` (${code})` : ""}: ${(json?.error?.message ?? "sem detalhes").slice(0, 300)}`.replaceAll(cfg.token, "***");
  if (code && PERMANENT.has(code)) return { ok: false, permanent: true, error, ...(BAD_NUMBER.has(code) && { invalidRecipient: true }) };
  if (res.status === 429 || res.status >= 500) return { ok: false, permanent: false, error };
  return { ok: false, permanent: true, error };
}

export function whatsappSender(cfg: Config, fetchFn: Fetch = fetch): ChannelSender {
  return {
    async send(msg: OutboundMessage): Promise<SendResult> {
      if (!msg.waTemplate) return { ok: false, permanent: true, error: "mensagem de WhatsApp sem modelo" };
      const t = msg.waTemplate;
      const body = {
        messaging_product: "whatsapp",
        to: msg.to,
        type: "template",
        template: {
          name: t.name,
          language: { code: t.language },
          components: t.params.length ? [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }] : [],
        },
      };
      return postMessage(cfg, body, fetchFn);
    },
  };
}

export function whatsappSenderFromEnv(env: NodeJS.ProcessEnv): ChannelSender | null {
  if (!env.WA_PHONE_NUMBER_ID || !env.WA_TOKEN) return null;
  return whatsappSender({ phoneNumberId: env.WA_PHONE_NUMBER_ID, token: env.WA_TOKEN });
}

/** Texto livre: só vale dentro da janela de 24 h aberta por uma mensagem da pessoa. */
export async function sendWhatsappText(to: string, body: string, fetchFn: Fetch = fetch): Promise<SendResult> {
  const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
  const token = process.env.WA_TOKEN;
  if (!phoneNumberId || !token) return { ok: false, permanent: true, error: "WhatsApp não configurado" };
  return postMessage({ phoneNumberId, token }, { messaging_product: "whatsapp", to, type: "text", text: { body } }, fetchFn);
}
