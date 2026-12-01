# Importação das exportações do CMS — desenho curto

Data: 2026-12-01. Vem antes de tarefas/menções (`2026-11-30-tarefas-mencoes-lembretes-design.md`, já aprovado).

## Por quê

Levar para o RelGov o que a equipe já tem no CMS (projetos, responsáveis, posições e notas) agora, e, antes de
colocar o sistema no ar, rodar de novo com uma exportação mais nova para trazer **só o que faltou**.

## Entradas

- `STG_FATO_RELGOV_PROJETOS_*.csv` (UTF-8, vírgula, aspas, campos com várias linhas): 3.618 projetos em 7.307 linhas
  (a linha se repete por argumento e por coautor; agrupa-se por `ID_PROJETO`).
- `Stg_FATO_PROJETOS_*.csv` (opiniões de empresas, com CNPJ): **não é importado** (sem lugar no RelGov; fica para depois).
- Os arquivos ficam em `.data/cms/` (fora do git). Nada deles vai para o repositório nem para os testes (os testes usam linhas fictícias).

## Abordagens

1. **Script com simulação** — escolhida (decisão minha; o usuário não escolheu e pediu para levar já).
   `npm run importar-cms -- <arquivo.csv>` simula e grava um relatório; `--gravar` grava de verdade. Pode rodar quantas vezes quiser.
2. Tela na Administração — descartada agora: arquivo de 10 MB e milhares de consultas às fontes não cabem numa requisição; a tela seria usada uma vez.

## Regras de mapeamento

**Quais projetos entram**
- `STATUS = TRAMITANDO` → acompanhado (`tracked = true`).
- Arquivado, aprovado, rejeitado, retirado **com posição ou argumentos** → entra **não acompanhado** (guarda a nota, alimenta a busca, sem alertas).
- Demais arquivados/aprovados sem nota → fora.
- `Eventos/Reuniões` e `INDICAÇÃO` → fora.

**Casa**
- `CÂMARA DEPUTADOS` → camara; `SENADO` → senado; `ASSEMBLEIA LEGISLATIVA` → alrs.
- `CONGRESSO` ou vazio (tipos legislativos): o script consulta as fontes oficiais (Câmara e Senado; vazio também ALRS) pelo tipo/número/ano.
  Achou em uma só → essa. Achou em mais de uma → escolhe a de ementa mais parecida com a do CMS; empate → **não importa e lista no relatório**.
  Não achou em nenhuma → não importa e lista. Consultas com pausa entre elas e cache em `.data/cms/casas.json` (a segunda rodada não repete).
- `CÂMARA DE VEREADORES`/`CÂMARA MUNICIPAL` → projeto MAN "Câmara de Vereadores".

**Projetos MAN**
- `INFRAESTRUTURA` → MAN infraestrutura; `EXECUTIVO` → MAN Poder Executivo, esfera pela Casa (Assembleia → estadual, Congresso → federal, vazio → estadual, listado no relatório);
  `LEGISLATIVO` → MAN Câmara de Vereadores. Título = `TITULO_PROJETO` (ou ementa cortada em 200); descrição = ementa.
  Numeração MAN segue a regra atual (sequencial pelo ano de entrada no RelGov).

**Campos do projeto**
- Novo campo `bills.cms_id` (único) = `ID_PROJETO`: é o que torna a segunda rodada segura.
- Novo campo `bills.nickname` ("nome curto", até 80) = `TITULO_PROJETO` sem o "Casa - tipo - número - ano" — aparece ao lado do número e entra na busca (ex.: "Escala 6x1").
- Ementa (`summary`) = a do CMS; a rotina diária depois corrige pela fonte oficial e lê a tramitação.
- Responsável: `ASSESSOR_RESPONSAVEL` casado com a equipe por nome sem acento (Marcia Lang, Jéssica Oliveira, Djonathan Chiarel, Eduardo Pereira, Adriano Beuren);
  quem não está na equipe (Angelo, Carlão) → sem responsável, listado.
- Posição do projeto: Apoia → favor; Com Ressalvas → favor_reservas; Não Apoia → contra.

**Nota técnica** (quando há posição, resumo ou argumentos)
- Uma versão **aprovada**, marcada "Importada do CMS" (novo campo `note_versions.source = 'cms'`), sem aprovador, com a data da exportação.
- Nome curto = nome curto do projeto; posição como acima; resumo = `RESUMO` sem HTML.
- Argumentos: `ARGUMENTACAO_INICIAL` (se houver) vira o primeiro, "Argumentação inicial"; depois cada `TITULO_CLASSE` + `ANALISE_DE_IMPACTO_CLASSE` distinto, na ordem do arquivo, com o símbolo padrão.
- HTML vira texto: parágrafos e `<br>` viram quebras de linha, entidades decodificadas, demais marcas removidas. Texto acima do limite (4.000) é cortado com "[…]" e listado.
- A impressão da nota mostra "Importada do CMS em dd/mm/aaaa" no lugar do aprovador.

**Fora agora**: conselhos temáticos (CONCELHO/posicionamento/data), prioridade, plataforma, tema, autor/relator/comissão (as fontes trazem), opiniões das empresas.

## Segunda rodada ("só o que faltou")

Só **acrescenta**, nunca sobrescreve o que a equipe mexeu no RelGov:
- projeto com `cms_id` novo → entra pelas regras acima;
- projeto já existente sem nota → ganha a nota do CMS, se houver;
- projeto já existente sem responsável → ganha o do CMS, se houver;
- projeto que já existe pelo número (cadastrado à mão no RelGov) → recebe o `cms_id` e segue as duas regras anteriores, sem duplicar.

## Relatório

`.data/cms/relatorio-<data>.txt`: totais (acompanhados, não acompanhados, MAN, notas, argumentos), e listas com o motivo:
Casa não identificada, não encontrado nas fontes, ambíguo, responsável fora da equipe, texto cortado, esfera presumida.

## Testes

Integração com PGlite e CSV fictício: agrupamento das linhas repetidas; cada regra de entra/fora; Casa por consulta (fonte falsa) incluindo ambíguo;
MAN e esfera; responsável; nota e argumentos com HTML limpo; segunda rodada não duplica nem sobrescreve; casar com projeto já cadastrado.

## Depois

Rodar a simulação com os arquivos atuais na base local, mostrar o relatório ao usuário, e só gravar com o "sim" dele.
