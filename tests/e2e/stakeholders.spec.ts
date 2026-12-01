import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("cadastra stakeholder, registra contato com @ e assessor, e a página dele mostra", async ({ page }) => {
  // O registro precisa de um projeto
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 902/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 902/2026" })).toBeVisible();
  const projectId = new URL(page.url()).pathname.split("/").pop();

  await page.goto("/stakeholders/novo");
  await page.getByLabel("Nome").fill("Ciclana Stakeholder");
  await page.getByLabel("Cargo").fill("Secretária do Desenvolvimento");
  await page.getByLabel("Órgão").fill("Governo do Estado do RS");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText("Stakeholder cadastrado.", { exact: false })).toBeVisible();
  const stakeholderUrl = page.url().split("?")[0];

  // Registrar contato a partir da página: a pessoa já vem em "Com quem"
  const href = await page.getByRole("link", { name: "Registrar contato" }).getAttribute("href");
  expect(href).toMatch(/stakeholder=/);
  await page.goto(`${href}&projeto=${projectId}`);
  await expect(page.getByText("Ciclana Stakeholder").first()).toBeVisible();

  // @ no assunto acrescenta a deputada em "Com quem"
  const content = page.getByRole("combobox", { name: "Assunto / conteúdo" });
  await content.click();
  await content.pressSequentially("Reunião com @Deputada Teste F");
  await page.getByRole("option", { name: /Deputada Teste Fulana/ }).click();
  await content.pressSequentially("sobre o ICMS");

  // Com a secretária, foi com o assessor
  await page.getByRole("checkbox", { name: "Falei com assessor" }).first().check();
  await page.getByLabel("Nome do assessor").fill("Joana");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page).not.toHaveURL(/registros\/novo/);

  await page.goto(stakeholderUrl);
  const history = page.getByText(/via assessor: Joana/);
  await expect(history).toBeVisible();
  await expect(page.getByText("@Deputada Teste Fulana")).toBeVisible();
});
