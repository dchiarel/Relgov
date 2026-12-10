import { expect, test } from "vitest";
import { agendaRoutineParts } from "@/lib/agenda/routine";

test("sem parâmetro: rotina completa (pauta, avisos e manutenção)", () => {
  expect(agendaRoutineParts(new URL("http://x/api/cron/agenda"))).toEqual({ upkeep: true });
});

test("?parte=pauta: só a pauta e os avisos", () => {
  expect(agendaRoutineParts(new URL("http://x/api/cron/agenda?parte=pauta"))).toEqual({ upkeep: false });
});

test("valor desconhecido: rotina completa, para não pular a manutenção por engano", () => {
  expect(agendaRoutineParts(new URL("http://x/api/cron/agenda?parte=outra"))).toEqual({ upkeep: true });
});
