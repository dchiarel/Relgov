// Monta a BASE DE DEMONSTRAÇÃO do RelGov (nunca a base real). Uso: npm run demo:seed
//
// - Projetos reais, com ementa e autoria lidas das fontes oficiais (precisa de internet).
// - Parlamentares reais, da lista oficial das três Casas.
// - Contatos, pautas, votações, votos e notas técnicas FICTÍCIOS, escritos como exemplo. Com
//   DEMO_MODE=1 o aplicativo mostra a faixa "Base de demonstração" em todas as telas e marca a
//   impressão da nota como exemplo, para que nada daqui seja tomado como registro verdadeiro.
//
// Entrada: demo@relgov.demo / demonstracao-relgov (só nesta base).
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { agendaItems, allowedEmails, bills, collectorRuns, legislators, users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import type { User } from "@/lib/auth/types";
import { addTrackedBill, setBillPosition } from "@/lib/data/bills";
import { createManualBill } from "@/lib/data/manual";
import { saveContact } from "@/lib/data/contacts";
import { addManualAgendaItem } from "@/lib/data/agenda";
import { saveVoting } from "@/lib/data/votes";
import { syncAllLegislators, syncPhotos } from "@/lib/data/legislators";
import { syncBirthdates } from "@/lib/data/birthdays";
import { addArgument, approveDraft, startDraft, updateDraftHeader } from "@/lib/data/notes";
import { refreshStaleHistories } from "@/lib/data/timeline";
import { createStakeholder } from "@/lib/data/stakeholders";
import { postComment } from "@/lib/data/comments";
import { createTask, moveTask } from "@/lib/data/tasks";
import { createReminder } from "@/lib/data/reminders";
import { signature } from "@/lib/agenda/diff";
import { addDays, todayInSaoPaulo } from "@/lib/dates";
import { seedMobilizationDemo } from "@/lib/data/mobilization/demo";
import { sourceFor, type House } from "@/lib/sources";
import type { Position, Vote } from "@/lib/votes/position";
import type { RequestKind, RequestResult } from "@/lib/requests/kinds";
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

if (process.env.DATABASE_URL !== "pglite:./.data/demo") {
  console.error("Por segurança, este script só roda na base de demonstração (pglite:./.data/demo).");
  process.exit(1);
}

const db = getDb();
const today = todayInSaoPaulo();
const sources = { alrs: sourceFor("alrs"), camara: sourceFor("camara"), senado: sourceFor("senado") };
const at = (date: string, hour = "10:00") => `${date}T${hour}:00-03:00`;

// ---------- Pessoas (fictícias) ----------
/** Gráfico de barras fictício (cores da marca) para a figura de exemplo da nota. Também salvo em video/. */
async function exampleChart(): Promise<Uint8Array> {
  const data = [
    ["2023", 62],
    ["2024", 71],
    ["2025", 78],
  ] as const;
  const bars = data
    .map(([year, v], i) => {
      const x = 120 + i * 200;
      const h = v * 3.2;
      return `<rect x="${x}" y="${330 - h}" width="120" height="${h}" rx="6" fill="${i === 2 ? "#2f5b9a" : "#9db3d6"}"/>
<text x="${x + 60}" y="${320 - h}" text-anchor="middle" font-size="22" font-weight="600" fill="#1f2a3a">${v}</text>
<text x="${x + 60}" y="365" text-anchor="middle" font-size="20" fill="#4a5568">${year}</text>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" font-family="Arial, sans-serif">
<rect width="800" height="400" fill="#ffffff"/>
<text x="40" y="44" font-size="22" font-weight="700" fill="#1f2a3a">Vendas do varejo (índice, exemplo)</text>
<line x1="90" y1="330" x2="760" y2="330" stroke="#c9a54a" stroke-width="3"/>
${bars}
</svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  mkdirSync("video", { recursive: true });
  writeFileSync("video/grafico-exemplo.png", png);
  return new Uint8Array(png);
}

async function person(email: string, name: string, role: "admin" | "team", canApprove: boolean, password?: string): Promise<User> {
  await db.insert(allowedEmails).values({ email, role, canApprove }).onConflictDoNothing();
  const [u] = await db
    .insert(users)
    .values({ email, name, role, passwordHash: password ? await hashPassword(password) : null, mustChangePassword: false })
    .onConflictDoUpdate({ target: users.email, set: { name } })
    .returning();
  return { id: u.id, email: u.email, name: u.name, role, mustChangePassword: false, canApprove };
}
const demo = await person("demo@relgov.demo", "Usuário Demonstração", "admin", true, "demonstracao-relgov");
const ana = await person("ana@relgov.demo", "Ana Exemplo", "team", false);
const bruno = await person("bruno@relgov.demo", "Bruno Exemplo", "team", true);
const carla = await person("carla@relgov.demo", "Carla Exemplo", "team", false);
console.log("Pessoas fictícias criadas.");

// ---------- Parlamentares reais ----------
const report = await syncAllLegislators(db, sources);
console.log("Parlamentares:", report.map((r) => `${r.house}: ${r.ok ? r.count : r.error}`).join(", "));
console.log("Fotos:", await syncPhotos(db));
console.log("Datas de nascimento:", await syncBirthdates(db, { camara: sources.camara, senado: sources.senado }));

// ---------- Projetos reais ----------
const wanted: { house: House; ref: string; owner: User; position: Position }[] = [
  { house: "camara", ref: "PEC 8/2025", owner: demo, position: "contra" },
  { house: "camara", ref: "PL 1087/2025", owner: bruno, position: "favor_reservas" },
  { house: "camara", ref: "PLP 108/2024", owner: demo, position: "favor_reservas" },
  { house: "senado", ref: "PEC 148/2015", owner: bruno, position: "contra" },
  { house: "senado", ref: "PL 2338/2023", owner: carla, position: "none" },
  { house: "senado", ref: "PLP 68/2024", owner: ana, position: "favor" },
  { house: "alrs", ref: "PL 150/2023", owner: demo, position: "favor" },
  { house: "alrs", ref: "PL 100/2025", owner: carla, position: "none" },
];
const bill: Record<string, string> = {};
for (const w of wanted) {
  const r = await addTrackedBill(db, demo, (h) => sources[h], { house: w.house, refText: w.ref, ownerId: w.owner.id });
  if (!r.ok) throw new Error(`${w.ref}: ${r.error}`);
  bill[w.ref] = r.billId;
  if (w.position !== "none") await setBillPosition(db, w.owner, r.billId, w.position);
}
const man1 = await createManualBill(
  db,
  carla,
  { kind: "infraestrutura", sphere: "", title: "Duplicação da BR-116 entre Guaíba e Pelotas", place: "BR-116, região Sul do RS", description: "Exemplo: acompanhamento das etapas da obra e do impacto no escoamento da produção e no turismo da região.", ownerId: carla.id },
  today,
);
const man2 = await createManualBill(
  db,
  bruno,
  { kind: "executivo", sphere: "estadual", title: "Prazo de recolhimento do ICMS para o varejo", place: "Secretaria da Fazenda do RS", description: "Exemplo: pleito de ampliação do prazo de recolhimento do ICMS no período de fim de ano.", ownerId: bruno.id },
  today,
);
if (man1.ok) bill.MAN1 = man1.billId;
if (man2.ok) bill.MAN2 = man2.billId;
console.log("Projetos:", Object.keys(bill).length);
console.log("Tramitação:", await refreshStaleHistories(db, (h) => sources[h], new Date(), 50));

// ---------- Parlamentares para os exemplos (sempre os mesmos, pela ordem alfabética) ----------
async function pick(house: House, n: number, offset: number) {
  return db
    .select()
    .from(legislators)
    .where(and(eq(legislators.house, house), eq(legislators.active, true)))
    .orderBy(asc(legislators.name))
    .limit(n)
    .offset(offset);
}
const dep = await pick("camara", 8, 40);
const sen = await pick("senado", 6, 10);
const est = await pick("alrs", 6, 5);

// ---------- Contatos (fictícios) ----------
type C = [string[], { legislatorId?: string; viaAide?: boolean; aideName?: string; otherName?: string; otherRole?: string }[], number, string, User, Partial<{ status: "open" | "done"; result: string; nextAction: string; dueIn: number; req: [RequestKind, ...RequestResult[]] }>];
const contacts: C[] = [
  [["PEC 8/2025"], [{ legislatorId: dep[0]?.id }], -2, "Exemplo: reunião no gabinete para apresentar os números do setor sobre o impacto da mudança de jornada no varejo e nos serviços.", demo, { status: "open", result: "Gabinete pediu os dados por município.", nextAction: "Enviar o estudo com dados por município", dueIn: 3 }],
  [["PEC 8/2025", "PEC 148/2015"], [{ legislatorId: dep[1]?.id, viaAide: true, aideName: "assessoria legislativa" }], -6, "Exemplo: conversa com a assessoria sobre a tramitação conjunta das propostas de redução de jornada.", ana, {}],
  [["PL 1087/2025"], [{ legislatorId: dep[2]?.id }], -9, "Exemplo: entrega da nota técnica e pedido de atenção às regras de compensação para pequenos negócios.", bruno, { result: "Compromisso de analisar a emenda sugerida.", req: ["voto_comissao", "aguardando"] }],
  [["PLP 108/2024"], [{ legislatorId: dep[3]?.id }, { otherName: "Consultoria técnica", otherRole: "Assessoria da comissão" }], -14, "Exemplo: alinhamento sobre o funcionamento do Comitê Gestor do IBS e a transição para o comércio.", ana, { req: ["parecer", "atendeu", "atendeu"] }],
  [["PL 2338/2023"], [{ legislatorId: sen[0]?.id, viaAide: true }], -4, "Exemplo: troca de informações sobre os efeitos das regras de inteligência artificial para o varejo digital.", carla, { status: "open", nextAction: "Agendar reunião com o relator", dueIn: -1, req: ["relatoria", "aguardando"] }],
  [["PLP 68/2024"], [{ legislatorId: sen[1]?.id }], -20, "Exemplo: apresentação do posicionamento da Federação sobre os regimes específicos.", ana, { req: ["voto_plenario", "atendeu"] }],
  [["PL 150/2023"], [{ legislatorId: est[0]?.id }], -1, "Exemplo: conversa no plenário sobre o calendário de votação do projeto.", demo, { status: "open", nextAction: "Confirmar a data da votação com a liderança", dueIn: 5, req: ["pauta", "atendeu"] }],
  [["PL 100/2025"], [{ legislatorId: est[1]?.id }, { legislatorId: est[2]?.id }], -11, "Exemplo: reunião com a frente parlamentar para ouvir as entidades do setor.", carla, { req: ["voto_comissao", "nao_atendeu", "atendeu"] }],
  // Contatos antigos: o mapa de calor de Relacionamento passa do azul ao vermelho (60 e 150 dias).
  [["PEC 8/2025"], [{ legislatorId: dep[4]?.id }], -45, "Exemplo: café com o deputado para apresentar a agenda legislativa da Federação.", ana, {}],
  [["PL 1087/2025"], [{ legislatorId: dep[5]?.id }], -78, "Exemplo: visita ao gabinete com o sindicato do comércio da região.", bruno, { req: ["emenda", "atendeu"] }],
  [["PLP 108/2024"], [{ legislatorId: dep[6]?.id, viaAide: true }], -112, "Exemplo: conversa com a assessoria sobre o cronograma da reforma tributária.", carla, { req: ["tramitacao", "nao_atendeu"] }],
  [["PL 2338/2023"], [{ legislatorId: sen[2]?.id }], -138, "Exemplo: audiência sobre o marco da inteligência artificial.", ana, { req: ["evento", "atendeu"] }],
  [["PLP 68/2024"], [{ legislatorId: sen[3]?.id, viaAide: true }], -176, "Exemplo: envio do posicionamento sobre os regimes específicos.", bruno, { req: ["vista", "nao_atendeu"] }],
  [["PL 100/2025"], [{ legislatorId: est[3]?.id }], -205, "Exemplo: reunião na Assembleia sobre o projeto do comércio local.", carla, { req: ["voto_plenario", "atendeu"] }],
  [["PL 150/2023"], [{ legislatorId: est[4]?.id }], -260, "Exemplo: encontro no interior com lideranças do varejo.", demo, { req: ["outro", "atendeu"] }],
];
if (bill.MAN1) contacts.push([["MAN1"], [{ otherName: "Superintendência regional", otherRole: "Órgão federal de infraestrutura" }], -7, "Exemplo: atualização sobre o cronograma das obras no trecho sul.", carla, { status: "open", nextAction: "Pedir o cronograma atualizado por escrito", dueIn: 10 }]);
if (bill.MAN2) contacts.push([["MAN2"], [{ otherName: "Receita Estadual", otherRole: "Divisão de arrecadação" }], -3, "Exemplo: reunião técnica sobre o pleito de prazo para o fim do ano.", bruno, {}]);
let nContacts = 0;
for (const [refs, parties, day, content, author, extra] of contacts) {
  const ps = parties.filter((p) => p.legislatorId || p.otherName);
  if (!ps.length) continue;
  const r = await saveContact(
    db,
    author,
    {
      billIds: refs.map((r) => bill[r]).filter(Boolean),
      parties: ps.map((p, i) => {
        const result = extra.req?.[i + 1] as RequestResult | undefined;
        return p.otherName ? { otherName: p.otherName, otherRole: p.otherRole ?? "", result } : { legislatorId: p.legislatorId!, viaAide: !!p.viaAide, aideName: p.aideName, result };
      }),
      requestKind: extra.req?.[0] as RequestKind | undefined,
      date: addDays(today, day),
      content,
      status: extra.status ?? "done",
      result: extra.result,
      nextAction: extra.nextAction,
      dueDate: extra.dueIn === undefined ? undefined : addDays(today, extra.dueIn),
    },
    today,
  );
  if (r.ok) nContacts++;
}
console.log("Contatos:", nContacts);

// ---------- Pauta (fictícia) ----------
const future: [string, string, number, string][] = [
  ["PEC 8/2025", "Comissão de Constituição e Justiça e de Cidadania", 2, "09:30"],
  ["PL 1087/2025", "Plenário", 4, "14:00"],
  ["PL 150/2023", "Comissão de Finanças, Planejamento, Fiscalização e Controle", 3, "10:00"],
  ["PL 2338/2023", "Comissão de Ciência, Tecnologia, Inovação e Informática", 6, "11:00"],
];
for (const [ref, body, d, h] of future) await addManualAgendaItem(db, demo, { billId: bill[ref], body, startsAt: at(addDays(today, d), h) }, today);
// Itens que já passaram (os dois primeiros recebem votação; o último fica como "votos não registrados")
async function pastItem(ref: string, house: string, body: string, d: number) {
  const id = crypto.randomUUID();
  const when = new Date(at(addDays(today, d), "10:00"));
  await db.insert(agendaItems).values({ id, house, billId: bill[ref], body, startsAt: when, source: "manual", sourceKey: `manual:${id}`, signature: signature({ startsAt: when.toISOString(), body }), notifiedSignature: signature({ startsAt: when.toISOString(), body }), createdBy: demo.id });
  return id;
}
const p1 = await pastItem("PL 1087/2025", "camara", "Comissão de Finanças e Tributação", -8);
const p2 = await pastItem("PL 100/2025", "alrs", "Comissão de Economia", -5);
await pastItem("PLP 108/2024", "camara", "Comissão de Desenvolvimento Econômico", -3);
for (const h of ["alrs", "camara", "senado"]) await db.insert(collectorRuns).values({ house: h, ok: true, message: "base de demonstração" });

// ---------- Votações (fictícias) ----------
const v = (ids: (string | undefined)[], pattern: Vote[]) => ids.filter(Boolean).map((id, i) => ({ legislatorId: id!, vote: pattern[i % pattern.length] }));
await saveVoting(db, bruno, { billId: bill["PL 1087/2025"], agendaItemId: p1, votedOn: addDays(today, -8), body: "Comissão de Finanças e Tributação", subject: "Parecer do relator (exemplo)", orientation: "sim", result: "aprovado", symbolic: false, votes: v(dep.map((d) => d.id), ["sim", "sim", "nao", "sim", "abstencao", "sim", "nao", "ausente"]) }, today);
await saveVoting(db, carla, { billId: bill["PL 100/2025"], agendaItemId: p2, votedOn: addDays(today, -5), body: "Comissão de Economia", subject: "Parecer favorável (exemplo)", orientation: "sim", result: "aprovado", symbolic: false, votes: v(est.map((d) => d.id), ["sim", "nao", "sim", "sim", "sim", "nao"]) }, today);
await saveVoting(db, ana, { billId: bill["PLP 68/2024"], votedOn: addDays(today, -30), body: "Plenário do Senado", subject: "Texto-base (exemplo)", orientation: "sim", result: "aprovado", symbolic: false, votes: v(sen.map((d) => d.id), ["sim", "sim", "nao", "sim", "ausente", "sim"]) }, today);
console.log("Votações: 3");

// ---------- Nota técnica (fictícia) ----------
const note = await startDraft(db, ana, bill["PEC 8/2025"]);
await updateDraftHeader(db, ana, note, {
  shortName: "Escala 6x1",
  summary: "Exemplo: a proposta reduz a jornada máxima de trabalho e altera a escala semanal, com efeitos diretos sobre o comércio de bens, serviços e turismo, setores que funcionam todos os dias da semana.",
  position: "contra",
});
const args: [string, string, string][] = [
  ["IconCalendarTime", "Inviabilidade operacional", "Exemplo: estabelecimentos que abrem sete dias por semana precisariam reorganizar equipes e turnos, com custo maior justamente para os pequenos negócios."],
  ["IconCoin", "Impacto sobre os preços", "Exemplo: o aumento do custo da mão de obra tende a ser repassado ao consumidor, pressionando a inflação de serviços."],
  ["IconUsers", "Efeito sobre o emprego formal", "Exemplo: sem ganho de produtividade, a mudança pode estimular a informalidade e reduzir contratações."],
  ["IconScale", "Negociação coletiva", "Exemplo: a jornada já pode ser ajustada por acordo coletivo, respeitando as diferenças entre setores e regiões."],
];
// Gráfico de exemplo na primeira figura da nota aprovada; o mesmo PNG fica em video/ para a gravação.
const chart = await exampleChart();
const [first, ...rest] = args;
await addArgument(db, ana, note, { icon: first[0], title: first[1], body: first[2], figure: { upload: chart, caption: "Exemplo: vendas do varejo por ano", position: "depois" } });
for (const [icon, title, body] of rest) await addArgument(db, ana, note, { icon, title, body });
await approveDraft(db, demo, note);
const draft = await startDraft(db, bruno, bill["PL 1087/2025"]);
await updateDraftHeader(db, bruno, draft, { shortName: "Isenção do IR até R$ 5 mil", summary: "Exemplo: amplia a faixa de isenção do imposto de renda e cria compensações.", position: "favor_reservas" });
await addArgument(db, bruno, draft, { icon: "IconWallet", title: "Renda disponível", body: "Exemplo: mais renda disponível estimula o consumo nas faixas atendidas pelo varejo." });
await addArgument(db, bruno, draft, { icon: "IconAlertTriangle", title: "Compensação", body: "Exemplo: as compensações não podem recair sobre a distribuição de lucros das pequenas empresas." });
console.log("Notas técnicas: 1 aprovada e 1 rascunho.");

// ---------- Stakeholders e registros com eles (fictícios) ----------
const must = <T extends { ok: boolean }>(r: T, what: string) => {
  if (!r.ok) throw new Error(`${what}: ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
};
// Aniversários de exemplo dentro dos próximos 30 dias, para o quadro da lista aparecer.
const birth = (offset: number, year?: number) => {
  const d = addDays(today, offset);
  return { birthDay: String(Number(d.slice(8, 10))), birthMonth: String(Number(d.slice(5, 7))), birthYear: year ? String(year) : "" };
};
const sec = must(await createStakeholder(db, demo, { name: "Secretária Exemplo", role: "Secretária da Fazenda", organization: "Governo do Estado (exemplo)", sphere: "estadual", city: "Porto Alegre", ...birth(3, 1972) }), "stakeholder");
const pref = must(await createStakeholder(db, demo, { name: "Prefeito Exemplo", role: "Prefeito", organization: "Prefeitura (exemplo)", sphere: "municipal", city: "Caxias do Sul", ...birth(17) }), "stakeholder");
must(
  await saveContact(db, demo, { billIds: [bill["PL 100/2025"]].filter(Boolean), parties: [{ stakeholderId: sec.id, viaAide: true, aideName: "Assessor Exemplo" }], date: addDays(today, -4), content: "Exemplo: conversa com @Secretária Exemplo sobre o impacto do projeto na arrecadação do comércio.", status: "done" }, today),
  "registro com stakeholder",
);
must(
  await saveContact(db, carla, { billIds: [bill["PL 100/2025"]].filter(Boolean), parties: [{ stakeholderId: pref.id, viaAide: false, aideName: "" }], date: addDays(today, -1), content: "Exemplo: visita ao @Prefeito Exemplo para apresentar a posição das entidades da serra.", status: "done" }, today),
  "registro com stakeholder",
);
console.log("Stakeholders: 2, com um registro cada.");

// ---------- Conversa, tarefas, lembrete e avisos (fictícios) ----------
const pec = bill["PEC 8/2025"];
must(await postComment(db, ana, pec, { body: "@Usuário Demonstração, o gabinete pediu os dados por município até sexta." }, today), "conversa");
must(await postComment(db, bruno, pec, { body: "@Usuário Demonstração atualizar o estudo de impacto com os números de 2026", asTask: true, dueDate: addDays(today, 5) }, today), "conversa com tarefa");
const tasksDemo: [string, User, User, string | undefined, number | null][] = [
  ["Pedir audiência com a relatoria", carla, ana, pec, 7],
  ["Consolidar a posição das federações", demo, bruno, bill["PL 1087/2025"], 10],
  ["Revisar a minuta da emenda", ana, demo, bill["PL 100/2025"], 2],
  ["Enviar a nota técnica ao gabinete", demo, carla, pec, null],
];
const taskIds: string[] = [];
for (const [title, author, assignee, billId, due] of tasksDemo) {
  taskIds.push(must(await createTask(db, author, { title, assigneeId: assignee.id, billId: billId ?? null, dueDate: due === null ? null : addDays(today, due) }, today), "tarefa").id);
}
await moveTask(db, demo, taskIds[1], "doing", null);
await moveTask(db, demo, taskIds[2], "doing", null);
await moveTask(db, demo, taskIds[3], "done", null);
must(await createReminder(db, demo, { billId: pec, text: "Exemplo: audiência pública sobre a escala 6x1", eventDate: addDays(today, 3), eventTime: "15:00", advance: "7d" }, today, new Date()), "lembrete");
console.log("Conversa: 2 mensagens; tarefas: 5 (nas três colunas); lembrete: 1 (já avisado no sino).");

// ---------- Mobilização (fictícia): empresas "[DEMO]", disparos e conversa no WhatsApp ----------
const mob = await seedMobilizationDemo(db);
console.log(`Mobilização: ${mob.companies} empresas, ${mob.dispatches} disparos (${mob.deliveries} entregas), ${mob.waiting} conversa à espera da equipe.`);

console.log("\nBase de demonstração pronta. Entrada: demo@relgov.demo / demonstracao-relgov");
process.exit(0);
