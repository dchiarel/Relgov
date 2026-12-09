import { expect, test } from "vitest";
import { renderEmail, renderText, representaUrl, FIELDS } from "@/lib/mobilization/render";

test("renderText: campo ausente vira vazio e desconhecido fica como está", () => {
  expect(renderText("Olá {{empresa}} {{x}}", { empresa: "A&B" })).toBe("Olá A&B {{x}}");
  expect(renderText("[{{projeto}}]", {})).toBe("[]");
});

test("FIELDS inclui link_whatsapp", () => {
  expect(FIELDS).toContain("link_whatsapp");
});

test("renderEmail escapa o html, usa o link de clique e leva o rodapé", () => {
  const mail = renderEmail(
    "Aviso {{projeto}}",
    "Olá {{empresa}}\n\n<script>alert(1)</script>\nVeja {{link}}",
    { empresa: "A&B", projeto: "PL 1/2026", link: "ignorado" },
    { click: "https://x.org/c/abc", unsubscribe: "https://x.org/u/abc" },
  );
  expect(mail.subject).toBe("Aviso PL 1/2026");
  expect(mail.html).not.toContain("<script>");
  expect(mail.html).toContain("&lt;script&gt;");
  expect(mail.html).toContain("A&amp;B");
  expect(mail.html).toContain("<p>");
  expect(mail.html).toContain("<br>");
  expect(mail.html).toContain('<a href="https://x.org/c/abc">https://x.org/c/abc</a>');
  expect(mail.text).toContain("https://x.org/c/abc");
  expect(mail.text).not.toContain("ignorado");
  for (const part of [mail.text, mail.html]) {
    expect(part).toContain("Você recebe este aviso porque se cadastrou no Representa+. Para não receber mais:");
    expect(part).toContain("https://x.org/u/abc");
  }
});

test("representaUrl", () => {
  expect(representaUrl("B8114A28-6788-4B4F-A439-1CB09E442DD5")).toBe(
    "https://representa.fecomercio-rs.org.br/projects/b8114a28-6788-4b4f-a439-1cb09e442dd5",
  );
  expect(representaUrl(null)).toBeNull();
});
