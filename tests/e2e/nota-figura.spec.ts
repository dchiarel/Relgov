import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("argumento com figura: inclui, edita sem perder a figura e imprime", async ({ page, baseURL, playwright }) => {
  await page.goto("/projetos/novo");
  await page.getByLabel("Projeto").fill("PL 779/2026");
  await page.getByRole("button", { name: "Acompanhar projeto" }).click();
  await expect(page.getByRole("heading", { name: "PL 779/2026" })).toBeVisible();
  await page.getByRole("link", { name: "Começar nota" }).click();
  await page.getByRole("button", { name: "Começar a nota" }).click();

  const novo = page.locator("#novo-argumento");
  await novo.getByRole("button", { name: "Alta", exact: true }).click();
  await novo.getByLabel("Título do argumento").fill("Vendas em queda");
  await novo.getByLabel("Texto", { exact: true }).fill("As vendas caem quando a jornada muda.");
  await expect(novo.getByText("Escolher imagem")).toBeVisible();
  await expect(novo.getByText("Nenhuma imagem escolhida")).toBeVisible();
  await novo.getByLabel("Figura (opcional)").setInputFiles("tests/fixtures/grafico.png");
  await expect(novo.getByText("grafico.png")).toBeVisible();
  await novo.getByLabel("Legenda").fill("Evolução das vendas");
  await novo.getByText("Antes do texto").click();
  await expect(novo.getByRole("radio", { name: "Antes do texto" })).toBeChecked();
  await novo.getByRole("button", { name: "Incluir argumento" }).click();
  await expect(novo.getByText("Argumento incluído no fim da lista.")).toBeVisible();

  const lista = page.locator("#argumentos");
  const img = lista.getByRole("img", { name: "Evolução das vendas" });
  await expect(img).toBeVisible();
  await expect(lista.getByText("Figura 1 — Evolução das vendas")).toBeVisible();
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  const src = (await img.getAttribute("src"))!;

  // Editar só o título mantém a figura.
  await page.getByRole("link", { name: "Editar “Vendas em queda”" }).click();
  await page.locator("#argumentos").getByLabel("Título do argumento").fill("Vendas em queda no varejo");
  await page.getByRole("button", { name: "Salvar argumento" }).click();
  await expect(lista.getByRole("heading", { name: /Vendas em queda no varejo/ })).toBeVisible();
  await expect(lista.getByRole("img", { name: "Evolução das vendas" })).toHaveAttribute("src", src);

  // Impressão: a figura vem antes do texto do argumento.
  const href = await page.getByRole("link", { name: "Ver impressão" }).getAttribute("href");
  await page.goto(href!);
  const fig = page.getByRole("figure");
  await expect(fig).toContainText("Figura 1 — Evolução das vendas");
  const order = await page.evaluate(() => {
    const f = document.querySelector("figure")!;
    const p = [...document.querySelectorAll("p")].find((x) => x.textContent?.includes("As vendas caem"))!;
    return f.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING ? "antes" : "depois";
  });
  expect(order).toBe("antes");

  // Sem login, a imagem não sai; id desconhecido dá 404.
  const anon = await playwright.request.newContext({ baseURL });
  const r = await anon.get(src, { maxRedirects: 0 });
  expect(r.headers()["content-type"] ?? "").not.toContain("image/");
  expect((await page.request.get("/notas/figuras/00000000-0000-4000-8000-000000000000")).status()).toBe(404);
  expect((await page.request.get(src)).headers()["content-type"]).toBe("image/png");
});
