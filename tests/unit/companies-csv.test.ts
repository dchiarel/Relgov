import { expect, test } from "vitest";
import { parseCompaniesCsv } from "@/lib/import/companies-csv";

test("lê `;` com cabeçalho em outra ordem, CNPJ com pontuação e projetos separados por |", () => {
  const csv = [
    "UF;Aceite;Razão social;CNPJ;Telefone;E-mail;Município;Projetos acompanhados",
    "rs;15/03/2025;Loja Exemplo Ltda;11.222.333/0001-81;(51) 99999-0001;Contato@Loja.com.br;Porto Alegre;PL00012025 | pec00082025",
  ].join("\r\n");
  const { rows, errors } = parseCompaniesCsv(csv);
  expect(errors).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    line: 2,
    cnpj: "11222333000181",
    legalName: "Loja Exemplo Ltda",
    email: "contato@loja.com.br",
    phone: "(51) 99999-0001",
    city: "Porto Alegre",
    uf: "RS",
    projects: ["PL00012025", "pec00082025"],
  });
  expect(rows[0].acceptedAt?.toISOString()).toBe("2025-03-15T15:00:00.000Z");
});

test("lê `,` com BOM, aspas e cabeçalho sem acento; aceite em AAAA-MM-DD", () => {
  const csv = '﻿CNPJ,Razao Social,Email,Aceite,Nome\n11444777000161,"Comércio, Serviços e Cia","",2026-01-02,"Ana ""Exemplo"""\n';
  const { rows, errors } = parseCompaniesCsv(csv);
  expect(errors).toEqual([]);
  expect(rows[0]).toMatchObject({ cnpj: "11444777000161", legalName: "Comércio, Serviços e Cia", name: 'Ana "Exemplo"', email: undefined, projects: [] });
  expect(rows[0].acceptedAt?.toISOString()).toBe("2026-01-02T15:00:00.000Z");
});

test("linha inválida é reportada com o número da linha, sem derrubar as outras", () => {
  const csv = [
    "CNPJ;Razão social;Aceite",
    "11222333000182;CNPJ com dígito errado;",
    "11444777000161;Boa Ltda;",
    ";Sem CNPJ;",
    "45997418000153;;",
    "33000167000101;Data ruim;31/02/2025",
    "",
    "60701190000104;Outra Boa S.A.;01/12/2024",
  ].join("\n");
  const { rows, errors } = parseCompaniesCsv(csv);
  expect(rows.map((r) => r.cnpj)).toEqual(["11444777000161", "60701190000104"]);
  expect(rows.map((r) => r.line)).toEqual([3, 8]);
  expect(errors.map((e) => e.line)).toEqual([2, 4, 5, 6]);
  expect(errors[0].message).toMatch(/CNPJ/);
  expect(errors[2].message).toMatch(/Razão social/);
  expect(errors[3].message).toMatch(/Aceite/);
});

test("sem as colunas obrigatórias: erro na linha 1 e nenhuma linha", () => {
  const { rows, errors } = parseCompaniesCsv("Nome;E-mail\nAna;ana@x.org\n");
  expect(rows).toEqual([]);
  expect(errors).toEqual([{ line: 1, message: expect.stringMatching(/CNPJ.*Razão social/) }]);
});

test("e-mail malformado vira aviso e a linha entra sem e-mail", () => {
  const { rows, errors, warnings } = parseCompaniesCsv("CNPJ;Razão social;E-mail\n11222333000181;Loja;nao-e-email\n");
  expect(errors).toEqual([]);
  expect(rows[0].email).toBeUndefined();
  expect(warnings).toEqual([{ line: 2, message: expect.stringMatching(/E-mail/) }]);
});

test("campo entre aspas com quebra de linha não confunde o número das linhas seguintes", () => {
  const csv = 'CNPJ;Razão social\n11222333000181;"Loja\nde duas linhas"\n123;Ruim\n';
  const { rows, errors } = parseCompaniesCsv(csv);
  expect(rows[0].legalName).toBe("Loja de duas linhas");
  expect(errors).toEqual([{ line: 4, message: expect.any(String) }]);
});

test("CNPJ que o Excel encurtou para 13 dígitos ganha o zero à esquerda; DV errado continua recusado", () => {
  const csv = ["CNPJ;Razão social", "1234567000195;Zero à esquerda", "1.234.567/0001-95;Com pontuação", "1234567000196;DV errado"].join("\n");
  const { rows, errors } = parseCompaniesCsv(csv);
  expect(rows.map((r) => r.cnpj)).toEqual(["01234567000195", "01234567000195"]);
  expect(errors).toEqual([{ line: 4, message: expect.stringMatching(/CNPJ inválido/) }]);
});

test("CNPJ em notação científica vira erro explicando como corrigir no Excel", () => {
  const { rows, errors } = parseCompaniesCsv("CNPJ;Razão social\n1,12223E+13;Loja\n11222333000181;Outra\n");
  expect(rows).toHaveLength(1);
  expect(errors).toEqual([{ line: 2, message: expect.stringMatching(/notação científica.*formate a coluna como texto/) }]);
});

test("linha só com separadores é ignorada, sem erro", () => {
  const { rows, errors } = parseCompaniesCsv("CNPJ;Razão social;E-mail\n;;\n11222333000181;Loja;\n ; ; \n");
  expect(errors).toEqual([]);
  expect(rows.map((r) => r.line)).toEqual([3]);
});

test("aspas nunca fechadas: erro na linha onde o registro começa; o que veio antes entra", () => {
  const { rows, errors } = parseCompaniesCsv('CNPJ;Razão social\n11222333000181;Loja\n11444777000161;"Sem fim\n45997418000153;Outra\n');
  expect(rows.map((r) => r.cnpj)).toEqual(["11222333000181"]);
  expect(errors).toEqual([{ line: 3, message: expect.stringMatching(/Aspas/) }]);
});
