# Extração completa do banco do CMS antigo (Projetos & Ações) — instruções para o assistente de IA da TI

> Para a pessoa da TI: cole este documento inteiro no seu assistente (Claude ou outro) que tem acesso ao SQL Server do CMS. Ele explica o que precisamos e como fazer com segurança. Leia a seção "Regras" antes de liberar a execução.

## Contexto

A Fecomércio-RS está migrando o módulo **Projetos & Ações** do CMS antigo (https://cms.fecomercio-rs.org.br, API `cmsrepresenta`) para um sistema novo, o RelGov. Já importamos o que as telas do CMS conseguem exportar, mas essas exportações:

- não trazem o código do projeto nas ações (nem a casa legislativa), o que obriga a ligar cada ação ao projeto pelo número — e falha em parte dos casos;
- saem vazias quando o volume é grande;
- não trazem notas, posicionamento e responsável dos projetos criados depois de julho de 2026.

Precisamos de uma extração direta do banco SQL Server, completa e com as chaves que ligam as tabelas.

## Regras (obrigatórias)

1. **Somente leitura.** Use apenas `SELECT` e consultas ao catálogo (`INFORMATION_SCHEMA`, `sys.*`). Nada de `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `TRUNCATE`, `ALTER`, `CREATE`, `DROP`, `EXEC` de procedures que alterem dados, nem tabelas temporárias no banco de produção. Se possível, conecte com um usuário só de leitura ou numa réplica/cópia.
2. **Sem credenciais.** Não exporte senhas, hashes de senha, tokens, chaves de API, segredos de integração nem dados de sessão/login. Se uma tabela tiver essas colunas, exporte a tabela **sem** elas e anote no manifesto quais colunas foram omitidas. Únicas exceções, pedidas no item 2.4: as chaves de cada inscrição de notificação (são do aparelho, necessárias para enviar o alerta) e, entregues à parte por canal seguro, as chaves do servidor de notificação do Representa+.
3. **Sem bloquear o sistema.** Consultas grandes com `WITH (NOLOCK)` ou fora do horário de uso; se uma tabela tiver milhões de linhas, avise antes de extrair.
4. **Não altere nada para "corrigir" dados.** Exporte como está; nós tratamos aqui.
5. Os arquivos contêm informação interna: entregue numa pasta compartilhada interna (rede ou OneDrive corporativo), não por e-mail nem serviço público.

## Passo 1 — Descobrir a estrutura

1. Liste todos os bancos/esquemas relacionados ao CMS (procure nomes como `cms`, `representa`, `cmsrepresenta`, `relgov`, `projeto`, `project`, `acao`, `action`, `parlamentar`, `votacao`, `notificacao`).
2. Para cada tabela e view desses esquemas, levante: nome, quantidade de linhas, colunas (nome, tipo, se aceita nulo), chave primária e chaves estrangeiras.
3. Existe uma tabela ou view chamada **`STG_FATO_RELGOV_PROJETOS`** (foi dela que veio nossa exportação de julho). Localize-a e descubra de quais tabelas ela é montada — isso mostra onde estão projetos, notas e argumentos.
4. Gere o arquivo `00_estrutura.csv` com uma linha por coluna: `esquema, tabela, tipo_objeto (tabela/view), linhas, coluna, tipo_dado, aceita_nulo, chave_primaria (S/N), referencia (tabela.coluna da FK, se houver)`.

## Passo 2 — Extrair

Exporte **todas as linhas** (inclusive registros encerrados, arquivados, inativos e excluídos logicamente), com **todas as colunas** exceto as do item 2 das Regras. Um arquivo por tabela.

### 2.1 Projetos (prioridade máxima)

- `01_STG_FATO_RELGOV_PROJETOS.csv`: a view/tabela `STG_FATO_RELGOV_PROJETOS` **atualizada**, com exatamente estas colunas (as mesmas da exportação de julho), uma linha por argumento × coautor como ela já é:
  `TIPO, NUMERO, ANO, STATUS, CASA LEGISLATIVA, EMENTA, CONCELHO, PLATAFORMA, PRIORIDADE, MOTIVO PRIORIDADE, PROJETO FECOMERCIO, TEMA, RESUMO, PROJETO_CONSOLIDADO, APENSADO, COMISSAO, SITUACAO, TIPO_RELATOR, RELATOR, TIPO_AUTOR, AUTOR, AUTOR_UF, ID_PROJETO, NOTIFICAR_ENTRADA, TITULO_PROJETO, ASSESSOR_RESPONSAVEL, CONCELHO_DATA, CONCELHO_POSICIONAMENTO, ARGUMENTACAO_INICIAL, CLASSE, TITULO_CLASSE, ANALISE_DE_IMPACTO_CLASSE, RELATOR_PARECER, OBSERVACAO_TRAMITACAO, AUTOR_PARTIDO, TIPO_COAUTOR, COAUTOR_NOME, COAUTOR_PARTIDO`
  Se a view filtrar algo (por status, data ou ativo), traga também sem o filtro e diga no manifesto qual era o filtro.
- Além da view, as **tabelas de origem** dela (projeto, argumentos/classes, análises de impacto, coautores, assessores etc.), cada uma no seu arquivo, com IDs e chaves estrangeiras, e com as datas de criação e de última alteração.

### 2.2 Ações dos projetos (prioridade máxima)

- `02_acoes.csv`: a tabela de ações (na tela: Projetos & Ações → Visão "Por Ação"; na API: `projectAction`). Precisamos, no mínimo:
  - ID da ação;
  - **ID do projeto** (o mesmo `ID_PROJETO` do item 2.1) — é o dado mais importante deste pedido;
  - casa legislativa;
  - data da ação;
  - descrição;
  - tipo e nome do parlamentar, e o **ID do parlamentar**;
  - comissão;
  - resultados (pendente, sim, não);
  - datas de criação/alteração e marcação de excluído, se houver.
- Se a ação tiver tabelas filhas (vários parlamentares por ação, anexos, comentários), exporte cada uma com a chave da ação.

### 2.3 Demais dados do módulo

Um arquivo por tabela, com IDs e chaves:

- Votações (e os votos por parlamentar, se existirem);
- Parlamentares (com casa, partido, UF, cargo e ID usado nas ações);
- Notificações (configuração e histórico);
- Integrações com as Casas Legislativas (vínculo do projeto com o código oficial na Câmara, no Senado e na Assembleia, se existir);
- Tramitação/andamentos registrados no CMS, se existirem;
- Cadastros de apoio: tipos de projeto, status, situação, parecer, comissões, temas, conselhos, plataformas, prioridades, classes de argumento, tipos de parlamentar e qualquer outra tabela de domínio usada pelas anteriores;
- Usuários/assessores: **somente** ID, nome, e-mail institucional e se está ativo — sem senha nem dados de acesso.

### 2.4 Representa+ (mesmo banco ou banco vizinho — API `bff/representa`)

O Representa+ (https://representa.fecomercio-rs.org.br) usa o mesmo código de projeto do CMS. Exporte também:

- empresas/usuários cadastrados (CNPJ, razão social, e-mail, telefone, município, data de cadastro, quem/qual origem fez o cadastro, aceite de termos com data e versão do termo) — **sem senhas**;
- projetos acompanhados (favoritos) por empresa, com data;
- votos por empresa e projeto (apoia/não apoia, relevância de 1 a 5), com data, e o histórico de mudanças se existir;
- inscrições de notificação no celular (endereço/endpoint e chaves de cada aparelho, ligadas à empresa) e o histórico de notificações e e-mails enviados, se existir;
- **à parte, não no CSV:** as chaves do servidor de notificação (VAPID, pública e privada) e o formato da mensagem que o service worker do PWA espera (título, corpo, link, ícone). Entregar a chave privada por canal seguro combinado com a equipe, nunca por e-mail.

Também precisamos saber se o Representa+ aceita cadastrar empresas vindas de outro sistema (uma API de cadastro, ou um arquivo que a TI carregue periodicamente) e se há como receber os votos novos de forma contínua.

Se encontrar outras tabelas do módulo que não estão nesta lista, exporte também e explique no manifesto o que parecem conter.

## Passo 3 — Formato dos arquivos

- CSV em **UTF-8** (com ou sem BOM), separador vírgula, todos os campos entre aspas duplas, aspas internas duplicadas (`""`), primeira linha com os nomes das colunas.
- Quebras de linha dentro de um campo são permitidas (desde que entre aspas).
- Datas em `AAAA-MM-DD`; data e hora em `AAAA-MM-DD HH:MM:SS` (informe no manifesto se é horário de Brasília ou UTC).
- `NULL` como campo vazio; não troque por "NULL", "0" ou "01/01/1900".
- Texto com HTML pode vir como está.
- GUIDs no formato padrão (`XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX`).
- Nome dos arquivos: número de ordem + nome da tabela (`03_parlamentares.csv`, `04_votacoes.csv`…).

## Passo 4 — Conferir e documentar

Gere `00_manifesto.md` com:

1. data e hora da extração;
2. para cada arquivo: tabela/view de origem, quantidade de linhas no banco e no arquivo (devem bater), colunas omitidas e por quê;
3. como as tabelas se ligam (ex.: `acao.ID_PROJETO → projeto.ID`), em uma lista simples;
4. o filtro da `STG_FATO_RELGOV_PROJETOS`, se houver;
5. qualquer coisa estranha encontrada (registros sem projeto, datas 1900-01-01, IDs duplicados), só descrita — sem corrigir.

Antes de entregar, confira:

- [ ] a quantidade de linhas de cada arquivo bate com o `COUNT(*)` da tabela;
- [ ] todo `ID do projeto` em `02_acoes.csv` existe na tabela de projetos (informe quantos não existem);
- [ ] os arquivos abrem em UTF-8 com acentos corretos (ex.: "Câmara", "Ação");
- [ ] nenhum arquivo contém senha, hash, token ou chave.

## Passo 5 — Entrega

Coloque todos os arquivos numa pasta `extracao-cms-AAAA-MM-DD` no compartilhamento interno combinado e avise a equipe de Relações Governamentais com o caminho da pasta e o resumo do manifesto.

Em caso de dúvida sobre o que é ou não necessário, prefira exportar a tabela (sem colunas sensíveis) e anotar no manifesto — sobra é fácil de descartar, falta exige uma nova extração.
