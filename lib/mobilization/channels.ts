import type { Channel } from "@/lib/data/mobilization/audience";
import { emailSenderFromEnv } from "@/lib/mobilization/senders/email";
import { whatsappSenderFromEnv } from "@/lib/mobilization/senders/whatsapp";
import { pushSenderFromEnv } from "@/lib/mobilization/senders/push";

/**
 * Resultado de um envio. `invalidRecipient` só vem em falha permanente causada pelo endereço
 * (e-mail inexistente, número que não é WhatsApp, inscrição de push que sumiu).
 */
export type SendResult =
  | { ok: true; providerId?: string }
  | { ok: false; permanent: boolean; error: string; invalidRecipient?: boolean };

export type OutboundMessage = {
  channel: Channel;
  /** E-mail, telefone E.164 sem "+", ou (push) o JSON da inscrição `{ endpoint, keys: { p256dh, auth } }`. */
  to: string;
  subject?: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  /** Push: endereço aberto ao tocar na notificação. */
  url?: string;
  waTemplate?: { name: string; language: string; params: string[] };
};

export interface ChannelSender {
  send(msg: OutboundMessage): Promise<SendResult>;
}

export type ChannelSet = Partial<Record<Channel, ChannelSender>>;
export type ChannelState = "pronto" | "aguardando configuração";

/** Remetentes configurados pelas variáveis de ambiente. Canal sem configuração fica de fora. */
export function channelsFromEnv(env: NodeJS.ProcessEnv = process.env): ChannelSet {
  const set: ChannelSet = {};
  const email = emailSenderFromEnv(env);
  if (email) set.email = email;
  const whatsapp = whatsappSenderFromEnv(env);
  if (whatsapp) set.whatsapp = whatsapp;
  const push = pushSenderFromEnv(env);
  if (push) set.push = push;
  return set;
}

export function channelStatus(env: NodeJS.ProcessEnv = process.env): Record<Channel, ChannelState> {
  const set = channelsFromEnv(env);
  const state = (c: Channel): ChannelState => (set[c] ? "pronto" : "aguardando configuração");
  return { email: state("email"), whatsapp: state("whatsapp"), push: state("push") };
}
