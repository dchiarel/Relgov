import { createHmac } from "node:crypto";
import { expect, test } from "vitest";
import { parseWebhook, verifyMetaSignature } from "@/lib/mobilization/meta";

const SECRET = "segredo-do-app";
const sign = (body: string, secret = SECRET) => "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

test("assinatura certa passa; errada, de outro segredo, malformada ou ausente não", () => {
  const body = '{"a":1}';
  expect(verifyMetaSignature(body, sign(body), SECRET)).toBe(true);
  expect(verifyMetaSignature(body, sign(body, "outro"), SECRET)).toBe(false);
  expect(verifyMetaSignature(body + " ", sign(body), SECRET)).toBe(false);
  expect(verifyMetaSignature(body, null, SECRET)).toBe(false);
  expect(verifyMetaSignature(body, "", SECRET)).toBe(false);
  expect(verifyMetaSignature(body, "sha256=zz", SECRET)).toBe(false);
  expect(verifyMetaSignature(body, sign(body).replace("sha256=", ""), SECRET)).toBe(false);
  expect(verifyMetaSignature(body, sign(body), "")).toBe(false);
});

// Corpo no formato da documentação da Meta (mensagem de texto e status na mesma entrega).
const BODY = {
  object: "whatsapp_business_account",
  entry: [
    {
      id: "WABA_ID",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: { display_phone_number: "555130000000", phone_number_id: "123" },
            contacts: [{ profile: { name: "Maria" }, wa_id: "5551999990000" }],
            messages: [{ from: "5551999990000", id: "wamid.AAA", timestamp: "1765281600", text: { body: "SAIR" }, type: "text" }],
            statuses: [
              { id: "wamid.BBB", status: "delivered", timestamp: "1765281601", recipient_id: "5551999990000" },
              { id: "wamid.CCC", status: "failed", timestamp: "1765281602", recipient_id: "5551999990001", errors: [{ code: 131026, title: "Message undeliverable" }] },
              { id: "wamid.DDD", status: "deleted", timestamp: "1765281603", recipient_id: "5551999990001" },
            ],
          },
        },
      ],
    },
  ],
};

test("parseWebhook extrai mensagens e status (ignora status desconhecido)", () => {
  const r = parseWebhook(BODY);
  expect(r.messages).toEqual([{ from: "5551999990000", id: "wamid.AAA", text: "SAIR", at: new Date(1765281600 * 1000) }]);
  expect(r.statuses).toEqual([
    { id: "wamid.BBB", status: "delivered" },
    { id: "wamid.CCC", status: "failed", error: "Message undeliverable (131026)" },
  ]);
});

test("parseWebhook aceita lixo sem lançar erro", () => {
  for (const x of [null, undefined, "x", 3, {}, { entry: "x" }, { entry: [null, { changes: [{}] }] }]) {
    expect(parseWebhook(x)).toEqual({ messages: [], statuses: [] });
  }
});

test("parseWebhook lê resposta de botão e mensagem sem texto", () => {
  const body = {
    entry: [{ changes: [{ value: { messages: [
      { from: "1", id: "a", timestamp: "10", type: "button", button: { text: "Sim" } },
      { from: "1", id: "b", timestamp: "11", type: "interactive", interactive: { button_reply: { title: "Não" } } },
      { from: "1", id: "c", timestamp: "12", type: "image" },
    ] } }] }],
  };
  expect(parseWebhook(body).messages.map((m) => m.text)).toEqual(["Sim", "Não", ""]);
});

// Rota do webhook: só os caminhos que não tocam o banco.
import { afterEach, vi } from "vitest";
import { GET, POST } from "@/app/api/whatsapp/webhook/route";

afterEach(() => vi.unstubAllEnvs());
const call = (body: string, sig?: string) =>
  POST(new Request("http://x/api/whatsapp/webhook", { method: "POST", body, headers: sig ? { "x-hub-signature-256": sig } : {} }));

test("webhook POST: sem WA_APP_SECRET é 503; assinatura ausente ou errada é 401", async () => {
  vi.stubEnv("WA_APP_SECRET", "");
  expect((await call("{}", sign("{}"))).status).toBe(503);
  vi.stubEnv("WA_APP_SECRET", SECRET);
  expect((await call("{}")).status).toBe(401);
  expect((await call("{}", sign("{}", "outro"))).status).toBe(401);
  expect((await call("{ruim", sign("{ruim"))).status).toBe(400);
});

test("webhook GET: devolve o desafio só com modo e token certos", async () => {
  vi.stubEnv("WA_VERIFY_TOKEN", "vt");
  const url = (q: string) => new Request(`http://x/api/whatsapp/webhook?${q}`);
  const ok = await GET(url("hub.mode=subscribe&hub.verify_token=vt&hub.challenge=123"));
  expect(ok.status).toBe(200);
  expect(await ok.text()).toBe("123");
  expect((await GET(url("hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1"))).status).toBe(403);
  expect((await GET(url("hub.verify_token=vt&hub.challenge=1"))).status).toBe(403);
  vi.stubEnv("WA_VERIFY_TOKEN", "");
  expect((await GET(url("hub.mode=subscribe&hub.verify_token=&hub.challenge=1"))).status).toBe(403);
});

test("webhook POST: corpo acima de 1 MB é 413 e a leitura para cedo", async () => {
  vi.stubEnv("WA_APP_SECRET", SECRET);
  const big = "x".repeat(1_000_001);
  const withLength = await POST(new Request("http://x/w", { method: "POST", body: big, headers: { "content-length": String(big.length), "x-hub-signature-256": sign(big) } }));
  expect(withLength.status).toBe(413);
  // content-length não numérico conta como ausente.
  const junk = await POST(new Request("http://x/w", { method: "POST", body: "{ruim", headers: { "content-length": "abc", "x-hub-signature-256": sign("{ruim") } }));
  expect(junk.status).toBe(400);

  // Fluxo sem content-length: 1 MB em pedaços de 64 KiB, sem fim.
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls++;
      controller.enqueue(new Uint8Array(65_536));
    },
  });
  const req = new Request("http://x/w", { method: "POST", body: stream, duplex: "half", headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) } } as RequestInit);
  expect((await POST(req)).status).toBe(413);
  expect(pulls).toBeLessThan(40);
});
