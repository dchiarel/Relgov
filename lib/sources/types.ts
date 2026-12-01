import type { BillRefParts } from "@/lib/billref";
import { isIsoDate } from "@/lib/dates";

export type House = "alrs" | "camara" | "senado";
export const HOUSES: House[] = ["alrs", "camara", "senado"];
export const HOUSE_LABEL: Record<House, string> = { alrs: "ALRS", camara: "Câmara", senado: "Senado" };

export type BillRef = BillRefParts & { house: House };
export type SourceResult<T> = { ok: true; data: T } | { ok: false; error: string };
export type SourceBill = BillRef & { officialId: string; summary: string; author: string };
export type SourceLegislator = { house: House; officialId: string; name: string; party: string; state: string; photoUrl?: string; email?: string };
export type Committee = { acronym: string; name: string; role: string };
/** Um andamento oficial da tramitação. `at` em ISO com fuso de Brasília. */
export type HistoryEvent = { at: string; body: string; title: string; text: string };
export type BillHistory = { status: string; events: HistoryEvent[] };

/** "INCLUÍDA NA PAUTA" ou "ordem do Dia" → "Incluída na pauta" / "Ordem do dia". */
export function sentenceCase(text: string): string {
  const t = text.trim().toLocaleLowerCase("pt-BR");
  return t ? t[0]!.toLocaleUpperCase("pt-BR") + t.slice(1) : "";
}

/** Andamentos do mais recente para o mais antigo. */
export const newestFirst = (events: HistoryEvent[]) =>
  events.filter((e) => !Number.isNaN(Date.parse(e.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

/** Um projeto numa pauta. `startsAt` é ISO com fuso; `sourceKey` é estável por item. */
export type AgendaEntry = {
  house: House;
  ref: BillRefParts;
  body: string;
  startsAt: string;
  rapporteur?: string;
  sourceKey: string;
};

export interface Source {
  fetchBill(ref: BillRefParts): Promise<SourceResult<SourceBill>>;
  fetchLegislators(): Promise<SourceResult<SourceLegislator[]>>;
  fetchAgenda(fromISO: string, toISO: string): Promise<SourceResult<AgendaEntry[]>>;
  /** Data de nascimento ("AAAA-MM-DD") ou null. Ausente onde a Casa não publica (ALRS). */
  fetchBirthdate?(officialId: string): Promise<SourceResult<string | null>>;
  /** Comissões atuais do parlamentar. Ausente onde a Casa não publica (ALRS). */
  fetchCommittees?(officialId: string): Promise<SourceResult<Committee[]>>;
  /** Tramitação oficial do projeto e situação atual. */
  fetchHistory?(ref: BillRefParts, officialId: string): Promise<SourceResult<BillHistory>>;
}

/** Fotos e páginas antigas das Casas ainda vêm com http; o mesmo endereço responde em https. */
export const https = (url: string | undefined) => (url ? url.trim().replace(/^http:\/\//i, "https://") : undefined);

export const NOT_FOUND = "Projeto não encontrado na fonte oficial.";

/** A busca das fontes pode devolver projetos parecidos: só vale o que tem o mesmo tipo, número e ano. */
export function sameRef(ref: BillRefParts, type: unknown, number: unknown, year: unknown): boolean {
  return String(type ?? "").trim().toUpperCase() === ref.type.toUpperCase() && Number(number) === ref.number && Number(year) === ref.year;
}
export const UNEXPECTED = "Resposta inesperada da fonte oficial.";

/** Só aceita "AAAA-MM-DD" de um dia que existe; qualquer outra coisa vira null. */
export const isoBirth = (v: unknown): string | null => (typeof v === "string" && isIsoDate(v) ? v : null);
