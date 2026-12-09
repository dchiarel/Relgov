// Robô de cadastro pelo WhatsApp: máquina de estados pura (sem banco nem rede).
import type { Channel } from "@/lib/data/mobilization/companies";
import { formatCnpj, normalizeCnpj } from "@/lib/mobilization/ids";

export const PWA_URL = "https://representa.fecomercio-rs.org.br";

// --- Textos do robô -------------------------------------------------------------------------
export const TEXT = {
  greeting:
    "Olá! Este é o canal de WhatsApp do RelGov e do Representa+, da Fecomércio-RS. " +
    "Por aqui você cadastra sua empresa para receber alertas sobre projetos de lei que afetam o setor.",
  askCnpj: "Para começar, envie o CNPJ da empresa.",
  cnpjInvalid: "Esse CNPJ não parece válido. Confira os 14 números e envie de novo.",
  askCnpjAgain: "Certo. Envie o CNPJ correto da empresa.",
  confirmCompany: (legalName: string, city: string | undefined, cnpj: string) =>
    `É esta empresa?\n${legalName}${city ? ` (${city})` : ""}\nCNPJ ${formatCnpj(cnpj)}\n\nResponda 1 para sim ou 2 para não.`,
  lookupFailed: "Não consegui consultar esse CNPJ agora. Qual é a razão social da empresa?",
  notFound: "Não encontrei esse CNPJ na Receita. Qual é a razão social da empresa?",
  askLegalName: "Qual é a razão social da empresa?",
  askName: "Qual é o seu nome?",
  askRole: "Qual é o seu cargo na empresa? Se preferir não informar, responda PULAR.",
  askEmail: "Qual é o seu e-mail? Se preferir não informar, responda PULAR.",
  emailInvalid: "Esse e-mail não parece válido. Envie de novo ou responda PULAR.",
  askTopics: (list: string) =>
    `Quais temas interessam à empresa? Responda com os números separados por vírgula, por exemplo 1, 3.\n\n${list}`,
  askConsent: (consentText: string, withEmail: boolean) =>
    `${consentText}\n\nComo você quer receber os alertas?\n` +
    (withEmail
      ? "1 Todos (WhatsApp, e-mail e notificação)\n2 Só WhatsApp\n3 Só e-mail"
      : "1 Todos (WhatsApp e notificação)\n2 Só WhatsApp"),
  notUnderstood: "Não entendi.",
  done: (how: string) =>
    `Pronto, cadastro concluído. Você vai receber os alertas ${how}. ` +
    `Acompanhe os projetos em ${PWA_URL}\n\nPara deixar de receber, responda SAIR a qualquer momento.`,
  help:
    "Este canal cadastra sua empresa para receber alertas da Fecomércio-RS sobre projetos de lei. " +
    "Responda às perguntas para concluir o cadastro. Para deixar de receber mensagens, responda SAIR.",
  contact: (c: string) => `Contato da equipe: ${c}`,
  emailTaken: "O e-mail informado já está no cadastro de outra pessoa da empresa, por isso não foi usado no seu.",
  doneNoChannel: "Pronto, cadastro registrado, mas sem um canal para os alertas. Para recebê-los pelo WhatsApp, escreva aqui de novo.",
  human: "Não consegui entender. Uma pessoa da nossa equipe vai responder aqui em breve.",
  humanWaiting: "Uma pessoa da nossa equipe vai responder aqui em breve. Para deixar de receber mensagens, responda SAIR.",
  bye: "Pronto, você não vai mais receber nossas mensagens pelo WhatsApp. Se mudar de ideia, é só escrever aqui de novo.",
} as const;

// --- Tipos ----------------------------------------------------------------------------------
export type BotStep = "inicio" | "cnpj" | "confirma_empresa" | "razao_social" | "nome" | "cargo" | "email" | "temas" | "consentimento" | "fim";

export type BotCompany = { legalName: string; city?: string; tradeName?: string; uf?: string; cnae?: string };

export type BotState = {
  step: BotStep;
  data: {
    cnpj?: string;
    company?: BotCompany;
    known?: boolean;
    name?: string;
    role?: string;
    email?: string;
    topicIds?: string[];
    consents?: Channel[];
    /** A Receita não confirmou o CNPJ (não encontrado ou fora do ar): empresa nova vai para conferência. */
    unverified?: boolean;
  };
  failedTries: number;
};

export type BotEffect = { kind: "lookup"; cnpj: string } | { kind: "save" } | { kind: "unsubscribe" } | { kind: "human" };

export type TurnContext = {
  topics: { id: string; name: string }[];
  /** Texto de consentimento vigente, mostrado antes das opções. */
  consentText: string;
  /** undefined = ainda não consultado; null = consulta falhou. */
  lookup?: BotCompany | null;
  /** O CNPJ já está na nossa base. */
  known?: boolean;
  /** Com `lookup: null`: a Receita respondeu que não conhece o CNPJ (senão, estava fora do ar). */
  notFound?: boolean;
  /** Contato da equipe mostrado no AJUDA. */
  helpContact?: string;
};

export type Turn = { state: BotState; replies: string[]; effects: BotEffect[] };

/** Tentativas sem resposta reconhecida, na mesma pergunta, antes de chamar uma pessoa. */
export const MAX_FAILED_TRIES = 3;

export const initialState = (): BotState => ({ step: "inicio", data: {}, failedTries: 0 });

// --- Leitura das respostas ------------------------------------------------------------------
/** Minúsculas, sem acento, sem espaço nas pontas nem pontuação final. */
export function simplify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[.!?,;:]+$/, "")
    .trim();
}

export function parseCommand(text: string): "sair" | "ajuda" | null {
  const s = simplify(text);
  return s === "sair" || s === "ajuda" ? s : null;
}

const YES = new Set(["1", "sim", "s", "isso", "e", "e sim", "correto", "certo"]);
const NO = new Set(["2", "nao", "n", "nao e"]);
const SKIP = new Set(["pular", "pula", "pulo"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const hasLetter = (s: string) => /\p{L}/u.test(s);

/** "1, 3" -> [0, 2] (índices); null se algum número não estiver na lista. */
function parseTopicNumbers(text: string, n: number): number[] | null {
  const parts = text.split(/[\s,;e]+/).filter(Boolean);
  if (!parts.length || !parts.every((p) => /^\d+$/.test(p))) return null;
  const nums = [...new Set(parts.map(Number))];
  if (nums.some((x) => x < 1 || x > n)) return null;
  return nums.sort((a, b) => a - b).map((x) => x - 1);
}

// --- Perguntas ------------------------------------------------------------------------------
function question(state: BotState, ctx: TurnContext): string {
  const d = state.data;
  switch (state.step) {
    case "inicio":
    case "fim":
    case "cnpj":
      return TEXT.askCnpj;
    case "confirma_empresa":
      return TEXT.confirmCompany(d.company?.legalName ?? "", d.company?.city, d.cnpj ?? "");
    case "razao_social":
      return TEXT.askLegalName;
    case "nome":
      return TEXT.askName;
    case "cargo":
      return TEXT.askRole;
    case "email":
      return TEXT.askEmail;
    case "temas":
      return TEXT.askTopics(ctx.topics.map((t, i) => `${i + 1} ${t.name}`).join("\n"));
    case "consentimento":
      return TEXT.askConsent(ctx.consentText, !!d.email);
  }
}

/** Avança para `step` e devolve a pergunta dele. */
function go(step: BotStep, data: BotState["data"], ctx: TurnContext, before: string[] = []): Turn {
  const state: BotState = { step, data, failedTries: 0 };
  // Uma mensagem por turno: o texto anterior e a pergunta seguem juntos.
  return { state, replies: [[...before, question(state, ctx)].join("\n\n")], effects: [] };
}

/** Avança para `step` com uma mensagem própria no lugar da pergunta padrão. */
const reply = (step: BotStep, data: BotState["data"], message: string): Turn => ({ state: { step, data, failedTries: 0 }, replies: [message], effects: [] });

/** Depois do e-mail: temas, se houver algum ativo; senão, direto ao consentimento. */
const afterEmail = (data: BotState["data"], ctx: TurnContext) => go(ctx.topics.length ? "temas" : "consentimento", data, ctx);

function notUnderstood(state: BotState, ctx: TurnContext, message?: string): Turn {
  const failedTries = state.failedTries + 1;
  if (failedTries >= MAX_FAILED_TRIES) {
    return { state: { ...state, failedTries: 0 }, replies: [TEXT.human], effects: [{ kind: "human" }] };
  }
  return { state: { ...state, failedTries }, replies: [message ?? `${TEXT.notUnderstood} ${question(state, ctx)}`], effects: [] };
}

const CONSENT_DONE: Record<string, string> = {
  "whatsapp,email,push": "por WhatsApp, e-mail e notificação no celular",
  "whatsapp,push": "por WhatsApp e notificação no celular",
  whatsapp: "por WhatsApp",
  email: "por e-mail",
};

/** Mensagem final conforme os canais que de fato valeram. */
export function doneText(consents: Channel[]): string {
  return consents.length ? TEXT.done(CONSENT_DONE[consents.join(",")] ?? "pelos canais escolhidos") : TEXT.doneNoChannel;
}

export const helpText = (contact?: string) => (contact ? `${TEXT.help}\n\n${TEXT.contact(contact)}` : TEXT.help);

// --- Turno ----------------------------------------------------------------------------------
export function nextTurn(state: BotState, text: string, ctx: TurnContext): Turn {
  const cmd = parseCommand(text);
  if (cmd === "sair") return { state: { step: "fim", data: {}, failedTries: 0 }, replies: [TEXT.bye], effects: [{ kind: "unsubscribe" }] };
  if (cmd === "ajuda") {
    const help = helpText(ctx.helpContact);
    if (state.step === "inicio" || state.step === "fim") return go("cnpj", {}, ctx, [help]);
    return { state, replies: [`${help}\n\n${question(state, ctx)}`], effects: [] };
  }

  const raw = text.trim();
  const s = simplify(text);
  const d = state.data;

  switch (state.step) {
    case "inicio":
    case "fim":
      return go("cnpj", {}, ctx, [TEXT.greeting]);

    case "cnpj": {
      const cnpj = normalizeCnpj(raw);
      if (!cnpj) return notUnderstood(state, ctx, TEXT.cnpjInvalid);
      if (ctx.lookup === undefined) return { state: { ...state, data: { cnpj } }, replies: [], effects: [{ kind: "lookup", cnpj }] };
      if (ctx.lookup === null) return reply("razao_social", { cnpj, known: false, unverified: true }, ctx.notFound ? TEXT.notFound : TEXT.lookupFailed);
      return go("confirma_empresa", { cnpj, company: ctx.lookup, known: !!ctx.known }, ctx);
    }

    case "confirma_empresa":
      if (YES.has(s)) return go("nome", d, ctx);
      if (NO.has(s)) return reply("cnpj", {}, TEXT.askCnpjAgain);
      return notUnderstood(state, ctx);

    case "razao_social":
      if (raw.length < 2 || raw.length > 200 || !hasLetter(raw)) return notUnderstood(state, ctx);
      return go("nome", { ...d, company: { legalName: raw } }, ctx);

    case "nome":
      if (raw.length < 2 || raw.length > 120 || !hasLetter(raw)) return notUnderstood(state, ctx);
      return go("cargo", { ...d, name: raw }, ctx);

    case "cargo":
      if (SKIP.has(s)) return go("email", { ...d, role: undefined }, ctx);
      if (raw.length > 120 || !hasLetter(raw)) return notUnderstood(state, ctx);
      return go("email", { ...d, role: raw }, ctx);

    case "email":
      if (SKIP.has(s)) return afterEmail({ ...d, email: undefined }, ctx);
      if (raw.length > 254 || !EMAIL_RE.test(raw)) return notUnderstood(state, ctx, TEXT.emailInvalid);
      return afterEmail({ ...d, email: raw.toLowerCase() }, ctx);

    case "temas": {
      const idx = parseTopicNumbers(s, ctx.topics.length);
      if (!idx) return notUnderstood(state, ctx);
      return go("consentimento", { ...d, topicIds: idx.map((i) => ctx.topics[i].id) }, ctx);
    }

    case "consentimento": {
      const withEmail = !!d.email;
      let consents: Channel[] | null = null;
      if (s === "1") consents = withEmail ? ["whatsapp", "email", "push"] : ["whatsapp", "push"];
      else if (s === "2") consents = ["whatsapp"];
      else if (s === "3" && withEmail) consents = ["email"];
      if (!consents) return notUnderstood(state, ctx);
      return {
        state: { step: "fim", data: { ...d, consents }, failedTries: 0 },
        replies: [doneText(consents)],
        effects: [{ kind: "save" }],
      };
    }
  }
}
