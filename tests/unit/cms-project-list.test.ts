import { expect, test } from "vitest";
import { listKey, mergeProjectList, parseProjectList } from "@/lib/import/cms/project-list";
import { groupProjects, planFor } from "@/lib/import/cms/projects";

const HEADER = ["Status", "Casa", "Tipo", "Número", "Ano", "Ementa", "Título", "Conselho", "Conselho Data", "Posicionamento", "Plataforma", "Ação Data", "Ult. Tram. Data"];
const row = (o: Partial<Record<string, string>> = {}) => {
  const v: Record<string, string> = { Status: "T", Casa: "Câmara Deputados", Tipo: "pl", Número: "12", Ano: "2026", Ementa: "<p>Altera a lei</p>", Título: "Reforma do X", ...o };
  return HEADER.map((h) => v[h] ?? "");
};

test("lê a lista 'Por Projeto': casa, tipo, número, ano, status por extenso, ementa sem HTML e título como nome curto", () => {
  const [p] = parseProjectList([HEADER, row()]);
  expect(p).toMatchObject({ cmsId: "LISTA:CAMARA DEPUTADOS|PL|12|2026", houseText: "CAMARA DEPUTADOS", type: "PL", number: 12, year: 2026, status: "TRAMITANDO", summary: "Altera a lei", nickname: "Reforma do X", position: "none" });
  expect(planFor(p)).toEqual({ kind: "bill", house: "camara", tracked: true });
});

test("status abreviados viram os do CMS: encerrado entra como arquivo", () => {
  const ps = parseProjectList([HEADER, row({ Status: "AP", Número: "1" }), row({ Status: "AR", Número: "2" }), row({ Status: "R", Número: "3" }), row({ Status: "Retirado", Número: "4" })]);
  expect(ps.map((p) => p.status)).toEqual(["APROVADO", "ARQUIVADO", "REJEITADO", "RETIRADO"]);
  expect(ps.every((p) => planFor(p).kind === "bill" && !(planFor(p) as { tracked: boolean }).tracked)).toBe(true);
});

test("linha repetida (mesma casa e numeração) vira um projeto só; cabeçalho diferente é recusado", () => {
  expect(parseProjectList([HEADER, row(), row()])).toHaveLength(1);
  expect(() => parseProjectList([["Status", "Casa"], ["T", "Senado"]])).toThrow(/Cabeçalho/);
});

test("junta à exportação antiga só o que ela não tem (mesma casa, tipo, número e ano)", () => {
  const previous = groupProjects([{ ID_PROJETO: "P1", TIPO: "PL", NUMERO: "12", ANO: "2026", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "CÂMARA DEPUTADOS" }]);
  const list = parseProjectList([HEADER, row(), row({ Número: "13" })]);
  const merged = mergeProjectList(previous, list);
  expect(merged.map((p) => p.cmsId)).toEqual(["P1", "LISTA:CAMARA DEPUTADOS|PL|13|2026"]);
  expect(listKey(previous[0])).toBe("CAMARA DEPUTADOS|PL|12|2026");
});

test("na exportação antiga com casa vazia (ou CONGRESSO, para Câmara e Senado) é o mesmo projeto; outra casa não", () => {
  const previous = groupProjects([
    { ID_PROJETO: "P1", TIPO: "INFRAESTRUTURA", NUMERO: "5", ANO: "2026", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "" },
    { ID_PROJETO: "P2", TIPO: "PL", NUMERO: "7", ANO: "2026", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "CONGRESSO" },
    { ID_PROJETO: "P3", TIPO: "PL", NUMERO: "8", ANO: "2026", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "CONGRESSO" },
    { ID_PROJETO: "P4", TIPO: "PL", NUMERO: "9", ANO: "2026", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "SENADO" },
  ]);
  const list = parseProjectList([
    HEADER,
    row({ Casa: "Assembleia Legislativa", Tipo: "Infraestrutura", Número: "5" }),
    row({ Número: "7" }),
    row({ Casa: "Assembleia Legislativa", Número: "8" }),
    row({ Número: "9" }),
  ]);
  expect(mergeProjectList(previous, list).slice(4).map((p) => p.cmsId)).toEqual(["LISTA:ASSEMBLEIA LEGISLATIVA|PL|8|2026", "LISTA:CAMARA DEPUTADOS|PL|9|2026"]);
});
