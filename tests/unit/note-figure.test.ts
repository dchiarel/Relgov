import { expect, test } from "vitest";
import { figureNumbers, sniffImageType } from "@/lib/notes/figure";
import { validateArgument } from "@/lib/notes/validate";

const bytes = (...xs: number[]) => new Uint8Array(xs);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
const ascii = (s: string) => new TextEncoder().encode(s);

test.each([
  ["png", PNG, "image/png"],
  ["jpeg", bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0), "image/jpeg"],
  ["webp", ascii("RIFF\0\0\0\0WEBPVP8 "), "image/webp"],
  ["svg", ascii("<svg xmlns='http://www.w3.org/2000/svg'/>"), null],
  ["pdf", ascii("%PDF-1.4"), null],
  ["gif", ascii("GIF89a"), null],
  ["vazio", bytes(), null],
])("tipo pelo conteúdo: %s", (_n, b, t) => expect(sniffImageType(b)).toBe(t));

test("numera só os argumentos com figura, na ordem", () => {
  const n = figureNumbers([
    { id: "a", figure: {} },
    { id: "b", figure: null },
    { id: "c", figure: {} },
  ]);
  expect([...n]).toEqual([
    ["a", 1],
    ["c", 2],
  ]);
});

const base = { icon: "IconScale", title: "T", body: "Texto." };

test("figura: tipo, tamanho e legenda", () => {
  expect(validateArgument({ ...base, figure: { upload: ascii("%PDF-1.4"), caption: "x", position: "depois" } })).toEqual({
    ok: false,
    errors: { figure: "A figura precisa ser uma imagem PNG, JPG ou WebP." },
  });
  const big = new Uint8Array(5 * 1024 * 1024 + 1);
  big.set(PNG);
  expect(validateArgument({ ...base, figure: { upload: big, caption: "x", position: "depois" } })).toEqual({ ok: false, errors: { figure: "A figura passa de 5 MB." } });
  expect(validateArgument({ ...base, figure: { upload: PNG, caption: " ", position: "depois" } })).toEqual({ ok: false, errors: { figureCaption: "Escreva a legenda da figura." } });
  expect(validateArgument({ ...base, figure: { caption: "", position: "antes" } }, true)).toEqual({ ok: false, errors: { figureCaption: "Escreva a legenda da figura." } });
  expect(validateArgument({ ...base, figure: { upload: PNG, caption: "x".repeat(201), position: "depois" } })).toEqual({
    ok: false,
    errors: { figureCaption: "A legenda passa de 200 caracteres." },
  });
});

test("legenda sem imagem e sem figura anterior: sem erro", () => {
  expect(validateArgument({ ...base, figure: { caption: "Sobra", position: "depois", upload: new Uint8Array() } })).toEqual({ ok: true });
});

test("remover a figura não exige legenda", () => {
  expect(validateArgument({ ...base, figure: { caption: "", position: "depois", remove: true } }, true)).toEqual({ ok: true });
});
