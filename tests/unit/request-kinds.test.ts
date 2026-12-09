import { expect, test } from "vitest";
import { classifyCmsDescription, isRequestKind, isRequestResult, REQUEST_KIND_LABEL, REQUEST_KINDS, successRate } from "@/lib/requests/kinds";

test.each([
  ["Solicitação de voto em comissão", "voto_comissao"],
  ["SOLICITAÇÃO DE VOTO EM PLENÁRIO", "voto_plenario"],
  ["VOTO FAVORAVEL", "outro"],
  ["Solicitação de parecer para o relator em comissão", "parecer"],
  ["Solicitação de parecer para o relator em plenário", "parecer"],
  ["Solicitação de reavaliação de parecer", "parecer"],
  ["Solicitação para pedir vistas ao projeto", "vista"],
  ["Solicitação para assumir a relatoria em uma comissão", "relatoria"],
  ["Solicitação para apresentar emenda", "emenda"],
  ["Solicitação para apresentação de emenda no Plenário", "emenda"],
  ["Solicitação para aprovar emenda", "emenda"],
  ["Solicitação de apoio para tramitação", "tramitacao"],
  ["Solicitação para liderança colocar em pauta", "pauta"],
  ["Solicitação para liderança não colocar em pauta", "pauta"],
  ["Solicitação para retirada de projeto", "pauta"],
  ["Solicitação para comparecer a evento", "evento"],
  ["Solicitação para apresentar projeto", "outro"],
  ["", "outro"],
])("classifica %s", (text, kind) => expect(classifyCmsDescription(text)).toBe(kind));

test("taxa só com 3 ou mais respondidos", () => {
  expect(successRate(2, 0)).toBeNull();
  expect(successRate(2, 1)).toBe(67);
  expect(successRate(0, 3)).toBe(0);
});

test("tipos e resultados conhecidos", () => {
  expect(REQUEST_KINDS[0]).toBe("voto_comissao");
  expect(REQUEST_KIND_LABEL.pauta).toBe("Inclusão ou retirada de pauta");
  expect(isRequestKind("vista")).toBe(true);
  expect(isRequestKind("x")).toBe(false);
  expect(isRequestResult("nao_atendeu")).toBe(true);
  expect(isRequestResult("sim")).toBe(false);
});
