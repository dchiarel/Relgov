import { expect, test } from "vitest";
import { buildAlertEmail, type AlertEmailInput } from "@/lib/agenda/email";
import { recipientsFor } from "@/lib/agenda/recipients";

test("responsável recebe sozinho", () => {
  expect(recipientsFor({ ownerEmail: "a@x" }, ["a@x", "b@x"])).toEqual(["a@x"]);
});
test("sem responsável vai para toda a equipe", () => {
  expect(recipientsFor({ ownerEmail: null }, ["a@x", "b@x"])).toEqual(["a@x", "b@x"]);
});
test("responsável que saiu da equipe: vai para toda a equipe", () => {
  expect(recipientsFor({ ownerEmail: "saiu@x" }, ["a@x", "b@x"])).toEqual(["a@x", "b@x"]);
});

const base: AlertEmailInput = {
  kind: "added",
  billLabel: "PL 418/2026",
  summary: "Altera a Lei nº 8.820.",
  houseLabel: "ALRS",
  body: "Comissão de Finanças",
  startsAtLocal: "19/11/2026 às 09h00",
  lastContacts: [],
  failures: [],
  appUrl: "https://app.exemplo/projetos/1",
};
const contact = (n: number) => ({ date: `1${n}/11/2026`, who: `Dep. Número ${n}`, excerpt: `Conversa ${n}` });

test("assunto de entrada em pauta", () => {
  expect(buildAlertEmail(base).subject).toBe("Em pauta: PL 418/2026, Comissão de Finanças, 19/11/2026 às 09h00");
});
test("assunto de mudança", () => {
  expect(buildAlertEmail({ ...base, kind: "changed" }).subject).toBe("Pauta alterada: PL 418/2026, Comissão de Finanças, 19/11/2026 às 09h00");
});
test("assunto de retirada", () => {
  expect(buildAlertEmail({ ...base, kind: "removed" }).subject).toBe("Saiu da pauta: PL 418/2026, Comissão de Finanças, 19/11/2026 às 09h00");
  expect(buildAlertEmail({ ...base, kind: "removed" }).text).toContain("retirado ou adiado");
  expect(buildAlertEmail({ ...base, kind: "returned" }).subject).toBe("De volta à pauta: PL 418/2026, Comissão de Finanças, 19/11/2026 às 09h00");
});
test("traz Casa, ementa, relator e o link do projeto", () => {
  const m = buildAlertEmail({ ...base, rapporteur: "Dep. Relatora" });
  for (const part of ["ALRS", "Altera a Lei nº 8.820.", "Relator: Dep. Relatora", "https://app.exemplo/projetos/1"]) {
    expect(m.text).toContain(part);
    expect(m.html).toContain(part);
  }
});
test("sem relator, a linha de relator não aparece", () => {
  expect(buildAlertEmail(base).text).not.toContain("Relator");
});
test("mostra no máximo os três últimos contatos", () => {
  const m = buildAlertEmail({ ...base, lastContacts: [1, 2, 3, 4, 5].map(contact) });
  expect(m.text).toContain("Conversa 1");
  expect(m.text).toContain("Conversa 3");
  expect(m.text).not.toContain("Conversa 4");
  expect(m.html).not.toContain("Conversa 4");
});
test("sem contatos diz isso", () => {
  expect(buildAlertEmail(base).text).toContain("Nenhum contato registrado sobre este projeto.");
});
test("falha de outra Casa aparece no rodapé", () => {
  const m = buildAlertEmail({ ...base, failures: [{ houseLabel: "Senado" }] });
  expect(m.text).toContain("Atenção: a leitura da pauta do Senado falhou hoje.");
  expect(m.html).toContain("Atenção: a leitura da pauta do Senado falhou hoje.");
});
test("escapa HTML do conteúdo", () => {
  const m = buildAlertEmail({
    ...base,
    summary: "Ementa <b>forte</b> & cia",
    lastContacts: [{ date: "10/11/2026", who: "Dep. <i>X</i>", excerpt: '<script>alert("x")</script>' }],
  });
  expect(m.html).not.toContain("<script>");
  expect(m.html).not.toContain("<b>forte</b>");
  expect(m.html).toContain("&lt;script&gt;");
  expect(m.html).toContain("Ementa &lt;b&gt;forte&lt;/b&gt; &amp; cia");
  // o texto puro não é escapado
  expect(m.text).toContain("Ementa <b>forte</b> & cia");
});
test("assunto não quebra em linhas mesmo com colegiado de nome estranho", () => {
  expect(buildAlertEmail({ ...base, body: "Comissão\r\nBcc: x@y" }).subject).not.toMatch(/[\r\n]/);
});

test("aviso de pauta traz o link para preparar o disparo às empresas", () => {
  const url = "https://app.exemplo/mobilizacao/disparos/novo?projeto=1";
  const m = buildAlertEmail(base);
  expect(m.text).toContain(`Preparar disparo às empresas: ${url}`);
  expect(m.html).toContain(`href="${url}"`);
  expect(buildAlertEmail({ ...base, kind: "changed" }).text).toContain("Preparar disparo às empresas:");
});
test("projeto que saiu da pauta não traz o link de disparo", () => {
  expect(buildAlertEmail({ ...base, kind: "removed" }).text).not.toContain("Preparar disparo");
});
