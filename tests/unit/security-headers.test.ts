import { expect, test } from "vitest";
import nextConfig from "@/next.config";

test("não anuncia o Next.js e manda os cabeçalhos de proteção em todas as páginas", async () => {
  expect(nextConfig.poweredByHeader).toBe(false);
  const rules = await nextConfig.headers!();
  const all = rules.find((r) => r.source === "/:path*");
  const h = Object.fromEntries((all?.headers ?? []).map((x) => [x.key.toLowerCase(), x.value]));
  expect(h["strict-transport-security"]).toMatch(/max-age=\d{7,}/);
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("same-origin");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["content-security-policy"]).toContain("base-uri 'self'");
  expect(h["content-security-policy"]).toContain("form-action 'self'");
  expect(h["permissions-policy"]).toContain("camera=()");
});
