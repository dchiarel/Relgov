import { billLabel, formatDateTime } from "@/lib/labels";
import type { Channel } from "@/lib/data/mobilization/audience";
import { StatusText, type Tone } from "../status";
import { CHANNELS, CHANNEL_LABEL } from "./audience-input";

const DISPATCH: Record<string, { label: string; tone: Tone }> = {
  rascunho: { label: "Rascunho", tone: "neutral" },
  na_fila: { label: "Na fila", tone: "warn" },
  enviando: { label: "Enviando", tone: "warn" },
  concluido: { label: "Concluído", tone: "ok" },
  cancelado: { label: "Cancelado", tone: "danger" },
};

export function DispatchStatus({ status }: { status: string }) {
  const s = DISPATCH[status] ?? { label: status, tone: "neutral" as Tone };
  return <StatusText tone={s.tone}>{s.label}</StatusText>;
}

export const channelList = (channels: string[]) =>
  CHANNELS.filter((c) => channels.includes(c))
    .map((c: Channel) => CHANNEL_LABEL[c])
    .join(", ") || "Nenhum canal";

export type Counts = { companies?: number; total?: number; byChannel?: Partial<Record<Channel, number>> };

/** "12 empresas · 30 envios", a partir dos números gravados na confirmação. */
export function countsText(counts: unknown): string | null {
  const c = (counts ?? {}) as Counts;
  if (typeof c.companies !== "number") return null;
  const e = `${c.companies.toLocaleString("pt-BR")} ${c.companies === 1 ? "empresa" : "empresas"}`;
  const t = typeof c.total === "number" ? ` · ${c.total.toLocaleString("pt-BR")} ${c.total === 1 ? "envio" : "envios"}` : "";
  return e + t;
}

export function projectName(r: { billType: string | null; billNumber: number | null; billYear: number | null; billNickname: string | null }): string | null {
  if (!r.billType || r.billNumber === null || r.billYear === null) return null;
  return r.billNickname || billLabel({ type: r.billType, number: r.billNumber, year: r.billYear });
}

export const when = (d: Date) => formatDateTime(d);
