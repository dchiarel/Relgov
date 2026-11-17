import { formatBillRef } from "@/lib/billref";
import { HOUSE_LABEL, type House } from "@/lib/sources/types";

export function billLabel(b: { type: string; number: number; year: number }): string {
  return formatBillRef(b);
}

export function houseLabel(house: string): string {
  return HOUSE_LABEL[house as House] ?? house;
}

/** "2026-11-17" → "17/11/2026" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Instante → "19/11/2026 às 09h00", no horário de Brasília. */
export function formatDateTime(d: Date | string): string {
  const parts = Object.fromEntries(dateTimeFmt.formatToParts(new Date(d)).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year} às ${parts.hour}h${parts.minute}`;
}
