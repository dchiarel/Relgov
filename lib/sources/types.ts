import type { BillRefParts } from "@/lib/billref";

export type House = "alrs" | "camara" | "senado";
export const HOUSES: House[] = ["alrs", "camara", "senado"];
export const HOUSE_LABEL: Record<House, string> = { alrs: "ALRS", camara: "Câmara", senado: "Senado" };

export type BillRef = BillRefParts & { house: House };
export type SourceResult<T> = { ok: true; data: T } | { ok: false; error: string };
export type SourceBill = BillRef & { officialId: string; summary: string; author: string };
export type SourceLegislator = { house: House; officialId: string; name: string; party: string; state: string };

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
}

export const NOT_FOUND = "Projeto não encontrado na fonte oficial.";
export const UNEXPECTED = "Resposta inesperada da fonte oficial.";
