import { expect, test } from "vitest";
import { mentionedIds, stripMention } from "@/lib/mentions";

const people = [
  { id: "1", name: "Ana Paula Souza" },
  { id: "2", name: "João Silva" },
  { id: "3", name: "Ana" },
];

test("só conta quem foi escolhido e continua no texto", () => {
  expect(mentionedIds("@Ana Paula Souza e @João Silva, vejam", people, ["1", "2"])).toEqual(["1", "2"]);
  expect(mentionedIds("@João Silva vejam", people, ["1", "2"])).toEqual(["2"]); // nome apagado → fora
  expect(mentionedIds("@João Silva", people, ["2", "2", "9"])).toEqual(["2"]); // sem repetição, id estranho fora
});

test("nome parcial não casa outra pessoa", () => {
  expect(mentionedIds("@Ana, veja", people, ["1"])).toEqual([]);
  expect(mentionedIds("@Anabela veja", people, ["3"])).toEqual([]);
  expect(mentionedIds("@Ana, veja", people, ["3"])).toEqual(["3"]);
});

test("acento e maiúsculas não importam", () => {
  expect(mentionedIds("@joao silva pode ver?", people, ["2"])).toEqual(["2"]);
});

test("stripMention tira a menção e espaços sobrando", () => {
  expect(stripMention("@João Silva  ligar para o relator", "João Silva")).toBe("ligar para o relator");
  expect(stripMention("Ligar, @joao silva, amanhã", "João Silva")).toBe("Ligar, amanhã");
});
