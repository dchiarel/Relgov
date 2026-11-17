import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("acompanha um projeto e registra um contato pelo celular", async ({ page }) => {
  // Acompanhar projeto (fonte simulada)
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("pl 418-2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 418/2026" })).toBeVisible();
  await expect(page.getByText("Ementa de teste do PL 418/2026.")).toBeVisible();

  // Registrar contato a partir da página do projeto: o projeto já vem escolhido
  await page.getByRole("link", { name: "Registrar contato" }).click();
  await expect(page.getByRole("heading", { name: "Novo registro" })).toBeVisible();
  await expect(page.getByText("PL 418/2026 · ALRS")).toBeVisible();

  await page.getByLabel("Com quem").fill("fulana");
  await page.getByRole("button", { name: /Deputada Teste Fulana/ }).click();
  await page.getByLabel("Falei com assessor").check();
  await page.getByLabel("Nome do assessor").fill("Carlos");
  await page.getByLabel("Assunto / conteúdo").fill("Conversa de teste sobre o parecer.");
  await page.getByRole("button", { name: "Salvar" }).click();

  // Histórico do projeto
  await expect(page.getByText("Registro salvo.")).toBeVisible();
  const historico = page.locator("#historico");
  await expect(historico.getByText("Conversa de teste sobre o parecer.")).toBeVisible();
  await expect(historico.getByText("via assessor: Carlos")).toBeVisible();

  // Histórico do parlamentar
  await historico.getByRole("link", { name: "Deputada Teste Fulana" }).click();
  await expect(page.getByRole("heading", { name: "Deputada Teste Fulana" })).toBeVisible();
  await expect(page.getByText("Conversa de teste sobre o parecer.")).toBeVisible();
  await expect(page.getByText("via assessor: Carlos")).toBeVisible();
});

test("sem sessão, o aplicativo manda para o login", async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await page.goto("/registros/novo");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Receber link de acesso" })).toBeVisible();
});
