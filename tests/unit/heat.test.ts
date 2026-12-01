import { expect, test } from "vitest";
import { BLUE, HEAT, NEUTRAL, RED, daysBetween, heatColor, heatLevel, sinceLabel } from "@/lib/relationship/heat";

test("limites: até 60 em dia, até 150 esfriando, acima frio", () => {
  expect(HEAT).toEqual({ warmDays: 60, coldDays: 150 });
  expect(heatLevel(0)).toBe("quente");
  expect(heatLevel(60)).toBe("quente");
  expect(heatLevel(61)).toBe("esfriando");
  expect(heatLevel(150)).toBe("esfriando");
  expect(heatLevel(151)).toBe("frio");
  expect(heatLevel(null)).toBe("nunca");
});

test("dias entre datas, atravessando mês e ano", () => {
  expect(daysBetween("2026-12-01", "2026-12-01")).toBe(0);
  expect(daysBetween("2026-11-30", "2026-12-01")).toBe(1);
  expect(daysBetween("2025-12-01", "2026-12-01")).toBe(365);
});

test("cor: azul, transição pelo cinza, vermelho", () => {
  expect(heatColor(10)).toBe(BLUE);
  expect(heatColor(60)).toBe(BLUE);
  expect(heatColor(105)).toBe(NEUTRAL);
  expect(heatColor(150)).not.toBe(RED); // vermelho só acima de 150, igual ao "Frio" do resumo
  expect(heatColor(151)).toBe(RED);
  expect(heatColor(400)).toBe(RED);
  expect(heatColor(null)).toBe(NEUTRAL);
  expect(heatColor(80)).toMatch(/^color-mix\(in oklch, .* \d+%, .*\)$/);
  expect(heatColor(80)).toContain(BLUE);
  expect(heatColor(130)).toContain(RED);
});

test("rótulo do tempo", () => {
  expect(sinceLabel(0)).toBe("hoje");
  expect(sinceLabel(1)).toBe("ontem");
  expect(sinceLabel(74)).toBe("há 74 dias");
  expect(sinceLabel(null)).toBe("sem contato");
});
