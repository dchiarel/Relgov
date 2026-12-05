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
  await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
});

test("projeto inexistente: página em português, com o menu e caminho de volta", async ({ page }) => {
  // A tela de carregamento já começou a ser enviada, então o status fica 200; o conteúdo é o que importa.
  await page.goto("/projetos/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "Não encontrado" })).toBeVisible();
  await expect(page.getByText("Esta página não existe ou o item foi removido.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Voltar ao início" })).toBeVisible();
  await expect(page.getByText("could not be found")).toHaveCount(0);
});

test("respostas trazem os cabeçalhos de proteção e não anunciam o Next.js", async ({ request }) => {
  const r = await request.get("/login");
  const h = r.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("escolhe o projeto pela busca no servidor: no registro e na tarefa", async ({ page }) => {
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 419/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 419/2026" })).toBeVisible();

  // Registro: a tela não traz a lista de projetos; digitar busca no servidor (palavra da ementa).
  await page.goto("/registros/novo");
  await page.getByLabel("Projeto").fill("teste do PL 419");
  await page.getByRole("button", { name: /PL 419\/2026 · ALRS/ }).click();
  await expect(page.getByText("PL 419/2026 · ALRS")).toBeVisible();
  await page.getByLabel("Com quem").fill("fulana");
  await page.getByRole("button", { name: /Deputada Teste Fulana/ }).click();
  await page.getByLabel("Assunto / conteúdo").fill("Registro com projeto achado pela busca.");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Registro salvo.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "PL 419/2026" })).toBeVisible();

  // Busca sem resultado diz que não achou.
  await page.goto("/registros/novo");
  await page.getByLabel("Projeto").fill("zzzz inexistente");
  await expect(page.getByText("Nada encontrado com “zzzz inexistente”.")).toBeVisible();

  // Tarefa: mesma busca no lugar da lista com todos os projetos; dá para trocar a escolha.
  await page.goto("/tarefas/nova");
  await page.getByLabel("O que fazer").fill("Tarefa com projeto achado pela busca");
  await page.getByLabel("Projeto (opcional)").fill("419");
  await page.getByRole("button", { name: /PL 419\/2026 · ALRS/ }).click();
  await expect(page.getByRole("button", { name: "Trocar projeto" })).toBeVisible();
  await page.getByRole("button", { name: "Criar tarefa" }).click();
  await expect(page.getByRole("link", { name: "Tarefa com projeto achado pela busca" })).toBeVisible();
  await expect(page.getByText(/PL 419\/2026/).first()).toBeVisible();
});
