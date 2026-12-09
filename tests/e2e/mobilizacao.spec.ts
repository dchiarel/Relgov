import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { expect, test } from "@playwright/test";

// O servidor de teste envia pela porta MOB_SMTP_PORT (playwright.config.ts). Aqui sobe um SMTP mínimo
// que guarda cada mensagem, para o teste ler o endereço de descadastro que o e-mail traz.
// Mesma porta de MOB_SMTP_PORT em playwright.config.ts (alterar os dois juntos).
const SMTP_PORT = 2526;
type Mail = { to: string; data: string };

function startSmtp(): Promise<{ server: Server; mails: Mail[] }> {
  const mails: Mail[] = [];
  const server = createServer((socket) => {
    let buf = "";
    let to = "";
    let data: string | null = null;
    socket.write("220 e2e ESMTP\r\n");
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      for (;;) {
        if (data !== null) {
          const end = buf.indexOf("\r\n.\r\n");
          if (end < 0) return;
          mails.push({ to, data: buf.slice(0, end) });
          buf = buf.slice(end + 5);
          data = null;
          socket.write("250 ok\r\n");
          continue;
        }
        const nl = buf.indexOf("\r\n");
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO" || cmd === "HELO") socket.write("250 e2e\r\n");
        else if (cmd === "RCPT") {
          to = /<([^>]+)>/.exec(line)?.[1] ?? "";
          socket.write("250 ok\r\n");
        } else if (cmd === "DATA") {
          data = "";
          socket.write("354 go\r\n");
        } else if (cmd === "QUIT") socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(SMTP_PORT, "127.0.0.1", () => resolve({ server, mails }));
  });
}

/** Desfaz o quoted-printable do corpo do e-mail. */
const decode = (s: string) =>
  s
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16)));

let smtp: { server: Server; mails: Mail[] };
test.beforeAll(async () => {
  smtp = await startSmtp();
});
test.afterAll(async () => {
  await new Promise((r) => smtp.server.close(r));
});

test.beforeEach(async ({ context, baseURL }) => {
  const value = readFileSync(".data/e2e-session.txt", "utf8").trim();
  await context.addCookies([{ name: "session", value, url: baseURL! }]);
});

test("disparo para 3 empresas: revisar, confirmar, fila, envio e descadastro pelo link do e-mail", async ({ page, request }) => {
  await page.goto("/mobilizacao");
  await page.getByRole("link", { name: "Disparos" }).first().click();
  await page.getByRole("link", { name: "Novo disparo" }).first().click();
  await expect(page.getByRole("heading", { name: "Novo disparo" })).toBeVisible();

  // Projeto do seed (busca no servidor enquanto digita) e canal de e-mail
  await page.getByRole("textbox", { name: "Projeto" }).fill("4242");
  await page.getByRole("button", { name: /PL 4242\/2026/ }).click();
  await page.getByLabel("E-mail", { exact: true }).check();
  await expect(page.getByText("E-mail: 3 pessoas")).toBeVisible();
  await expect(page.getByText("Alcance com os canais escolhidos: 3 empresas")).toBeVisible();

  // Modelo livre "Projeto em pauta"
  await page.getByLabel("Começar de um modelo", { exact: false }).selectOption({ label: "Projeto em pauta" });
  await expect(page.getByLabel("Assunto do e-mail")).toHaveValue("{{projeto}} em pauta em {{pauta_data}}");

  await page.getByRole("button", { name: "Revisar e enviar" }).click();
  await expect(page.getByRole("heading", { name: "Confirmação" })).toBeVisible();
  await expect(page.getByText(/Vai para\s*3\s*empresas/)).toBeVisible();
  await page.getByRole("button", { name: "Confirmar envio" }).click();
  // Espera a confirmação terminar antes de sair da tela (senão a navegação interrompe o envio à fila).
  await expect(page.getByText("Disparo confirmado.")).toBeVisible();

  // Histórico: o disparo aparece na fila, com 3 empresas e 3 envios
  await page.goto("/mobilizacao/disparos");
  const row = page.getByRole("link", { name: /Projeto em pauta|em pauta/ }).first();
  await expect(row).toContainText("3 empresas · 3 envios");
  await expect(row).toContainText("Na fila");
  await row.click();
  await expect(page.getByText("Na fila", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText("3");

  // A rotina do cron (a cada minuto no servidor) esvazia a fila
  const denied = await request.get("/api/cron/mobilizacao");
  expect(denied.status()).toBe(401);
  for (let i = 0; i < 5 && smtp.mails.length < 3; i++) {
    const res = await request.get("/api/cron/mobilizacao", { headers: { authorization: "Bearer e2e" } });
    expect(res.status()).toBe(200);
  }
  await expect.poll(() => smtp.mails.length).toBe(3);
  await page.reload();
  await expect(page.getByText("Enviadas", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText("3");
  await expect(page.getByText("Na fila", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText("0");

  // Link de descadastro do primeiro e-mail
  const mail = smtp.mails[0];
  const token = /\/m\/sair\/([A-Za-z0-9_-]+)/.exec(decode(mail.data))?.[1];
  expect(token, "o e-mail traz o link para deixar de receber").toBeTruthy();
  await page.goto(`/m/sair/${token}`);
  await page.getByRole("button", { name: "Não receber mais por e-mail" }).click();
  await expect(page.getByText("Você não receberá mais mensagens por e-mail.")).toBeVisible();

  // A empresa dessa pessoa mostra o e-mail como "não"
  const n = /mob(\d)@exemplo/.exec(mail.to)?.[1];
  await page.goto("/mobilizacao/empresas");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "a lista de empresas cabe na tela").toBe(true);
  await page.goto(`/mobilizacao/empresas?q=${encodeURIComponent(`Empresa Mobilização ${n}`)}`);
  await page.getByRole("link", { name: new RegExp(`Empresa Mobilização ${n} Ltda`) }).click();
  await expect(page.getByText(/E-mail: não desde/)).toBeVisible();
});
