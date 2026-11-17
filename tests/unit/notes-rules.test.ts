import { expect, test } from "vitest";
import * as Tabler from "@tabler/icons-react";
import { NOTE_ICONS, isNoteIcon } from "@/lib/notes/icons";
import { validateArgument, validateForApproval } from "@/lib/notes/validate";

test("todos os ícones da galeria existem na biblioteca, sem repetição", () => {
  expect(NOTE_ICONS.filter((k) => !(k in Tabler))).toEqual([]);
  expect(new Set(NOTE_ICONS).size).toBe(NOTE_ICONS.length);
});

test("ícone fora da galeria", () => {
  expect(isNoteIcon("IconScale")).toBe(true);
  expect(isNoteIcon("IconBrandFacebook")).toBe(false);
  expect(isNoteIcon("")).toBe(false);
});

const arg = { icon: "IconScale", title: "Impacto sobre os preços", body: "O aumento de custos chega aos preços." };

test("argumento válido", () => expect(validateArgument(arg)).toEqual({ ok: true }));
test("argumento sem título", () => expect(validateArgument({ ...arg, title: " " })).toEqual({ ok: false, errors: { title: "Dê um título ao argumento." } }));
test("argumento sem texto", () => expect(validateArgument({ ...arg, body: "" })).toEqual({ ok: false, errors: { body: "Escreva o argumento." } }));
test("argumento com ícone fora da galeria", () => expect(validateArgument({ ...arg, icon: "IconX" })).toEqual({ ok: false, errors: { icon: "Escolha um símbolo da galeria." } }));
test("título longo demais", () => expect(validateArgument({ ...arg, title: "a".repeat(121) })).toEqual({ ok: false, errors: { title: "O título passa de 120 caracteres." } }));
test("texto longo demais", () => expect(validateArgument({ ...arg, body: "a".repeat(4001) })).toEqual({ ok: false, errors: { body: "O texto passa de 4.000 caracteres." } }));

const draft = { shortName: "Escala 6x1", summary: "O projeto reduz a jornada.", position: "contra" as const, argumentCount: 2 };

test("rascunho pronto para aprovar", () => expect(validateForApproval(draft)).toEqual({ ok: true }));
test("aprovar exige nome curto, resumo, posição e ao menos um argumento", () => {
  expect(validateForApproval({ shortName: "", summary: " ", position: "none", argumentCount: 0 })).toEqual({
    ok: false,
    errors: [
      "Dê um nome curto à nota.",
      "Escreva o resumo do projeto.",
      "Defina a posição da Fecomércio na nota.",
      "Inclua ao menos um argumento.",
    ],
  });
});

test("todo símbolo da galeria tem nome em português", async () => {
  const { NOTE_ICONS, NOTE_ICON_LABEL } = await import("@/lib/notes/icons");
  expect(NOTE_ICONS.filter((k) => !NOTE_ICON_LABEL[k])).toEqual([]);
});

test("o limite do texto conta sem os espaços das pontas, como o título", () => {
  const r = validateArgument({ icon: "IconScale", title: "T", body: ` ${"a".repeat(4000)}  ` });
  expect(r.ok).toBe(true);
});
