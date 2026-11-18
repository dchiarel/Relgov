import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("inclui um projeto manual do Poder Executivo, edita e acha pela busca", async ({ page }) => {
  await page.goto("/projetos/novo");
  await page.getByRole("link", { name: "Projeto manual (MAN)" }).click();
  await page.getByRole("radio", { name: /Poder Executivo/ }).check();
  await page.getByLabel("Esfera").selectOption("estadual");
  await page.getByLabel("Título").fill("Prorrogação do prazo do ICMS");
  await page.getByLabel("Local ou órgão").fill("Secretaria da Fazenda do RS");
  await page.getByRole("button", { name: "Incluir projeto manual" }).click();

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(/^MAN \d+\/\d{4}$/);
  const label = (await heading.textContent())!;
  await expect(page.getByText(`Projeto incluído como ${label}.`)).toBeVisible();
  await expect(page.getByText("Poder Executivo estadual")).toBeVisible();
  await expect(page.getByText("Secretaria da Fazenda do RS")).toBeVisible();

  await page.getByRole("link", { name: "Editar dados do projeto" }).click();
  await page.getByLabel("Título").fill("Prorrogação do prazo de recolhimento do ICMS");
  await page.getByRole("button", { name: "Salvar dados" }).click();
  await expect(page.getByText("Dados do projeto salvos.")).toBeVisible();
  await expect(page.getByText("Prorrogação do prazo de recolhimento do ICMS")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(label);

  // Busca rápida do topo acha o projeto pelo local
  await page.locator("header").getByRole("button", { name: "Buscar" }).click();
  await page.getByRole("combobox", { name: "Buscar em todo o sistema" }).fill("Secretaria da Fazenda");
  await page.getByRole("option", { name: new RegExp(label) }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(label);

  // Votação de projeto manual: só o resultado, sem parlamentares
  await page.getByRole("link", { name: "Registrar votação" }).click();
  await expect(page.getByPlaceholder("Nome do parlamentar")).toHaveCount(0);
  await expect(page.getByText("Votação simbólica (sem votos nominais)")).toHaveCount(0);
  await page.getByLabel("Comissão ou plenário").fill("Conselho de Desenvolvimento");
  await page.getByRole("button", { name: "Salvar votação" }).click();
  await expect(page.getByText("Votação salva.")).toBeVisible();
});
