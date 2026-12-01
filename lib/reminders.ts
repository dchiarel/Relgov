import { addDays } from "@/lib/dates";

export type Advance = "same_day" | "1d" | "7d";
export const ADVANCES: Advance[] = ["same_day", "1d", "7d"];
export const ADVANCE_LABEL: Record<Advance, string> = { same_day: "No dia", "1d": "1 dia antes", "7d": "7 dias antes" };

const DAYS: Record<Advance, number> = { same_day: 0, "1d": 1, "7d": 7 };

/**
 * Quando avisar: 08:00 de Brasília do dia (evento − antecedência). No mesmo dia, com evento antes das 10:00,
 * avisa 2 horas antes da hora. Se esse momento já passou, avisa agora (`immediate`).
 */
export function notifyAtFor(eventDate: string, eventTime: string | null, advance: Advance, now: Date): { at: Date; immediate: boolean } {
  let at = new Date(`${addDays(eventDate, -DAYS[advance])}T08:00:00-03:00`);
  if (advance === "same_day" && eventTime && eventTime < "10:00") {
    at = new Date(new Date(`${eventDate}T${eventTime}:00-03:00`).getTime() - 2 * 3600 * 1000);
  }
  return at <= now ? { at: now, immediate: true } : { at, immediate: false };
}
