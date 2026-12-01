import { expect, test } from "vitest";
import { parseCsv } from "@/lib/import/cms/csv";
import { htmlToText } from "@/lib/import/cms/html";

test("CSV: aspas, aspas dobradas, vírgula e quebra de linha dentro do campo", () => {
  expect(parseCsv('﻿"A","B"\n1,"x, ""y""\nz"\n')).toEqual([{ A: "1", B: 'x, "y"\nz' }]);
});

test("CSV: CRLF, campo vazio e linha final vazia", () => {
  expect(parseCsv('"A","B","C"\r\n1,,3\r\n\r\n')).toEqual([{ A: "1", B: "", C: "3" }]);
});

test("HTML vira texto: parágrafos, quebras, entidades e marcas", () => {
  expect(htmlToText('<p class="q"><span style="c">Um &amp; dois</span></p><p><br></p><p>Três&nbsp;e&#33; &quot;x&quot;</p>')).toBe('Um & dois\n\nTrês e! "x"');
  expect(htmlToText("  texto simples ")).toBe("texto simples");
  expect(htmlToText("<p>a</p><p>b</p>")).toBe("a\nb");
  expect(htmlToText("<p>a\tb</p>")).toBe("a b");
});
