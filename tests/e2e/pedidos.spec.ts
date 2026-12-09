import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("registra um pedido de voto e marca que o parlamentar atendeu", async ({ page }) => {
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 433/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 433/2026" })).toBeVisible();

  await page.getByRole("link", { name: "Registrar contato" }).click();
  await page.getByLabel("Com quem").fill("fulana");
  await page.getByRole("button", { name: /Deputada Teste Fulana/ }).click();
  await page.getByLabel("Assunto / conteúdo").fill("Pedimos o voto favorável na CCJ.");

  // O pedido fica em "Mais detalhes"; escolhido o tipo, cada pessoa aparece com o resultado.
  await page.getByText("Mais detalhes").click();
  await page.getByLabel("Pedido (opcional)").selectOption({ label: "Voto em comissão" });
  const resultado = page.getByRole("radiogroup", { name: /Deputada Teste Fulana/ });
  await expect(resultado.getByRole("radio", { name: "Aguardando" })).toBeChecked();
  await page.getByRole("button", { name: "Salvar" }).click();

  // No histórico do projeto: o pedido e o resultado, que muda em um toque.
  await expect(page.getByText("Registro salvo.")).toBeVisible();
  const historico = page.locator("#historico");
  await expect(historico.getByText("Pedido: Voto em comissão")).toBeVisible();
  await expect(historico.getByText("Aguardando", { exact: true })).toBeVisible();
  await historico.getByRole("button", { name: "Atendeu", exact: true }).click();
  await expect(historico.getByText("Atendeu", { exact: true })).toBeVisible();
  await expect(historico.getByRole("button", { name: "Voltar a aguardando" })).toBeVisible();

  // A edição traz o pedido e o resultado marcados.
  await historico.getByRole("link", { name: "Editar registro" }).first().click();
  await expect(page.getByLabel("Pedido (opcional)")).toHaveValue("voto_comissao");
  await expect(page.getByRole("radiogroup", { name: /Deputada Teste Fulana/ }).getByRole("radio", { name: "Atendeu", exact: true })).toBeChecked();

  // A página Pedidos (no celular, os itens de Dados não estão na barra inferior): um atendido, pessoa com poucos dados, nada aguardando dela.
  await page.goto("/pedidos");
  await expect(page.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();
  await expect(page.getByTestId("stat-atendidos")).toHaveText(/1/);
  const pessoa = page.locator("#por-pessoa").getByRole("listitem").filter({ hasText: "Deputada Teste Fulana" });
  await expect(pessoa).toContainText("poucos dados");
  await expect(pessoa).toContainText("1 de 1");
  await expect(page.locator("#aguardando")).not.toContainText("Deputada Teste Fulana");

  // Na página do parlamentar, o número de pedidos.
  await pessoa.getByRole("link").click();
  await expect(page.getByText("Pedidos atendidos")).toBeVisible();
  await expect(page.getByText("1 de 1 respondidos · 0 aguardando")).toBeVisible();

  // O cartão leva aos pedidos só desta pessoa, em todo o período.
  await page.getByRole("link", { name: "Pedidos atendidos" }).click();
  await expect(page.getByText("Pedidos de Deputada Teste Fulana")).toBeVisible();
  await expect(page.getByLabel("Período")).toHaveValue("tudo");
  await expect(page.getByTestId("stat-atendidos")).toHaveText("1");
  await expect(page.getByLabel("Ordenar pessoas por")).toBeVisible();
});
