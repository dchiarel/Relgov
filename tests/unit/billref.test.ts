import { expect, test } from "vitest";
import { formatBillRef, parseBillRef } from "@/lib/billref";

test.each([
  ["PL 418/2026", { type: "PL", number: 418, year: 2026 }],
  ["pl 418-2026", { type: "PL", number: 418, year: 2026 }],
  ["PLP 12/26", { type: "PLP", number: 12, year: 2026 }],
  ["PEC nº 8 de 2025", { type: "PEC", number: 8, year: 2025 }],
  ["  mpv 1357 / 2026 ", { type: "MPV", number: 1357, year: 2026 }],
  ["PL n.º 1.838/2026", { type: "PL", number: 1838, year: 2026 }],
  ["PLP 00299/2026", { type: "PLP", number: 299, year: 2026 }],
  ["PL 44 2024", { type: "PL", number: 44, year: 2024 }],
  ["PL 150/99", { type: "PL", number: 150, year: 1999 }],
])("reconhece %s", (text, expected) => {
  expect(parseBillRef(text)).toEqual(expected);
});

test.each(["418", "PL 418", "PL abc/2026", "", "PL 0/2026", "PL 418/20267", "REQ 42/2026 - CMCVM extra 9"])(
  "recusa %s",
  (text) => {
    expect(parseBillRef(text)).toBeNull();
  },
);

test("tolera sufixo de colegiado depois do ano", () => {
  expect(parseBillRef("REQ 42/2026 - CMCVM")).toEqual({ type: "REQ", number: 42, year: 2026 });
});

test("formata", () => {
  expect(formatBillRef({ type: "PL", number: 418, year: 2026 })).toBe("PL 418/2026");
});
