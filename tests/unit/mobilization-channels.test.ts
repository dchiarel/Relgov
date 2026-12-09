import { expect, test, vi } from "vitest";
import { channelStatus, channelsFromEnv } from "@/lib/mobilization/channels";
import { sendWhatsappText, whatsappSender } from "@/lib/mobilization/senders/whatsapp";
import { classifySmtpError, emailSender } from "@/lib/mobilization/senders/email";
import { classifyPushError, pushSender } from "@/lib/mobilization/senders/push";

const env = (o: Record<string, string>) => ({ NODE_ENV: "test", ...o }) as unknown as NodeJS.ProcessEnv;
const waMsg = { channel: "whatsapp" as const, to: "5551999990000", text: "x", waTemplate: { name: "alerta", language: "pt_BR", params: ["Ana", "PL 1/2026"] } };
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

test("channelStatus: e-mail pronto fora de produção; WhatsApp e push só com as variáveis", () => {
  expect(channelStatus(env({}))).toEqual({ email: "pronto", whatsapp: "aguardando configuração", push: "aguardando configuração" });
  expect(channelStatus(env({ NODE_ENV: "production" })).email).toBe("aguardando configuração");
  expect(channelStatus(env({ NODE_ENV: "production", MOB_SMTP_HOST: "smtp.x", MOB_MAIL_FROM: "avisos@x.org", APP_URL: "https://relgov.x" })).email).toBe("pronto");
  expect(channelStatus(env({ WA_PHONE_NUMBER_ID: "1" })).whatsapp).toBe("aguardando configuração");
  expect(channelStatus(env({ WA_PHONE_NUMBER_ID: "1", WA_TOKEN: "t" })).whatsapp).toBe("pronto");
  expect(channelStatus(env({ VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b" })).push).toBe("aguardando configuração");
  expect(channelStatus(env({ VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b", VAPID_SUBJECT: "mailto:x@y" })).push).toBe("pronto");
  expect(Object.keys(channelsFromEnv(env({})))).toEqual(["email"]);
});

test("e-mail em produção só fica pronto com remetente (MOB_MAIL_FROM) e APP_URL em https", () => {
  const prod = (o: Record<string, string>) => channelStatus(env({ NODE_ENV: "production", MOB_SMTP_HOST: "smtp.x", ...o })).email;
  expect(prod({ APP_URL: "https://relgov.x" })).toBe("aguardando configuração");
  expect(prod({ MOB_MAIL_FROM: "avisos@x.org" })).toBe("aguardando configuração");
  expect(prod({ MOB_MAIL_FROM: "avisos@x.org", APP_URL: "http://relgov.x" })).toBe("aguardando configuração");
  expect(prod({ MOB_MAIL_FROM: "  ", APP_URL: "https://relgov.x" })).toBe("aguardando configuração");
  expect(prod({ MOB_MAIL_FROM: "avisos@x.org", APP_URL: "https://relgov.x" })).toBe("pronto");
  // Fora de produção nada muda.
  expect(channelStatus(env({ MOB_SMTP_HOST: "smtp.x" })).email).toBe("pronto");
});

test("WhatsApp: POST no Graph com o modelo e os parâmetros", async () => {
  const f = reply(200, { messages: [{ id: "wamid.9" }] });
  const r = await whatsappSender({ phoneNumberId: "123", token: "SEGREDO" }, f as never).send(waMsg);
  expect(r).toEqual({ ok: true, providerId: "wamid.9" });
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://graph.facebook.com/v21.0/123/messages");
  expect((init.headers as Record<string, string>).Authorization).toBe("Bearer SEGREDO");
  expect(JSON.parse(init.body as string)).toEqual({
    messaging_product: "whatsapp",
    to: "5551999990000",
    type: "template",
    template: {
      name: "alerta",
      language: { code: "pt_BR" },
      components: [{ type: "body", parameters: [{ type: "text", text: "Ana" }, { type: "text", text: "PL 1/2026" }] }],
    },
  });
});

test("WhatsApp: classificação dos erros, sem vazar o token", async () => {
  const send = (status: number, body: unknown) => whatsappSender({ phoneNumberId: "1", token: "SEGREDO" }, reply(status, body) as never).send(waMsg);
  for (const code of [131026, 131030, 131021]) {
    expect(await send(400, { error: { code, message: "bad" } })).toMatchObject({ ok: false, permanent: true, invalidRecipient: true });
  }
  for (const code of [131047, 100]) {
    const r = await send(400, { error: { code, message: "x" } });
    expect(r).toMatchObject({ ok: false, permanent: true });
    expect("invalidRecipient" in r).toBe(false);
  }
  expect(await send(403, { error: { code: 10, message: "sem permissão" } })).toMatchObject({ ok: false, permanent: true });
  expect(await send(429, { error: { code: 130429, message: "limite" } })).toMatchObject({ ok: false, permanent: false });
  expect(await send(503, {})).toMatchObject({ ok: false, permanent: false });
  expect(await send(200, { messages: [] })).toEqual({ ok: false, permanent: true, error: "resposta inesperada da Meta" });
  expect(await send(200, null)).toEqual({ ok: false, permanent: true, error: "resposta inesperada da Meta" });
  const leaky = await send(401, { error: { code: 190, message: "token SEGREDO expirou" } });
  expect(leaky.ok).toBe(false);
  expect(JSON.stringify(leaky)).not.toContain("SEGREDO");
  const net = await whatsappSender({ phoneNumberId: "1", token: "SEGREDO" }, (async () => {
    throw new TypeError("fetch failed SEGREDO");
  }) as never).send(waMsg);
  expect(net).toMatchObject({ ok: false, permanent: false });
  expect(JSON.stringify(net)).not.toContain("SEGREDO");
});

test("WhatsApp: cada chamada leva prazo; prazo esgotado é falha temporária", async () => {
  const f = reply(200, { messages: [{ id: "w" }] });
  await whatsappSender({ phoneNumberId: "1", token: "t" }, f as never).send(waMsg);
  const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
  expect(init.signal).toBeInstanceOf(AbortSignal);
  const aborted = (async () => {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  }) as never;
  expect(await whatsappSender({ phoneNumberId: "1", token: "t" }, aborted).send(waMsg)).toEqual({ ok: false, permanent: false, error: "tempo esgotado" });
});

test("SMTP: 550/551/553 invalidam o endereço; outro 5xx é permanente; 4xx e rede, temporários", () => {
  for (const c of [550, 551, 553]) expect(classifySmtpError({ responseCode: c, message: "m" })).toMatchObject({ permanent: true, invalidRecipient: true });
  const r = classifySmtpError({ responseCode: 554, message: "m" });
  expect(r).toMatchObject({ permanent: true });
  expect("invalidRecipient" in r).toBe(false);
  expect(classifySmtpError({ responseCode: 421, message: "m" })).toMatchObject({ permanent: false });
  expect(classifySmtpError(new Error("ECONNREFUSED"))).toMatchObject({ permanent: false });
});

test("e-mail: passa cabeçalhos e devolve o Message-ID", async () => {
  const sendMail = vi.fn(async () => ({ messageId: "<abc@x>" }));
  const r = await emailSender("RelGov <m@x>", { sendMail }).send({ channel: "email", to: "a@x", subject: "s", text: "t", html: "h", headers: { "List-Unsubscribe": "<u>" } });
  expect(r).toEqual({ ok: true, providerId: "<abc@x>" });
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: "RelGov <m@x>", to: "a@x", headers: { "List-Unsubscribe": "<u>" } }));
});

test("push: carga {title, body, url}; 404/410 invalidam a inscrição", async () => {
  const fn = vi.fn(async () => ({}));
  const vapid = { subject: "mailto:x@y", publicKey: "p", privateKey: "k" };
  const sub = { endpoint: "https://push.test/a", keys: { p256dh: "k1", auth: "a1" } };
  expect(await pushSender(vapid, fn).send({ channel: "push", to: JSON.stringify(sub), subject: "T", text: "B", url: "https://u" })).toEqual({ ok: true });
  const [s, payload, opts] = fn.mock.calls[0] as unknown as [unknown, string, { vapidDetails: unknown }];
  expect(s).toEqual(sub);
  expect(JSON.parse(payload)).toEqual({ title: "T", body: "B", url: "https://u" });
  expect(opts.vapidDetails).toEqual(vapid);
  expect((opts as { timeout?: number }).timeout).toBe(20_000);
  expect(classifyPushError({ statusCode: 410, message: "gone" })).toMatchObject({ permanent: true, invalidRecipient: true });
  expect(classifyPushError({ statusCode: 404, message: "nf" })).toMatchObject({ permanent: true, invalidRecipient: true });
  expect(classifyPushError({ statusCode: 400, message: "bad" })).toMatchObject({ permanent: true });
  expect(classifyPushError({ statusCode: 429, message: "x" })).toMatchObject({ permanent: false });
  expect(classifyPushError(new Error("rede"))).toMatchObject({ permanent: false });
});

test("WhatsApp texto livre: POST type text com as variáveis; erro sem o token; sem configuração não chama", async () => {
  vi.stubEnv("WA_PHONE_NUMBER_ID", "123");
  vi.stubEnv("WA_TOKEN", "SEGREDO");
  try {
    const f = reply(200, { messages: [{ id: "wamid.T" }] });
    expect(await sendWhatsappText("5551999990000", "Olá", f as never)).toEqual({ ok: true, providerId: "wamid.T" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/123/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer SEGREDO");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({ messaging_product: "whatsapp", to: "5551999990000", type: "text", text: { body: "Olá" } });
    const bad = await sendWhatsappText("1", "x", reply(400, { error: { code: 131047, message: "fora da janela SEGREDO" } }) as never);
    expect(bad).toMatchObject({ ok: false, permanent: true });
    expect(JSON.stringify(bad)).not.toContain("SEGREDO");
    expect(await sendWhatsappText("1", "x", reply(503, {}) as never)).toMatchObject({ ok: false, permanent: false });
    vi.stubEnv("WA_TOKEN", "");
    const none = vi.fn();
    expect(await sendWhatsappText("1", "x", none as never)).toMatchObject({ ok: false, permanent: true });
    expect(none).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});
