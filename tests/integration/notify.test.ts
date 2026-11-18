import { beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { agendaItems, allowedEmails, bills, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { addManualAgendaItem, collectAgenda } from "@/lib/data/agenda";
import { saveContact } from "@/lib/data/contacts";
import { notifyAgenda } from "@/lib/data/notify";
import type { Mail } from "@/lib/mail";
import type { AgendaEntry, House, Source, SourceResult } from "@/lib/sources";

const TODAY = "2026-11-17";
const APP = "https://app.exemplo";
let db: Db;
let ana: User;
let bia: User;
let billId: string;

const src = (agenda: SourceResult<AgendaEntry[]>): Source => ({
  fetchBill: async () => ({ ok: false, error: "n/a" }),
  fetchLegislators: async () => ({ ok: false, error: "n/a" }),
  fetchAgenda: async () => agenda,
});
const empty = src({ ok: true, data: [] });
const sources = (over: Partial<Record<House, Source>>) => ({ alrs: empty, camara: empty, senado: empty, ...over });
const entry = (over: Partial<AgendaEntry> = {}): AgendaEntry => ({
  house: "camara",
  ref: { type: "PL", number: 1, year: 2026 },
  body: "Comissão de Finanças e Tributação",
  startsAt: "2026-11-19T09:00:00-03:00",
  sourceKey: "camara:77:PL-1-2026",
  ...over,
});
const outbox = () => {
  const sent: { to: string[]; mail: Mail }[] = [];
  const send = vi.fn(async (to: string[], mail: Mail) => {
    sent.push({ to, mail });
  });
  return { sent, send };
};
const run = (send: (to: string[], mail: Mail) => Promise<void>, failures: { house: House; error: string }[] = []) =>
  notifyAgenda(db, { sendMail: send, today: TODAY, appUrl: APP, failures });

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values([
    { email: "ana@x.org", role: "admin" },
    { email: "bia@x.org", role: "team" },
  ]);
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "admin" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "admin", mustChangePassword: false };
  bia = { id: b.id, email: b.email, name: b.name, role: "team", mustChangePassword: false };
  const [bill] = await db.insert(bills).values({ house: "camara", type: "PL", number: 1, year: 2026, summary: "Ementa do PL", ownerId: bia.id }).returning();
  billId = bill.id;
});

test("item novo: um e-mail para o responsável, e nenhum na segunda execução", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const { sent, send } = outbox();
  expect(await run(send)).toEqual({ sent: 1, failed: 0 });
  expect(sent[0].to).toEqual(["bia@x.org"]);
  expect(sent[0].mail.subject).toBe("Em pauta: PL 1/2026, Comissão de Finanças e Tributação, 19/11/2026 às 09h00");
  expect(sent[0].mail.text).toContain(`${APP}/projetos/${billId}`);
  expect(sent[0].mail.text).toContain("Câmara");

  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  expect(await run(send)).toEqual({ sent: 0, failed: 0 });
  expect(send).toHaveBeenCalledTimes(1);
});

test("mudança de data gera 'Pauta alterada'; saída gera 'Saiu da pauta'", async () => {
  const { sent, send } = outbox();
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  await run(send);
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry({ startsAt: "2026-11-20T10:30:00-03:00" })] }) }), TODAY);
  await run(send);
  expect(sent[1].mail.subject).toBe("Pauta alterada: PL 1/2026, Comissão de Finanças e Tributação, 20/11/2026 às 10h30");
  await collectAgenda(db, sources({}), TODAY);
  await run(send);
  expect(sent[2].mail.subject).toMatch(/^Saiu da pauta: PL 1\/2026/);
  await run(send);
  expect(send).toHaveBeenCalledTimes(3);
});

test("item que entrou e saiu antes de qualquer aviso não gera e-mail", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  await collectAgenda(db, sources({}), TODAY);
  const { send } = outbox();
  expect(await run(send)).toEqual({ sent: 0, failed: 0 });
  expect(await run(send)).toEqual({ sent: 0, failed: 0 });
});

test("item que saiu e volta à pauta avisa como 'De volta à pauta'", async () => {
  const { sent, send } = outbox();
  const s = sources({ camara: src({ ok: true, data: [entry()] }) });
  await collectAgenda(db, s, TODAY);
  await run(send);
  await collectAgenda(db, sources({}), TODAY);
  await run(send);
  await collectAgenda(db, s, TODAY);
  await run(send);
  expect(sent.map((m) => m.mail.subject.split(":")[0])).toEqual(["Em pauta", "Saiu da pauta", "De volta à pauta"]);
});

test("se o envio falhar, o item fica pendente e é reenviado na próxima execução", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const failing = vi.fn(async () => {
    throw new Error("SMTP fora do ar");
  });
  expect(await run(failing)).toEqual({ sent: 0, failed: 1 });
  expect((await db.select().from(agendaItems))[0].notifiedSignature).toBeNull();
  const { sent, send } = outbox();
  expect(await run(send)).toEqual({ sent: 1, failed: 0 });
  expect(sent[0].mail.subject).toMatch(/^Em pauta/);
});

test("projeto sem responsável: vai para toda a equipe autorizada", async () => {
  await db.update(bills).set({ ownerId: null }).where(eq(bills.id, billId));
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const { sent, send } = outbox();
  await run(send);
  expect(sent[0].to.sort()).toEqual(["ana@x.org", "bia@x.org"]);
});

test("responsável que perdeu o acesso não recebe; vai para a equipe", async () => {
  await db.delete(allowedEmails).where(eq(allowedEmails.email, "bia@x.org"));
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const { sent, send } = outbox();
  await run(send);
  expect(sent[0].to).toEqual(["ana@x.org"]);
});

test("o e-mail traz os três últimos contatos, com interlocutor e marca de assessor", async () => {
  const [leg] = await db.insert(legislators).values({ house: "camara", officialId: "1", name: "Dep. Fulano", party: "PX", state: "RS" }).returning();
  for (const [date, content] of [
    ["2026-11-01", "Primeira conversa"],
    ["2026-11-05", "Segunda conversa"],
    ["2026-11-10", "Terceira conversa"],
    ["2026-11-15", "Quarta conversa"],
  ]) {
    await saveContact(db, ana, { billIds: [billId], parties: [{ legislatorId: leg.id, viaAide: true, aideName: "Carlos" }], date, content }, TODAY);
  }
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const { sent, send } = outbox();
  await run(send);
  const text = sent[0].mail.text;
  expect(text).toContain("15/11/2026");
  expect(text).toContain("Dep. Fulano (via assessor: Carlos)");
  expect(text).toContain("Quarta conversa");
  expect(text).toContain("Segunda conversa");
  expect(text).not.toContain("Primeira conversa");
});

test("falha de outra Casa aparece no e-mail", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const { sent, send } = outbox();
  await run(send, [{ house: "senado", error: "HTTP 503" }]);
  expect(sent[0].mail.text).toContain("Atenção: a leitura da pauta do Senado falhou hoje.");
});

test("todas as Casas falharam e nada a avisar: os administradores são avisados", async () => {
  const { sent, send } = outbox();
  const r = await run(send, [
    { house: "alrs", error: "HTTP 500" },
    { house: "camara", error: "HTTP 500" },
    { house: "senado", error: "timeout" },
  ]);
  expect(r).toEqual({ sent: 1, failed: 0 });
  expect(sent[0].to).toEqual(["ana@x.org"]);
  expect(sent[0].mail.subject).toBe("Leitura de pauta falhou hoje em todas as Casas");
  expect(sent[0].mail.text).toContain("Senado: timeout");
});

test("item lançado à mão também gera aviso", async () => {
  await addManualAgendaItem(db, ana, { billId, body: "Comissão de Finanças (ALRS)", startsAt: "2026-11-19T09:00:00-03:00" }, TODAY);
  const { sent, send } = outbox();
  expect(await run(send)).toEqual({ sent: 1, failed: 0 });
  expect(sent[0].mail.subject).toContain("Comissão de Finanças (ALRS)");
});

test("item cuja data já passou não gera aviso", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry({ startsAt: "2026-11-17T09:00:00-03:00" })] }) }), TODAY);
  const { send } = outbox();
  expect(await notifyAgenda(db, { sendMail: send, today: "2026-11-18", appUrl: APP, failures: [] })).toEqual({ sent: 0, failed: 0 });
});

test("deixar de acompanhar um projeto em pauta não gera aviso de retirada nem some como retirado", async () => {
  const { sent, send } = outbox();
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  await run(send);
  await db.update(bills).set({ tracked: false }).where(eq(bills.id, billId));
  expect(await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY)).toMatchObject({ removed: 0 });
  expect((await db.select().from(agendaItems))[0].status).toBe("scheduled");
  await run(send);
  expect(sent).toHaveLength(1);
});

test("falha de uma Casa sem nenhum aviso no dia: os administradores recebem o aviso de falha", async () => {
  const { sent, send } = outbox();
  const r = await run(send, [{ house: "camara", error: "Resposta inesperada da fonte oficial." }]);
  expect(r).toEqual({ sent: 1, failed: 0 });
  expect(sent[0].to).toEqual(["ana@x.org"]);
  expect(sent[0].mail.subject).toBe("Leitura de pauta falhou hoje: Câmara");
  expect(sent[0].mail.text).toContain("Câmara: Resposta inesperada da fonte oficial.");
});

test("falha de uma Casa num dia com aviso: a falha vai no aviso e não sai e-mail separado", async () => {
  await collectAgenda(db, sources({ camara: src({ ok: true, data: [entry()] }) }), TODAY);
  const { sent, send } = outbox();
  await run(send, [{ house: "senado", error: "HTTP 503" }]);
  expect(sent).toHaveLength(1);
  expect(sent[0].mail.text).toContain("Atenção: a leitura da pauta do Senado falhou hoje.");
});

test("item que saiu antes de qualquer aviso e voltou avisa como 'Em pauta', não 'De volta à pauta'", async () => {
  const s = sources({ camara: src({ ok: true, data: [entry()] }) });
  await collectAgenda(db, s, TODAY);
  const failing = vi.fn(async () => {
    throw new Error("SMTP fora do ar");
  });
  await run(failing); // ninguém soube que entrou
  await collectAgenda(db, sources({}), TODAY);
  const { sent, send } = outbox();
  await run(send); // saiu em silêncio
  await run(send); // e não fica pendente para sempre
  await collectAgenda(db, s, TODAY);
  await run(send);
  expect(sent.map((m) => m.mail.subject.split(":")[0])).toEqual(["Em pauta"]);
});
