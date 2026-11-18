import type { BillRefParts } from "@/lib/billref";

export type House = "alrs" | "camara" | "senado";
export const HOUSES: House[] = ["alrs", "camara", "senado"];
export const HOUSE_LABEL: Record<House, string> = { alrs: "ALRS", camara: "Câmara", senado: "Senado" };

export type BillRef = BillRefParts & { house: House };
export type SourceResult<T> = { ok: true; data: T } | { ok: false; error: string };
export type SourceBill = BillRef & { officialId: string; summary: string; author: string };
export type SourceLegislator = { house: House; officialId: string; name: string; party: string; state: string; photoUrl?: string; email?: string };
export type Committee = { acronym: string; name: string; role: string };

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
  /** Comissões atuais do parlamentar. Ausente onde a Casa não publica (ALRS). */
  fetchCommittees?(officialId: string): Promise<SourceResult<Committee[]>>;
}

/** Fotos e páginas antigas das Casas ainda vêm com http; o mesmo endereço responde em https. */
export const https = (url: string | undefined) => (url ? url.trim().replace(/^http:\/\//i, "https://") : undefined);

export const NOT_FOUND = "Projeto não encontrado na fonte oficial.";

/** A busca das fontes pode devolver projetos parecidos: só vale o que tem o mesmo tipo, número e ano. */
export function sameRef(ref: BillRefParts, type: unknown, number: unknown, year: unknown): boolean {
  return String(type ?? "").trim().toUpperCase() === ref.type.toUpperCase() && Number(number) === ref.number && Number(year) === ref.year;
}
export const UNEXPECTED = "Resposta inesperada da fonte oficial.";
