import { expect, test } from "vitest";
import { lastMonths } from "@/lib/mobilization/months";

test("lastMonths: 12 meses até o atual, com zero onde não houve confirmação, virando o ano", () => {
  const r = lastMonths([{ month: "2026-02", n: 3 }, { month: "2026-12", n: 5 }, { month: "2024-01", n: 9 }], new Date("2026-12-09T12:00:00Z"));
  expect(r).toHaveLength(12);
  expect(r[0]).toEqual({ month: "2026-01", label: "jan/26", n: 0 });
  expect(r[1]).toEqual({ month: "2026-02", label: "fev/26", n: 3 });
  expect(r[11]).toEqual({ month: "2026-12", label: "dez/26", n: 5 });
  const jan = lastMonths([], new Date("2027-01-15T00:00:00Z"), 3);
  expect(jan.map((m) => m.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
});
