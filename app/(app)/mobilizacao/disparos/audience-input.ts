import { isUuid } from "@/lib/ids";
import type { AudienceFilter, Channel } from "@/lib/data/mobilization/audience";

/** O público como a tela o manda (valores de formulário, ainda não conferidos). */
export type AudienceInput = {
  billId: string;
  following: boolean;
  stance: string;
  minRelevance: string;
  topicIds: string[];
  city: string;
  onlyConfirmed: boolean;
};

export const CHANNELS: Channel[] = ["email", "whatsapp", "push"];
export const CHANNEL_LABEL: Record<Channel, string> = { email: "E-mail", whatsapp: "WhatsApp", push: "Notificação" };
const STANCES = ["apoia", "nao_apoia"] as const;
const MAX_TOPICS = 50;
const MAX_CITY = 100;

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Só os canais conhecidos, sem repetição, na ordem da tela. */
export function parseChannels(raw: unknown): Channel[] {
  const list = Array.isArray(raw) ? raw.map(str) : [];
  return CHANNELS.filter((c) => list.includes(c));
}

/**
 * Confere o público vindo do navegador: enums de lista fixa, ids no formato uuid,
 * relevância de 1 a 5 e limites de tamanho. Os filtros de interesse só valem com projeto.
 */
export function parseAudience(raw: unknown): { ok: true; filter: AudienceFilter } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Público inválido." };
  const r = raw as Record<string, unknown>;
  const billId = str(r.billId);
  if (billId && !isUuid(billId)) return { ok: false, error: "Projeto inválido." };

  const stance = str(r.stance);
  if (stance && !(STANCES as readonly string[]).includes(stance)) return { ok: false, error: "Posição inválida." };

  const rel = str(r.minRelevance);
  let minRelevance: number | undefined;
  if (rel) {
    if (!/^[1-5]$/.test(rel)) return { ok: false, error: "A relevância mínima vai de 1 a 5." };
    minRelevance = Number(rel);
  }

  const rawTopics = Array.isArray(r.topicIds) ? r.topicIds.map(str) : [];
  if (rawTopics.length > MAX_TOPICS) return { ok: false, error: "Temas demais." };
  if (rawTopics.some((t) => !isUuid(t))) return { ok: false, error: "Tema inválido." };
  const topicIds = [...new Set(rawTopics)];

  const city = str(r.city).trim();
  if (city.length > MAX_CITY) return { ok: false, error: "Município inválido." };

  const filter: AudienceFilter = { onlyConfirmed: r.onlyConfirmed !== false };
  if (billId) {
    filter.billId = billId;
    if (r.following === true) filter.following = true;
    if (stance) filter.stance = stance as AudienceFilter["stance"];
    if (minRelevance !== undefined) filter.minRelevance = minRelevance;
  }
  if (topicIds.length) filter.topicIds = topicIds;
  if (city) filter.cities = [city];
  return { ok: true, filter };
}

/** O público gravado no disparo, de volta à forma da tela. */
export function audienceToInput(f: Partial<AudienceFilter> | null | undefined): AudienceInput {
  return {
    billId: f?.billId ?? "",
    following: f?.following === true,
    stance: f?.stance ?? "",
    minRelevance: f?.minRelevance ? String(f.minRelevance) : "",
    topicIds: f?.topicIds ?? [],
    city: f?.cities?.[0] ?? "",
    onlyConfirmed: f?.onlyConfirmed !== false,
  };
}

/** O filtro em linguagem comum, para a confirmação e o relatório. */
export function describeAudience(f: Partial<AudienceFilter>, names: { bill?: string | null; topics: Map<string, string> }): string[] {
  const parts: string[] = [f.onlyConfirmed === false ? "Empresas confirmadas e ainda não confirmadas (exceto em conferência e descadastradas)" : "Só empresas com cadastro confirmado"];
  if (f.billId) {
    const bill = names.bill ?? "o projeto";
    if (f.following) parts.push(`Que acompanham ${bill}`);
    else parts.push(`Que indicaram interesse em ${bill}`);
    if (f.stance === "apoia") parts.push("Que apoiam o projeto");
    if (f.stance === "nao_apoia") parts.push("Que não apoiam o projeto");
    if (f.minRelevance) parts.push(`Relevância ${f.minRelevance} ou mais (de 5)`);
  }
  if (f.topicIds?.length) {
    const t = f.topicIds.map((id) => names.topics.get(id) ?? "tema removido");
    parts.push(`${t.length > 1 ? "Temas" : "Tema"}: ${t.join(", ")}`);
  }
  if (f.cities?.length) parts.push(`Município: ${f.cities.join(", ")}`);
  return parts;
}
