import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("define a posição, registra uma votação e vê a aderência do parlamentar", async ({ page }) => {
  // Projeto (fonte simulada)
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 777/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 777/2026" })).toBeVisible();

  // Posição
  await page.getByLabel("Posição da Fecomércio").selectOption("favor");
  await page.locator("form").filter({ has: page.getByLabel("Posição da Fecomércio") }).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(/^Definida por Equipe E2E em/)).toBeVisible();

  // Votação: orientação vem da posição (Sim)
  await page.getByRole("link", { name: "Registrar votação" }).click();
  await expect(page.getByRole("heading", { name: "Registrar votação" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sim", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Comissão ou plenário").fill("Comissão de Finanças");

  await page.getByLabel("Votos", { exact: true }).fill("fulana");
  await page.getByRole("button", { name: /Deputada Teste Fulana/ }).click();
  await page.getByLabel("Votos", { exact: true }).fill("beltrano");
  await page.getByRole("button", { name: /Deputado Teste Beltrano/ }).click();
  await page.getByRole("button", { name: "Todos Sim" }).click();
  await page.getByRole("group", { name: "Voto de Deputado Teste Beltrano" }).getByRole("button", { name: "Não" }).click();
  await page.getByRole("button", { name: "Salvar votação" }).click();

  // De volta ao projeto
  await expect(page.getByText("Votação salva.")).toBeVisible();
  const votacoes = page.locator("#votacoes");
  await expect(votacoes.getByText("1 de 2 com a Fecomércio")).toBeVisible();

  // Aderência do parlamentar
  await votacoes.getByRole("link", { name: /Deputado Teste Beltrano/ }).click();
  await expect(page.getByRole("heading", { name: "Deputado Teste Beltrano" })).toBeVisible();
  await expect(page.getByText("Votou com a Fecomércio em 0 de 1 votação")).toBeVisible();
  await expect(page.getByText("Contra a orientação")).toBeVisible();
});
