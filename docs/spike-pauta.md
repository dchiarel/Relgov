# Teste de leitura de pauta — achados

Executado em 17/11/2026 com os scripts de `spike/` (descartáveis). Cliente identificado como `acompanha-fecomercio-rs/0.1`.

## Resumo

| Casa | Comissões | Plenário | Veredito |
|---|---|---|---|
| Câmara | automático | automático | `auto` |
| Senado | automático | automático | `auto` |
| ALRS | reuniões automáticas; **itens da pauta só em PDF** | automático, mas publicado em cima da hora | `parcial` |

## Câmara dos Deputados

- **Eventos:** `GET https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=AAAA-MM-DD&dataFim=AAAA-MM-DD&itens=100&ordem=ASC&ordenarPor=dataHoraInicio`. Paginado; seguir o link `rel: next`.
- **Pauta de um evento:** `GET .../eventos/{id}/pauta`.
- **Quais eventos têm pauta:** `descricaoTipo` contendo "Deliberativa" ou "Deliberação", exceto "Não Deliberativa". Plenário é o órgão `PLEN`.
- **Campos do evento:** `id`, `dataHoraInicio` (hora local de Brasília, sem fuso), `situacao`, `orgaos[].sigla`, `orgaos[].nome`.
- **Campos do item:** `ordem`, `titulo`, `proposicao_ { id, siglaTipo, numero, ano, ementa }`, `relator { nome, siglaPartido, siglaUf }` (pode ser nulo), `proposicaoRelacionada_` (mesma forma; pode ser nulo), `situacaoItem`.
- **Atenção:** o item muitas vezes é um requerimento ou parecer, e o projeto de interesse vem em `proposicaoRelacionada_`. O cruzamento precisa olhar os dois campos.
- **Volume observado:** 81 eventos em 7 dias, 47 deliberativos, 32 com pauta publicada, 325 itens.
- **Antecedência observada:** em 17/11 havia pauta para 17 e 18/11 e nenhuma reunião deliberativa listada para depois. Na prática, um a dois dias.
- **`sourceKey`:** `camara:{evento.id}:{siglaTipo}-{numero}-{ano}`.
- **robots.txt:** não se aplica à API de dados abertos.

## Senado Federal

- **Comissões:** `GET https://legis.senado.leg.br/dadosabertos/comissao/agenda/AAAAMMDD/AAAAMMDD.json` → `AgendaReuniao.reunioes.reuniao[]`.
  - Reunião: `codigo`, `dataInicio` (hora local, sem fuso), `situacao`, `colegiados.sigla`, `colegiados.nome`, `colegiados.siglaCasa` (`SF` ou `CN`), `versao`.
  - Itens em `partes[].itens[]`: `codigo`, `nome` (ex.: `"PL 660/2023"`), `tipo`, `relatorio`, `siglaRelatorio`, `doma.idProcesso`.
  - O tipo, número e ano saem de `nome` com `parseBillRef`. Itens como `"REQ 42/2026 - CMCVM"` têm sufixo e devem ser tolerados ou ignorados.
- **Plenário:** `GET .../dadosabertos/plenario/agenda/mes/AAAAMMDD.json` → `AgendaPlenario.Sessoes.Sessao[]` (da data informada até o fim do mês; perto da virada do mês, consultar também o dia 1º do mês seguinte).
  - Sessão: `CodigoSessao`, `Data`, `Hora`, `TipoSessao`, `Casa`, `SituacaoSessao`.
  - Matérias em `Materias.Materia[]`: `CodigoMateria`, `SiglaMateria`, `NumeroMateria` (com zeros à esquerda), `AnoMateria`, `Ementa`, `Parecer` (traz o relator em texto).
- **Cuidado de formato:** onde há um só elemento, o JSON traz objeto em vez de lista. Normalizar sempre para lista.
- **Volume observado:** 33 reuniões de comissão e 86 itens em 7 dias; 16 sessões de plenário até o fim do mês.
- **Antecedência observada:** pautas de comissão para os dois dias seguintes; sessões de plenário listadas até o fim do mês, com matérias nas mais próximas.
- **`sourceKey`:** `senado:{reuniao.codigo}:{tipo}-{numero}-{ano}` para comissões e `senado:plen-{CodigoSessao}:{tipo}-{numero}-{ano}` para plenário.
- **robots.txt:** `legis.senado.leg.br/robots.txt` devolve 403; a API é o canal oficial de dados abertos.

## ALRS

Portal `https://ww4.al.rs.gov.br`. O `robots.txt` é o padrão do Drupal e não restringe as páginas usadas aqui.

### Plenário — automático

- `GET /legislativo`. Os dados vêm em JSON dentro do HTML, no bloco `<script type="application/json" data-drupal-selector="drupal-settings-json">`, chave `alergs_opine_proposicoes`. É o mesmo método do coletor do boletim diário.
- `proposicoesOrdemDia.lista[]`: `dthOrdemDia` (`DD/MM/AAAA`), `siglaTipoProposicao`, `nroProposicao`, `anoProposicao`, `ementa`, `proposicaoId`.
- `proposicoesOrdemDiaSessao.lista[]`: `dthOrdemDiaSessao`, os mesmos campos, mais `tipo`, `faseSubTitulo`.
- Não há hora nem relator. Usar 14h00 como hora da sessão.
- **Antecedência: ruim.** Na manhã de terça, 17/11, a página ainda mostrava as ordens do dia de 03/11 e 10/11. A ordem do dia parece entrar só no dia da sessão ou na véspera. O alerta de plenário da ALRS vai chegar tarde; o lançamento manual continua necessário.
- **`sourceKey`:** `alrs:plen-{AAAA-MM-DD}:{tipo}-{numero}-{ano}`.

### Comissões — só as reuniões

- A página `/institucional/agenda-de-eventos?tab=comissoes` carrega os dados de um serviço público do próprio portal: `POST https://ww4.al.rs.gov.br:5000/listarAgendaReunioes`, corpo JSON `{"dataInicial":"DD/MM/AAAA","dataFinal":"DD/MM/AAAA","paginaAtual":1}`. Respondeu 200 ao cliente identificado.
- Resposta `lista[]`: `codComissao`, `nomeComissao`, `descricao`, `dthInicioReuniao`, `horaInicioReuniao`, `dthPublicacaoAgenda` (nulo enquanto a pauta não foi publicada), `nomeLocal`, `urlTexto`.
- **Os itens da pauta não vêm nos dados.** Estão num PDF em `api-nopaper.al.rs.gov.br` (`urlTexto`, link assinado que expira em horas). Esse é o servidor que já recusou o download automático de PDFs ao boletim (erro 400). **Não foi tentado de novo e não será contornado.**
- **Antecedência observada:** boa. Reuniões de terça tiveram a pauta publicada na sexta às 16h41 (88 horas antes); as de quarta, na segunda às 17h26 (40 horas antes).

### Consequência para o aplicativo

- O aplicativo sabe **que** uma comissão da ALRS publicou a pauta e **quando** é a reunião, mas não **quais projetos** estão nela.
- **Decisão do Djonathan (17/11/2026): só lançamento manual.** O aplicativo não avisa quando uma comissão da ALRS publica a pauta e não lê a agenda de comissões da ALRS. A equipe lança os itens na tela "Em pauta" e, a partir daí, o alerta por projeto funciona igual ao das outras Casas.
- Caminho definitivo: pedir à ALRS acesso automatizado aos itens das pautas (ofício ou Lei de Acesso à Informação, art. 8º, § 3º, III).

## Decisões para as Tasks 3 e 7

- `lib/sources/camara.ts` e `lib/sources/senado.ts`: `fetchAgenda` completo.
- `lib/sources/alrs.ts`: `fetchAgenda` devolve só os itens de plenário. Comissões da ALRS ficam fora da coleta. A tela "Em pauta" mostra "ALRS: plenário automático; comissões por lançamento manual".
- As horas das três fontes vêm em horário de Brasília sem fuso; converter para ISO com `-03:00`.
