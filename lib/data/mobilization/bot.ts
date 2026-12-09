import { count, eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { companies, companyPeople, companyTopics, consentTexts, topics, waConversations, waMessages } from "@/db/schema";
import {
  CONSENT_TEXT_VERSION,
  confirmCompany,
  currentConsent,
  ensureConsentText,
  setConsent,
  unsubscribe,
  upsertCompany,
  addPerson,
  type Channel,
} from "@/lib/data/mobilization/companies";
import { initialState, nextTurn, parseCommand, TEXT, type BotCompany, type BotState, type BotStep, type Turn, type TurnContext } from "@/lib/mobilization/bot";
import { normalizePhone } from "@/lib/mobilization/ids";
import { lookupCnpj, type CnpjInfo } from "@/lib/mobilization/receita";
import { sendWhatsappText } from "@/lib/mobilization/senders/whatsapp";

/** Janela em que a Meta permite responder com texto livre, contada da última mensagem da pessoa. */
export const WINDOW_MS = 24 * 3600_000;
const CHANNELS: Channel[] = ["whatsapp", "email", "push"];

export const DEFAULT_TOPICS = ["Tributos", "Trabalho e emprego", "Turismo", "Varejo", "Serviços", "Meio ambiente", "Infraestrutura", "Saúde"];

/** Cadastra os temas padrão só quando não há tema nenhum (não ressuscita tema apagado pela equipe). */
export async function ensureDefaultTopics(db: Db): Promise<void> {
  const [{ n }] = await db.select({ n: count() }).from(topics);
  if (n > 0) return;
  await db
    .insert(topics)
    .values(DEFAULT_TOPICS.map((name) => ({ name })))
    .onConflictDoNothing();
}

export type InboundText = { from: string; id: string; text: string; at: Date };
export type BotDeps = {
  send: (phone: string, text: string) => Promise<void>;
  lookup: (cnpj: string) => Promise<CnpjInfo | null>;
  now: Date;
};

/** Dependências da rota do webhook; os testes trocam `send` e `lookup`. */
export const botRuntime = {
  async send(phone: string, text: string): Promise<void> {
    const r = await sendWhatsappText(phone, text);
    if (!r.ok) throw new Error(r.error);
  },
  lookup(cnpj: string): Promise<CnpjInfo | null> {
    return lookupCnpj(cnpj);
  },
  now(): Date {
    return new Date();
  },
};

const samePhone = (phone: string) => eq(companyPeople.phone, normalizePhone(phone) ?? phone);

async function activeTopics(db: Db): Promise<{ id: string; name: string }[]> {
  const rows = await db.select({ id: topics.id, name: topics.name }).from(topics).where(eq(topics.active, true));
  return rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Empresa já na base (`known`) ou, senão, a consulta à Receita (null se falhar). */
async function findCompany(db: Db, cnpj: string, deps: BotDeps): Promise<{ lookup: BotCompany | null; known: boolean }> {
  const [row] = await db.select({ legalName: companies.legalName, city: companies.city }).from(companies).where(eq(companies.cnpj, cnpj));
  if (row) return { lookup: { legalName: row.legalName, ...(row.city && { city: row.city }) }, known: true };
  const info = await deps.lookup(cnpj);
  if (!info) return { lookup: null, known: false };
  const { legalName, tradeName, city, uf, cnae } = info;
  return { lookup: { legalName, ...(tradeName && { tradeName }), ...(city && { city }), ...(uf && { uf }), ...(cnae && { cnae }) }, known: false };
}

/** Grava o cadastro concluído: empresa, pessoa, temas, consentimentos e confirmação. */
async function save(db: Db, phone: string, state: BotState, topicIds: Set<string>, now: Date): Promise<void> {
  const d = state.data;
  if (!d.cnpj || !d.company || !d.name || !d.consents) throw new Error("cadastro incompleto");
  const chosen = new Set(d.consents);
  await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const { id: companyId } = await upsertCompany(t, { cnpj: d.cnpj!, ...d.company!, origin: "whatsapp" });
    await t.update(companies).set({ pendingRepresentaSync: true }).where(eq(companies.id, companyId));
    // A pessoa (com telefone e e-mail) antes da confirmação: a regra de "contato em empresas demais" conta as pessoas.
    const personId = await addPerson(t, companyId, { name: d.name!, role: d.role, email: d.email, phone, origin: "whatsapp" });
    const ids = (d.topicIds ?? []).filter((id) => topicIds.has(id));
    if (ids.length) await t.insert(companyTopics).values(ids.map((topicId) => ({ companyId, topicId }))).onConflictDoNothing();
    for (const ch of CHANNELS) {
      if (chosen.has(ch)) await setConsent(t, personId, ch, true, "robo", CONSENT_TEXT_VERSION);
      // A escolha mais recente vale: canal que ficou de fora deixa de valer.
      else if (await currentConsent(t, personId, ch)) await setConsent(t, personId, ch, false, "robo", CONSENT_TEXT_VERSION);
    }
    await confirmCompany(t, companyId, { phone, ...(d.email && { email: d.email }) }, now);
  });
}

/**
 * Trata uma mensagem recebida: grava, abre a janela de 24 h, roda um turno do robô, aplica os efeitos
 * e responde (só com a janela aberta). Falha no envio fica no log e não desfaz o turno.
 */
export async function handleInbound(db: Db, msg: InboundText, deps: BotDeps): Promise<void> {
  const phone = msg.from;
  const now = deps.now;
  await db.insert(waMessages).values({ phone, direction: "in", waMessageId: msg.id, body: msg.text, at: msg.at }).onConflictDoNothing({ target: waMessages.waMessageId });

  const [conv] = await db.select().from(waConversations).where(eq(waConversations.phone, phone));
  const state: BotState = conv ? { step: conv.step as BotStep, data: (conv.data ?? {}) as BotState["data"], failedTries: conv.failedTries } : initialState();
  const opened = new Date(msg.at.getTime() + WINDOW_MS);
  const windowUntil = conv && conv.windowUntil > opened ? conv.windowUntil : opened;
  let needsHuman = conv?.needsHuman ?? false;

  await ensureDefaultTopics(db);
  await ensureConsentText(db);
  const topicList = await activeTopics(db);
  const [consent] = await db.select({ body: consentTexts.body }).from(consentTexts).where(eq(consentTexts.version, CONSENT_TEXT_VERSION));
  const ctx: TurnContext = { topics: topicList, consentText: consent.body };

  let turn: Turn;
  const cmd = parseCommand(msg.text);
  if (needsHuman && cmd !== "sair") {
    // A equipe responde pela tela de conversas; o robô só atende AJUDA e SAIR.
    turn = { state, replies: cmd === "ajuda" ? [TEXT.humanWaiting] : [], effects: [] };
  } else {
    turn = nextTurn(state, msg.text, ctx);
    const lookup = turn.effects.find((e) => e.kind === "lookup");
    if (lookup) turn = nextTurn(state, msg.text, { ...ctx, ...(await findCompany(db, lookup.cnpj, deps)) });
  }

  for (const effect of turn.effects) {
    if (effect.kind === "save") await save(db, phone, turn.state, new Set(topicList.map((t) => t.id)), now);
    else if (effect.kind === "human") needsHuman = true;
    else if (effect.kind === "unsubscribe") {
      needsHuman = false;
      const people = await db.select({ id: companyPeople.id }).from(companyPeople).where(samePhone(phone));
      for (const p of people) await unsubscribe(db, p.id, "todos", "descadastro");
    }
  }

  const row = { step: turn.state.step, data: turn.state.data, windowUntil, failedTries: turn.state.failedTries, needsHuman, updatedAt: now };
  await db.insert(waConversations).values({ phone, ...row }).onConflictDoUpdate({ target: waConversations.phone, set: row });

  if (now >= windowUntil) return; // mensagem atrasada: a janela já fechou; o robô nunca escreve primeiro.
  for (const [i, text] of turn.replies.entries()) {
    try {
      await deps.send(phone, text);
    } catch (err) {
      console.error("Robô do WhatsApp: falha ao responder.", err instanceof Error ? err.message : String(err));
      return;
    }
    // Um milissegundo entre as respostas do mesmo turno, para a ordem da conversa não empatar.
    await db.insert(waMessages).values({ phone, direction: "out", body: text, at: new Date(now.getTime() + i) });
  }
}

/** Para a rota: trata as mensagens novas uma a uma, na ordem; erro numa não impede as outras. */
export async function handleInboundBatch(db: Db, messages: InboundText[]): Promise<void> {
  const ordered = [...messages].sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const m of ordered) {
    try {
      await handleInbound(db, m, { send: (p, t) => botRuntime.send(p, t), lookup: (c) => botRuntime.lookup(c), now: botRuntime.now() });
    } catch (err) {
      console.error("Robô do WhatsApp: falha ao tratar a mensagem.", err instanceof Error ? err.message : String(err));
    }
  }
}
