import { expect, test } from "vitest";
import { toCsv } from "@/lib/export/csv";

const cols = [
  { key: "a", header: "coluna a" },
  { key: "b", header: "b" },
];

test("começa com BOM, usa ; e CRLF", () => {
  expect(toCsv([{ a: "x", b: "y" }], cols)).toBe("﻿coluna a;b\r\nx;y\r\n");
});
test("valor com ; aspas ou quebra de linha vai entre aspas, com aspas dobradas", () => {
  const out = toCsv([{ a: 'disse "sim"; depois não', b: "linha 1\nlinha 2" }], cols);
  expect(out).toBe('﻿coluna a;b\r\n"disse ""sim""; depois não";"linha 1\nlinha 2"\r\n');
});
test("null e undefined viram vazio; números e booleanos viram texto", () => {
  expect(toCsv([{ a: null, b: undefined }, { a: 0, b: false }], cols)).toBe("﻿coluna a;b\r\n;\r\n0;false\r\n");
});
test("preserva acentos", () => {
  expect(toCsv([{ a: "Câmara", b: "ação" }], cols)).toContain("Câmara;ação");
});
test("sem linhas, sai só o cabeçalho", () => {
  expect(toCsv([], cols)).toBe("﻿coluna a;b\r\n");
});
test("texto que o Excel leria como fórmula ganha um apóstrofo", () => {
  const out = toCsv([{ a: "=HYPERLINK(\"http://x\")", b: "+55 51 9999" }, { a: "-10", b: "@fulano" }], cols);
  expect(out).toContain("\"'=HYPERLINK(\"\"http://x\"\")\";'+55 51 9999");
  expect(out).toContain("'-10;'@fulano");
});
test("datas saem como vieram", () => {
  expect(toCsv([{ a: "2026-11-17", b: "" }], cols)).toContain("2026-11-17;");
});
