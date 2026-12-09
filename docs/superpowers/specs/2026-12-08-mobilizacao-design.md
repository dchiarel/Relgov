# Mobilização — disparos às empresas do Representa+ e cadastro pelo WhatsApp (desenho)

Desenhado e aprovado por Djonathan em 2026-12-08.

## Por quê

O Representa+ tem cerca de 14 mil CNPJs cadastrados. A empresa entra no PWA com o CNPJ, acompanha
(favorita) os projetos do seu interesse e opina: apoia ou não apoia, e dá relevância de 1 a 5. Esse
interesse é a base da mobilização: quando a Federação precisa de apoio (falar com deputados, saber que
um projeto entrou em pauta), dispara mensagens para as empresas interessadas naquele projeto.

Hoje isso falha: os disparos pelo PWA (notificação no celular e e-mail) falham muito, e as ações de
engajamento ficam ineficazes. Além disso:

- a base está suja: há a suspeita de que sindicatos cadastraram empresas sem o conhecimento delas para
  ganhar prêmios por número de cadastros;
- a plataforma tem poucos acessos.

Este recurso traz a mobilização para dentro do RelGov, com três canais (notificação no celular, e-mail
e WhatsApp), e cria uma porta de entrada pelo WhatsApp que, ao mesmo tempo, recadastra as empresas
(limpando a base aos poucos) e aproxima as empresas do uso recorrente.

O desenho completo precisa ser apresentado à equipe na reunião de lançamento do RelGov, com o sistema
pronto para receber os dados quando a migração (extração do banco pela TI) chegar.

## Objetivos

1. A equipe monta e envia um disparo em poucos minutos: escolhe o projeto, o público e os canais,
   escreve a mensagem (ou parte de um modelo salvo), confere e envia.
2. Todo disparo fica no histórico, com quem enviou, quando, o quê, para quem e o resultado.
3. A empresa pode se cadastrar ou se recadastrar conversando com um robô no WhatsApp, e com isso
   consente em receber alertas; o cadastro passa a "confirmado".
4. A base mostra quantas empresas são reais e consentiram (confirmadas) e como esse número cresce.
5. O sistema é sólido para crescer de dezenas para milhares de envios sem ser refeito.

## Não objetivos (por enquanto)

- Disparos automáticos. **Nenhum disparo sai sem uma pessoa decidir.** O sistema pode sugerir
  ("este projeto entrou em pauta — preparar disparo?"), nunca enviar sozinho.
- Ligação com sindicatos. A checagem de quais sindicatos fizeram cadastros falsos é feita por fora,
  pelo CNPJ e pelas bases regionais; o RelGov só exporta a lista.
- Substituir o PWA do Representa+. Ele continua sendo a porta das empresas para ler a análise e votar.
- Medir quantas empresas de fato contataram um deputado (só se mede até o clique; ver "Resultados").

## Anti-objetivos (o que tornaria isto um fracasso, mesmo funcionando)

- Ser marcado como spam pela Meta, pelos provedores de e-mail ou pelas empresas. Nenhuma mensagem de
  WhatsApp vai para quem não consentiu; toda mensagem permite sair; o primeiro contato no WhatsApp é
  sempre resposta a quem escreveu.
- Mandar e-mail em massa pelo SMTP da empresa e prejudicar os e-mails do dia a dia da Fecomércio.
- Um disparo errado para a base inteira por um toque. Antes de enviar, sempre a confirmação com o
  número de destinatários por canal e a prévia.
- Perder a prova de consentimento (Meta e LGPD).

## Decisões tomadas na conversa

- **A base das empresas fica no RelGov** (empresas, pessoas de contato, consentimentos, interesses,
  canais). O PWA do Representa+ continua para as empresas votarem; o que elas fazem lá vem para o
  RelGov (importação inicial e depois sincronização).
- **Abordagem A:** tudo dentro do RelGov — base, modelos, disparos, fila de envio, histórico e o robô
  do WhatsApp. (Ver "Abordagens".)
- **Todos da equipe podem enviar**; sem aprovação prévia. Proteção: tela de confirmação e "enviar
  teste para mim".
- **Tela de disparo:** caixa de texto livre e biblioteca de modelos salvos. Modelos recorrentes
  previstos: "Fale com os deputados", "Projeto em pauta", e os que a equipe criar.
- **WhatsApp direto pela Meta (Cloud API)**, provavelmente com um número próprio para o robô do
  RelGov. A integração fica isolada para trocar de fornecedor depois, se preciso.
- **Roteiro do robô:** CNPJ (com dados públicos da Receita para confirmar), nome e cargo, e-mail,
  temas de interesse, consentimento por canal. Empresa já na base é confirmada em vez de cadastrada
  de novo.
- **Volume inicial pequeno**, mas o desenho deve aguentar crescer.
- **Confirmação pelo WhatsApp vale** como prova de empresa real: exige um celular real que consentiu.
  Quando o mesmo telefone ou e-mail confirma mais de 3 CNPJs, o sistema sinaliza para conferência da
  equipe (rastro típico de cadastro em massa); até a equipe conferir, essas empresas ficam
  `em conferência` e não contam como confirmadas no painel.
- **A base antiga não confirmada pode receber e-mail e notificação** (aceitou os termos do
  Representa+ ao se cadastrar), sempre com o link para sair. WhatsApp, nunca sem consentimento dado
  no próprio WhatsApp. O primeiro uso é o convite para confirmar o cadastro pelo WhatsApp.
- **Empresa nova pelo robô passa a existir no Representa+**, para entrar no PWA com o CNPJ e votar. O
  RelGov envia ao Representa+ as empresas novas ou confirmadas (dependência da TI: uma API de
  cadastro, ou um arquivo periódico que a TI carrega). Os votos continuam sendo dados no PWA.

## Abordagens consideradas

| | Como | A favor | Contra |
|---|---|---|---|
| **A. Tudo no RelGov (escolhida)** | Base, modelos, disparos, fila, histórico e robô no próprio aplicativo | Um sistema só, mesmo servidor e visual; tudo do projeto num lugar; consentimento num lugar só | Mudar o roteiro do robô exige código (roteiro curto e estável) |
| B. Robô numa ferramenta de fluxos (Typebot, n8n) | RelGov como painel; robô fora grava no RelGov | Roteiro editável sem programador | Mais um sistema para hospedar e proteger; consentimento dividido |
| C. Plataforma pronta (RD Station, Blip) | RelGov ligado a ela | Envio e estatística prontos | Custo por contato; dados fora de casa; contraria a base no RelGov |

## O desenho

### 1. Base de empresas

- **Empresa:** CNPJ (único, só dígitos), razão social, nome fantasia, município/UF, atividade principal
  (CNAE), situação do cadastro, origem (Representa+ importado, WhatsApp, manual), código no Representa+
  (quando vier de lá), datas de criação e de confirmação.
- **Situação do cadastro:** `não confirmado` (veio da base antiga e nunca se manifestou),
  `em conferência` (confirmou por um telefone ou e-mail que já confirmou mais de 3 CNPJs; a equipe
  aprova ou descadastra na tela Empresas), `confirmado`
  (a empresa confirmou pelo WhatsApp ou por outro canal com consentimento registrado), `descadastrado`
  (pediu para sair; não recebe nada, em nenhum canal).
- **Pessoa de contato:** uma empresa pode ter mais de uma. Nome, cargo, e-mail, telefone de WhatsApp
  (formato internacional), origem.
- **Consentimento:** por pessoa e por canal (WhatsApp, e-mail, notificação). Guarda: concedido ou
  revogado, quando, por onde (robô do WhatsApp, importado do Representa+, manual), e o texto exato
  apresentado (versionado). Nunca é apagado; revogar cria um novo registro. É a prova perante a Meta
  e a LGPD.
- **Interesse no projeto:** por empresa e projeto do RelGov: acompanha (favorito), opinião (apoia / não
  apoia), relevância (1 a 5), data e origem. O projeto é ligado pelo código do Representa+, que é o
  mesmo `cms_id` que o RelGov já guarda (conferido: PL 333/2023 ALRS = `B8114A28-…` nos dois).
- **Temas de interesse:** lista fixa editável pelos administradores (tributos, trabalho, turismo,
  varejo…), escolhidos pela empresa no robô.
- **Aparelhos para notificação:** inscrições de notificação do PWA (endereço e chaves), ligadas à
  pessoa ou à empresa.
- **Tela "Empresas"** (menu Mobilização): busca por CNPJ ou nome, filtros por situação, origem, tema e
  município; página da empresa com contatos, consentimentos, interesses e mensagens recebidas;
  exportação CSV (com CNPJ e situação) para a checagem dos sindicatos.
- **Descadastro manual:** a equipe pode marcar uma empresa como descadastrada (ex.: empresa liga
  dizendo que nunca se cadastrou).

### 2. Robô de cadastro no WhatsApp

- Recebe as mensagens pelo webhook da Meta (Cloud API), confere a assinatura de cada chamada e
  responde dentro da janela de 24 horas aberta pela própria empresa — o primeiro contato é sempre
  resposta, nunca disparo.
- Conversa curta, uma pergunta por vez, com botões onde couber:
  1. CNPJ → consulta os dados públicos (BrasilAPI) e mostra razão social e cidade para confirmar. Se a
     consulta falhar, segue sem os dados e marca para conferência.
  2. Nome e cargo.
  3. E-mail.
  4. Temas de interesse (lista).
  5. Consentimento por canal, com o texto exato guardado.
- CNPJ que já está na base: o robô mostra os dados que tem e pede confirmação; a empresa passa a
  `confirmado` (ou `em conferência`, pela regra dos mais de 3 CNPJs). CNPJ novo: cria a empresa
  já confirmada e a coloca na fila de envio ao Representa+, para que ela entre no PWA com o CNPJ.
- Ao final, o robô manda o link do PWA ("entre com o seu CNPJ para acompanhar os projetos").
- A qualquer momento: "SAIR" descadastra; "AJUDA" explica e dá o contato da equipe. Mensagem que o
  robô não entende repete a pergunta atual; depois de duas tentativas, oferece falar com a equipe
  (fica marcado para alguém responder pelo próprio RelGov, ainda dentro da janela).
- A conversa guarda o estado (em que pergunta está) e o registro de mensagens recebidas e enviadas.
  Conversa abandonada expira com a janela; o que já foi respondido fica salvo.
- Divulgação: link `wa.me` e QR code para colocar no PWA, nos e-mails e nos materiais da Federação
  ("Receba os alertas no WhatsApp").

### 3. Modelos de mensagem

- Nome, canais a que serve, assunto (e-mail), corpo, e campos que o sistema preenche: nome da
  empresa, nome da pessoa, projeto (apelido e número), situação, data e comissão da pauta, link do
  projeto, e — no modelo "Fale com os deputados" — a lista de parlamentares com contato (relator e
  membros da comissão quando o RelGov souber; senão, escolhidos à mão no disparo).
- **Modelos livres** (e-mail e notificação): a equipe cria e altera à vontade.
- **Modelos de WhatsApp:** só os aprovados pela Meta podem ser usados fora da janela de 24 horas.
  São criados no gerenciador da Meta; o RelGov lê a lista e a situação (aprovado, em análise,
  recusado) pela API da Meta com um botão "atualizar" e mostra quais estão disponíveis, com os campos
  a preencher.
- Modelos iniciais: "Fale com os deputados", "Projeto em pauta", e "Receba os alertas no WhatsApp"
  (convite por e-mail e notificação à base antiga para confirmar o cadastro pelo robô, com o link
  `wa.me` que já abre a conversa com uma mensagem pronta).

### 4. Disparo

- **Onde começa:** no menu Mobilização → "Novo disparo", ou na página do projeto ("Preparar disparo").
  Quando um projeto entra em pauta, o aviso que o responsável já recebe ganha o atalho "preparar
  disparo" — só atalho, nada é enviado.
- **Passos na tela** (uma tela, de cima para baixo, usável no celular):
  1. Projeto (opcional: há disparos sem projeto, ex.: convite a evento).
  2. Público: quem acompanha o projeto; quem apoia; quem não apoia; relevância mínima; temas;
     município; "só confirmados" (ligado por padrão). O sistema mostra na hora quantas empresas e
     quantas pessoas caem no filtro, por canal.
  3. Canais: WhatsApp, e-mail, notificação (cada um só aparece se estiver configurado).
  4. Mensagem: escolher um modelo ou escrever; prévia de como chega em cada canal.
  5. "Enviar teste para mim" (manda só para quem está montando, nos canais escolhidos).
  6. Enviar → tela de confirmação com os números por canal e a prévia → confirmar.
- **Regras de público (aplicadas sempre, sem como desligar):** ninguém descadastrado; em cada canal,
  só quem tem consentimento vigente para aquele canal; WhatsApp só para quem consentiu no WhatsApp;
  uma pessoa recebe no máximo uma mensagem por canal no mesmo disparo, mesmo que a empresa tenha
  vários interesses.
- **Rascunho:** o disparo pode ser salvo sem enviar.
- **Cancelar:** um disparo em andamento pode ser interrompido; o que ainda não saiu não sai.

### 5. Fila de envio

- Ao confirmar, o disparo vira uma linha por destinatário e canal ("envio"), com situação
  `na fila → enviado → entregue → lido/clicado` ou `falhou` (com o motivo) — a mesma peça serve para
  10 ou 100 mil envios.
- Um trabalhador roda a cada minuto (pelo crontab que já existe), pega um lote da fila com trava no
  banco (dois trabalhadores nunca pegam o mesmo envio), envia respeitando um limite por canal
  (configurável) e grava o resultado. Falha temporária tenta de novo com espera crescente (até 3
  vezes); falha permanente (número inválido, e-mail inexistente) não insiste e, quando for o caso,
  marca o contato como inválido.
- Cada envio tem um identificador próprio: repetir o trabalho nunca manda duas vezes.
- **E-mail:** por um serviço de envio transacional (Amazon SES, Brevo ou similar, via SMTP ou API),
  com remetente e configuração próprios — separado do SMTP dos avisos da equipe. Toda mensagem leva o
  link de descadastro e o cabeçalho `List-Unsubscribe`.
- **WhatsApp:** pela Cloud API, só com modelo aprovado (fora da janela). As atualizações de situação
  (enviado, entregue, lido, falhou) chegam pelo webhook e atualizam o envio.
- **Notificação no celular:** pelo protocolo Web Push, com as chaves do servidor do Representa+
  (dependência da TI; ver "Dependências"). Inscrição expirada é desativada.

### 6. Histórico e resultados

- **Histórico de disparos** (menu Mobilização): lista com data, quem enviou, projeto, canais, público
  e números. Ninguém apaga um disparo enviado.
- **Página do disparo:** o texto enviado, o filtro de público usado, e por canal: na fila, enviados,
  entregues, lidos (WhatsApp), abertos (e-mail, quando o leitor permitir), clicados, falhas (com
  motivos) e descadastros causados.
- **Cliques:** os links das mensagens passam por um endereço do RelGov que registra o clique e leva
  ao projeto no Representa+: `https://representa.fecomercio-rs.org.br/projects/<cms_id em minúsculas>`
  (conferido com o PL 333/2023). Projeto sem `cms_id` (criado só no RelGov) não tem página no PWA:
  o modelo avisa e o link fica de fora.
- **Votos depois do disparo:** quando os votos do Representa+ chegarem ao RelGov (sincronização), a
  página do disparo mostra quantos destinatários votaram ou mudaram de opinião depois de receber.
- **Na página do projeto:** um quadro "Mobilização" com quantas empresas acompanham, apoiam, não
  apoiam, a relevância média, e os disparos já feitos sobre ele.
- **Painel da base:** empresas por situação (confirmadas, não confirmadas, descadastradas), confirmadas
  ao longo do tempo e por origem — o indicador da limpeza.

### 7. Configuração (administradores)

- WhatsApp: número, identificadores e segredos da Meta (no `/etc/relgov.env`, nunca no banco nem na
  tela), situação da conexão, botão para atualizar modelos.
- E-mail de mobilização: remetente e situação.
- Notificação: situação das chaves.
- Limites de envio por canal.
- Textos do consentimento (com versão).

## Decisões de quem constrói (podem ser corrigidas)

- **Descadastro por pessoa e canal:** "SAIR" no WhatsApp e o link de descadastro do e-mail retiram
  aquela pessoa daquele canal (o e-mail oferece também "sair de tudo"). A empresa inteira vira
  `descadastrado` só quando a equipe marca à mão (ex.: "nunca nos cadastramos") ou quando nenhuma
  pessoa dela tem consentimento vigente em nenhum canal.
- **Segunda pessoa da mesma empresa** no robô entra como mais um contato; não substitui os dados de
  quem já estava.
- **Importações juntam, não substituem,** e podem ser repetidas: casam pelos códigos do Representa+
  (empresa, usuário, projeto). O que nasce no RelGov manda: confirmação, descadastro e consentimentos
  dados aqui nunca são desfeitos por uma importação. Opinião e relevância vêm do Representa+ e cada
  mudança fica guardada com a data (é o que permite "mudou de opinião depois do disparo").
- **Notificação no celular** é ligada ao aparelho e, quando a origem informar, à empresa; o
  consentimento dela é o próprio aceite de notificação no aparelho. O formato da mensagem segue o que
  o service worker do Representa+ espera (pedido à TI).

## Dependências externas

| O quê | De quem | Bloqueia |
|---|---|---|
| Extração das tabelas do Representa+: empresas/usuários (CNPJ), favoritos, votos e relevância, inscrições de notificação, aceite de termos | TI (acrescentar ao pedido da extração do CMS) | Importação da base; nada da construção |
| Chaves do servidor de notificação (VAPID) do Representa+ e o formato da mensagem que o service worker do PWA espera (título, corpo, link, ícone) | TI | Canal de notificação |
| Caminho contínuo dos votos do PWA para o RelGov (exportação periódica ou API) | TI | Resultados "votou depois" e o público sempre atual |
| Caminho do RelGov para o Representa+: criar no PWA as empresas novas do robô (API de cadastro ou arquivo periódico) | TI | Empresa nova entrar no PWA e votar |
| Número de WhatsApp, conta Business e verificação da empresa na Meta | Djonathan / marketing | Canal WhatsApp e robô |
| Serviço de envio de e-mail transacional e domínio autenticado (SPF, DKIM) | TI | Canal de e-mail em produção |

Tudo o que depende de terceiros fica desligado e sinalizado na tela ("WhatsApp: aguardando
configuração") até ser configurado; o resto funciona.

## Etapas de construção

1. **Base e disparos por e-mail:** tabelas, tela Empresas, modelos, disparo, fila, histórico,
   resultados, quadro no projeto, importador de CSV de empresas (para testes e cargas manuais).
   Com dados de demonstração claramente marcados, para a reunião.
2. **Robô e disparos por WhatsApp:** quando o número e a conta da Meta existirem.
3. **Notificação no celular:** quando vierem as chaves e inscrições do Representa+.
4. **Importação do Representa+:** quando a extração da TI chegar (formato definido por ela).

## Deixado para quem constrói

Nomes de tabelas e colunas, desenho exato das telas (seguindo DESIGN.md), intervalo e tamanho do lote
do trabalhador, biblioteca de Web Push, formato do token de clique, paginação, índices.
