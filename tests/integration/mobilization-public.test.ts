import { beforeEach, expect, test, vi } from "vitest";
import { desc, eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, companies, companyPeople, consents, deliveries, dispatches, users, waMessages } from "@/db/schema";
import { currentConsent, setConsent } from "@/lib/data/mobilization/companies";
import { applyStatuses, describeUnsubscribe, recordClick, recordInbound, unsubscribeByToken } from "@/lib/data/mobilization/public";

const ctl = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/db", () => ({ getDb: () => ctl.db }));
import { HEAD } from "@/app/m/c/[token]/route";
import { POST as oneClick } from "@/app/m/sair/[token]/um-clique/route";

const HOME = "https://representa.fecomercio-rs.org.br";
const T0 = new Date("2026-12-09T12:00:00Z");
const T1 = new Date("2026-12-09T13:00:00Z");

let db: Db;
let personId: string;
let dispatchId: string;
let companyId: string;
let userId: string;

async function bill(cmsId: string | null) {
  const [b] = await db.insert(bills).values({ house: "camara", type: "PL", number: Math.floor(Math.random() * 1e6), year: 2026, cmsId }).returning();
  return b.id;
}
async function dispatch(billId: string | null) {
  const [d] = await db.insert(dispatches).values({ billId, channels: ["email", "whatsapp"], audience: {}, body: "x", createdBy: userId }).returning();
  return d.id;
}
async function delivery(token: string, over: Partial<typeof deliveries.$inferInsert> = {}) {
  // Cada WhatsApp vai num disparo próprio (a unicidade é disparo + pessoa + canal).
  const dId = over.channel === "whatsapp" ? await dispatch(null) : dispatchId;
  const [d] = await db.insert(deliveries).values({ dispatchId: dId, personId, companyId, channel: "email", token, ...over }).returning();
  return d;
}
const get = async (token: string) => (await db.select().from(deliveries).where(eq(deliveries.token, token)))[0];

beforeEach(async () => {
  db = await createTestDb();
  ctl.db = db;
  const [u] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  userId = u.id;
  const [c] = await db.insert(companies).values({ cnpj: "10000000000001", legalName: "Empresa Ltda", origin: "representa" }).returning();
  companyId = c.id;
  const [p] = await db.insert(companyPeople).values({ companyId, name: "Pessoa", email: "p@x.org", phone: "5551999990000", origin: "representa" }).returning();
  personId = p.id;
  dispatchId = await dispatch(await bill("ABC-123"));
});

test("clique grava clickedAt só na primeira vez e redireciona ao projeto", async () => {
  await delivery("tok1");
  expect(await recordClick(db, "tok1", T0)).toBe("https://representa.fecomercio-rs.org.br/projects/abc-123");
  expect(await recordClick(db, "tok1", T1)).toContain("/projects/abc-123");
  expect((await get("tok1")).clickedAt).toEqual(T0);
});

test("clique sem projeto, sem cmsId ou com token desconhecido ou de teste vai à página inicial", async () => {
  dispatchId = await dispatch(null);
  await delivery("sem-projeto");
  dispatchId = await dispatch(await bill(null));
  await delivery("sem-cms");
  expect(await recordClick(db, "sem-projeto", T0)).toBe(HOME);
  expect(await recordClick(db, "sem-cms", T0)).toBe(HOME);
  expect((await get("sem-projeto")).clickedAt).toEqual(T0);
  expect(await recordClick(db, "nao-existe", T0)).toBe(HOME);
  expect(await recordClick(db, "teste", T0)).toBe(HOME);
});

test("descadastro só do canal deixa o WhatsApp vigente", async () => {
  await setConsent(db, personId, "email", true, "manual");
  await setConsent(db, personId, "whatsapp", true, "manual");
  await delivery("tok2");
  expect(await unsubscribeByToken(db, "tok2", "canal", T0)).toBe("ok");
  expect(await currentConsent(db, personId, "email")).toBe(false);
  expect(await currentConsent(db, personId, "whatsapp")).toBe(true);
  expect((await get("tok2")).unsubscribedAt).toEqual(T0);
  const [c] = await db.select().from(companies).where(eq(companies.id, companyId));
  expect(c.status).not.toBe("descadastrado");
});

test("descadastro de tudo revoga todos os canais; repetir mantém o primeiro registro", async () => {
  await setConsent(db, personId, "email", true, "manual");
  await setConsent(db, personId, "whatsapp", true, "manual");
  await delivery("tok3");
  await unsubscribeByToken(db, "tok3", "todos", T0);
  await unsubscribeByToken(db, "tok3", "todos", T1);
  expect(await currentConsent(db, personId, "email")).toBe(false);
  expect(await currentConsent(db, personId, "whatsapp")).toBe(false);
  expect((await get("tok3")).unsubscribedAt).toEqual(T0);
});

test("descadastro: token desconhecido é inválido e o de teste não altera nada", async () => {
  await setConsent(db, personId, "email", true, "manual");
  expect(await unsubscribeByToken(db, "nada", "canal", T0)).toBe("invalido");
  expect(await unsubscribeByToken(db, "teste", "todos", T0)).toBe("teste");
  expect(await currentConsent(db, personId, "email")).toBe(true);
  expect(await describeUnsubscribe(db, "nada")).toEqual({ kind: "invalido" });
  expect(await describeUnsubscribe(db, "teste")).toEqual({ kind: "teste" });
  await delivery("tok4");
  expect(await describeUnsubscribe(db, "tok4")).toEqual({ kind: "ok", channel: "email", done: false });
  // Só olhar não altera nada.
  expect((await get("tok4")).unsubscribedAt).toBeNull();
  expect(await currentConsent(db, personId, "email")).toBe(true);
});

test("status: delivered, read e failed atualizam pela providerId", async () => {
  await delivery("a", { channel: "whatsapp", providerId: "wamid.A", status: "enviado" });
  await delivery("b", { channel: "whatsapp", providerId: "wamid.B", status: "enviado" });
  await applyStatuses(db, [{ id: "wamid.A", status: "delivered" }], T0);
  expect(await get("a")).toMatchObject({ status: "entregue", deliveredAt: T0 });
  await applyStatuses(db, [{ id: "wamid.A", status: "read" }], T1);
  expect(await get("a")).toMatchObject({ status: "lido", readAt: T1 });
  await applyStatuses(db, [{ id: "wamid.B", status: "failed", error: "nao entregue" }], T0);
  expect(await get("b")).toMatchObject({ status: "falhou", error: "nao entregue" });
  await applyStatuses(db, [{ id: "desconhecido", status: "read" }], T0);
});

test("status nunca anda para trás", async () => {
  await delivery("c", { channel: "whatsapp", providerId: "wamid.C", status: "enviado" });
  await applyStatuses(db, [{ id: "wamid.C", status: "read" }], T0);
  await applyStatuses(db, [{ id: "wamid.C", status: "delivered" }, { id: "wamid.C", status: "sent" }, { id: "wamid.C", status: "failed" }], T1);
  expect(await get("c")).toMatchObject({ status: "lido", readAt: T0, error: null });

  await delivery("d", { channel: "whatsapp", providerId: "wamid.D", status: "enviado" });
  await applyStatuses(db, [{ id: "wamid.D", status: "delivered" }], T0);
  await applyStatuses(db, [{ id: "wamid.D", status: "failed", error: "x" }], T1);
  expect(await get("d")).toMatchObject({ status: "entregue", error: null });

  await delivery("e", { channel: "whatsapp", providerId: "wamid.E", status: "cancelado" });
  await applyStatuses(db, [{ id: "wamid.E", status: "delivered" }], T0);
  expect((await get("e")).status).toBe("cancelado");
});

test("a mesma mensagem entregue duas vezes é gravada e devolvida uma só vez", async () => {
  const m = { from: "5551999990000", id: "wamid.IN1", text: "SAIR", at: T0 };
  const first = await recordInbound(db, [m, { ...m, id: "wamid.IN2", text: "oi" }]);
  expect(first.map((x) => x.id)).toEqual(["wamid.IN1", "wamid.IN2"]);
  const again = await recordInbound(db, [m, { ...m, id: "wamid.IN3" }]);
  expect(again.map((x) => x.id)).toEqual(["wamid.IN3"]);
  expect(await recordInbound(db, [])).toEqual([]);
  const rows = await db.select().from(waMessages);
  expect(rows).toHaveLength(3);
  expect(rows[0]).toMatchObject({ phone: "5551999990000", direction: "in", body: expect.any(String) });
});

test("HEAD redireciona sem registrar clique", async () => {
  await delivery("tokh");
  const res = await HEAD(new Request("http://x/m/c/tokh", { method: "HEAD" }), { params: Promise.resolve({ token: "tokh" }) });
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toContain("/projects/abc-123");
  expect((await get("tokh")).clickedAt).toBeNull();
});

test("um clique: aceita urlencoded e multipart; recusa corpo sem List-Unsubscribe=One-Click", async () => {
  await setConsent(db, personId, "email", true, "manual");
  await delivery("tokm");
  const ctx = { params: Promise.resolve({ token: "tokm" }) };
  const url = "http://x/m/sair/tokm/um-clique";
  const bad = await oneClick(new Request(url, { method: "POST", body: "outro=1", headers: { "content-type": "application/x-www-form-urlencoded" } }), ctx);
  expect(bad.status).toBe(400);
  expect(await currentConsent(db, personId, "email")).toBe(true);
  const fd = new FormData();
  fd.set("List-Unsubscribe", "One-Click");
  const multi = await oneClick(new Request(url, { method: "POST", body: fd }), ctx);
  expect(multi.status).toBe(200);
  expect(await currentConsent(db, personId, "email")).toBe(false);

  await setConsent(db, personId, "email", true, "manual");
  const enc = await oneClick(new Request(url, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } }), ctx);
  expect(enc.status).toBe(200);
  expect(await currentConsent(db, personId, "email")).toBe(false);

  const unknown = await oneClick(new Request(url, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } }), { params: Promise.resolve({ token: "nada" }) });
  expect(unknown.status).toBe(404);
});

test("descadastro de e-mail pelo token cala o mesmo endereço em todas as empresas", async () => {
  const [other] = await db.insert(companies).values({ cnpj: "10000000000002", legalName: "Outra Ltda", origin: "representa", status: "confirmado" }).returning();
  const [twin] = await db.insert(companyPeople).values({ companyId: other.id, name: "Pessoa", email: "P@X.org", phone: "5551999990009", origin: "representa" }).returning();
  for (const id of [personId, twin.id]) {
    await setConsent(db, id, "email", true, "representa", "representa-termos");
    await setConsent(db, id, "whatsapp", true, "robo");
  }
  await delivery("tok-twin");
  expect(await unsubscribeByToken(db, "tok-twin", "canal", T0)).toBe("ok");
  expect(await currentConsent(db, personId, "email")).toBe(false);
  expect(await currentConsent(db, twin.id, "email")).toBe(false);
  // Só o canal do descadastro; o WhatsApp (outro telefone) segue.
  expect(await currentConsent(db, twin.id, "whatsapp")).toBe(true);
  const [rec] = await db.select().from(consents).where(eq(consents.personId, twin.id)).orderBy(desc(consents.at)).limit(1);
  expect(rec).toMatchObject({ channel: "email", granted: false, source: "descadastro" });
  // Nada é apagado: a concessão anterior continua no histórico.
  expect(await db.select().from(consents).where(eq(consents.personId, twin.id))).toHaveLength(3);
});

test("descadastro de tudo pelo token cala também o mesmo telefone em outra empresa", async () => {
  const [other] = await db.insert(companies).values({ cnpj: "10000000000002", legalName: "Outra Ltda", origin: "representa", status: "confirmado" }).returning();
  const [twin] = await db.insert(companyPeople).values({ companyId: other.id, name: "Pessoa", email: "outra@x.org", phone: "5551999990000", origin: "representa" }).returning();
  for (const id of [personId, twin.id]) await setConsent(db, id, "whatsapp", true, "robo");
  await setConsent(db, twin.id, "email", true, "representa");
  await delivery("tok-all");
  await unsubscribeByToken(db, "tok-all", "todos", T0);
  expect(await currentConsent(db, twin.id, "whatsapp")).toBe(false);
  // Outro e-mail: segue valendo.
  expect(await currentConsent(db, twin.id, "email")).toBe(true);
});
