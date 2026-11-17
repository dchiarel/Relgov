import { expect, test } from "@playwright/test";

const EMAIL = "nova@fecomercio-rs.org.br";
const TEMP = "provisoria-e2e-123";
const NEW = "minha senha nova de teste";

test("primeiro acesso: entra com a senha provisória, é obrigado a trocar e entra com a nova", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);

  // senha errada
  await page.getByLabel("E-mail").fill(EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill("errada-errada-1");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();

  // senha provisória
  await page.getByLabel("Senha", { exact: true }).fill(TEMP);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/trocar-senha$/);
  await expect(page.getByText("troque a senha provisória")).toBeVisible();

  // não dá para fugir da troca
  await page.goto("/registros/novo");
  await expect(page).toHaveURL(/\/trocar-senha$/);

  // confirmação diferente
  await page.getByLabel("Senha atual").fill(TEMP);
  await page.getByLabel("Senha nova", { exact: true }).fill(NEW);
  await page.getByLabel("Repita a senha nova").fill(NEW + "x");
  await page.getByRole("button", { name: "Salvar senha nova" }).click();
  await expect(page.getByText("A confirmação não é igual à senha nova.")).toBeVisible();

  await page.getByLabel("Senha atual").fill(TEMP);
  await page.getByLabel("Senha nova", { exact: true }).fill(NEW);
  await page.getByLabel("Repita a senha nova").fill(NEW);
  await page.getByRole("button", { name: "Salvar senha nova" }).click();
  await expect(page.getByText("Senha trocada.")).toBeVisible();

  // sai e entra com a nova
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("E-mail").fill(EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill(NEW);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("link", { name: "Registrar contato" })).toBeVisible();
});
