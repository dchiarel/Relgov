import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import type { ChannelSender, OutboundMessage, SendResult } from "@/lib/mobilization/channels";

type Transport = { sendMail(opts: Record<string, unknown>): Promise<{ messageId?: string }> };

/** Códigos SMTP de destinatário inexistente ou recusado: o endereço não serve mais. */
const BAD_ADDRESS = new Set([550, 551, 553]);

export function classifySmtpError(err: unknown): SendResult & { ok: false } {
  const e = err as { responseCode?: number; message?: string; response?: string };
  const code = typeof e?.responseCode === "number" ? e.responseCode : undefined;
  const error = (e?.response || e?.message || String(err)).slice(0, 500);
  if (code && code >= 500) return { ok: false, permanent: true, error, ...(BAD_ADDRESS.has(code) && { invalidRecipient: true }) };
  // 4xx, conexão recusada, tempo esgotado: tenta de novo mais tarde.
  return { ok: false, permanent: false, error };
}

export function emailSender(from: string | undefined, transport: Transport): ChannelSender {
  return {
    async send(msg: OutboundMessage): Promise<SendResult> {
      try {
        const info = await transport.sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html, headers: msg.headers });
        return { ok: true, providerId: info.messageId };
      } catch (err) {
        return classifySmtpError(err);
      }
    },
  };
}

/** Só escreve no console (desenvolvimento sem MOB_SMTP_HOST). */
export const consoleEmailSender: ChannelSender = {
  async send(msg) {
    console.log(`\n--- E-MAIL DA MOBILIZAÇÃO (não enviado: MOB_SMTP_HOST ausente) ---\nPara: ${msg.to}\nAssunto: ${msg.subject ?? ""}\n\n${msg.text}\n---\n`);
    return { ok: true, providerId: `console-${randomUUID()}` };
  },
};

/** SMTP próprio da mobilização (MOB_SMTP_*), separado do SMTP dos avisos internos. */
export function emailSenderFromEnv(env: NodeJS.ProcessEnv): ChannelSender | null {
  const host = env.MOB_SMTP_HOST;
  const production = env.NODE_ENV === "production";
  if (!host) return production ? null : consoleEmailSender;
  // Em produção, sem remetente ou sem endereço público em https, os links de clique e de descadastro não servem.
  if (production && (!env.MOB_MAIL_FROM?.trim() || !env.APP_URL?.startsWith("https://"))) return null;
  const port = Number(env.MOB_SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    // Prazos bem abaixo da trava da fila (5 min): um servidor travado vira falha temporária.
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 30_000,
    auth: env.MOB_SMTP_USER ? { user: env.MOB_SMTP_USER, pass: env.MOB_SMTP_PASS } : undefined,
  });
  return emailSender(env.MOB_MAIL_FROM, transport as unknown as Transport);
}
