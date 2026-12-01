import { expect, test } from "vitest";
import { notifyAtFor } from "@/lib/reminders";

const NOW = new Date("2026-12-01T12:00:00Z");

test("avisa às 08:00 de Brasília do dia escolhido", () => {
  expect(notifyAtFor("2026-12-10", null, "1d", NOW)).toEqual({ at: new Date("2026-12-09T11:00:00Z"), immediate: false });
  expect(notifyAtFor("2026-12-10", "15:00", "7d", NOW)).toEqual({ at: new Date("2026-12-03T11:00:00Z"), immediate: false });
  expect(notifyAtFor("2026-12-10", "14:00", "same_day", NOW)).toEqual({ at: new Date("2026-12-10T11:00:00Z"), immediate: false });
  expect(notifyAtFor("2026-12-10", null, "same_day", NOW)).toEqual({ at: new Date("2026-12-10T11:00:00Z"), immediate: false });
});

test("no mesmo dia com evento antes das 10h, avisa 2 horas antes", () => {
  expect(notifyAtFor("2026-12-10", "07:30", "same_day", NOW).at).toEqual(new Date("2026-12-10T08:30:00Z"));
});

test("antecedência que já passou avisa agora", () => {
  expect(notifyAtFor("2026-12-02", null, "1d", NOW)).toEqual({ at: NOW, immediate: true });
  expect(notifyAtFor("2026-12-05", null, "7d", NOW)).toEqual({ at: NOW, immediate: true });
});
