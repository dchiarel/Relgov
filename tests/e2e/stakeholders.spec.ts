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

test("data de nascimento: aniversário hoje aparece no quadro da lista", async ({ page }) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [, m, d] = today.split("-").map(Number);
  await page.goto("/stakeholders/novo");
  await page.getByLabel("Nome").fill("Aniversariante Teste");
  await page.getByLabel("Cargo").fill("Prefeita");
  await page.getByLabel("Dia").selectOption(String(d));
  await page.getByLabel("Mês").selectOption(String(m));
  await page.getByLabel("Ano").fill("1980");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText(/Aniversário: .* de 1980/)).toBeVisible();

  await page.goto("/stakeholders");
  const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: /Aniversariantes dos próximos 30 dias/ }) });
  await expect(panel.getByRole("link", { name: /Aniversariante Teste.*hoje/ })).toBeVisible();

  // Só o dia, sem o mês: o servidor recusa e explica
  await page.goto("/stakeholders/novo");
  await page.getByLabel("Nome").fill("Sem mês");
  await page.getByLabel("Cargo").fill("Vereador");
  await page.getByLabel("Dia").selectOption("5");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText("Informe o dia e o mês do aniversário (o ano é opcional).")).toBeVisible();
});

test("deputado estadual: data lançada à mão entra nos aniversariantes", async ({ page }) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [, m, d] = today.split("-").map(Number);
  await page.goto("/relacionamento?q=Beltrano");
  await page.getByRole("link", { name: /Deputado Teste Beltrano/ }).first().click();
  await expect(page.getByRole("heading", { name: "Deputado Teste Beltrano" })).toBeVisible();
  await page.getByText("Lançar data de nascimento").click();
  await page.getByLabel("Dia").selectOption(String(d));
  await page.getByLabel("Mês").selectOption(String(m));
  await page.getByRole("button", { name: "Salvar data" }).click();
  await expect(page.getByText("Data salva.")).toBeVisible();
  await expect(page.getByText(/Aniversário: /)).toBeVisible();

  await page.goto("/stakeholders");
  const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: /Aniversariantes dos próximos 30 dias/ }) });
  await expect(panel.getByRole("link", { name: /Deputado Teste Beltrano.*hoje/ })).toBeVisible();
});
