import { expect, test } from "vitest";
import { parseBillsCsv } from "@/lib/import/bills";

test("linha válida vira projeto, com responsável opcional", () => {
  const r = parseBillsCsv("casa;projeto;responsavel\nALRS;PL 418/2026;ana@fecomercio-rs.org.br\nSenado;PLP 12/26;\n");
  expect(r.errors).toEqual([]);
  expect(r.rows).toEqual([
    { house: "alrs", type: "PL", number: 418, year: 2026, ownerEmail: "ana@fecomercio-rs.org.br" },
    { house: "senado", type: "PLP", number: 12, year: 2026 },
  ]);
});

test("casa aceita maiúsculas, minúsculas e acento", () => {
  const r = parseBillsCsv("casa;projeto;responsavel\ncâmara;PEC 8/2025;\nCAMARA;PL 1/2025;\nCâmara dos Deputados;PL 2/2025;\nAssembleia;PL 3/2025;");
  expect(r.errors).toEqual([]);
  expect(r.rows.map((x) => x.house)).toEqual(["camara", "camara", "camara", "alrs"]);
});

test("projeto ilegível vai para os erros com o número da linha", () => {
  const r = parseBillsCsv("casa;projeto;responsavel\nALRS;PL 418/2026;\nALRS;projeto do turismo;\n");
  expect(r.rows).toHaveLength(1);
  expect(r.errors).toEqual([{ line: 3, message: 'Projeto não reconhecido: "projeto do turismo"' }]);
});

test("casa desconhecida vai para os erros", () => {
  const r = parseBillsCsv("casa;projeto;responsavel\nCâmara de Vereadores;PL 1/2026;");
  expect(r.rows).toEqual([]);
  expect(r.errors).toEqual([{ line: 2, message: 'Casa não reconhecida: "Câmara de Vereadores"' }]);
});

test("linhas em branco são ignoradas e não deslocam a numeração", () => {
  const r = parseBillsCsv("casa;projeto;responsavel\n\nALRS;PL 1/2026;\n   \nALRS;xx;\n");
  expect(r.rows).toHaveLength(1);
  expect(r.errors[0].line).toBe(5);
});

test("tolera BOM, CRLF, vírgula como separador e planilha sem cabeçalho", () => {
  const r = parseBillsCsv("﻿casa,projeto,responsavel\r\nALRS,PL 1/2026,\r\n");
  expect(r.rows).toEqual([{ house: "alrs", type: "PL", number: 1, year: 2026 }]);
  const semCabecalho = parseBillsCsv("ALRS;PL 7/2026;");
  expect(semCabecalho.rows).toEqual([{ house: "alrs", type: "PL", number: 7, year: 2026 }]);
});

test("projeto repetido na planilha entra uma vez só", () => {
  const r = parseBillsCsv("ALRS;PL 7/2026;\nalrs;pl 7-2026;");
  expect(r.rows).toHaveLength(1);
  expect(r.errors).toEqual([{ line: 2, message: "Projeto repetido na planilha: PL 7/2026" }]);
});

test("e-mail de responsável malformado vai para os erros", () => {
  const r = parseBillsCsv("ALRS;PL 7/2026;fulano");
  expect(r.rows).toEqual([]);
  expect(r.errors).toEqual([{ line: 1, message: 'E-mail do responsável inválido: "fulano"' }]);
});
