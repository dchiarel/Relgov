import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("contato registrado hoje deixa a deputada em dia; quem não teve contato fica na seção própria", async ({ page }) => {
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 903/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 903/2026" })).toBeVisible();
  const projectId = new URL(page.url()).pathname.split("/").pop();

  await page.goto(`/registros/novo?projeto=${projectId}`);
  const content = page.getByRole("combobox", { name: "Assunto / conteúdo" });
  await content.click();
  await content.pressSequentially("Conversa com @Deputada Teste F");
  await page.getByRole("option", { name: /Deputada Teste Fulana/ }).click();
  await content.pressSequentially("sobre o relacionamento");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).not.toHaveURL(/registros\/novo/);

  await page.goto("/relacionamento?grupo=alrs");
  const warm = page.locator("section").filter({ has: page.getByRole("heading", { name: "Do mais frio ao mais quente" }) });
  await expect(warm.getByRole("link", { name: /Deputada Teste Fulana.*hoje/ })).toBeVisible();
  const never = page.locator("section").filter({ has: page.getByRole("heading", { name: /Sem contato registrado/ }) });
  await expect(never.getByRole("link", { name: /Deputado Teste Beltrano/ })).toBeVisible();

  // Busca sem acento e atalho do celular em Projetos
  await page.goto("/relacionamento?q=beltrano");
  await expect(page.getByRole("link", { name: /Deputada Teste Fulana/ })).toHaveCount(0);
  await page.goto("/projetos");
  await page.getByRole("link", { name: "Relacionamento" }).last().click();
  await expect(page.getByRole("heading", { name: "Relacionamento" })).toBeVisible();
});
