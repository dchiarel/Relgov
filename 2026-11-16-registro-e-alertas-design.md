# Acompanhamento legislativo — desenho do aplicativo

Versão 2 · 17/11/2026 · Fecomércio-RS

## Para que serve e por quê

A equipe de acompanhamento legislativo tem dois problemas críticos hoje:

1. **Registrar contatos com parlamentares é difícil.** O sistema atual não abre no celular, então a conversa no gabinete fica sem registro.
2. **Não há aviso quando um projeto acompanhado entra em pauta.** A equipe corre o risco de chegar atrasada à votação.

Além disso, o aplicativo precisa cobrir o que o sistema atual já faz e a equipe não pode perder: os campos completos do registro, os votos com aderência e a nota técnica.

O Representa+ Novo está parado e a troca do sistema atual enfrenta resistência interna. Este aplicativo é a saída de curto prazo: independente, construído em etapas, e feito para ser incorporado depois.

## Objetivos

- Registrar um contato pelo celular em menos de um minuto.
- Avisar o responsável quando um projeto acompanhado entra em pauta.
- Registrar votos e mostrar a aderência de cada parlamentar à posição da Fecomércio-RS.
- Montar a nota técnica argumento por argumento e imprimi-la num documento único, como hoje.
- Guardar os dados de um jeito que possa ser levado para outro sistema sem retrabalho.

## Fora do escopo

- Página pública aberta e mobilização de empresários (listas, envio de convocações).
- Captação automática de proposições novas (o boletim diário continua fazendo isso).
- Coleta automática de votos nominais.
- Leitura de pauta e alertas de câmaras municipais (os projetos pontuais de câmaras de vereadores entram como projetos manuais, abaixo).
- Deliberação de conselhos como fluxo próprio.

## O que faria isto fracassar

- Registrar levar mais toques do que anotar no WhatsApp.
- O alerta chegar depois da reunião da comissão.
- A nota impressa ficar pior do que a do sistema atual.
- Os dados ficarem presos no aplicativo.

## Caminhos considerados

| Caminho | Vantagem | Custo |
|---|---|---|
| A. Retomar o Representa+ Novo | Um sistema só, com os projetos já importados | Depende de segurança, .NET 10, hospedagem e login antes do primeiro uso; tela não é feita para celular |
| **B. Aplicativo novo e independente** | Entrega os pontos críticos logo; reaproveita o coletor do boletim | Mais um sistema por um tempo |
| C. Ferramentas Microsoft | Mais rápido de pôr em uso | Vínculo fraco com projeto e deputado; sem histórico por deputado |

**Escolhido: B**, por decisão do Djonathan: é a melhor saída de curto prazo e não depende de vencer a resistência à troca do sistema atual. Condição: poder ser incorporado depois.

Com o escopo ampliado em 17/11, o aplicativo passa a cobrir quase tudo o que o sistema atual faz. Ele é construído em três etapas, cada uma utilizável sozinha.

---

## Etapa 1 — Registro pelo celular e alerta de pauta

### Registro de contato

Uma tela, pensada para o celular. Campos sempre visíveis:

- **Projeto:** busca pelo número ou por parte da ementa. Acompanhados e recentes primeiro. Aceita mais de um.
- **Com quem:** busca pelo nome do parlamentar. Aceita mais de um.
- **Falei com assessor:** marcação, com nome do assessor opcional. O registro fica sempre no parlamentar.
- **Data:** já vem com hoje.
- **Assunto/conteúdo:** texto livre, com ditado por voz do teclado do celular.

Campos recolhidos em "mais detalhes", todos opcionais:

- **Status:** aberto, concluído ou cancelado. Começa como concluído, porque o caso comum é registrar algo que já aconteceu.
- **Resultado:** texto curto.
- **Próxima ação** e **prazo.**

O autor vem do login. O registro aparece no histórico do projeto e no do parlamentar. Só o autor edita; a edição guarda quem alterou e quando.

**Pendências:** cada pessoa tem uma lista das próximas ações com prazo, das mais urgentes para as mais distantes.

### Projetos acompanhados

- Para acompanhar um projeto, o usuário informa casa, tipo, número e ano. O aplicativo busca ementa e autor na fonte oficial e guarda o identificador oficial.
- Cada projeto tem um responsável, que recebe os alertas. Sem responsável, o alerta vai para toda a equipe.
- Carga inicial: a lista de projetos hoje acompanhados entra de uma vez, por planilha.

### Parlamentares

- Deputados estaduais, deputados federais e senadores, carregados das fontes oficiais com identificador oficial, partido e casa. A lista se atualiza sozinha.
- Para interlocutores fora dessas listas, há a opção "outro", com nome e cargo.

### Alerta de pauta

- Uma rotina diária lê as pautas de comissões e de plenário das três Casas e cruza com os projetos acompanhados.
- O responsável recebe um e-mail com: projeto, casa, comissão ou plenário, data e hora, relator quando houver, e os três últimos contatos registrados.
- A tela "Em pauta" mostra tudo o que está agendado para os próximos dias.
- O mesmo item não gera alerta duas vezes. Mudança de data ou retirada de pauta gera novo aviso.
- Se a leitura de uma Casa falhar, a tela e o e-mail dizem isso claramente.
- Qualquer pessoa pode lançar um item de pauta à mão.

---

## Etapa 2 — Posição, votos e aderência

### Posição da Fecomércio-RS

Cada projeto acompanhado tem uma posição: **favorável**, **favorável com ressalvas**, **não favorável** ou **sem posição**. É a orientação usada para calcular a aderência.

### Registro de votos (manual)

Revisado em 17/11/2026, com decisão do Djonathan: em cada votação, quem lança escolhe os parlamentares cujo voto quer registrar (não há lista automática de membros de comissão).

- Depois de uma votação, alguém da equipe cria a votação no projeto: data, comissão ou plenário, o que foi votado (ex.: "Parecer do relator") e o resultado (aprovado, rejeitado, sem resultado).
- **Orientação nesta votação:** Sim, Não ou Liberado. Vem preenchida pela posição do projeto (favorável ou com ressalvas: Sim; não favorável: Não; sem posição: Liberado) e pode ser trocada, porque votar Sim num parecer contrário é votar contra o projeto.
- Votos: a pessoa busca e escolhe os parlamentares e marca Sim, Não, Abstenção ou Ausente; "Todos Sim" e "Todos Não" valem para os escolhidos.
- Votação simbólica pode ser lançada só com o resultado, sem votos nominais.

### Alerta "votos não registrados"

- Quando passa a data de um item de pauta (automático ou lançado à mão) de projeto acompanhado sem votação ligada a ele, abre uma pendência para o responsável (sem responsável: para todos).
- A pendência tem "Registrar votos" (votação já preenchida com projeto, data e colegiado) e "Não houve votação" (motivo: adiado, retirado, pedido de vista, outro).
- Aparece no Início e num lembrete por e-mail toda segunda-feira.

### Aderência

- Por parlamentar: "votou com a Fecomércio em X de Y votações". Conta só votos Sim ou Não em votações com orientação Sim ou Não; abstenção, ausência e orientação Liberado ficam fora.
- Aparece na página do parlamentar, com a lista das votações, e num quadro geral com filtro por Casa e partido, mostrando quantas votações entraram na conta.

### Exportação

- `votacoes.csv` e `votos.csv`, com os identificadores oficiais.

---

## Etapa 3 — Nota técnica

Segue o modelo da nota atual do Representa+ (exemplo: PEC 8/2025, "Escala 6x1").

### Como se monta

- **Nome curto** do projeto (ex.: "Escala 6x1").
- **Resumo:** um parágrafo sobre o que o projeto faz.
- **Argumentos, um a um.** Cada argumento é um bloco autônomo com:
  - **símbolo**, escolhido numa galeria;
  - **título** (ex.: "Impacto sobre os preços");
  - **texto** de um parágrafo.
- Os argumentos podem ser reordenados, editados e removidos.
- **Copiar de outro projeto:** um argumento já escrito pode ser reaproveitado em outra nota e ajustado.

### Símbolos

Uma galeria de cerca de 60 ícones de traço, numa só cor, organizados por tema (economia, emprego, tributos, comércio, turismo, jurídico, risco, tempo). Motivo de não usar emoji: cada celular e cada impressora desenha o emoji de um jeito, colorido e informal; ícones de traço saem iguais na tela e no papel e têm aparência institucional.

### Aprovação

- A nota tem dois estados: **rascunho** e **aprovada**.
- Só quem tem o perfil Aprovador aprova, e não pode aprovar nota em que é o autor.
- Aprovar também fixa a posição da Fecomércio-RS no projeto.
- Editar uma nota aprovada cria um novo rascunho; a versão aprovada anterior fica guardada e continua valendo até a nova aprovação.

### Documento único

- Um botão gera a nota para impressão ou PDF, no mesmo arranjo do exemplo: nome curto, identificação do projeto e casa, faixa com a posição, resumo e os argumentos em sequência, cada um com símbolo e título.
- Só a versão aprovada sai sem marca. Rascunho sai com a marca "RASCUNHO".
- Cada nota aprovada tem um endereço próprio para compartilhar, acessível só com login nesta versão.

---

## Projetos manuais (MAN n/ano)

Pedido do Djonathan em 17/11/2026: três tipos de projeto que hoje são registrados à mão no CMS e continuam assim.

- **Tipos:** Infraestrutura (obras acompanhadas pelo RS); Poder Executivo, com a esfera municipal, estadual ou federal; Câmara de Vereadores (projetos pontuais).
- **Numeração:** só sequencial, por ano de entrada: MAN 1/2027, MAN 2/2027, MAN 1/2028. "MAN" é reservado e não serve como tipo de projeto de Casa legislativa.
- **Campos:** tipo, esfera (só no Poder Executivo), título, local ou órgão, descrição e responsável. O título faz o papel da ementa nas listas, na busca e na nota.
- **Sem avisos automáticos:** não há fonte oficial a consultar, nem leitura de pauta, nem e-mail de pauta, nem pendência de votos. Pauta lançada à mão aparece no aplicativo.
- **Funciona como os outros projetos:** registros de contato, posição, nota técnica e impressão, exportação. Votação registra só data, colegiado e resultado, sem parlamentares, e não entra na aderência.

## Saída dos dados (todas as etapas)

- Exportação completa em planilha (CSV) a qualquer momento: projetos, parlamentares, registros, votações, votos e notas, cada um com o identificador oficial.
- Os campos espelham os do Representa+ Novo (ação, votação, tópico de análise), para a importação ser direta.

## Como será construído (decisões minhas, para você conferir)

- **Aplicativo web que se instala na tela inicial do celular** (PWA), sem loja. Funciona também no computador.
- **Next.js + PostgreSQL.** O Next.js é o mesmo do Polog; o banco e o login ficam no próprio servidor, sem Supabase.
- **Hospedagem numa VPS da Hostinger** (plano KVM 1), com banco, aplicativo e rotina diária na mesma máquina. Hospedagem externa aceita pelo Djonathan em 17/11/2026; a troca de Supabase e Vercel pela VPS foi pedida por ele no mesmo dia.
- **Envio de e-mail por um servidor SMTP externo**, porque a VPS não inclui caixa de e-mail.
- **Manutenção da VPS por nossa conta:** atualizações automáticas de segurança, firewall e cópia diária do banco, guardada por 14 dias.
- **Login com e-mail e senha**, restrito a e-mails autorizados. Todo dado exige login. O administrador cadastra cada pessoa com senha provisória, trocada no primeiro acesso, e redefine a senha de quem esquecer. Cinco senhas erradas bloqueiam o e-mail por 15 minutos. (Decisão do Djonathan em 17/11/2026, no lugar do login por link: o link abre no navegador e não no aplicativo instalado no celular.)
- **Alerta por e-mail** e telas no aplicativo. Sem WhatsApp nem notificação no celular por ora.
- **Rotina de pauta no servidor**, reaproveitando a lógica do coletor do boletim diário.
- **Três perfis:** Equipe (registra e vê tudo), Aprovador (aprova notas) e Administrador (gerencia acessos e responsáveis). Aprovar notas é uma permissão dada a qualquer pessoa, além do perfil. Equipe inicial (17/11/2026): Djonathan Chiarel (administrador), Adriano Beuren, Lucas Schifino, Jéssica Oliveira, Lisiane Ribeiro, Eduardo Pereira e Marcia Lang; aprovam notas Djonathan, Adriano e Lucas.
- **Notas do CMS atual:** o CMS não exporta as notas; elas serão redigitadas à mão no Acompanha, sem migração automática (decisão do Djonathan em 17/11/2026).
- **Posições:** as quatro listadas na etapa 2.

## Riscos e o que verificar primeiro

1. **Pauta da ALRS.** Testado em 17/11/2026 (ver `docs/spike-pauta.md`). O plenário é lido automaticamente, mas a ordem do dia entra em cima da hora. Nas comissões, os projetos da pauta só existem em PDF num servidor que recusa download automático, e o aplicativo não contorna a recusa. Decisão do Djonathan: a pauta das comissões da ALRS é lançada à mão, sem aviso automático de pauta publicada.
2. **Composição das comissões.** A lista de quem vota em cada comissão vem das fontes oficiais na Câmara e no Senado. Na ALRS pode ser preciso manter à mão.
3. **Tamanho.** A etapa 3 é a maior. As etapas 1 e 2 não dependem dela.

## O que fica para quem construir

- Desenho visual das telas, seguindo o esboço aprovado e o exemplo da nota.
- Estrutura das tabelas, respeitando os identificadores oficiais.
- Escolha final dos ícones da galeria.
- Horário da rotina diária e textos dos e-mails.
- Formato da planilha de carga inicial.

## Suposições, até você dizer o contrário

- Equipe de até cerca de dez pessoas.
- Aprovador é um perfil dado a uma ou mais pessoas pelo Administrador.
- A nota não mostra autor nem aprovador no documento impresso, como no exemplo atual.
