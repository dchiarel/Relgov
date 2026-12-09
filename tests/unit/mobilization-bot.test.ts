import { describe, expect, test } from "vitest";
import { initialState, nextTurn, parseCommand, type BotState, type TurnContext } from "@/lib/mobilization/bot";

const TOPICS = [
  { id: "t1", name: "Tributos" },
  { id: "t2", name: "Turismo" },
  { id: "t3", name: "Varejo" },
];
const CONSENT = "Autorizo a Fecomércio-RS a me enviar alertas.";
const ctx = (over: Partial<TurnContext> = {}): TurnContext => ({ topics: TOPICS, consentText: CONSENT, ...over });
const at = (step: BotState["step"], data: BotState["data"] = {}, failedTries = 0): BotState => ({ step, data, failedTries });
const COMPANY = { cnpj: "11222333000181", company: { legalName: "Loja Exemplo Ltda", city: "Porto Alegre" } };

describe("comandos globais", () => {
  test("SAIR e AJUDA sem diferença de caixa, acento, espaço ou ponto final", () => {
    for (const t of ["SAIR", "sair", " Sair ", "sair.", "Saír!"]) expect(parseCommand(t)).toBe("sair");
    for (const t of ["AJUDA", "ajuda", "Ajuda?"]) expect(parseCommand(t)).toBe("ajuda");
    for (const t of ["sair agora", "1", ""]) expect(parseCommand(t)).toBeNull();
  });

  test("SAIR no meio do cadastro descadastra e encerra", () => {
    const r = nextTurn(at("email", { ...COMPANY, name: "Ana" }), "Sair", ctx());
    expect(r.effects).toEqual([{ kind: "unsubscribe" }]);
    expect(r.state).toEqual({ step: "fim", data: {}, failedTries: 0 });
    expect(r.replies).toHaveLength(1);
    expect(r.replies[0]).toMatch(/não vai mais receber/);
  });

  test("AJUDA explica e repete a pergunta, sem contar tentativa", () => {
    const s = at("nome", COMPANY, 1);
    const r = nextTurn(s, "ajuda", ctx());
    expect(r.state).toEqual(s);
    expect(r.effects).toEqual([]);
    expect(r.replies.join("\n")).toMatch(/SAIR/);
    expect(r.replies.at(-1)).toMatch(/seu nome/);
  });
});

describe("roteiro", () => {
  test("primeira mensagem recebe a saudação e o pedido de CNPJ", () => {
    const r = nextTurn(initialState(), "Oi", ctx());
    expect(r.state.step).toBe("cnpj");
    const text = r.replies.join("\n");
    expect(text).toMatch(/Fecomércio-RS/);
    expect(text).toMatch(/Representa\+/);
    expect(text).toMatch(/CNPJ/);
  });

  test("depois do fim, nova mensagem recomeça pela saudação", () => {
    const r = nextTurn(at("fim", COMPANY), "olá de novo", ctx());
    expect(r.state).toEqual({ step: "cnpj", data: {}, failedTries: 0 });
    expect(r.replies.join("\n")).toMatch(/Fecomércio-RS/);
  });

  test("CNPJ com dígito errado é recusado e continua em cnpj", () => {
    const r = nextTurn(at("cnpj"), "11.222.333/0001-82", ctx());
    expect(r.state.step).toBe("cnpj");
    expect(r.state.failedTries).toBe(1);
    expect(r.effects).toEqual([]);
    expect(r.replies[0]).toMatch(/^Esse CNPJ não parece válido/);
  });

  test("CNPJ válido pede a consulta; com o resultado pergunta se é a empresa", () => {
    const first = nextTurn(at("cnpj"), "11.222.333/0001-81", ctx());
    expect(first.effects).toEqual([{ kind: "lookup", cnpj: "11222333000181" }]);
    expect(first.replies).toEqual([]);
    expect(nextTurn(at("cnpj"), "o CNPJ é 11.222.333/0001-81", ctx()).effects).toEqual([{ kind: "lookup", cnpj: "11222333000181" }]);
    const second = nextTurn(at("cnpj"), "11.222.333/0001-81", ctx({ lookup: { legalName: "Loja Exemplo Ltda", city: "Porto Alegre" }, known: true }));
    expect(second.state.step).toBe("confirma_empresa");
    expect(second.state.data).toMatchObject({ cnpj: "11222333000181", known: true, company: { legalName: "Loja Exemplo Ltda" } });
    const text = second.replies.join("\n");
    expect(text).toMatch(/É esta empresa\?/);
    expect(text).toMatch(/Loja Exemplo Ltda/);
    expect(text).toMatch(/Porto Alegre/);
    expect(text).toMatch(/11\.222\.333\/0001-81/);
  });

  test("Receita fora do ar: pede a razão social e segue", () => {
    const r = nextTurn(at("cnpj"), "11222333000181", ctx({ lookup: null, known: false }));
    expect(r.state.step).toBe("razao_social");
    expect(r.replies.join("\n")).toMatch(/razão social/);
    const r2 = nextTurn(r.state, "Loja Exemplo Ltda", ctx());
    expect(r2.state.step).toBe("nome");
    expect(r2.state.data.company).toEqual({ legalName: "Loja Exemplo Ltda" });
  });

  test("CNPJ que a Receita não conhece: diz isso, pede a razão social e marca como não verificado", () => {
    const r = nextTurn(at("cnpj"), "11222333000181", ctx({ lookup: null, notFound: true, known: false }));
    expect(r.state.step).toBe("razao_social");
    expect(r.replies[0]).toMatch(/^Não encontrei esse CNPJ na Receita/);
    expect(r.state.data.unverified).toBe(true);
    const down = nextTurn(at("cnpj"), "11222333000181", ctx({ lookup: null, known: false }));
    expect(down.replies[0]).toMatch(/^Não consegui consultar esse CNPJ agora/);
    expect(down.state.data.unverified).toBe(true);
    expect(nextTurn(down.state, "Loja X", ctx()).state.data.unverified).toBe(true);
  });

  test("AJUDA mostra o contato da equipe quando configurado", () => {
    expect(nextTurn(at("nome"), "ajuda", ctx({ helpContact: "(51) 3000-0000" })).replies[0]).toMatch(/Contato da equipe: \(51\) 3000-0000/);
    expect(nextTurn(at("nome"), "ajuda", ctx()).replies[0]).not.toMatch(/Contato da equipe/);
  });

  test("não é a empresa: volta a pedir o CNPJ", () => {
    const r = nextTurn(at("confirma_empresa", COMPANY), "não", ctx());
    expect(r.state).toEqual({ step: "cnpj", data: {}, failedTries: 0 });
    expect(r.replies.join("\n")).toMatch(/CNPJ/);
  });

  test("roteiro completo com e-mail, temas e consentimento 1", () => {
    let s = at("confirma_empresa", COMPANY);
    const say = (text: string, c = ctx()) => {
      const r = nextTurn(s, text, c);
      s = r.state;
      return r;
    };
    expect(say("1").replies.join("\n")).toMatch(/seu nome/);
    expect(say("Ana Souza").replies.join("\n")).toMatch(/cargo/);
    expect(say("Diretora").replies.join("\n")).toMatch(/e-mail/);
    expect(say("email-ruim").replies[0]).toMatch(/e-mail não parece válido/);
    const temas = say("Ana@Loja.com.br").replies.join("\n");
    expect(temas).toMatch(/1 Tributos/);
    expect(temas).toMatch(/3 Varejo/);
    expect(say("1, 9").state.step).toBe("temas");
    const consent = say("1, 3").replies.join("\n");
    expect(consent.indexOf(CONSENT)).toBeGreaterThanOrEqual(0);
    expect(consent.indexOf(CONSENT)).toBeLessThan(consent.indexOf("1 Todos (WhatsApp, e-mail e notificação)"));
    expect(consent).toMatch(/2 Só WhatsApp/);
    expect(consent).toMatch(/3 Só e-mail/);
    const done = say("1");
    expect(done.effects).toEqual([{ kind: "save" }]);
    expect(s.step).toBe("fim");
    expect(s.data).toMatchObject({ name: "Ana Souza", role: "Diretora", email: "ana@loja.com.br", topicIds: ["t1", "t3"], consents: ["whatsapp", "email", "push"] });
    expect(done.replies.join("\n")).toMatch(/https:\/\/representa\.fecomercio-rs\.org\.br/);
  });

  test("consentimento 2 = só WhatsApp; 3 = só e-mail e a mensagem final diz e-mail", () => {
    const base = at("consentimento", { ...COMPANY, name: "Ana", email: "a@b.com" });
    expect(nextTurn(base, "2", ctx()).state.data.consents).toEqual(["whatsapp"]);
    const r3 = nextTurn(base, "3", ctx());
    expect(r3.state.data.consents).toEqual(["email"]);
    expect(r3.replies.join("\n")).toMatch(/por e-mail/);
  });

  test("sem e-mail: 3 não é oferecido nem aceito, e 1 não inclui e-mail", () => {
    let r = nextTurn(at("email", { ...COMPANY, name: "Ana" }), "pular", ctx({ topics: [] }));
    expect(r.state.step).toBe("consentimento");
    expect(r.replies.join("\n")).not.toMatch(/3 Só e-mail/);
    expect(nextTurn(r.state, "3", ctx()).state.step).toBe("consentimento");
    r = nextTurn(r.state, "1", ctx());
    expect(r.state.data.consents).toEqual(["whatsapp", "push"]);
  });

  test("sem temas ativos, pula a pergunta de temas", () => {
    const r = nextTurn(at("email", { ...COMPANY, name: "Ana" }), "a@b.com", ctx({ topics: [] }));
    expect(r.state.step).toBe("consentimento");
  });

  test("três respostas sem sentido viram atendimento humano", () => {
    let s = at("confirma_empresa", COMPANY);
    for (let i = 1; i <= 2; i++) {
      const r = nextTurn(s, "banana", ctx());
      expect(r.effects).toEqual([]);
      expect(r.state.failedTries).toBe(i);
      expect(r.replies[0]).toMatch(/É esta empresa/);
      s = r.state;
    }
    const r = nextTurn(s, "banana", ctx());
    expect(r.effects).toEqual([{ kind: "human" }]);
    expect(r.state.step).toBe("confirma_empresa");
    expect(r.replies.join("\n")).toMatch(/pessoa da nossa equipe/);
  });

  test("textos sem emoji", () => {
    const all = [
      ...nextTurn(initialState(), "oi", ctx()).replies,
      ...nextTurn(at("consentimento", { ...COMPANY, name: "A", email: "a@b.com" }), "1", ctx()).replies,
      ...nextTurn(at("nome"), "sair", ctx()).replies,
    ].join("\n");
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
