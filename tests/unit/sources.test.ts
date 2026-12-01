import { expect, test } from "vitest";
import { fakeFetch } from "@/tests/helpers/fake-fetch";
import { sourceFor } from "@/lib/sources";
import { USER_AGENT } from "@/lib/sources/http";

const NOT_FOUND = "Projeto não encontrado na fonte oficial.";

// ---------- Câmara ----------

test("Câmara: fetchBill traz identificador oficial, ementa e autores proponentes", async () => {
  const f = fakeFetch([
    { match: "/autores", fixture: "camara-autores.json" },
    { match: "/proposicoes?", fixture: "camara-proposicao.json" },
  ]);
  const r = await sourceFor("camara", f).fetchBill({ type: "PEC", number: 8, year: 2025 });
  expect(r).toEqual({
    ok: true,
    data: {
      house: "camara",
      type: "PEC",
      number: 8,
      year: 2025,
      officialId: "2485341",
      summary: expect.stringContaining("redução da jornada de trabalho"),
      author: "Adail Filho, Airton Faleiro",
    },
  });
  expect(f.calls[0].url).toContain("siglaTipo=PEC&numero=8&ano=2025");
  expect(new Headers(f.calls[0].init?.headers).get("user-agent")).toBe(USER_AGENT);
});

test("Câmara: projeto inexistente", async () => {
  const f = fakeFetch([{ match: "/proposicoes?", fixture: "camara-proposicao-vazia.json" }]);
  expect(await sourceFor("camara", f).fetchBill({ type: "PL", number: 999999, year: 2025 })).toEqual({
    ok: false,
    error: NOT_FOUND,
  });
});

test("Câmara: HTTP 500 vira erro, sem exceção", async () => {
  const f = fakeFetch([{ match: "/proposicoes?", body: "oops", status: 500 }]);
  expect(await sourceFor("camara", f).fetchBill({ type: "PL", number: 1, year: 2025 })).toEqual({
    ok: false,
    error: "HTTP 500",
  });
});

test("Câmara: falha ao buscar autores não derruba o projeto", async () => {
  const f = fakeFetch([
    { match: "/autores", body: "", status: 503 },
    { match: "/proposicoes?", fixture: "camara-proposicao.json" },
  ]);
  const r = await sourceFor("camara", f).fetchBill({ type: "PEC", number: 8, year: 2025 });
  expect(r.ok && r.data.author).toBe("");
});

test("Câmara: fetchLegislators segue a paginação e traz todos os estados", async () => {
  const page2 = JSON.stringify({
    dados: [{ id: 999, nome: "Zé Teste", siglaPartido: "XX", siglaUf: "RS" }],
    links: [{ rel: "self", href: "x" }],
  });
  const f = fakeFetch([
    { match: "pagina=2", body: page2 },
    { match: "/deputados?", fixture: "camara-deputados.json" },
  ]);
  const r = await sourceFor("camara", f).fetchLegislators();
  if (!r.ok) throw new Error(r.error);
  expect(r.data).toHaveLength(5);
  expect(r.data[0]).toMatchObject({ house: "camara", officialId: "204379", name: "Acácio Favacho", party: "MDB", state: "AP" });
  expect(r.data[4].name).toBe("Zé Teste");
});

test("Câmara: rede fora do ar vira erro, sem exceção", async () => {
  const f = (async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  const r = await sourceFor("camara", f).fetchLegislators();
  expect(r).toEqual({ ok: false, error: "fetch failed" });
});

// ---------- Senado ----------

test("Senado: fetchBill", async () => {
  const f = fakeFetch([{ match: "/processo?", fixture: "senado-processo.json" }]);
  const r = await sourceFor("senado", f).fetchBill({ type: "PL", number: 660, year: 2023 });
  expect(r).toEqual({
    ok: true,
    data: {
      house: "senado",
      type: "PL",
      number: 660,
      year: 2023,
      officialId: "8372443",
      summary: expect.stringContaining("Escola sem Partido"),
      author: "Senador Magno Malta (PL/ES)",
    },
  });
  expect(f.calls[0].url).toContain("sigla=PL&numero=660&ano=2023");
});

test("Senado: projeto inexistente (lista vazia)", async () => {
  const f = fakeFetch([{ match: "/processo?", body: "[]" }]);
  expect(await sourceFor("senado", f).fetchBill({ type: "PL", number: 1, year: 1900 })).toEqual({
    ok: false,
    error: NOT_FOUND,
  });
});

test("Senado: fetchLegislators", async () => {
  const f = fakeFetch([{ match: "/senador/lista/atual", fixture: "senado-senadores.json" }]);
  const r = await sourceFor("senado", f).fetchLegislators();
  if (!r.ok) throw new Error(r.error);
  expect(r.data).toHaveLength(3);
  expect(r.data[0]).toMatchObject({ house: "senado", officialId: "5672", name: "Alan Rick" });
  expect(r.data[0].party).not.toBe("");
  expect(r.data[0].state).toHaveLength(2);
});

test("Senado: resposta que não é JSON vira erro", async () => {
  const f = fakeFetch([{ match: "/senador/lista/atual", body: "<html>manutenção</html>" }]);
  const r = await sourceFor("senado", f).fetchLegislators();
  expect(r).toEqual({ ok: false, error: "Resposta inesperada da fonte oficial." });
});

// ---------- ALRS ----------

test("ALRS: fetchBill lê o bloco de dados da página de pesquisa", async () => {
  const f = fakeFetch([{ match: "/legislativo/pesquisa", fixture: "alrs-pesquisa.html" }]);
  const r = await sourceFor("alrs", f).fetchBill({ type: "PL", number: 150, year: 2023 });
  expect(r).toEqual({
    ok: true,
    data: {
      house: "alrs",
      type: "PL",
      number: 150,
      year: 2023,
      officialId: "2b241ec0-597f-11ee-9cfe-0242c0a8a005",
      summary: expect.stringContaining("Revisão dos Gastos Públicos"),
      author: "Deputado(a) Rodrigo Lorenzoni",
    },
  });
  expect(f.calls[0].url).toContain("siglaTipoProposicao=PL&nroProposicao=150&anoProposicao=2023");
});

test("ALRS: página sem o bloco de dados vira erro", async () => {
  const f = fakeFetch([{ match: "/legislativo/pesquisa", body: "<html><body>nada</body></html>" }]);
  expect(await sourceFor("alrs", f).fetchBill({ type: "PL", number: 150, year: 2023 })).toEqual({
    ok: false,
    error: "Resposta inesperada da fonte oficial.",
  });
});

test("ALRS: pesquisa sem resultado", async () => {
  const body =
    '<script type="application/json" data-drupal-selector="drupal-settings-json">{"alergs_opine_proposicoes":{"proposicoes":[]}}</script>';
  const f = fakeFetch([{ match: "/legislativo/pesquisa", body }]);
  expect(await sourceFor("alrs", f).fetchBill({ type: "PL", number: 1, year: 1900 })).toEqual({
    ok: false,
    error: NOT_FOUND,
  });
});

test("ALRS: recusa do servidor (403) vira erro e não é repetida", async () => {
  const f = fakeFetch([{ match: "/legislativo/pesquisa", body: "", status: 403 }]);
  expect(await sourceFor("alrs", f).fetchBill({ type: "PL", number: 150, year: 2023 })).toEqual({
    ok: false,
    error: "HTTP 403",
  });
  expect(f.calls).toHaveLength(1);
});

test("ALRS: fetchLegislators", async () => {
  const f = fakeFetch([{ match: "/listarDestaqueDeputados", fixture: "alrs-deputados.json" }]);
  const r = await sourceFor("alrs", f).fetchLegislators();
  if (!r.ok) throw new Error(r.error);
  expect(r.data).toHaveLength(5);
  expect(r.data[0]).toMatchObject({ house: "alrs", officialId: "2144", name: "Adão Pretto Filho", party: "PT", state: "RS" });
});

// ---------- A busca pode devolver outro projeto: só vale o que bate com tipo, número e ano ----------

test("Câmara: ignora resultado que não é o projeto pedido", async () => {
  const body = JSON.stringify({
    dados: [
      { id: 1, siglaTipo: "PLP", numero: 8, ano: 2025, ementa: "Outro" },
      { id: 2, siglaTipo: "PEC", numero: 8, ano: "2025", ementa: "Certo" },
    ],
  });
  const f = fakeFetch([
    { match: "/autores", body: JSON.stringify({ dados: [] }) },
    { match: "/proposicoes?", body },
  ]);
  const r = await sourceFor("camara", f).fetchBill({ type: "PEC", number: 8, year: 2025 });
  expect(r.ok && [r.data.officialId, r.data.summary]).toEqual(["2", "Certo"]);
  const only = fakeFetch([{ match: "/proposicoes?", body: JSON.stringify({ dados: [{ id: 1, siglaTipo: "PLP", numero: 8, ano: 2025 }] }) }]);
  expect(await sourceFor("camara", only).fetchBill({ type: "PEC", number: 8, year: 2025 })).toEqual({ ok: false, error: NOT_FOUND });
});

test("Senado: confere a identificação do processo", async () => {
  const body = JSON.stringify([
    { id: 1, identificacao: "PLS 660/2023", ementa: "Outro" },
    { id: 2, identificacao: "PL 660/2023", ementa: "Certo", autoria: "Sen. X" },
  ]);
  const r = await sourceFor("senado", fakeFetch([{ match: "/processo?", body }])).fetchBill({ type: "PL", number: 660, year: 2023 });
  expect(r.ok && [r.data.officialId, r.data.summary]).toEqual(["2", "Certo"]);
  const only = fakeFetch([{ match: "/processo?", body: JSON.stringify([{ id: 1, identificacao: "PLS 660/2023" }]) }]);
  expect(await sourceFor("senado", only).fetchBill({ type: "PL", number: 660, year: 2023 })).toEqual({ ok: false, error: NOT_FOUND });
});

test("ALRS: confere tipo, número e ano da proposição", async () => {
  const page = (props: object[]) =>
    `<script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ alergs_opine_proposicoes: { proposicoes: props } })}</script>`;
  const outro = { siglaTipoProposicao: "PLC", nroProposicao: "150", anoProposicao: "2023", proposicaoId: "a", ementa: "Outro" };
  const certo = { siglaTipoProposicao: "PL", nroProposicao: "150", anoProposicao: "2023", proposicaoId: "b", ementa: "Certo" };
  const r = await sourceFor("alrs", fakeFetch([{ match: "/legislativo/pesquisa", body: page([outro, certo]) }])).fetchBill({ type: "PL", number: 150, year: 2023 });
  expect(r.ok && [r.data.officialId, r.data.summary]).toEqual(["b", "Certo"]);
  const only = fakeFetch([{ match: "/legislativo/pesquisa", body: page([outro]) }]);
  expect(await sourceFor("alrs", only).fetchBill({ type: "PL", number: 150, year: 2023 })).toEqual({ ok: false, error: NOT_FOUND });
});

// ---------- Foto, e-mail e comissões ----------

test("as três Casas trazem foto oficial e e-mail do gabinete", async () => {
  const cam = fakeFetch([{ match: "/deputados?", body: JSON.stringify({ dados: [{ id: 1, nome: "Dep. A", siglaPartido: "P", siglaUf: "RS", urlFoto: "https://camara/1.jpg", email: "dep.a@camara.leg.br" }], links: [] }) }]);
  const c = await sourceFor("camara", cam).fetchLegislators();
  expect(c.ok && c.data[0]).toMatchObject({ photoUrl: "https://camara/1.jpg", email: "dep.a@camara.leg.br" });

  const senBody = { ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: [{ IdentificacaoParlamentar: { CodigoParlamentar: "5", NomeParlamentar: "Sen. B", SiglaPartidoParlamentar: "Q", UfParlamentar: "RS", UrlFotoParlamentar: "http://senado/5.jpg", EmailParlamentar: "sen.b@senado.leg.br" } }] } } };
  const s = await sourceFor("senado", fakeFetch([{ match: "/senador/lista/atual", body: JSON.stringify(senBody) }])).fetchLegislators();
  expect(s.ok && s.data[0]).toMatchObject({ photoUrl: "https://senado/5.jpg", email: "sen.b@senado.leg.br" });

  const alBody = { lista: [{ idDeputado: 7, nomeDeputado: "Dep. C ", siglaPartido: "R", fotoGrandeDeputado: "https://al/7_G.jpg", emailDeputado: "c@al.rs.gov.br" }] };
  const a = await sourceFor("alrs", fakeFetch([{ match: "/listarDestaqueDeputados", body: JSON.stringify(alBody) }])).fetchLegislators();
  expect(a.ok && a.data[0]).toMatchObject({ name: "Dep. C", photoUrl: "https://al/7_G.jpg", email: "c@al.rs.gov.br" });
});

test("comissões: Câmara e Senado só as atuais; ALRS não informa", async () => {
  const cam = fakeFetch([
    {
      match: "/deputados/1/orgaos",
      body: JSON.stringify({
        dados: [
          { siglaOrgao: "CCJC", nomeOrgao: "Comissão de Constituição e Justiça e de Cidadania", titulo: "Titular", dataFim: null },
          { siglaOrgao: "CFT", nomeOrgao: "Comissão de Finanças e Tributação", titulo: "Suplente", dataFim: "2025-01-31T00:00" },
          { siglaOrgao: "PLEN", nomeOrgao: "Plenário", titulo: "Titular", dataFim: null },
        ],
        links: [],
      }),
    },
  ]);
  expect(await sourceFor("camara", cam).fetchCommittees!("1")).toEqual({
    ok: true,
    data: [{ acronym: "CCJC", name: "Comissão de Constituição e Justiça e de Cidadania", role: "Titular" }],
  });
  const senBody = {
    MembroComissaoParlamentar: {
      Parlamentar: {
        MembroComissoes: {
          Comissao: [
            { IdentificacaoComissao: { SiglaComissao: "CAE", NomeComissao: "Comissão de Assuntos Econômicos" }, DescricaoParticipacao: "Titular" },
            { IdentificacaoComissao: { SiglaComissao: "CAS", NomeComissao: "Comissão de Assuntos Sociais" }, DescricaoParticipacao: "Suplente", DataFim: "2024-02-01" },
          ],
        },
      },
    },
  };
  expect(await sourceFor("senado", fakeFetch([{ match: "/senador/5/comissoes", body: JSON.stringify(senBody) }])).fetchCommittees!("5")).toEqual({
    ok: true,
    data: [{ acronym: "CAE", name: "Comissão de Assuntos Econômicos", role: "Titular" }],
  });
  expect(sourceFor("alrs", fakeFetch([])).fetchCommittees).toBeUndefined();
});

// ---------- Data de nascimento ----------

test("Câmara: data de nascimento vem da ficha do deputado", async () => {
  const f = fakeFetch([{ match: "/deputados/204554", body: JSON.stringify({ dados: { id: 204554, dataNascimento: "1965-02-13" } }) }]);
  expect(await sourceFor("camara", f).fetchBirthdate!("204554")).toEqual({ ok: true, data: "1965-02-13" });
  expect(f.calls[0].url).toMatch(/\/deputados\/204554$/);
});

test("Senado: data de nascimento vem dos dados básicos", async () => {
  const body = { DetalheParlamentar: { Parlamentar: { DadosBasicosParlamentar: { DataNascimento: "1972-11-06" } } } };
  const f = fakeFetch([{ match: "/senador/5012.json", body: JSON.stringify(body) }]);
  expect(await sourceFor("senado", f).fetchBirthdate!("5012")).toEqual({ ok: true, data: "1972-11-06" });
});

test("nascimento ausente ou fora do formato vira null; erro HTTP vira erro", async () => {
  const sem = fakeFetch([{ match: "/deputados/1", body: JSON.stringify({ dados: { id: 1, dataNascimento: null } }) }]);
  expect(await sourceFor("camara", sem).fetchBirthdate!("1")).toEqual({ ok: true, data: null });
  const torto = fakeFetch([{ match: "/senador/2.json", body: JSON.stringify({ DetalheParlamentar: { Parlamentar: { DadosBasicosParlamentar: { DataNascimento: "06/11/1972" } } } }) }]);
  expect(await sourceFor("senado", torto).fetchBirthdate!("2")).toEqual({ ok: true, data: null });
  const fora = fakeFetch([{ match: "/deputados/3", body: "x", status: 503 }]);
  expect(await sourceFor("camara", fora).fetchBirthdate!("3")).toEqual({ ok: false, error: "HTTP 503" });
  expect(sourceFor("alrs").fetchBirthdate).toBeUndefined();
});

test("data de nascimento impossível na fonte vira null", async () => {
  for (const bad of ["1960-13-05", "0000-00-00", "1970-02-30"]) {
    const f = fakeFetch([{ match: "/deputados/9", body: JSON.stringify({ dados: { id: 9, dataNascimento: bad } }) }]);
    expect(await sourceFor("camara", f).fetchBirthdate!("9")).toEqual({ ok: true, data: null });
  }
});
