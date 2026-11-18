import { expect, test } from "vitest";
import { fakeFetch } from "@/tests/helpers/fake-fetch";
import { sourceFor } from "@/lib/sources";

const FROM = "2026-11-17";
const TO = "2026-12-01";

// ---------- Câmara ----------

test("Câmara: lê a pauta só dos eventos deliberativos", async () => {
  const f = fakeFetch([
    { match: "/eventos/83249/pauta", fixture: "camara-pauta.json" },
    { match: "/pauta", fixture: "camara-pauta-vazia.json" },
    { match: "/eventos?", fixture: "camara-eventos.json" },
  ]);
  const r = await sourceFor("camara", f).fetchAgenda(FROM, TO);
  if (!r.ok) throw new Error(r.error);
  // Dado real: o item é um relatório (REL) e o projeto de interesse vem como relacionado, com número em texto.
  expect(r.data.map((e) => e.sourceKey)).toEqual(["camara:83249:REL-1-2026", "camara:83249:SOR-1-2026"]);
  expect(r.data[1]).toEqual({
    house: "camara",
    ref: { type: "SOR", number: 1, year: 2026 },
    body: expect.stringContaining("Pessoas com Deficiência"),
    startsAt: "2026-11-17T13:00:00-03:00",
    rapporteur: "Rodrigo Rollemberg",
    sourceKey: "camara:83249:SOR-1-2026",
  });
  expect(f.calls[0].url).toContain(`dataInicio=${FROM}&dataFim=${TO}`);
  // 1 lista de eventos + 2 pautas (os dois deliberativos); o evento não deliberativo não é consultado
  expect(f.calls.filter((c) => c.url.includes("/pauta"))).toHaveLength(2);
});

test("Câmara: o projeto principal vem em proposicaoRelacionada_ quando o item é um parecer ou requerimento", async () => {
  const eventos = JSON.stringify({
    dados: [{ id: 1, dataHoraInicio: "2026-11-18T10:00", situacao: "Convocada", descricaoTipo: "Reunião Deliberativa", orgaos: [{ sigla: "CFT", nome: "Comissão de Finanças e Tributação" }] }],
    links: [],
  });
  const pauta = JSON.stringify({
    dados: [
      {
        ordem: 1,
        proposicao_: { id: 10, siglaTipo: "PRL", numero: 2, ano: 2026 },
        proposicaoRelacionada_: { id: 11, siglaTipo: "PL", numero: 418, ano: 2026 },
        relator: { nome: "Dep. Relatora" },
      },
      { ordem: 2, proposicao_: { id: 11, siglaTipo: "PL", numero: 418, ano: 2026 }, proposicaoRelacionada_: null, relator: null },
      { ordem: 3, proposicao_: null, proposicaoRelacionada_: null, relator: null },
    ],
  });
  const f = fakeFetch([
    { match: "/pauta", body: pauta },
    { match: "/eventos?", body: eventos },
  ]);
  const r = await sourceFor("camara", f).fetchAgenda(FROM, TO);
  if (!r.ok) throw new Error(r.error);
  expect(r.data.map((e) => e.sourceKey)).toEqual(["camara:1:PRL-2-2026", "camara:1:PL-418-2026"]);
  expect(r.data[1]).toMatchObject({ body: "Comissão de Finanças e Tributação", rapporteur: "Dep. Relatora", startsAt: "2026-11-18T10:00:00-03:00" });
});

test("Câmara: evento cancelado é ignorado", async () => {
  const eventos = JSON.stringify({
    dados: [{ id: 1, dataHoraInicio: "2026-11-18T10:00", situacao: "Cancelada", descricaoTipo: "Reunião Deliberativa", orgaos: [{ sigla: "CFT", nome: "CFT" }] }],
    links: [],
  });
  const f = fakeFetch([{ match: "/eventos?", body: eventos }]);
  expect(await sourceFor("camara", f).fetchAgenda(FROM, TO)).toEqual({ ok: true, data: [] });
});

test("Câmara: falha numa pauta invalida a coleta inteira (não devolve lista parcial)", async () => {
  const f = fakeFetch([
    { match: "/eventos/83249/pauta", fixture: "camara-pauta.json" },
    { match: "/pauta", body: "", status: 502 },
    { match: "/eventos?", fixture: "camara-eventos.json" },
  ]);
  expect(await sourceFor("camara", f).fetchAgenda(FROM, TO)).toEqual({ ok: false, error: "HTTP 502" });
});

// ---------- Senado ----------

test("Senado: junta comissões e plenário", async () => {
  const f = fakeFetch([
    { match: "/comissao/agenda/", fixture: "senado-comissoes.json" },
    { match: "/plenario/agenda/mes/", fixture: "senado-plenario.json" },
  ]);
  const r = await sourceFor("senado", f).fetchAgenda(FROM, TO);
  if (!r.ok) throw new Error(r.error);
  expect(f.calls.some((c) => c.url.includes("/comissao/agenda/20261117/20261201.json"))).toBe(true);
  // a janela cruza a virada do mês: consulta novembro e dezembro
  expect(f.calls.filter((c) => c.url.includes("/plenario/agenda/mes/")).map((c) => c.url.slice(-13))).toEqual(["20261117.json", "20261201.json"]);

  const comissao = r.data.find((e) => e.sourceKey === "senado:15060:PLS-253-2017");
  expect(comissao).toMatchObject({
    house: "senado",
    ref: { type: "PLS", number: 253, year: 2017 },
    startsAt: "2026-11-18T11:15:00-03:00",
  });
  expect(comissao!.body).toContain("Direitos Humanos");

  const plenario = r.data.find((e) => e.sourceKey === "senado:plen-594178:PLP-299-2026");
  expect(plenario).toMatchObject({ ref: { type: "PLP", number: 299, year: 2026 }, body: "Plenário do Senado", startsAt: "2026-11-17T14:00:00-03:00" });
  expect(plenario!.rapporteur).toBe("Senador Eduardo Braga");
  // sem duplicatas, apesar de o plenário ser consultado duas vezes
  expect(new Set(r.data.map((e) => e.sourceKey)).size).toBe(r.data.length);
});

test("Senado: se o plenário falhar, a coleta inteira falha", async () => {
  const f = fakeFetch([
    { match: "/comissao/agenda/", fixture: "senado-comissoes.json" },
    { match: "/plenario/agenda/mes/", body: "", status: 503 },
  ]);
  expect(await sourceFor("senado", f).fetchAgenda(FROM, TO)).toEqual({ ok: false, error: "HTTP 503" });
});

test("Senado: reunião única vem como objeto, não lista, e é lida do mesmo jeito", async () => {
  const comissoes = JSON.stringify({
    AgendaReuniao: {
      reunioes: {
        reuniao: {
          codigo: "7",
          dataInicio: "2026-11-19T09:00:00.000",
          situacao: "Agendada",
          colegiados: { sigla: "CAE", nome: "Comissão de Assuntos Econômicos" },
          partes: { itens: { codigo: "1", nome: "PL 10/2026" } },
        },
      },
    },
  });
  const f = fakeFetch([
    { match: "/comissao/agenda/", body: comissoes },
    { match: "/plenario/agenda/mes/", body: JSON.stringify({ AgendaPlenario: { Sessoes: null } }) },
  ]);
  const r = await sourceFor("senado", f).fetchAgenda("2026-11-17", "2026-11-24");
  expect(r).toEqual({
    ok: true,
    data: [
      {
        house: "senado",
        ref: { type: "PL", number: 10, year: 2026 },
        body: "Comissão de Assuntos Econômicos",
        startsAt: "2026-11-19T09:00:00-03:00",
        sourceKey: "senado:7:PL-10-2026",
      },
    ],
  });
});

// ---------- ALRS ----------

test("ALRS: lê só o plenário, da página /legislativo, e respeita a janela", async () => {
  const f = fakeFetch([{ match: "/legislativo", fixture: "alrs-legislativo.html" }]);
  const r = await sourceFor("alrs", f).fetchAgenda("2026-11-01", "2026-11-30");
  if (!r.ok) throw new Error(r.error);
  expect(r.data.map((e) => e.sourceKey).sort()).toEqual([
    "alrs:plen-2026-11-03:PL-150-2023",
    "alrs:plen-2026-11-03:PL-44-2024",
    "alrs:plen-2026-11-10:PL-240-2022",
    "alrs:plen-2026-11-10:PL-44-2024",
  ]);
  expect(r.data[0]).toMatchObject({ house: "alrs", body: "Plenário da ALRS", startsAt: "2026-11-03T14:00:00-03:00" });
  expect(f.calls).toHaveLength(1);

  const fora = await sourceFor("alrs", fakeFetch([{ match: "/legislativo", fixture: "alrs-legislativo.html" }])).fetchAgenda("2026-11-17", "2026-12-01");
  expect(fora).toEqual({ ok: true, data: [] });
});

test("ALRS: página sem o bloco de dados é falha, não pauta vazia", async () => {
  const f = fakeFetch([{ match: "/legislativo", body: "<html>manutenção</html>" }]);
  expect(await sourceFor("alrs", f).fetchAgenda(FROM, TO)).toEqual({ ok: false, error: "Resposta inesperada da fonte oficial." });
});

test("Câmara: lista de eventos que não termina no limite de páginas é falha, não pauta parcial", async () => {
  // Pauta parcial faria itens ainda agendados parecerem fora de pauta.
  const endless = JSON.stringify({ dados: [], links: [{ rel: "next", href: "https://dadosabertos.camara.leg.br/api/v2/eventos?pagina=n" }] });
  const f = fakeFetch([{ match: "/eventos?", body: endless }]);
  const r = await sourceFor("camara", f).fetchAgenda(FROM, TO);
  expect(r).toEqual({ ok: false, error: "A Câmara devolveu mais páginas de eventos do que o limite de leitura; a pauta da semana não foi lida por inteiro." });
});
