import type { Mail } from "@/lib/mail";

export type AlertKind = "added" | "changed" | "removed" | "returned";

export type AlertEmailInput = {
  kind: AlertKind;
  billLabel: string;
  summary: string;
  houseLabel: string;
  body: string;
  /** Já no horário de Brasília, ex.: "19/11/2026 às 09h00". */
  startsAtLocal: string;
  rapporteur?: string;
  lastContacts: { date: string; who: string; excerpt: string }[];
  /** Casas cuja leitura falhou hoje: o destinatário precisa saber que o silêncio delas não é confiável. */
  failures: { houseLabel: string }[];
  appUrl: string;
};

// "Saiu da pauta", não "retirado": a fonte não distingue retirada de adiamento para depois da
// janela de leitura (14 dias). Se o item reaparecer, o aviso é "De volta à pauta".
const PREFIX: Record<AlertKind, string> = { added: "Em pauta", changed: "Pauta alterada", removed: "Saiu da pauta", returned: "De volta à pauta" };
const LEAD: Record<AlertKind, string> = {
  added: "Um projeto acompanhado entrou em pauta.",
  changed: "A pauta de um projeto acompanhado mudou.",
  removed: "Um projeto acompanhado saiu da pauta abaixo. Pode ter sido retirado ou adiado para uma data ainda não publicada; se voltar, você recebe novo aviso.",
  returned: "Um projeto acompanhado que tinha saído da pauta voltou.",
};
const MAX_CONTACTS = 3;

/** Do endereço do projeto (".../projetos/<id>") ao da tela de novo disparo já com o projeto. */
export function dispatchUrlFor(projectUrl: string): string | null {
  const m = projectUrl.match(/^(.*)\/projetos\/([^/?#]+)$/);
  return m ? `${m[1]}/mobilizacao/disparos/novo?projeto=${m[2]}` : null;
}

export function escapeHtml(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** "do Senado", "da Câmara", "da ALRS" */
const ofHouse = (label: string) => `${label === "Senado" ? "do" : "da"} ${label}`;

export function buildAlertEmail(input: AlertEmailInput): Mail {
  const subject = oneLine(`${PREFIX[input.kind]}: ${input.billLabel}, ${input.body}, ${input.startsAtLocal}`);
  const contacts = input.lastContacts.slice(0, MAX_CONTACTS);
  const failureLines = input.failures.map((f) => `Atenção: a leitura da pauta ${ofHouse(f.houseLabel)} falhou hoje.`);
  // Projeto que saiu da pauta não pede disparo.
  const dispatchUrl = input.kind === "removed" ? null : dispatchUrlFor(input.appUrl);

  const facts = [
    `Projeto: ${input.billLabel} (${input.houseLabel})`,
    input.summary ? `Ementa: ${oneLine(input.summary)}` : null,
    `Onde: ${oneLine(input.body)}`,
    `Quando: ${input.startsAtLocal}`,
    input.rapporteur ? `Relator: ${oneLine(input.rapporteur)}` : null,
  ].filter((x): x is string => x !== null);

  const text = [
    LEAD[input.kind],
    "",
    ...facts,
    "",
    "Últimos contatos registrados:",
    ...(contacts.length
      ? contacts.map((c) => `- ${c.date} · ${c.who}: ${oneLine(c.excerpt)}`)
      : ["Nenhum contato registrado sobre este projeto."]),
    "",
    `Abrir o projeto: ${input.appUrl}`,
    ...(dispatchUrl ? [`Preparar disparo às empresas: ${dispatchUrl}`] : []),
    ...(failureLines.length ? ["", ...failureLines] : []),
  ].join("\n");

  const html = [
    `<p>${escapeHtml(LEAD[input.kind])}</p>`,
    `<p>${facts.map(escapeHtml).join("<br>")}</p>`,
    "<p><strong>Últimos contatos registrados:</strong></p>",
    contacts.length
      ? `<ul>${contacts.map((c) => `<li>${escapeHtml(c.date)} · ${escapeHtml(c.who)}: ${escapeHtml(oneLine(c.excerpt))}</li>`).join("")}</ul>`
      : "<p>Nenhum contato registrado sobre este projeto.</p>",
    `<p><a href="${escapeHtml(input.appUrl)}">Abrir o projeto</a><br><span style="color:#666;font-size:12px">${escapeHtml(input.appUrl)}</span></p>`,
    ...(dispatchUrl ? [`<p>Preparar disparo às empresas: <a href="${escapeHtml(dispatchUrl)}">${escapeHtml(dispatchUrl)}</a></p>`] : []),
    ...failureLines.map((l) => `<p style="color:#92400e"><strong>${escapeHtml(l)}</strong></p>`),
  ].join("\n");

  return { subject, text, html };
}

/** Aviso aos administradores de que uma ou mais Casas não foram lidas hoje. */
export function buildFailureEmail(failures: { houseLabel: string; error: string }[], all: boolean): Mail {
  const lines = failures.map((f) => `${f.houseLabel}: ${oneLine(f.error)}`);
  const subject = all
    ? "Leitura de pauta falhou hoje em todas as Casas"
    : `Leitura de pauta falhou hoje: ${failures.map((f) => f.houseLabel).join(", ")}`;
  const lead = all
    ? "A rotina diária não conseguiu ler a pauta de nenhuma Casa hoje. Os alertas de pauta não são confiáveis até a próxima leitura."
    : "A rotina diária não conseguiu ler a pauta destas Casas hoje. Projetos delas podem ter entrado em pauta sem aviso.";
  return {
    subject,
    text: [lead, "", ...lines].join("\n"),
    html: `<p>${escapeHtml(lead)}</p><ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`,
  };
}

export type ReminderItem = { billLabel: string; houseLabel: string; body: string; whenLocal: string; url: string };

/** Lembrete semanal de votações sem registro. */
export function buildVotesReminderEmail(items: ReminderItem[]): Mail {
  const n = items.length;
  const subject = `Votos não registrados: ${n} ${n === 1 ? "projeto" : "projetos"}`;
  const lead = "Estes projetos estiveram em pauta e ainda não têm a votação registrada. Registre os votos ou marque que não houve votação.";
  const line = (i: ReminderItem) => `${i.billLabel} (${i.houseLabel}), ${oneLine(i.body)}, ${i.whenLocal}`;
  return {
    subject,
    text: [lead, "", ...items.map((i) => `- ${line(i)}\n  ${i.url}`)].join("\n"),
    html: `<p>${escapeHtml(lead)}</p><ul>${items
      .map((i) => `<li><a href="${escapeHtml(i.url)}">${escapeHtml(i.billLabel)}</a> (${escapeHtml(i.houseLabel)}), ${escapeHtml(oneLine(i.body))}, ${escapeHtml(i.whenLocal)}</li>`)
      .join("")}</ul>`,
  };
}
