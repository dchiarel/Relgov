import { expect, test } from "vitest";
import { mentionSpans, mentionedIds, stripMention } from "@/lib/mentions";

const people = [
  { id: "1", name: "Ana Paula Souza" },
  { id: "2", name: "João Silva" },
  { id: "3", name: "Ana" },
];

test("conta quem tem o @Nome no texto, na ordem e sem repetição", () => {
  expect(mentionedIds("@Ana Paula Souza e @João Silva, vejam", people)).toEqual(["1", "2"]);
  expect(mentionedIds("@João Silva vejam", people)).toEqual(["2"]); // nome apagado → fora
  expect(mentionedIds("@João Silva e de novo @João Silva", people)).toEqual(["2"]);
});

test("@Nome digitado à mão, sem escolher na lista, também conta", () => {
  expect(mentionedIds("Pode ver isto, @João Silva?", people)).toEqual(["2"]);
});

test("nome parcial não casa outra pessoa", () => {
  expect(mentionedIds("@Anabela veja", people)).toEqual([]);
  expect(mentionedIds("@Ana, veja", people)).toEqual(["3"]);
});

test("quando um nome começa outro, vale o mais longo", () => {
  const ps = [...people, { id: "4", name: "Ana Paula" }];
  expect(mentionedIds("@Ana Paula Souza veja", ps)).toEqual(["1"]);
  expect(mentionedIds("@Ana Paula veja", ps)).toEqual(["4"]);
  expect(mentionedIds("@Ana Paula e @Ana Paula Souza", ps)).toEqual(["4", "1"]);
});

test("acento e maiúsculas não importam", () => {
  expect(mentionedIds("@joao silva pode ver?", people)).toEqual(["2"]);
});

test("mentionSpans: posições no texto original, a mais longa, sem acento", () => {
  const t = "Oi @joao silva e @Ana Paula Souza";
  expect(mentionSpans(t, ["Ana", "Ana Paula Souza", "João Silva"])).toEqual([
    { start: 3, end: 14, index: 2 },
    { start: 17, end: 33, index: 1 },
  ]);
});

test("stripMention tira a menção e espaços sobrando", () => {
  expect(stripMention("@João Silva  ligar para o relator", "João Silva")).toBe("ligar para o relator");
  expect(stripMention("Ligar, @joao silva, amanhã", "João Silva")).toBe("Ligar, amanhã");
});
