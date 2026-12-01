import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

/** Amanhã, no fuso de São Paulo, como AAAA-MM-DD. */
function tomorrow() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

test("conversa com @colega vira tarefa, que anda no quadro; lembrete entra na pauta", async ({ page }) => {
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 901/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 901/2026" })).toBeVisible();
  const projectUrl = page.url().split(/[?#]/)[0];

  // Conversa: @ abre a lista de colegas; escolher a colega e criar como tarefa
  const msg = page.getByRole("combobox", { name: "Nova mensagem" });
  await msg.click();
  await msg.pressSequentially("@Apro");
  await page.getByRole("listbox", { name: "Pessoas" }).getByRole("option", { name: /Aprovadora E2E/ }).click();
  await msg.pressSequentially("revisar a emenda do comércio");
  await page.getByRole("checkbox", { name: "Criar como tarefa para quem eu mencionei" }).check();
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByRole("link", { name: "Virou tarefa" })).toBeVisible();
  await expect(page.locator("#conversa").getByText("@Aprovadora E2E")).toBeVisible();

  // Quadro: a tarefa aparece em "Todas" e anda pelo menu para Fazendo
  await page.goto("/tarefas?quem=todas");
  await expect(page.getByRole("tabpanel", { name: "A fazer" }).getByRole("link", { name: /revisar a emenda do comércio/ })).toBeVisible();
  await page.getByRole("combobox", { name: /Mover .*revisar a emenda do comércio.* para/ }).selectOption({ label: "Fazendo" });
  await page.getByRole("tab", { name: /Fazendo/ }).click();
  await expect(page.getByRole("tabpanel", { name: "Fazendo" }).getByRole("link", { name: /revisar a emenda do comércio/ })).toBeVisible();

  // Lembrete com inclusão na pauta da equipe
  await page.goto(projectUrl);
  await page.getByRole("button", { name: "Lembrar-me" }).click();
  await page.getByLabel("Lembrar de quê").fill("Audiência pública do PL 901");
  await page.getByLabel("Data do evento").fill(tomorrow());
  await page.getByLabel("Hora").fill("10:00");
  await page.getByRole("checkbox", { name: /Incluir também na pauta da equipe/ }).check();
  await page.getByLabel("Onde").fill("Comissão de Economia — audiência E2E");
  await page.getByRole("button", { name: "Criar lembrete" }).click();
  await expect(page.getByText(/Lembrete criado e incluído na pauta/)).toBeVisible();

  await page.goto("/pauta");
  await expect(page.getByText(/audiência E2E/)).toBeVisible();
});
