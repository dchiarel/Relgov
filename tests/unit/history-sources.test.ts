import { expect, test } from "vitest";
import { fakeFetch } from "@/tests/helpers/fake-fetch";
import { sourceFor } from "@/lib/sources";

test("Câmara: tramitação com data, órgão, andamento e situação atual", async () => {
  const body = JSON.stringify({
    dados: [
      { dataHora: "2025-02-25T15:47", siglaOrgao: "PLEN", descricaoTramitacao: "Apresentação de Proposição", descricaoSituacao: null, despacho: "Apresentação da PEC n. 8/2025." },
      { dataHora: "2026-05-27T15:00", siglaOrgao: "CCJC", descricaoTramitacao: "Designação de Relator", descricaoSituacao: "Aguardando Parecer", despacho: "Designado relator." },
    ],
  });
  const r = await sourceFor("camara", fakeFetch([{ match: "/proposicoes/2485341/tramitacoes", body }])).fetchHistory!({ type: "PEC", number: 8, year: 2025 }, "2485341");
  expect(r).toEqual({
    ok: true,
    data: {
      status: "Aguardando Parecer",
      events: [
        { at: "2026-05-27T15:00:00-03:00", body: "CCJC", title: "Designação de Relator", text: "Designado relator." },
        { at: "2025-02-25T15:47:00-03:00", body: "PLEN", title: "Apresentação de Proposição", text: "Apresentação da PEC n. 8/2025." },
      ],
    },
  });
});

test("Senado: informes legislativos e situação atual do processo", async () => {
  const body = JSON.stringify({
    situacaoAtual: "INCLUÍDA NA PAUTA DA REUNIÃO",
    autuacoes: [
      {
        informesLegislativos: [
          { data: "2023-04-04 10:00:00", colegiado: { sigla: "PLEN" }, descricao: "Leitura em Plenário." },
          { data: "2026-11-17 17:13:04", colegiado: { sigla: "CDH" }, descricao: "Recebido o relatório. " },
        ],
      },
    ],
  });
  const r = await sourceFor("senado", fakeFetch([{ match: "/processo/8372443", body }])).fetchHistory!({ type: "PL", number: 660, year: 2023 }, "8372443");
  expect(r).toEqual({
    ok: true,
    data: {
      status: "Incluída na pauta da reunião",
      events: [
        { at: "2026-11-17T17:13:00-03:00", body: "CDH", title: "Recebido o relatório.", text: "" },
        { at: "2023-04-04T10:00:00-03:00", body: "PLEN", title: "Leitura em Plenário.", text: "" },
      ],
    },
  });
});

test("ALRS: situações por período da proposição", async () => {
  const props = [
    {
      siglaTipoProposicao: "PL",
      nroProposicao: "150",
      anoProposicao: "2023",
      proposicaoId: "b",
      situacoesPorPeriodo: [
        { situacao: "ordem do Dia", data: "30/03/2026" },
        { situacao: "autuado(a)", data: "06/03/2023" },
      ],
    },
  ];
  const page = `<script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ alergs_opine_proposicoes: { proposicoes: props } })}</script>`;
  const r = await sourceFor("alrs", fakeFetch([{ match: "/legislativo/pesquisa", body: page }])).fetchHistory!({ type: "PL", number: 150, year: 2023 }, "b");
  expect(r).toEqual({
    ok: true,
    data: {
      status: "Ordem do dia",
      events: [
        { at: "2026-03-30T00:00:00-03:00", body: "", title: "Ordem do dia", text: "" },
        { at: "2023-03-06T00:00:00-03:00", body: "", title: "Autuado(a)", text: "" },
      ],
    },
  });
});
