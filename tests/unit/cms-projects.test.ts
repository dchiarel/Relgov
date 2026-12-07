import { expect, test } from "vitest";
import { groupProjects, hasNote, planFor, type CmsProject } from "@/lib/import/cms/projects";

const row = (o: Record<string, string> = {}): Record<string, string> => ({
  TIPO: "PL",
  NUMERO: "10",
  ANO: "2025",
  STATUS: "TRAMITANDO",
  "CASA LEGISLATIVA": "CÂMARA DEPUTADOS",
  EMENTA: "Dispõe sobre algo.",
  "PROJETO FECOMERCIO": "",
  RESUMO: "",
  ARGUMENTACAO_INICIAL: "",
  ID_PROJETO: "AAA",
  TITULO_PROJETO: "",
  PROJETO_CONSOLIDADO: "Câmara Deputados - PL - 10 - 2025 ()",
  ASSESSOR_RESPONSAVEL: "",
  TITULO_CLASSE: "",
  ANALISE_DE_IMPACTO_CLASSE: "",
  COAUTOR_NOME: "",
  ...o,
});

test("linhas repetidas viram um projeto, com argumentos distintos na ordem e sem HTML", () => {
  const rows = [
    row({ TITULO_CLASSE: "Custo", ANALISE_DE_IMPACTO_CLASSE: "<p>Aumenta &amp; custo</p>", COAUTOR_NOME: "X", "PROJETO FECOMERCIO": "Não Apoia", RESUMO: "<p>Resumo</p>" }),
    row({ TITULO_CLASSE: "Emprego", ANALISE_DE_IMPACTO_CLASSE: "<p>Reduz</p>", COAUTOR_NOME: "X" }),
    row({ TITULO_CLASSE: "Custo", ANALISE_DE_IMPACTO_CLASSE: "<p>Aumenta &amp; custo</p>", COAUTOR_NOME: "Y" }),
    row({ ID_PROJETO: "BBB", NUMERO: "11" }),
  ];
  const [a, b] = groupProjects(rows);
  expect(a).toMatchObject({
    cmsId: "AAA",
    type: "PL",
    number: 10,
    year: 2025,
    position: "contra",
    resume: "Resumo",
    arguments: [
      { title: "Custo", body: "Aumenta & custo" },
      { title: "Emprego", body: "Reduz" },
    ],
  });
  expect(b.cmsId).toBe("BBB");
  expect(b.arguments).toEqual([]);
  expect(hasNote(a)).toBe(true);
  expect(hasNote(b)).toBe(false);
});

test("nome curto vem do título do projeto ou, sem ele, do consolidado entre parênteses", () => {
  const [a] = groupProjects([row({ TITULO_PROJETO: "Escala 6x1" })]);
  const [b] = groupProjects([row({ PROJETO_CONSOLIDADO: "Câmara Deputados - PL - 10 - 2025 (Fixação de telefone)" })]);
  const [c] = groupProjects([row()]);
  expect([a.nickname, b.nickname, c.nickname]).toEqual(["Escala 6x1", "Fixação de telefone", ""]);
});

test("posição: Apoia, Com Ressalvas, Não Apoia", () => {
  const pos = (v: string) => groupProjects([row({ "PROJETO FECOMERCIO": v })])[0].position;
  expect([pos("Apoia"), pos("Com Ressalvas"), pos("Não Apoia"), pos("")]).toEqual(["favor", "favor_reservas", "contra", "none"]);
});

const p = (o: Partial<CmsProject> = {}): CmsProject => ({ ...groupProjects([row()])[0], ...o });
const withNote = { position: "contra" as const };

test("destino: tramitando acompanhado; encerrado, com ou sem nota, entra como arquivo (não acompanhado)", () => {
  expect(planFor(p())).toEqual({ kind: "bill", house: "camara", tracked: true });
  expect(planFor(p({ status: "ARQUIVADO", ...withNote }))).toEqual({ kind: "bill", house: "camara", tracked: false });
  expect(planFor(p({ status: "APROVADO" }))).toEqual({ kind: "bill", house: "camara", tracked: false });
});

test("destino: Casa pelo texto; Congresso e vazio ficam para as fontes", () => {
  expect(planFor(p({ houseText: "SENADO" }))).toMatchObject({ house: "senado" });
  expect(planFor(p({ houseText: "ASSEMBLEIA LEGISLATIVA" }))).toMatchObject({ house: "alrs" });
  expect(planFor(p({ houseText: "CONGRESSO" }))).toMatchObject({ kind: "bill", house: null });
  expect(planFor(p({ houseText: "" }))).toMatchObject({ kind: "bill", house: null });
});

test("destino: eventos, indicação e tipo vazio ficam fora", () => {
  expect(planFor(p({ type: "Eventos/Reuniões" }))).toEqual({ kind: "skip", reason: "evento ou reunião" });
  expect(planFor(p({ type: "INDICAÇÃO" }))).toEqual({ kind: "skip", reason: "indicação" });
  expect(planFor(p({ type: "" }))).toEqual({ kind: "skip", reason: "sem tipo" });
});

test("destino: projetos manuais e esfera do Executivo", () => {
  expect(planFor(p({ type: "INFRAESTRUTURA", houseText: "" }))).toEqual({ kind: "manual", manualKind: "infraestrutura", sphere: null, sphereGuessed: false, tracked: true });
  expect(planFor(p({ type: "EXECUTIVO", houseText: "ASSEMBLEIA LEGISLATIVA" }))).toMatchObject({ manualKind: "executivo", sphere: "estadual", sphereGuessed: false });
  expect(planFor(p({ type: "EXECUTIVO", houseText: "CONGRESSO" }))).toMatchObject({ sphere: "federal", sphereGuessed: false });
  expect(planFor(p({ type: "EXECUTIVO", houseText: "" }))).toMatchObject({ sphere: "estadual", sphereGuessed: true });
  expect(planFor(p({ type: "LEGISLATIVO" }))).toMatchObject({ manualKind: "camara_municipal" });
  expect(planFor(p({ type: "PLL", houseText: "CÂMARA DE VEREADORES" }))).toMatchObject({ kind: "manual", manualKind: "camara_municipal" });
  expect(planFor(p({ type: "PL", houseText: "CÂMARA MUNICIPAL" }))).toMatchObject({ kind: "manual", manualKind: "camara_municipal" });
});

test("destino: projeto legislativo sem número ou ano fica fora", () => {
  expect(planFor(p({ number: 0 }))).toEqual({ kind: "skip", reason: "sem número" });
  expect(planFor(p({ year: 0 }))).toEqual({ kind: "skip", reason: "sem número" });
  expect(planFor(p({ type: "INFRAESTRUTURA", number: 0 }))).toMatchObject({ kind: "manual" });
});
