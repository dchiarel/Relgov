import { sendNotification, type PushSubscription, type RequestOptions } from "web-push";
import type { ChannelSender, OutboundMessage, SendResult } from "@/lib/mobilization/channels";

type Vapid = { subject: string; publicKey: string; privateKey: string };
type SendFn = (sub: PushSubscription, payload: string, opts: RequestOptions) => Promise<unknown>;

export function classifyPushError(err: unknown): SendResult & { ok: false } {
  const status = (err as { statusCode?: number })?.statusCode;
  const error = `push ${status ?? "sem resposta"}: ${(err instanceof Error ? err.message : String(err)).slice(0, 300)}`;
  // 404/410: a inscrição não existe mais; a assinatura é desativada.
  if (status === 404 || status === 410) return { ok: false, permanent: true, invalidRecipient: true, error };
  if (status && status >= 400 && status < 500 && status !== 429) return { ok: false, permanent: true, error };
  return { ok: false, permanent: false, error };
}

export function pushSender(vapid: Vapid, sendFn: SendFn = sendNotification): ChannelSender {
  return {
    async send(msg: OutboundMessage): Promise<SendResult> {
      let sub: PushSubscription;
      try {
        sub = JSON.parse(msg.to);
      } catch {
        return { ok: false, permanent: true, invalidRecipient: true, error: "inscrição de push ilegível" };
      }
      // Formato provisório: confirmar com a TI do Representa+ o que o service worker espera.
      const payload = JSON.stringify({ title: msg.subject ?? "Fecomércio-RS", body: msg.text, url: msg.url ?? "" });
      try {
        // timeout: prazo do socket, bem abaixo da trava da fila (5 min).
        await sendFn(sub, payload, { vapidDetails: vapid, TTL: 24 * 60 * 60, timeout: 20_000 });
        return { ok: true };
      } catch (err) {
        return classifyPushError(err);
      }
    },
  };
}

export function pushSenderFromEnv(env: NodeJS.ProcessEnv): ChannelSender | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return null;
  return pushSender({ subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY });
}
