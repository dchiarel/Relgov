// Dados FICTÍCIOS da mobilização para a base de demonstração: empresas "[DEMO]", e-mails @exemplo.invalid (domínio
// reservado: nada chega a ninguém) e telefones +55 51 90000-0xxx. Repetível: rodar de novo não duplica nada (a pessoa
// é achada pelo telefone, e uma base montada com os e-mails antigos @exemplo.com.br passa para o domínio novo).
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import {
  billInterests,
  bills,
  companies,
  companyPeople,
  companyTopics,
  consents,
  deliveries,
  dispatches,
  messageTemplates,
  topics,
  users,
  waConversations,
  waMessages,
} from "@/db/schema";
import { CONSENT_TEXT_VERSION, REPRESENTA_TERMS_VERSION, addPerson, ensureConsentText, ensureRepresentaTermsText, upsertCompany, type Channel, type ConsentSource, type Status } from "@/lib/data/mobilization/companies";
import { normalizeCnpj } from "@/lib/mobilization/ids";
import { seedDefaultTemplates } from "@/lib/data/mobilization/templates";
import type { User } from "@/lib/auth/types";

export const DEMO_DB_URL = "pglite:./.data/demo";

/**
 * Motivo para NÃO montar a demonstração nesta base, ou null se pode.
 * Sem DEMO_MODE=1, só na base de demonstração e só se ela não tiver empresas de outra origem.
 */
export async function demoRefusal(db: Db, env: { DEMO_MODE?: string; DATABASE_URL?: string }): Promise<string | null> {
  if (env.DEMO_MODE === "1") return null;
  if (env.DATABASE_URL !== DEMO_DB_URL) {
    return `Por segurança, a demonstração da mobilização só roda na base de demonstração (${DEMO_DB_URL}) ou com DEMO_MODE=1.`;
  }
  const n = await db.$count(companies, ne(companies.origin, "demonstracao"));
  if (n > 0) return `A base tem ${n} empresa(s) de outra origem; a demonstração não mistura dados fictícios com dados reais (use DEMO_MODE=1 se for mesmo uma base de teste).`;
  return null;
}

const DAY = 86_400_000;
const NAMES = [
  "Mercado Bom Preço", "Farmácia Saúde Viva", "Restaurante Sabor Gaúcho", "Hotel Serra Azul", "Loja Casa & Cia",
  "Padaria Pão Quente", "Livraria Página Um", "Ótica Visão Clara", "Pousada Vale Verde", "Auto Peças Rodovia",
  "Confeitaria Doce Lar", "Agência Viaje Bem", "Papelaria Traço Fino", "Calçados Passo Firme", "Pet Shop Amigo Fiel",
  "Floricultura Jardim", "Material de Construção Alicerce", "Eletrônicos Conecta", "Moda Estação", "Açougue Boi na Brasa",
  "Distribuidora Norte Sul", "Churrascaria Fogo de Chão Exemplo", "Hostel Centro Histórico", "Academia Corpo em Forma", "Barbearia Navalha",
  "Supermercado Família", "Joalheria Brilho", "Sorveteria Gelato", "Lavanderia Roupa Limpa", "Brechó Segunda Vida",
  "Cafeteria Grão Nobre", "Imobiliária Chave Certa", "Bicicletaria Pedal", "Vinícola Encosta", "Escola de Idiomas Fala Fácil",
  "Clínica Veterinária Bicho Bom", "Armazém Colonial", "Gráfica Impressão Rápida", "Loja de Móveis Aconchego", "Turismo Rota das Hortênsias",
];
const CITIES: [string, string][] = [
  ["Porto Alegre", "RS"], ["Caxias do Sul", "RS"], ["Pelotas", "RS"], ["Santa Maria", "RS"], ["Gramado", "RS"],
  ["Passo Fundo", "RS"], ["Novo Hamburgo", "RS"], ["Bento Gonçalves", "RS"], ["Santa Cruz do Sul", "RS"], ["Canoas", "RS"],
];
const PEOPLE = ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio", "Gabriela", "Henrique", "Isabel", "João", "Karina", "Lucas", "Marta", "Nelson", "Olívia", "Paulo"];
const SURNAMES = ["Exemplo", "Fictício", "Demonstração", "Modelo"];
const TOPICS = ["Tributação", "Relações de trabalho", "Turismo", "Varejo", "Serviços"];
const SHARED_PHONE = "5551900000900";
const CONVERSATION_PHONE = "5551900000950";

/** CNPJ com dígitos verificadores válidos a partir de 12 dígitos. */
function cnpjFrom(base12: string): string {
  for (let a = 0; a <= 9; a++) for (let b = 0; b <= 9; b++) if (normalizeCnpj(`${base12}${a}${b}`)) return `${base12}${a}${b}`;
  throw new Error(`sem CNPJ válido para ${base12}`);
}
const pad = (n: number, w: number) => String(n).padStart(w, "0");
const phoneOf = (n: number) => `555190000${pad(n, 4)}`; // +55 51 90000-0nnn

type PlanPerson = { name: string; role: string; email: string; phone: string; channels: Channel[] };
type PlanCompany = { i: number; cnpj: string; legalName: string; city: string; uf: string; status: Status; pending: boolean; people: PlanPerson[] };

/** Situação de cada empresa: 4 em conferência (mesmo telefone), 1 descadastrada, 20 confirmadas, o resto não confirmadas. */
function statusOf(i: number): Status {
  if (i < 4) return "em_conferencia";
  if (i === 4) return "descadastrado";
  if (i < 25) return "confirmado";
  return "nao_confirmado";
}
// Variedade de canais: base antiga (aceite do Representa+: e-mail e notificação), robô (WhatsApp) ou os três.
const CHANNEL_MIX: Channel[][] = [["whatsapp", "email", "push"], ["email", "push"], ["whatsapp"], ["email"], ["whatsapp", "email"]];

function plan(): PlanCompany[] {
  return NAMES.map((n, i) => {
    const [city, uf] = CITIES[i % CITIES.length];
    const first = PEOPLE[i % PEOPLE.length];
    const people: PlanPerson[] = [
      {
        name: i < 4 ? "Roberto Exemplo" : `${first} ${SURNAMES[i % SURNAMES.length]}`,
        role: i < 4 ? "Contador" : i % 2 ? "Proprietário" : "Gerente",
        email: `contato.${pad(i + 1, 2)}@exemplo.invalid`,
        // As 4 primeiras dividem o mesmo telefone (o contador): mais de 3 CNPJs, vão para conferência.
        phone: i < 4 ? SHARED_PHONE : phoneOf(i + 1),
        channels: i < 4 ? ["whatsapp", "email"] : CHANNEL_MIX[i % CHANNEL_MIX.length],
      },
    ];
    if (i % 5 === 1) {
      people.push({ name: `${PEOPLE[(i + 7) % PEOPLE.length]} ${SURNAMES[(i + 1) % SURNAMES.length]}`, role: "Financeiro", email: `financeiro.${pad(i + 1, 2)}@exemplo.invalid`, phone: phoneOf(500 + i), channels: ["email", "push"] });
    }
    return {
      i,
      cnpj: cnpjFrom(`99${pad(i + 1, 6)}0001`),
      legalName: `[DEMO] ${n} Ltda`,
      city,
      uf,
      status: statusOf(i),
      // Na fila do Representa+: uma em conferência (vinda do robô) e duas confirmadas.
      pending: i === 0 || i === 5 || i === 6,
      people,
    };
  });
}

const sourceFor = (ch: Channel): ConsentSource => (ch === "whatsapp" ? "robo" : "representa");
// WhatsApp simula o robô (texto do RelGov); e-mail e notificação simulam o aceite importado do Representa+.
const versionFor = (ch: Channel) => (ch === "whatsapp" ? CONSENT_TEXT_VERSION : REPRESENTA_TERMS_VERSION);
const token = (...parts: string[]) => createHash("sha256").update(["demo", ...parts].join("|")).digest("base64url");

/** Situação de uma entrega de exemplo (status, motivo, clique, descadastro), variando pela posição. */
function outcome(ch: Channel, k: number): { status: string; error?: string; clicked?: boolean } {
  const pools: Record<Channel, { status: string; error?: string; clicked?: boolean }[]> = {
    whatsapp: [
      { status: "lido", clicked: true },
      { status: "entregue" },
      { status: "lido" },
      { status: "falhou", error: "O número não tem WhatsApp." },
      { status: "lido" },
      { status: "enviado" },
    ],
    email: [
      { status: "enviado", clicked: true },
      { status: "enviado" },
      { status: "falhou", error: "Caixa de e-mail inexistente no servidor de destino." },
      { status: "enviado" },
    ],
    push: [{ status: "enviado" }, { status: "enviado", clicked: true }, { status: "falhou", error: "Inscrição de notificação expirada no aparelho." }],
  };
  const pool = pools[ch];
  return pool[k % pool.length];
}

async function demoUser(db: Db): Promise<string> {
  const [u] = await db.select({ id: users.id }).from(users).orderBy(sql`${users.email} = 'demo@relgov.demo' desc`, sql`${users.role} = 'admin' desc`, asc(users.createdAt)).limit(1);
  if (u) return u.id;
  const [created] = await db
    .insert(users)
    .values({ email: "mobilizacao@relgov.demo", name: "Demonstração", role: "team" })
    .onConflictDoUpdate({ target: users.email, set: { name: "Demonstração" } })
    .returning({ id: users.id });
  return created.id;
}

export type DemoReport = { companies: number; people: number; consents: number; interests: number; dispatches: number; deliveries: number; waiting: number };

export async function seedMobilizationDemo(db: Db, now: Date = new Date()): Promise<DemoReport> {
  await ensureConsentText(db);
  await ensureRepresentaTermsText(db);
  const userId = await demoUser(db);
  const ago = (days: number, hours = 0) => new Date(now.getTime() - days * DAY - hours * 3_600_000);

  // ---------- Temas ----------
  await db.insert(topics).values(TOPICS.map((name) => ({ name }))).onConflictDoNothing();
  const topicIds = new Map((await db.select({ id: topics.id, name: topics.name }).from(topics).where(inArray(topics.name, TOPICS))).map((t) => [t.name, t.id]));

  // ---------- Empresas, pessoas, consentimentos ----------
  const companiesPlan = plan();
  const ids = new Map<number, string>();
  const personIds = new Map<string, string>(); // `${i}:${k}` -> id
  for (const c of companiesPlan) {
    const { id } = await upsertCompany(db, { cnpj: c.cnpj, legalName: c.legalName, city: c.city, uf: c.uf, origin: "demonstracao" });
    ids.set(c.i, id);
    await db
      .update(companies)
      .set({
        status: c.status,
        pendingRepresentaSync: c.pending,
        // Confirmações espalhadas pelos últimos meses, para o gráfico do painel.
        confirmedAt: c.status === "confirmado" ? ago((c.i - 5) * 9 + 2) : null,
        createdAt: ago(200 - c.i * 4),
      })
      .where(eq(companies.id, id));
    for (const [k, p] of c.people.entries()) {
      const personId = await addPerson(db, id, { name: p.name, role: p.role, email: p.email, phone: p.phone, origin: "demonstracao" });
      personIds.set(`${c.i}:${k}`, personId);
      const had = new Set((await db.selectDistinct({ ch: consents.channel }).from(consents).where(eq(consents.personId, personId))).map((r) => r.ch));
      for (const ch of p.channels) {
        if (had.has(ch)) continue;
        await db.insert(consents).values({ personId, channel: ch, granted: true, source: sourceFor(ch), textVersion: versionFor(ch), at: ago(150 - c.i * 3) });
        // A descadastrada saiu pelo link do primeiro disparo.
        if (c.status === "descadastrado") {
          await db.insert(consents).values({ personId, channel: ch, granted: false, source: "descadastro", textVersion: CONSENT_TEXT_VERSION, at: ago(12, -2) });
        }
      }
    }
    const tIds = [TOPICS[c.i % TOPICS.length], TOPICS[(c.i + 2) % TOPICS.length]].map((n) => topicIds.get(n)!).filter(Boolean);
    if (c.i % 7 !== 6) await db.insert(companyTopics).values(tIds.map((topicId) => ({ companyId: id, topicId }))).onConflictDoNothing();
  }

  // ---------- Interesses em 3 projetos (acompanhados, se houver) ----------
  const chosen = await db
    .select({ id: bills.id })
    .from(bills)
    .orderBy(desc(bills.tracked), asc(bills.createdAt), asc(bills.id))
    .limit(3);
  const STANCES = ["apoia", "nao_apoia", null] as const;
  if (chosen.length) {
    for (const c of companiesPlan.filter((c) => c.i < 32)) {
      const targets = [chosen[c.i % chosen.length]];
      if (c.i % 3 === 0 && chosen.length > 1) targets.push(chosen[(c.i + 1) % chosen.length]);
      for (const b of targets) {
        await db
          .insert(billInterests)
          .values({
            companyId: ids.get(c.i)!,
            billId: b.id,
            following: c.i % 11 !== 10,
            stance: STANCES[c.i % 3],
            relevance: STANCES[c.i % 3] ? (c.i % 5) + 1 : null,
            source: c.i % 2 ? "representa" : "robo",
          })
          .onConflictDoNothing();
      }
    }
  }

  // ---------- Modelos livres padrão, modelo de WhatsApp e dois disparos já concluídos ----------
  const [author] = await db.select().from(users).where(eq(users.id, userId));
  await seedDefaultTemplates(db, { id: author.id, email: author.email, name: author.name, role: author.role as User["role"], mustChangePassword: false });
  const TEMPLATE = "[DEMO] Projeto em pauta (WhatsApp)";
  let [tpl] = await db.select({ id: messageTemplates.id }).from(messageTemplates).where(eq(messageTemplates.name, TEMPLATE));
  if (!tpl) {
    [tpl] = await db
      .insert(messageTemplates)
      .values({
        name: TEMPLATE,
        kind: "whatsapp",
        channels: ["whatsapp"],
        body: "Olá, {{1}}! O projeto {{2}}, que a {{3}} acompanha, entrou em pauta. Veja a análise da Fecomércio-RS e dê a sua opinião: {{4}}",
        waName: "demo_projeto_em_pauta",
        waLanguage: "pt_BR",
        waStatus: "aprovado",
        waParams: ["pessoa", "projeto", "empresa", "link"],
        createdBy: userId,
      })
      .returning({ id: messageTemplates.id });
  }
  const DISPATCHES = [
    {
      subject: "[DEMO] Projeto em pauta na comissão nesta semana",
      channels: ["whatsapp", "email"] as Channel[],
      bill: chosen[0]?.id ?? null,
      templateId: tpl.id,
      sentDaysAgo: 12,
      body: "Olá, {{pessoa}}! O projeto {{projeto}}, que a {{empresa}} acompanha, entra em pauta nesta semana. Veja a análise da Fecomércio-RS e dê a sua opinião: {{link}}",
    },
    {
      subject: "[DEMO] Sua opinião sobre o projeto ainda conta",
      channels: ["email", "push"] as Channel[],
      bill: chosen[1]?.id ?? null,
      templateId: null,
      sentDaysAgo: 3,
      body: "Olá, {{pessoa}}! A votação do projeto {{projeto}} se aproxima. Se a {{empresa}} ainda não deu a sua opinião, este é o momento: {{link}}",
    },
  ];
  let nDeliveries = 0;
  for (const [n, d] of DISPATCHES.entries()) {
    const sentAt = ago(d.sentDaysAgo);
    let [row] = await db.select({ id: dispatches.id, sentAt: dispatches.sentAt }).from(dispatches).where(eq(dispatches.subject, d.subject));
    if (!row) {
      [row] = await db
        .insert(dispatches)
        .values({
          billId: d.bill,
          templateId: d.templateId,
          channels: d.channels,
          audience: { ...(d.bill && { billId: d.bill, following: true }), onlyConfirmed: true },
          subject: d.subject,
          body: d.body,
          status: "concluido",
          createdBy: userId,
          createdAt: ago(d.sentDaysAgo, 1),
          sentBy: userId,
          sentAt,
        })
        .returning({ id: dispatches.id, sentAt: dispatches.sentAt });
    }
    const base = row.sentAt ?? sentAt;
    // Destinatários pelo plano (não pelo estado atual), para a segunda rodada dar o mesmo resultado.
    const recipients = companiesPlan.filter((c) => c.status === "confirmado" || (n === 0 && c.status === "descadastrado"));
    let k = 0;
    // Cada canal percorre a sua lista de situações em ordem, para todas aparecerem.
    const perChannel: Record<Channel, number> = { whatsapp: 0, email: 0, push: 0 };
    for (const c of recipients) {
      for (const [pi, p] of c.people.entries()) {
        for (const ch of d.channels.filter((x) => p.channels.includes(x))) {
          const personId = personIds.get(`${c.i}:${pi}`)!;
          const o = outcome(ch, n + perChannel[ch]++);
          const at = (min: number) => new Date(base.getTime() + (k + min) * 60_000);
          const gone = c.status === "descadastrado";
          const status = gone ? "lido" : o.status;
          const delivered = status === "entregue" || status === "lido";
          await db
            .insert(deliveries)
            .values({
              dispatchId: row.id,
              personId,
              companyId: ids.get(c.i)!,
              channel: ch,
              token: token(d.subject, c.cnpj, String(pi), ch),
              status,
              attempts: status === "falhou" ? 3 : 1,
              nextAttemptAt: at(0),
              providerId: status === "falhou" ? null : `demo-${token(d.subject, c.cnpj, String(pi), ch).slice(0, 16)}`,
              error: status === "falhou" ? o.error : null,
              sentAt: status === "falhou" ? null : at(1),
              deliveredAt: delivered ? at(2) : null,
              readAt: status === "lido" ? at(30) : null,
              clickedAt: o.clicked && status !== "falhou" ? at(45) : null,
              unsubscribedAt: gone ? at(120) : null,
            })
            .onConflictDoNothing();
          k++;
        }
      }
    }
    const [agg] = await db
      .select({
        companies: sql<number>`count(distinct ${deliveries.companyId})::int`,
        total: sql<number>`count(*)::int`,
        whatsapp: sql<number>`count(*) filter (where ${deliveries.channel} = 'whatsapp')::int`,
        email: sql<number>`count(*) filter (where ${deliveries.channel} = 'email')::int`,
        push: sql<number>`count(*) filter (where ${deliveries.channel} = 'push')::int`,
      })
      .from(deliveries)
      .where(eq(deliveries.dispatchId, row.id));
    await db
      .update(dispatches)
      .set({ counts: { companies: agg.companies, byChannel: { whatsapp: agg.whatsapp, email: agg.email, push: agg.push }, total: agg.total } })
      .where(eq(dispatches.id, row.id));
    nDeliveries += agg.total;
  }

  // ---------- Conversa no WhatsApp à espera da equipe ----------
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
  await db
    .insert(waConversations)
    .values({ phone: CONVERSATION_PHONE, step: "cnpj", data: {}, windowUntil: new Date(now.getTime() + 20 * 3_600_000), failedTries: 3, needsHuman: true, updatedAt: minutesAgo(40) })
    .onConflictDoUpdate({
      target: waConversations.phone,
      set: { windowUntil: new Date(now.getTime() + 20 * 3_600_000), needsHuman: true, updatedAt: minutesAgo(40) },
    });
  const MESSAGES: ["in" | "out", string, number][] = [
    ["in", "Boa tarde! Quero receber os avisos sobre os projetos que afetam o comércio.", 75],
    ["out", "Olá! Sou o assistente da Fecomércio-RS. Para começar, qual é o CNPJ da sua empresa?", 74],
    ["in", "Não tenho o CNPJ aqui agora, a loja é do meu sogro.", 60],
    ["out", "Sem o CNPJ não consigo seguir. Se preferir, uma pessoa da nossa equipe continua a conversa por aqui.", 59],
    ["in", "Pode ser, prefiro falar com alguém da Federação.", 41],
  ];
  await db
    .insert(waMessages)
    .values(MESSAGES.map(([direction, body, m], idx) => ({ phone: CONVERSATION_PHONE, direction, body, waMessageId: `demo-wamid-${idx + 1}`, at: minutesAgo(m) })))
    .onConflictDoNothing();

  const demoIds = (await db.select({ id: companies.id }).from(companies).where(eq(companies.origin, "demonstracao"))).map((r) => r.id);
  const people = demoIds.length ? await db.select({ id: companyPeople.id }).from(companyPeople).where(inArray(companyPeople.companyId, demoIds)) : [];
  return {
    companies: demoIds.length,
    people: people.length,
    consents: people.length ? await db.$count(consents, inArray(consents.personId, people.map((p) => p.id))) : 0,
    interests: demoIds.length ? await db.$count(billInterests, inArray(billInterests.companyId, demoIds)) : 0,
    dispatches: await db.$count(dispatches, inArray(dispatches.subject, DISPATCHES.map((d) => d.subject))),
    deliveries: nDeliveries,
    waiting: await db.$count(waConversations, and(eq(waConversations.needsHuman, true), eq(waConversations.phone, CONVERSATION_PHONE))),
  };
}
