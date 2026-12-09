import type { Channel } from "@/lib/data/mobilization/audience";

export type SendResult = { ok: true; providerId?: string } | { ok: false; permanent: boolean; error: string };

export type OutboundMessage = {
  channel: Channel;
  to: string;
  subject?: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  waTemplate?: { name: string; language: string; params: string[] };
};

export interface ChannelSender {
  send(msg: OutboundMessage): Promise<SendResult>;
}

export type ChannelSet = Partial<Record<Channel, ChannelSender>>;
export type ChannelState = "pronto" | "aguardando configuração";
