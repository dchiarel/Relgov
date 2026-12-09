import { after } from "next/server";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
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
import { doneText, initialState, nextTurn, parseCommand, TEXT, type BotCompany, type BotState, type BotStep, type Turn, type TurnContext } from "@/lib/mobilization/bot";
import { normalizePhone } from "@/lib/mobilization/ids";
import { lookupCnpjDetailed, type CnpjLookup } from "@/lib/mobilization/receita";
import { sendWhatsappText } from "@/lib/mobilization/senders/whatsapp";
import type { SendResult } from "@/lib/mobilization/channels";
import type { User } from "@/lib/auth/types";

/** Janela em que a Meta permite responder com texto livre, contada da última mensagem da pessoa. */
export const WINDOW_MS = 24 * 3600_000;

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
  lookup: (cnpj: string) => Promise<CnpjLookup>;
  now: Date;
};

/** Dependências da rota do webhook; os testes trocam `send`, `lookup` e `schedule`. */
export const botRuntime = {
  /** Roda o trabalho depois de a resposta sair (a Meta quer o 200 logo). */
  schedule(task: () => Promise<unknown>): void {
    after(task);
  },
  async send(phone: string, text: string): Promise<void> {
    const r = await sendWhatsappText(phone, text);
    if (!r.ok) throw new Error(r.error);
  },
  lookup(cnpj: string): Promise<CnpjLookup> {
    return lookupCnpjDetailed(cnpj);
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

/** Empresa já na base (`known`) ou, senão, a consulta à Receita (null se não encontrou ou falhou). */
async function findCompany(db: Db, cnpj: string, deps: BotDeps): Promise<{ lookup: BotCompany | null; known: boolean; notFound?: boolean }> {
  const [row] = await db.select({ legalName: companies.legalName, city: companies.city }).from(companies).where(eq(companies.cnpj, cnpj));
  if (row) return { lookup: { legalName: row.legalName, ...(row.city && { city: row.city }) }, known: true };
  const r = await deps.lookup(cnpj);
  if (r.kind !== "ok") return { lookup: null, known: false, notFound: r.kind === "not_found" };
  const { legalName, tradeName, city, uf, cnae } = r.info;
  return { lookup: { legalName, ...(tradeName && { tradeName }), ...(city && { city }), ...(uf && { uf }), ...(cnae && { cnae }) }, known: false };
}

/** Situações em que o robô não confirma sozinho: a equipe decide. */
const HELD = new Set(["em_conferencia", "descadastrado"]);

/**
 * Grava o cadastro concluído: empresa, pessoa, temas, consentimentos e confirmação.
 * Devolve os canais que de fato valeram e se o e-mail digitado foi descartado (era de outra pessoa).
 */
async function save(db: Db, phone: string, state: BotState, topicIds: Set<string>, now: Date): Promise<{ consents: Channel[]; emailDropped: boolean }> {
  const d = state.data;
  if (!d.cnpj || !d.company || !d.name || !d.consents) throw new Error("cadastro incompleto");
  const [prior] = await db.select({ status: companies.status, origin: companies.origin }).from(companies).where(eq(companies.cnpj, d.cnpj));
  const { id: companyId, created } = await upsertCompany(db, { cnpj: d.cnpj, ...d.company, origin: "whatsapp" });
  // Empresa nova sem confirmação da Receita, ou que a equipe já tinha posto em conferência/descadastrado: conferência.
  const review = (created && !!d.unverified) || (!!prior && HELD.has(prior.status));
  const origin = prior?.origin ?? "whatsapp";
  // Empresa do robô em conferência só vai ao Representa+ quando a equipe aprovar (reviewCompany).
  if (!(review && origin === "whatsapp")) await db.update(companies).set({ pendingRepresentaSync: true }).where(eq(companies.id, companyId));

  // A pessoa (com telefone e e-mail) antes da confirmação: a regra de "contato em empresas demais" conta as pessoas.
  // Só o telefone (verificado pela Meta) identifica a pessoa; e-mail de outra pessoa da empresa não é usado.
  const personId = await addPerson(db, companyId, { name: d.name, role: d.role, email: d.email, phone, origin: "whatsapp" }, { matchBy: "phone" });
  const [person] = await db.select({ email: companyPeople.email }).from(companyPeople).where(eq(companyPeople.id, personId));
  const emailOk = !!d.email && person.email === d.email;

  const ids = (d.topicIds ?? []).filter((id) => topicIds.has(id));
  if (ids.length) await db.insert(companyTopics).values(ids.map((topicId) => ({ companyId, topicId }))).onConflictDoNothing();

  // Só mexe nos canais oferecidos nesta conversa: o e-mail só entra se foi informado e gravado.
  const offered: Channel[] = emailOk ? ["whatsapp", "email", "push"] : ["whatsapp", "push"];
  const chosen = d.consents.filter((ch) => offered.includes(ch));
  for (const ch of offered) {
    if (chosen.includes(ch)) await setConsent(db, personId, ch, true, "robo", CONSENT_TEXT_VERSION);
    // A escolha mais recente vale: canal oferecido e não escolhido deixa de valer.
    else if (await currentConsent(db, personId, ch)) await setConsent(db, personId, ch, false, "robo", CONSENT_TEXT_VERSION);
  }
  await confirmCompany(db, companyId, { phone, ...(emailOk && { email: d.email }) }, now, { review });
  return { consents: chosen, emailDropped: !!d.email && !emailOk };
}

/**
 * Trata uma mensagem recebida: grava, abre a janela de 24 h, roda um turno do robô, aplica os efeitos
 * e responde (só com a janela aberta). O turno corre numa transação com trava por telefone; os envios,
 * fora dela. Se a resposta não saiu (falha no envio ou janela fechada), a conversa volta ao passo anterior:
 * a próxima mensagem recebe a mesma pergunta, e nada é respondido a uma pergunta que a pessoa não viu
 * (em especial, o consentimento). Cadastro gravado e SAIR ficam: já valeram.
 */
export async function handleInbound(db: Db, msg: InboundText, deps: BotDeps): Promise<void> {
  const phone = msg.from;
  const now = deps.now;
  await db.insert(waMessages).values({ phone, direction: "in", waMessageId: msg.id, body: msg.text, at: msg.at }).onConflictDoNothing({ target: waMessages.waMessageId });
  await ensureDefaultTopics(db);
  await ensureConsentText(db);
  const helpContact = process.env.MOB_HELP_CONTACT?.trim() || undefined;

  const { replies, windowUntil, previous, committed } = await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    // Uma conversa por vez para o mesmo telefone (até o fim da transação).
    await t.execute(sql`select pg_advisory_xact_lock(hashtext(${phone}))`);
    const [conv] = await t.select().from(waConversations).where(eq(waConversations.phone, phone));
    const state: BotState = conv ? { step: conv.step as BotStep, data: (conv.data ?? {}) as BotState["data"], failedTries: conv.failedTries } : initialState();
    const opened = new Date(msg.at.getTime() + WINDOW_MS);
    const windowUntil = conv && conv.windowUntil > opened ? conv.windowUntil : opened;
    let needsHuman = conv?.needsHuman ?? false;

    const topicList = await activeTopics(t);
    const [consent] = await t.select({ body: consentTexts.body }).from(consentTexts).where(eq(consentTexts.version, CONSENT_TEXT_VERSION));
    const ctx: TurnContext = { topics: topicList, consentText: consent.body, helpContact };

    let turn: Turn;
    const cmd = parseCommand(msg.text);
    if (needsHuman && cmd !== "sair") {
      // A equipe responde pela tela de conversas; o robô só atende AJUDA e SAIR.
      const waiting = helpContact ? `${TEXT.humanWaiting}\n\n${TEXT.contact(helpContact)}` : TEXT.humanWaiting;
      turn = { state, replies: cmd === "ajuda" ? [waiting] : [], effects: [] };
    } else {
      turn = nextTurn(state, msg.text, ctx);
      const lookup = turn.effects.find((e) => e.kind === "lookup");
      if (lookup) turn = nextTurn(state, msg.text, { ...ctx, ...(await findCompany(t, lookup.cnpj, deps)) });
    }

    let replies = turn.replies;
    for (const effect of turn.effects) {
      if (effect.kind === "save") {
        const saved = await save(t, phone, turn.state, new Set(topicList.map((x) => x.id)), now);
        if (saved.emailDropped) replies = [`${TEXT.emailTaken}\n\n${doneText(saved.consents)}`];
      } else if (effect.kind === "human") needsHuman = true;
      else if (effect.kind === "unsubscribe") {
        needsHuman = false;
        // SAIR no WhatsApp vale para o WhatsApp (por pessoa e canal), em todas as linhas com este telefone.
        const people = await t.select({ id: companyPeople.id }).from(companyPeople).where(samePhone(phone));
        for (const p of people) await unsubscribe(t, p.id, "whatsapp", "descadastro");
      }
    }

    const row = { step: turn.state.step, data: turn.state.data, windowUntil, failedTries: turn.state.failedTries, needsHuman, updatedAt: now };
    await t.insert(waConversations).values({ phone, ...row }).onConflictDoUpdate({ target: waConversations.phone, set: row });
    const committed = turn.effects.some((e) => e.kind === "save" || e.kind === "unsubscribe");
    return { replies, windowUntil, previous: state, committed };
  });

  // Mensagem atrasada: a janela já fechou; o robô nunca escreve primeiro.
  let delivered = now < windowUntil;
  if (delivered) {
    for (const [i, text] of replies.entries()) {
      try {
        await deps.send(phone, text);
      } catch (err) {
        console.error("Robô do WhatsApp: falha ao responder.", err instanceof Error ? err.message : String(err));
        delivered = false;
        break;
      }
      // Um milissegundo entre as respostas do mesmo turno, para a ordem da conversa não empatar.
      await db.insert(waMessages).values({ phone, direction: "out", body: text, at: new Date(now.getTime() + i) });
    }
  }
  if (!delivered && replies.length && !committed) {
    // Só desfaz o passo gravado por este turno (outra mensagem pode já ter avançado a conversa).
    await db
      .update(waConversations)
      .set({ step: previous.step, data: previous.data, failedTries: previous.failedTries })
      .where(and(eq(waConversations.phone, phone), eq(waConversations.updatedAt, now)));
  }
}

/** Erro inesperado ao tratar a mensagem: a conversa fica marcada para a equipe (criada, se ainda não existe). */
async function flagForTeam(db: Db, m: InboundText): Promise<void> {
  const now = new Date();
  const windowUntil = new Date(m.at.getTime() + WINDOW_MS);
  await db
    .insert(waConversations)
    .values({ phone: m.from, step: "inicio", data: {}, windowUntil, needsHuman: true, updatedAt: now })
    .onConflictDoUpdate({
      target: waConversations.phone,
      set: { needsHuman: true, updatedAt: now, windowUntil: sql`greatest(${waConversations.windowUntil}, ${windowUntil})` },
    });
}

/** Para a rota: trata as mensagens novas uma a uma, na ordem; erro numa não impede as outras. */
export async function handleInboundBatch(db: Db, messages: InboundText[]): Promise<void> {
  const ordered = [...messages].sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const m of ordered) {
    try {
      await handleInbound(db, m, { send: (p, t) => botRuntime.send(p, t), lookup: (c) => botRuntime.lookup(c), now: botRuntime.now() });
    } catch (err) {
      console.error("Robô do WhatsApp: falha ao tratar a mensagem.", err instanceof Error ? err.message : String(err));
      try {
        await flagForTeam(db, m);
      } catch (e) {
        console.error("Robô do WhatsApp: não foi possível marcar a conversa para a equipe.", e instanceof Error ? e.message : String(e));
      }
    }
  }
}

export type ReplyDeps = {
  send: (to: string, body: string) => Promise<SendResult>;
  now: () => Date;
};
export type ReplyResult = { ok: true } | { ok: false; reason: "janela_fechada" | "falha" | "vazia" | "nao_aguarda" };

/** Tamanho máximo da resposta da equipe (o WhatsApp aceita 4096 caracteres de texto). */
export const MAX_REPLY = 4000;

/**
 * Resposta da equipe a uma conversa que aguarda a equipe, em texto livre. Só sai com a janela de 24 h aberta
 * (a Meta não aceita texto livre fora dela). Falha do envio volta como "falha", sem o texto da Meta.
 */
export async function replyInWindow(
  db: Db,
  phone: string,
  text: string,
  user: User,
  deps: ReplyDeps = { send: (to, body) => sendWhatsappText(to, body), now: () => new Date() },
): Promise<ReplyResult> {
  const body = text.replace(/\r\n/g, "\n").trim();
  if (!body || body.length > MAX_REPLY) return { ok: false, reason: "vazia" };
  const [conv] = await db
    .select({ windowUntil: waConversations.windowUntil, needsHuman: waConversations.needsHuman })
    .from(waConversations)
    .where(eq(waConversations.phone, phone));
  const now = deps.now();
  // Só conversa que pediu a equipe: a equipe não fala por cima do robô.
  if (conv && !conv.needsHuman) return { ok: false, reason: "nao_aguarda" };
  if (!conv || conv.windowUntil <= now) return { ok: false, reason: "janela_fechada" };
  let res: SendResult;
  try {
    res = await deps.send(phone, body);
  } catch (err) {
    res = { ok: false, permanent: false, error: err instanceof Error ? err.message : String(err) };
  }
  if (!res.ok) {
    // O detalhe fica só no log do servidor; a tela mostra uma mensagem simples.
    console.error(`WhatsApp: a resposta de ${user.email} não saiu.`, res.error);
    return { ok: false, reason: "falha" };
  }
  await db.insert(waMessages).values({ phone, direction: "out", body, at: now });
  await db.update(waConversations).set({ updatedAt: now }).where(eq(waConversations.phone, phone));
  return { ok: true };
}

/** A equipe deu a conversa por resolvida: o robô volta a atender e as tentativas zeram. */
export async function resolveConversation(db: Db, phone: string): Promise<void> {
  await db.update(waConversations).set({ needsHuman: false, failedTries: 0 }).where(eq(waConversations.phone, phone));
}

export type WaitingConversation = {
  phone: string;
  windowUntil: Date;
  updatedAt: Date;
  personName: string | null;
  companyName: string | null;
  messages: { id: string; direction: "in" | "out"; body: string; at: Date }[];
};

/** Conversas que pedem a equipe, da mais antiga para a mais recente, com as últimas mensagens de cada uma. */
export async function listWaitingConversations(db: Db, opts: { limit?: number; messages?: number } = {}): Promise<WaitingConversation[]> {
  const convs = await db
    .select({ phone: waConversations.phone, windowUntil: waConversations.windowUntil, updatedAt: waConversations.updatedAt })
    .from(waConversations)
    .where(eq(waConversations.needsHuman, true))
    .orderBy(asc(waConversations.updatedAt))
    .limit(opts.limit ?? 20);
  const out: WaitingConversation[] = [];
  for (const c of convs) {
    const msgs = await db
      .select({ id: waMessages.id, direction: waMessages.direction, body: waMessages.body, at: waMessages.at })
      .from(waMessages)
      .where(eq(waMessages.phone, c.phone))
      .orderBy(desc(waMessages.at), desc(waMessages.id))
      .limit(opts.messages ?? 6);
    const [who] = await db
      .select({ name: companyPeople.name, company: companies.legalName })
      .from(companyPeople)
      .innerJoin(companies, eq(companies.id, companyPeople.companyId))
      .where(samePhone(c.phone))
      .orderBy(asc(companyPeople.createdAt))
      .limit(1);
    out.push({
      ...c,
      personName: who?.name ?? null,
      companyName: who?.company ?? null,
      messages: msgs.reverse().map((m) => ({ ...m, direction: m.direction as "in" | "out" })),
    });
  }
  return out;
}
