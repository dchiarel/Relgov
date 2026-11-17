import { expect, test } from "vitest";
import { hashPassword, validateNewPassword, verifyPassword } from "@/lib/auth/password";

test("a senha confere com o próprio hash e não com outra", async () => {
  const h = await hashPassword("correta-cavalo-bateria");
  expect(await verifyPassword("correta-cavalo-bateria", h)).toBe(true);
  expect(await verifyPassword("correta-cavalo-bateri", h)).toBe(false);
});

test("o hash não contém a senha e muda a cada vez (sal aleatório)", async () => {
  const a = await hashPassword("correta-cavalo-bateria");
  const b = await hashPassword("correta-cavalo-bateria");
  expect(a).not.toBe(b);
  expect(a).not.toContain("correta");
  expect(a.startsWith("scrypt$")).toBe(true);
});

test("hash ausente ou malformado nunca confere", async () => {
  expect(await verifyPassword("qualquer", null)).toBe(false);
  expect(await verifyPassword("qualquer", "")).toBe(false);
  expect(await verifyPassword("qualquer", "scrypt$lixo")).toBe(false);
  expect(await verifyPassword("qualquer", "md5$abc$def")).toBe(false);
});

test("regras da senha nova", () => {
  expect(validateNewPassword("curta", "ana@x.org")).toBe("A senha precisa ter pelo menos 10 caracteres.");
  expect(validateNewPassword("Ana@Fecomercio.org", "ana@fecomercio.org")).toBe("A senha não pode ser o seu e-mail.");
  expect(validateNewPassword(" ".repeat(12), "ana@x.org")).toBe("A senha precisa ter pelo menos 10 caracteres.");
  expect(validateNewPassword("x".repeat(201), "ana@x.org")).toBe("A senha pode ter no máximo 200 caracteres.");
  expect(validateNewPassword("uma frase longa qualquer", "ana@x.org")).toBeNull();
});
