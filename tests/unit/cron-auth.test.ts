import { expect, test } from "vitest";
import { isCronAuthorized } from "@/lib/cron-auth";

test("aceita o segredo certo", () => expect(isCronAuthorized("Bearer abc123", "abc123")).toBe(true));
test("recusa segredo errado", () => expect(isCronAuthorized("Bearer abc124", "abc123")).toBe(false));
test("recusa cabeçalho ausente", () => expect(isCronAuthorized(null, "abc123")).toBe(false));
test("recusa quando o servidor não tem segredo configurado", () => {
  expect(isCronAuthorized("Bearer ", undefined)).toBe(false);
  expect(isCronAuthorized("Bearer ", "")).toBe(false);
});
test("recusa segredo sem o prefixo Bearer", () => expect(isCronAuthorized("abc123", "abc123")).toBe(false));
