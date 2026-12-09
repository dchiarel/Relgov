import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext } from "@playwright/test";

async function loginAs(context: BrowserContext, baseURL: string, file: string) {
  await context.clearCookies();
  const value = readFileSync(file, "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL }]);
}

test("escreve a nota técnica, outra pessoa aprova e o documento sai para impressão", async ({ page, context, baseURL }) => {
  await loginAs(context, baseURL!, ".data/e2e-session.txt");

  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 778/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 778/2026" })).toBeVisible();

  // Começar a nota a partir do projeto
  await page.getByRole("link", { name: "Começar nota" }).click();
  await page.getByRole("button", { name: "Começar a nota" }).click();
  await expect(page.getByText("Rascunho", { exact: true })).toBeVisible();

  // Cabeçalho
  await page.getByLabel("Nome curto").fill("Escala de teste");
  await page.getByLabel("Posição da Fecomércio").selectOption("contra");
  await page.getByLabel("Resumo").fill("O projeto muda a jornada de trabalho no comércio.");
  await page.getByRole("button", { name: "Salvar cabeçalho" }).click();
  await expect(page.getByText("Cabeçalho salvo.")).toBeVisible();
  await expect(page.getByLabel("Posição da Fecomércio")).toHaveValue("contra");

  // Dois argumentos, cada um com seu símbolo
  const novo = page.locator("#novo-argumento");
  await novo.getByRole("button", { name: "Alta", exact: true }).click();
  await novo.getByLabel("Título do argumento").fill("Aumento de custos");
  await novo.getByLabel("Texto", { exact: true }).fill("A mudança eleva o custo de cada empregado.");
  await novo.getByRole("button", { name: "Incluir argumento" }).click();
  await expect(novo.getByText("Argumento incluído no fim da lista.")).toBeVisible();

  await novo.getByRole("button", { name: "Prazo", exact: true }).click();
  await novo.getByLabel("Título do argumento").fill("Transição curta");
  await novo.getByLabel("Texto", { exact: true }).fill("O prazo de adaptação não é suficiente.");
  await novo.getByRole("button", { name: "Incluir argumento" }).click();

  const args = page.locator("#argumentos h3");
  await expect(args).toHaveText(["1.Aumento de custos", "2.Transição curta"]);

  // Reordenar
  await page.getByRole("button", { name: "Subir “Transição curta”" }).click();
  await expect(args).toHaveText(["1.Transição curta", "2.Aumento de custos"]);

  // Sem a permissão de aprovar, não há botão (o bloqueio de quem escreveu está nos testes de integração)
  await expect(page.getByText(/Quem tem permissão de aprovar notas/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Aprovar nota" })).toHaveCount(0);

  // Outra pessoa, com permissão, aprova
  await loginAs(context, baseURL!, ".data/e2e-session-aprova.txt");
  await page.reload();
  await page.getByRole("button", { name: "Aprovar nota" }).click();
  await expect(page.getByText("Nota aprovada. A posição do projeto foi atualizada.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Escala de teste" })).toBeVisible();

  // O projeto passa a ter a posição da nota
  await page.getByRole("link", { name: "PL 778/2026" }).click();
  await expect(page.getByText("Não favorável").first()).toBeVisible();
  await expect(page.locator("#nota").getByText("Aprovada", { exact: true })).toBeVisible();

  // Documento para impressão
  const href = await page.locator("#nota").getByRole("link", { name: "Imprimir" }).getAttribute("href");
  await page.goto(href!);
  await expect(page.getByRole("heading", { name: "Escala de teste" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Análise" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Transição curta", "Aumento de custos"]);
  await expect(page.getByText("RASCUNHO")).toHaveCount(0);

  // Com a nota aprovada, a busca rápida acha o argumento
  await page.goto("/");
  await page.locator("header").getByRole("button", { name: "Buscar" }).click();
  await page.getByRole("combobox", { name: "Buscar em todo o sistema" }).fill("Aumento de custos");
  await expect(page.getByRole("option", { name: /Aumento de custos/ })).toBeVisible();
});
