import { expect, test } from "vitest";
import { housesFor, matchAssessor, resolveHouse } from "@/lib/import/cms/match";
import { groupProjects } from "@/lib/import/cms/projects";
import { NOT_FOUND, type House, type SourceBill, type SourceResult } from "@/lib/sources";

const team = [
  { id: "j", name: "Jéssica Oliveira" },
  { id: "e", name: "Eduardo Pereira" },
  { id: "a", name: "Adriano Beuren" },
  { id: "e2", name: "Eduardo Silva" },
];

test("responsável: todas as palavras do nome da pessoa no nome do CMS, e só uma pessoa", () => {
  expect(matchAssessor("JESSICA MACIEL OLIVEIRA", team)).toBe("j");
  expect(matchAssessor("ADRIANO LUIS BEUREN", team)).toBe("a");
  expect(matchAssessor("ANGELO CURTINAZ SCHMITT", team)).toBeNull();
  expect(matchAssessor("EDUARDO PEREIRA DA SILVA", team)).toBeNull(); // casa Eduardo Pereira e Eduardo Silva
  expect(matchAssessor("EDUARDO PEREIRA DA SILVA", team.slice(0, 3))).toBe("e");
  expect(matchAssessor("", team)).toBeNull();
});

test("Casas a consultar pelo texto do CMS", () => {
  expect(housesFor("CONGRESSO")).toEqual(["camara", "senado"]);
  expect(housesFor("")).toEqual(["camara", "senado", "alrs"]);
});

const project = (summary: string) =>
  groupProjects([{ ID_PROJETO: "X", TIPO: "PL", NUMERO: "5", ANO: "2020", STATUS: "TRAMITANDO", "CASA LEGISLATIVA": "CONGRESSO", EMENTA: summary }])[0];
const found = (house: House, summary: string): SourceResult<SourceBill> => ({
  ok: true,
  data: { house, type: "PL", number: 5, year: 2020, officialId: `${house}-5`, summary, author: "Autor" },
});
const missing: SourceResult<SourceBill> = { ok: false, error: NOT_FOUND };
const fetcher = (m: Partial<Record<House, SourceResult<SourceBill>>>) => async (h: House) => m[h] ?? missing;

test("Casa: achado numa só", async () => {
  const r = await resolveHouse(project("Dispõe sobre bancos."), ["camara", "senado"], fetcher({ senado: found("senado", "Outra coisa") }));
  expect(r).toEqual({ ok: true, house: "senado", officialId: "senado-5", summary: "Outra coisa", author: "Autor" });
});

test("Casa: achado nas duas, vence a ementa parecida", async () => {
  const r = await resolveHouse(
    project("Altera a jornada de trabalho dos comerciários aos domingos."),
    ["camara", "senado"],
    fetcher({ camara: found("camara", "Institui o dia nacional do livro."), senado: found("senado", "Altera a jornada de trabalho dos comerciários.") }),
  );
  expect(r).toMatchObject({ ok: true, house: "senado" });
});

test("Casa: empate ou ementa vazia é ambíguo", async () => {
  const both = fetcher({ camara: found("camara", "Dispõe sobre bancos."), senado: found("senado", "Dispõe sobre bancos.") });
  expect(await resolveHouse(project("Dispõe sobre bancos."), ["camara", "senado"], both)).toEqual({ ok: false, reason: "ambíguo" });
  expect(await resolveHouse(project(""), ["camara", "senado"], both)).toEqual({ ok: false, reason: "ambíguo" });
});

test("Casa: fonte fora do ar não é 'não encontrado'", async () => {
  const r = await resolveHouse(project("x"), ["camara", "senado"], fetcher({ senado: { ok: false, error: "HTTP 503" } }));
  expect(r).toEqual({ ok: false, reason: "fonte indisponível" });
  expect(await resolveHouse(project("x"), ["camara", "senado"], fetcher({}))).toEqual({ ok: false, reason: "não encontrado" });
});

test("Casa: uma fonte fora do ar torna incerto mesmo o que foi achado na outra", async () => {
  const r = await resolveHouse(project("x"), ["camara", "senado"], fetcher({ camara: found("camara", "x"), senado: { ok: false, error: "HTTP 503" } }));
  expect(r).toEqual({ ok: false, reason: "fonte indisponível" });
});

test("Casa: ementa oficial claramente diferente descarta a Casa; sobra a que não informa ementa (ALRS)", async () => {
  const r = await resolveHouse(
    project("Assegura, no Estado do Rio Grande do Sul, ao consumidor adquirente de imóvel a entrega das chaves."),
    ["camara", "senado", "alrs"],
    fetcher({ camara: found("camara", "Dispõe sobre a concessão de benefício assistencial aos indivíduos."), alrs: found("alrs", "") }),
  );
  expect(r).toMatchObject({ ok: true, house: "alrs" });
});

test("Casa: duas Casas sem ementa continuam ambíguas", async () => {
  const r = await resolveHouse(project("Qualquer coisa sobre comércio."), ["camara", "alrs"], fetcher({ camara: found("camara", ""), alrs: found("alrs", "") }));
  expect(r).toEqual({ ok: false, reason: "ambíguo" });
});

const activity = (m: Partial<Record<House, string | null>>) => async (b: SourceBill) => m[b.house] ?? null;

test("Casa: o mesmo projeto na Câmara e no Senado (mesma ementa) fica na Casa onde andou por último", async () => {
  const both = fetcher({ camara: found("camara", "Dispõe sobre bancos."), senado: found("senado", "Dispõe sobre bancos.") });
  const later = activity({ camara: "2024-03-01T10:00:00-03:00", senado: "2025-06-10T10:00:00-03:00" });
  expect(await resolveHouse(project("Dispõe sobre bancos."), ["camara", "senado"], both, later)).toMatchObject({ ok: true, house: "senado", officialId: "senado-5" });
  // Sem ementa no CMS vale o mesmo, porque as duas ementas oficiais são do mesmo projeto.
  expect(await resolveHouse(project(""), ["camara", "senado"], both, activity({ camara: "2025-01-01T00:00:00-03:00" }))).toMatchObject({ ok: true, house: "camara" });
});

test("Casa: ementas oficiais diferentes entre si, ou sem andamento conhecido, continuam ambíguas", async () => {
  const different = fetcher({ camara: found("camara", "Institui o dia nacional do livro."), senado: found("senado", "Dispõe sobre bancos e cooperativas.") });
  const dates = activity({ camara: "2024-01-01T00:00:00-03:00", senado: "2025-01-01T00:00:00-03:00" });
  expect(await resolveHouse(project(""), ["camara", "senado"], different, dates)).toEqual({ ok: false, reason: "ambíguo" });
  const same = fetcher({ camara: found("camara", "Dispõe sobre bancos."), senado: found("senado", "Dispõe sobre bancos.") });
  expect(await resolveHouse(project("Dispõe sobre bancos."), ["camara", "senado"], same, activity({}))).toEqual({ ok: false, reason: "ambíguo" });
});
