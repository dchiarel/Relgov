import { describe, expect, test } from "vitest";
import { formatCnpj, normalizeCnpj, normalizePhone } from "@/lib/mobilization/ids";
import { lookupCnpj, lookupCnpjDetailed } from "@/lib/mobilization/receita";
import { fakeFetch } from "../helpers/fake-fetch";

describe("normalizeCnpj", () => {
  test("aceita máscara e devolve só dígitos", () => {
    expect(normalizeCnpj("11.222.333/0001-81")).toBe("11222333000181");
  });
  test("recusa dígito verificador errado", () => {
    expect(normalizeCnpj("11222333000182")).toBeNull();
  });
  test("recusa todos iguais, tamanho errado e lixo", () => {
    expect(normalizeCnpj("00000000000000")).toBeNull();
    expect(normalizeCnpj("111")).toBeNull();
    expect(normalizeCnpj("")).toBeNull();
  });
});

test("formatCnpj aplica a máscara", () => {
  expect(formatCnpj("11222333000181")).toBe("11.222.333/0001-81");
});

describe("normalizePhone", () => {
  test("celular com máscara", () => {
    expect(normalizePhone("(51) 99999-1234")).toBe("5551999991234");
  });
  test("com +55 e espaços", () => {
    expect(normalizePhone("+55 51 99999 1234")).toBe("5551999991234");
  });
  test("sem o 9º dígito acrescenta o 9", () => {
    expect(normalizePhone("(51) 9999-1234")).toBe("5551999991234");
    expect(normalizePhone("555199991234")).toBe("5551999991234");
  });
  test("impossível vira null", () => {
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("(51) 3333-1234")).toBeNull(); // fixo não recebe WhatsApp
    expect(normalizePhone("(05) 99999-1234")).toBeNull(); // DDD inválido
  });
});

describe("lookupCnpj", () => {
  const cnpj = "11222333000181";
  test("200 mapeia os campos da BrasilAPI", async () => {
    const f = fakeFetch([
      {
        match: `/cnpj/v1/${cnpj}`,
        body: JSON.stringify({
          razao_social: "EMPRESA X LTDA",
          nome_fantasia: "Empresa X",
          municipio: "PORTO ALEGRE",
          uf: "RS",
          cnae_fiscal_descricao: "Comércio varejista",
        }),
      },
    ]);
    expect(await lookupCnpj(cnpj, f)).toEqual({
      legalName: "EMPRESA X LTDA",
      tradeName: "Empresa X",
      city: "PORTO ALEGRE",
      uf: "RS",
      cnae: "Comércio varejista",
    });
    expect(f.calls[0].url).toBe(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`);
  });
  test("500 e 404 devolvem null", async () => {
    expect(await lookupCnpj(cnpj, fakeFetch([{ match: "brasilapi", status: 500 }]))).toBeNull();
    expect(await lookupCnpj(cnpj, fakeFetch([{ match: "brasilapi", status: 404 }]))).toBeNull();
  });
  test("erro de rede ou JSON inválido devolve null, sem lançar", async () => {
    expect(await lookupCnpj(cnpj, fakeFetch([]))).toBeNull();
    expect(await lookupCnpj(cnpj, fakeFetch([{ match: "brasilapi", body: "<html>" }]))).toBeNull();
  });
});

describe("lookupCnpjDetailed", () => {
  const cnpj = "11222333000181";
  test("distingue encontrado, não encontrado (404) e indisponível, sem lançar", async () => {
    const ok = await lookupCnpjDetailed(cnpj, fakeFetch([{ match: "brasilapi", body: JSON.stringify({ razao_social: "X LTDA" }) }]));
    expect(ok).toEqual({ kind: "ok", info: { legalName: "X LTDA" } });
    expect(await lookupCnpjDetailed(cnpj, fakeFetch([{ match: "brasilapi", status: 404 }]))).toEqual({ kind: "not_found" });
    expect(await lookupCnpjDetailed(cnpj, fakeFetch([{ match: "brasilapi", status: 500 }]))).toEqual({ kind: "unavailable" });
    expect(await lookupCnpjDetailed(cnpj, fakeFetch([]))).toEqual({ kind: "unavailable" });
    expect(await lookupCnpjDetailed(cnpj, fakeFetch([{ match: "brasilapi", body: "<html>" }]))).toEqual({ kind: "unavailable" });
  });
});
