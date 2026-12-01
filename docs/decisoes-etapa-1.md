# Decisões tomadas na construção da etapa 1

Registro de execução do plano [2026-11-17-etapa-1-registro-e-alerta.md](superpowers/plans/2026-11-17-etapa-1-registro-e-alerta.md). Cada linha `Ruling:` é uma decisão tomada no caminho, com o custo se estiver errada; as linhas `minor (deferred)` são achados menores da revisão final deixados para depois.

- Nota: o plano e o spec chegam a esta pasta ao fim do turno da Task 1 (cópia feita pelo app); a Task 1 foi executada a partir do texto do plano em contexto.
- Task 1: Ruling: scripts do spike em .mjs com node puro, em vez de .ts com tsx — sem dependências num teste descartável — custo se errado: nenhum, o spike é descartável.
- Task 1: Ruling: veredito da ALRS é "parcial", que o plano não previa (plenário automático; comissões só com data da reunião, itens em PDF no servidor NoPaper, não baixado) — Task 7 ganha fetchCommitteeMeetings e um aviso de "pauta publicada", a confirmar com o Djonathan — custo se errado: alerta de comissão da ALRS depende de lançamento manual.
- Task 1: passos 1 a 4 feitos; arquivos preparados (git add). FALTA o commit: o git não tem identidade de autor configurada neste repositório. Depois do commit, registrar "Task 1: complete".
- Task 1: Ruling (do Djonathan, 17/11): comissões da ALRS só por lançamento manual, sem aviso de pauta publicada e sem fetchCommitteeMeetings — substitui o ruling anterior — Task 7: alrs.fetchAgenda devolve só plenário.
- Task 1: complete (commit c9cb000, sem testes automatizados: spike; achados em docs/spike-pauta.md)
- Task 2: Ruling: proxy.ts em vez de middleware.ts — o Next 16 renomeou a convenção — custo se errado: nenhum.
- Task 2: Ruling: o link do e-mail abre uma página com o botão Entrar e o token é consumido no clique (Server Action), não num GET — servidores de e-mail pré-visualizam links e gastariam o link de uso único — custo se errado: um toque a mais no login.
- Task 2: Ruling: requireAdmin redireciona para /?erro=acesso em vez de 403 — forbidden() é experimental no Next 16 — custo se errado: não-admin vê o Início em vez de uma página de erro.
- Task 2: Ruling: cacheComponents desligado no next.config — toda página depende do login — custo se errado: nenhum ganho de cache perdido que importe para 10 usuários.
- Task 2: Ruling: DATABASE_URL=pglite:./pasta usa Postgres embutido em arquivo no desenvolvimento local (a máquina não tem PostgreSQL); produção segue com pg — custo se errado: diferença de comportamento entre PGlite e PostgreSQL só apareceria na VPS; a Task 10 roda o teste de fumaça lá.
- Task 2: Ruling: o perfil (role) é lido de allowed_emails a cada requisição, não de users — mudança de perfil e remoção de acesso valem na hora — custo se errado: nenhum.
- Task 2: complete (commit d053c36, tests: npx vitest run → 18/18; login conferido à mão no navegador em 375px)
- Task 3: EM ANDAMENTO (commit 3dd5ac6): passos 1 e 2 feitos (parseBillRef/formatBillRef, 18 testes); fixtures da Câmara e do Senado em tests/fixtures (passo 3 parcial: faltam ALRS e lista de deputados estaduais). Senado: usar /dadosabertos/processo?sigla=&numero=&ano= (o serviço materia/ está descontinuado). Faltam passos 4 a 7. Suíte: 36/36 até aqui (login 4, auth 14, billref 18).
- Task 3: Ruling: lista de deputados estaduais vem de GET ww4.al.rs.gov.br:5000/listarDestaqueDeputados (serviço público que a página /deputados consulta) — o spike não tinha coberto parlamentares — custo se errado: lista da ALRS para de atualizar e os nomes existentes ficam.
- Task 3: Ruling: lista vazia de uma Casa não desativa ninguém — uma resposta vazia é mais provavelmente falha do que renúncia coletiva — custo se errado: nenhum realista.
- Task 3: Ruling: tsconfig target ES2022 (era ES2017) — a expressão regular do bloco Drupal usa a flag s — custo se errado: nenhum, o código roda em Node 22+.
- Task 3: Nota: lib/cron-auth.ts foi escrito junto com o teste, sem ver o teste falhar antes (5 testes passam).
- Task 3: complete (commit 5e547a3, tests: npx vitest run → ver contagem abaixo)
-       Tests  62 passed (62)
- Task 4: Ruling: projeto que a fonte oficial diz não existir é recusado; só indisponibilidade da fonte grava com ementa pendente — evita cadastrar número digitado errado — custo se errado: projeto real que a busca da fonte não acha não pode ser cadastrado pela tela (entra pela planilha).
- Task 4: Ruling: a importação por planilha não consulta as fontes; refreshPendingBills(db, lookup, limit) preenche as ementas depois, pela rota de cron (ligar na Task 8) — centenas de consultas não cabem numa requisição — custo se errado: ementas demoram um dia para aparecer.
- Task 4: Ruling: a planilha aceita ; ou , e dispensa cabeçalho; projeto repetido e e-mail malformado viram erro de linha.
- Task 4: complete (commit 18f9c5d, tests: npx vitest run → Tests 82 passed (82); cadastro da PEC 8/2025 conferido no navegador contra a Câmara real)
- Task 5: Ruling: saveContact/updateContact recebem (db, user, input, today) — o plano só listava input — a regra 'sem usuário não há acesso a dados' exige o usuário, e 'today' torna a validação de data testável.
- Task 5: Ruling: projetos e parlamentares ativos vão inteiros para o celular e a busca é local (cerca de 650 parlamentares) — busca instantânea sem ida ao servidor — custo se errado: página de registro fica pesada se a lista de projetos acompanhados passar de alguns milhares.
- Task 5: Ruling: depois de salvar, o aplicativo abre o histórico do primeiro projeto com o aviso 'Registro salvo'.
- Task 5: Nota: os testes de validate e de contatos foram escritos antes do código, mas só rodaram depois dele (28 passam de primeira); não vi a falha por comportamento, só a de módulo ausente no padrão das tasks anteriores.
- Task 5: complete (commit 012b187, tests: npx vitest run → Tests 110 passed (110); registro com assessor conferido no navegador em 375px, com parlamentares reais)
- Task 6: complete (commit d3a4d4c, tests: npx vitest run → Tests 116 passed (116))
- Task 7: Ruling: runAgendaCollection devolve contagens e grava por upsert/markRemoved; os avisos saem depois, do estado gravado (signature x notified_signature), e não de uma lista de mudanças em memória — se o e-mail falhar, o item continua pendente de aviso sem depender de a fonte mudar de novo — custo se errado: nenhum; é mais robusto que o plano.
- Task 7: Ruling: uma falha em qualquer pauta de evento invalida a coleta da Casa inteira — lista parcial faria itens parecerem retirados — custo se errado: uma instabilidade pontual da Câmara atrasa os alertas dela em um dia.
- Task 7: Ruling: a Câmara devolve numero/ano ora como número, ora como texto (achado no dado real); o código converte.
- Task 7: Ruling: ALRS coleta só plenário, às 14h00 por convenção (a fonte não dá hora); comissões por lançamento manual (decisão do Djonathan).
- Task 7: Ruling: coluna removed_on (data) em agenda_items, para mostrar os retirados por 2 dias.
- Task 7: complete (commit 729ee36, tests: npx vitest run → Tests 151 passed (151))
- Task 8: Ruling: o aviso sai do estado gravado — pendente é o item cuja notified_signature difere do estado atual; a marca só é gravada após o envio — ver ruling da Task 7.
- Task 8: Ruling: item que entrou e saiu de pauta antes de qualquer aviso não gera e-mail.
- Task 8: Ruling: responsável que saiu de allowed_emails não recebe; o aviso vai para a equipe.
- Task 8: Ruling: a rotina também preenche até 30 ementas pendentes por execução (refreshPendingBills).
- Task 8: complete (commit 2222a72, tests: npx vitest run → Tests 176 passed (176); rotina rodada 2x contra as fontes reais: 1ª = 1 item + 1 e-mail (PL 1634/2020, CVT, 18/11 10h, relator Bebeto), 2ª = 0 e 0; as três Casas em cerca de 20 s)
- Task 9: Ruling: exportação em /exportar (qualquer usuário autorizado), fora de /admin — o spec diz 'a qualquer momento' sem restringir a administradores.
- Task 9: Ruling: registros.csv ganhou as colunas projeto_id_oficial, interlocutor_id_oficial, interlocutor_cargo e registro_id além das do plano — sem elas a importação em outro sistema não reagrupa as linhas nem casa os parlamentares.
- Task 9: Ruling: texto iniciado por = + - @ ganha apóstrofo na planilha (proteção contra fórmula no Excel) — custo se errado: um número negativo digitado num campo de texto aparece com apóstrofo.
- Task 9: complete (commit 8475bee, tests: npx vitest run → Tests 187 passed (187); download conferido no aplicativo rodando, e sem sessão redireciona ao login)
- Task 10: EM ANDAMENTO (commit 7296434, tests → Tests 189 passed (189)): feito só o SOURCES_FIXTURE (fonte simulada, ignorada em produção) e a instalação do @playwright/test. FALTA: tests/e2e/smoke.spec.ts + playwright.config.ts (usar channel 'chrome', next dev -p 3100, DATABASE_URL=pglite:./.data/e2e, globalSetup que migra e cria usuário+sessão+parlamentar; parar o servidor de preview antes), README.md, .env.example, deploy/{setup.md,Caddyfile,acompanha.service,backup.sh,deploy.sh} (deploy/crontab já existe), e os passos 5 a 7 que dependem do Djonathan (VPS, domínio, SMTP). Depois: revisão final do branch inteiro.
- Task 10: Ruling: o teste de ponta a ponta prepara o banco no próprio comando do servidor (scripts/e2e-seed.mjs) e entra por cookie de sessão — PGlite não aceita dois processos no mesmo arquivo, e o login por e-mail não é testável sem caixa postal — custo se errado: o fluxo do link de acesso não está no teste de ponta a ponta (está nos testes de integração e foi conferido à mão).
- Task 10: Ruling: o teste de ponta a ponta passou na primeira execução (não o vi falhar).
- Task 10: Ruling: Playwright usa o Chrome instalado (channel chrome) em vez de baixar navegador.
- Task 10: complete parcial (commit 74065b0, tests: npx vitest run → Tests 189 passed (189); npx playwright test → 2 passed; next build ok). Passos 5 a 7 (VPS, domínio, SMTP, conferência em produção) dependem do Djonathan.
- Final review: subagente (opus) — Critical 1, Important 4, Minor 9, Declined 6.
- Final: Ruling: Important #4 (tela de acessos) entra no fix pass — o spec diz que o Administrador 'gerencia acessos' e o README mandava rodar SQL; não é polimento.
- Final: minor (deferred): tempo de resposta do login revela e-mail autorizado (envio SMTP aguardado).
- Final: minor (deferred): resposta 4xx da fonte tratada como fonte fora do ar.
- Final: minor (deferred): fetchBill não confere tipo/número/ano do primeiro resultado da busca.
- Final: minor (deferred): JSON de interlocutores malformado ou uuid inválido em ação dá erro 500.
- Final: minor (deferred): hora com segundos no lançamento manual é recusada.
- Final: minor (deferred): Câmara com mais de 20 páginas de eventos devolve lista parcial.
- Final: minor (deferred): segredo do cron e senha do banco visíveis em ps; backups sem umask 077; unidade systemd sem endurecimento.
- Final: minor (deferred): item adiado para fora da janela de 14 dias gera 'Retirado' e depois 'Em pauta'.
- Final: Ruling: qualquer membro da equipe troca o responsável de um projeto — o plano não restringe e a equipe é pequena — custo se errado: troca indevida, visível no projeto.
- Final: Ruling: duas execuções simultâneas do cron poderiam duplicar e-mails — há um só crontab — custo se errado: e-mail duplicado.
- Final: Ruling: data de plenário da ALRS que muda gera 'Retirado' + 'Em pauta' em vez de 'Pauta alterada' — a chave inclui o dia — custo se errado: dois e-mails em vez de um.
- Final: Ruling: CRON_TZ no cron do Ubuntu 24.04 — se não for respeitado, a rotina roda às 3h de Brasília; as datas seguem corretas — conferir na VPS.
- Final: fixed Critical #1 (deixar de acompanhar gerava 'Retirado de pauta') — 'deixar de acompanhar um projeto em pauta não gera aviso…' e 'projeto que deixou de ser acompanhado sai da tela Em pauta' RED→GREEN, suite Tests 199 passed (199)
- Final: fixed Important #1 (.env.example ignorado pelo .gitignore) — git check-ignore deixou de casar; arquivo incluído.
- Final: fixed Important #2 (falha parcial sem e-mail) — 'falha de uma Casa sem nenhum aviso no dia: os administradores recebem…' RED→GREEN, suite Tests 199 passed (199)
- Final: fixed Important #3 (projeto inexistente da planilha pendente para sempre) — 'projeto da planilha que a fonte não encontra fica marcado…' RED→GREEN, suite Tests 199 passed (199)
- Final: fixed Important #4 (sem tela de acessos) — tests/integration/access.test.ts (5 testes) RED→GREEN, suite Tests 199 passed (199); tela conferida no navegador.
- Final: e2e 2 passed; next build ok.

## Login por senha (17/11/2026)

- Ruling (do Djonathan): login com e-mail e senha no lugar do link por e-mail — o link abre no navegador e não no aplicativo instalado no celular, e o login passa a não depender da entrega de e-mail.
- Ruling: senha cifrada com scrypt da biblioteca do Node (sem dependência nova), mínimo de 10 caracteres, máximo de 200, não pode ser o próprio e-mail.
- Ruling: 5 senhas erradas seguidas bloqueiam o e-mail por 15 minutos, inclusive para a senha certa — custo se errado: alguém mal-intencionado pode bloquear a conta de outra pessoa por 15 minutos digitando senhas erradas.
- Ruling: e-mail inexistente, não autorizado, sem senha ou com senha errada recebem a mesma mensagem, e o tempo de resposta é igualado com um hash fictício. A mensagem de bloqueio só aparece para e-mails cadastrados — custo se errado: 5 tentativas revelam se um e-mail tem conta.
- Ruling: sem recuperação de senha por e-mail; o administrador redefine na tela de Acessos, e o administrador que esquecer a própria senha usa `migrate.mjs --admin` no servidor.
- Ruling: trocar a senha encerra as outras sessões da pessoa e mantém a atual; redefinir pelo administrador encerra todas.
- Ruling: o formulário de login mantém o e-mail depois de uma senha errada (achado pelo teste de ponta a ponta: o React 19 limpa o formulário a cada envio).

## Design institucional (17/11/2026)

- Ruling (do Djonathan): paleta azul #1b5595, dourado #c69532, branco e cinza; visual de CMS moderno, sóbrio e institucional; ícones de traço.
- Ruling: o dourado não é usado como cor de texto sobre branco (contraste 2,7:1); vira filete da marca, marcadores e fundo de selos com texto em dourado escuro (#7a5812, 6,5:1).
- Ruling: ícones Tabler em vez de Lucide (recomendação do taste-skill: traço uniforme, família única, stroke 1,75).
- Ruling: fonte IBM Plex Sans, uma família só: institucional sem ser burocrática, acentuação completa.
- Ruling: tema claro único, sem modo escuro: uso em escritório e corredores iluminados; o taste-skill pede os dois modos para páginas de público, o que não é o caso.
- Ruling: travessão eliminado dos textos visíveis, inclusive do assunto dos e-mails de alerta (agora "Em pauta: PL 418/2026, Comissão de Finanças, 19/11/2026 às 09h00").
- Ruling: o limite de espera dos testes de ponta a ponta subiu para 20 s: o servidor de desenvolvimento compila cada tela na primeira visita.

## Etapa 2: posição, votos e aderência (17/11/2026)

- Ruling (do Djonathan): em cada votação, quem lança escolhe os parlamentares cujo voto quer registrar; não há lista automática de membros de comissão. Custo: a aderência mede só quem foi lançado; o quadro mostra quantas votações entraram na conta.
- Ruling: cada votação tem a própria orientação (Sim, Não, Liberado), sugerida pela posição do projeto. Votar Sim num parecer contrário é votar contra o projeto.
- Ruling: qualquer pessoa da equipe edita uma votação (é um fato público, não uma opinião pessoal); a edição guarda quem alterou. Editar não muda o vínculo com o item de pauta.
- Ruling: o mesmo parlamentar marcado duas vezes na mesma votação fica com o último voto.
- Ruling: votação simbólica e orientação Liberado ficam fora da aderência; abstenção e ausência também.
- Ruling: a pendência de votos vale para itens de pauta com data anterior a hoje; projeto sem responsável aparece para todos.
- Ruling: o lembrete semanal sai às segundas, dentro da rotina diária, um e-mail por destinatário.

### Revisão final da etapa 2

- Final: fixed (Important) editar uma votação aceitava trocar o projeto : teste "editar não muda o projeto da votação" RED→GREEN.
- Final: fixed (Important) votação registrada pela página do projeto não fechava a pendência: o formulário agora oferece os itens de pauta pendentes do projeto, já escolhendo o mais recente; teste "pendências de um projeto só" RED→GREEN.
- Final: fixed (Important) lembrete de segunda duplicava se a rotina rodasse duas vezes e se perdia se a de segunda falhasse: a semana fica registrada em collector_runs depois de um envio bem-sucedido; recupera no dia seguinte; testes RED→GREEN.
- Final: fixed (Important) alvos de toque abaixo de 44 px nos botões de voto, na pendência e nos lápis de edição.
- Final: Ruling: acúmulo de pendências na primeira publicação não se aplica: nada foi publicado; etapas 1 e 2 vão para o ar juntas, sem pauta antiga no banco. Custo se errado: se o banco de produção vier de uma carga com pauta antiga, as pendências antigas aparecem de uma vez.
- Final: Ruling: votos de projetos que deixaram de ser acompanhados continuam na aderência, como histórico.
- Final: minor (deferred): rótulos curtos "Abst." e "Aus." nos botões de voto sem nome acessível completo.
- Final: minor (deferred): o servidor não confere se o parlamentar é da mesma Casa do projeto (só por requisição forjada).
- Final: minor (deferred): ao editar votação antiga, parlamentar que saiu de exercício aparece como "Parlamentar".
- Final: minor (deferred): duas gravações simultâneas no mesmo item de pauta mostram mensagem de erro genérica.
- Final: minor (deferred): "Não houve votação" e a ação de posição não validam o identificador (erro 500 com valor forjado) e não podem ser desfeitos.
- Final: minor (deferred): responsável que saiu da equipe some da lista do Início, mas o e-mail vai para todos.

## Etapa 3: nota técnica (17/11/2026)

- Ruling: a permissão de aprovar notas é uma marcação por pessoa em Acessos (`can_approve`), independente de ser administrador; é lida do banco a cada aprovação.
- Ruling: quem criou o rascunho ou o editou por último não aprova. Custo: quem escreveu quase tudo pode aprovar se outra pessoa fizer o último ajuste; e quem clicar "Editar nota" vira autor e não aprova aquela versão.
- Ruling: editar uma nota aprovada abre um rascunho copiado; a aprovada vale até a nova ser aprovada, quando vira "substituída". Aprovar grava a posição da nota no projeto.
- Ruling: o documento é uma página de impressão A4; o PDF sai pelo "salvar como PDF" do navegador, sem gerador no servidor. Não mostra autor nem aprovador.
- Ruling: a ordem dos argumentos muda com botões de subir e descer (sem arrastar), que funcionam bem no celular.
- Ruling: galeria fechada de 53 ícones Tabler em grupos temáticos, com nomes em português; nada de emoji.

### Revisão final da etapa 3

- Final: fixed (Critical) aprovar um rascunho alterado depois de a página abrir, ou a própria edição feita noutra aba: a aprovação leva o instante da última edição vista e roda com a versão travada; teste "aprovar o que mudou depois de a página abrir é recusado" RED→GREEN.
- Final: fixed (Critical) descartar no mesmo instante de uma aprovação podia apagar a versão aprovada: o descarte só apaga com status rascunho na própria instrução.
- Final: fixed (Important) edição simultânea a uma aprovação podia cair na versão aprovada: toda alteração trava a versão, confere o rascunho e marca o editor na mesma transação (também resolve ordem repetida em inclusões simultâneas).
- Final: fixed (Important) texto digitado sumia quando o servidor recusava o argumento ou o cabeçalho: os formulários da nota não são mais limpos pelo React; limites de 4.000 caracteres e campos obrigatórios também no navegador.
- Final: fixed (Important) versão substituída imprimia como válida: marca d'água "SUBSTITUÍDA" e aviso com link para a nota atual.
- Final: fixed (Important) a cópia aceitava argumento de rascunho ou de versão não aprovada; teste "só se copia argumento de nota aprovada" RED→GREEN.
- Final: fixed (Minor) id malformado dava erro 500; remover, mover, copiar e descartar sem efeito agora avisam; resumo limitado a 4.000 caracteres; limite do texto conta sem espaços das pontas; índice único de uma aprovada por projeto (migração 0008).
- Final: Ruling: a posição do projeto ainda pode ser mudada na página do projeto depois da aprovação da nota, como na etapa 2. Custo: a nota aprovada e a posição do projeto podem divergir até a próxima nota.
- Final: minor (deferred): outros formulários com lista de escolha (novo projeto, registro, votação, acessos) podem voltar a lista à opção inicial quando o servidor recusa o envio, pelo mesmo comportamento do React 19.
- Final: minor (deferred): a permissão de aprovar é ligada e desligada sem confirmação em Acessos.

## Projetos manuais MAN n/ano (17/11/2026)

- Ruling (do Djonathan): três tipos (Infraestrutura, Poder Executivo com esfera municipal/estadual/federal, Câmara de Vereadores), incluídos à mão, sem avisos automáticos, numerados MAN n/ano pelo ano de entrada (horário de Brasília).
- Ruling: ficam na mesma tabela dos projetos, com Casa "manual" e tipo "MAN"; o título faz o papel da ementa (aparece nas listas, na busca e na nota). Descrição e local ou órgão são opcionais.
- Ruling: ficam fora da consulta às fontes oficiais, da leitura da pauta, dos e-mails de pauta e da pendência de votos (inclusive o lembrete semanal). Pauta lançada à mão aparece no aplicativo, sem e-mail. Custo: quem quiser aviso de uma audiência de projeto manual precisa acompanhar pela tela Em pauta.
- Ruling: votação de projeto manual registra só data, colegiado e resultado (gravada como simbólica, fora da aderência); o servidor recusa votos de parlamentares nesses projetos.
- Ruling: "MAN" é reservado: não entra como tipo de projeto de Casa legislativa, nem pela planilha.

### Revisão final dos projetos manuais

- Final: fixed (Important) inclusões simultâneas pulavam números (MAN 1, MAN 3): a nova tentativa relê o maior número sem somar; só número repetido é tentado de novo; teste "duas inclusões ao mesmo tempo" RED→GREEN.
- Final: fixed (Important) projeto que deixou de ser acompanhado não voltava: botão "Voltar a acompanhar este projeto" (vale para todos); teste RED→GREEN.
- Final: fixed (Important) votação em projeto manual exigia parlamentar: formulário só de resultado; servidor recusa votos em projeto manual e votos de parlamentar de outra Casa em qualquer projeto (fecha também o menor adiado da etapa 2); testes RED→GREEN.
- Final: fixed (Minor) responsável inválido dava erro 500; quebras de linha contadas como no navegador; MAN reservado; formulário com action e tipo obrigatório; título da tela "Incluir projeto manual".
- Final: minor (deferred): o seletor de projeto nos registros e a coluna "casa" da exportação mostram "Manual" em vez do tipo (a coluna categoria_manual tem o tipo).
- Final: minor (deferred): a mensagem "Informe a comissão ou o plenário" da pauta manual não combina com projeto de infraestrutura.

## Refinos e novo nome (18/11/2026)

- Ruling (do Djonathan): o sistema passa a se chamar RelGov Fecomércio-RS. Os nomes técnicos (usuário, banco, serviço) também viram relgov; nada tinha sido publicado, então não há migração do nome antigo.
- Ruling: o aviso de saída de pauta diz "Saiu da pauta" (pode ser retirada ou adiamento para depois da janela de 14 dias) e o retorno diz "De volta à pauta". Custo: o e-mail não afirma retirada nem quando ela é certa.
- Ruling: a pauta da Câmara que passa do limite de páginas conta como falha da leitura (aviso de falha, nenhum item tirado), não como pauta parcial.
- Fixed (menores adiados das etapas): busca nas fontes confere tipo, número e ano; segredo da rotina e senha do banco fora da lista de processos; cópias só legíveis pelo usuário do sistema; serviço systemd endurecido; formulários mantêm o que foi preenchido quando o envio é recusado; botões de voto com nome completo para leitor de tela; parlamentar fora de exercício aparece pelo nome; hora com segundos aceita na pauta manual; identificadores forjados recusados sem erro 500; seletor de projeto mostra o tipo dos MAN.
- Obsoleto: "tempo de resposta do login revela e-mail autorizado" era do login por link; o login por senha já responde no mesmo tempo para e-mail desconhecido.

### Revisão dos refinos

- Final: fixed (Critical) deploy/cron.sh sem permissão de execução no git: a rotina de pauta não rodaria na VPS.
- Final: fixed (Important) item que saiu de pauta antes de qualquer aviso e voltou mandava "De volta à pauta": a saída silenciosa tem marca própria; teste RED→GREEN.
- Final: fixed (Important) erro de validação depois de um lançamento de pauta apagava o formulário.
- Final: Ruling: migração de uma instalação "acompanha" existente não se aplica: a VPS ainda não foi contratada.
- Final: minor (deferred): "Não houve votação" não pode ser desfeito; a permissão de aprovar notas liga e desliga sem confirmação; responsável que saiu da equipe some do Início; resposta 4xx da fonte tratada como fonte fora do ar.
- Final: minor (deferred): conferir ao vivo, na VPS, a identificação de processos do Senado com sufixos e o acesso à rede com RestrictAddressFamilies.

## Melhorias premium (18/11/2026)

- Ruling (do Djonathan): linha do tempo com tramitação oficial, parlamentares com foto e perfil, base de demonstração com acabamento (busca rápida, carregamento, transições). Painel gerencial ficou para depois.
- Ruling: a base de demonstração é outro banco (.data/demo), com projetos e parlamentares reais e registros fictícios começando por "Exemplo"; faixa "Base de demonstração" em todas as telas e marca "EXEMPLO" na impressão. Contatos e votos fictícios usam parlamentares reais. Custo: um print fora de contexto pode atribuir a um parlamentar real uma conversa ou um voto que não existiu; por isso a faixa e a marca.
- Ruling: as fotos oficiais ficam guardadas no próprio sistema (baixadas pela rotina semanal), só dos sites das Casas, em https, nos formatos JPEG, PNG, WebP e GIF.
- Ruling: comissões vêm da Câmara e do Senado (a ALRS não publica) e ficam guardadas por 7 dias; a tela de perfil espera no máximo 4 segundos pela fonte.
- Ruling: a tramitação é lida pela rotina diária (até 80 projetos e 10 minutos por execução, nunca lidos primeiro) e pelo botão "Atualizar tramitação"; uma resposta vazia não apaga a tramitação guardada.

### Revisão das melhorias premium

- Final: fixed (Important) foto em SVG poderia levar script: só formatos de foto comuns, com política de segurança na resposta; teste RED→GREEN.
- Final: fixed (Important) download de foto seguia qualquer endereço e redirecionamento: só sites das Casas, em https, sem seguir redirecionamento, com limite de tamanho; testes RED→GREEN.
- Final: fixed (Important) Ctrl+K em tela estreita abria uma janela invisível: abre a busca que está à vista.
- Final: fixed (Important) resposta vazia da fonte apagava a tramitação; teste RED→GREEN.
- Final: fixed (Important) fila da rotina deixava projetos novos sem tramitação e repetia os que falham: fila pela última tentativa, nunca lidos primeiro; teste RED→GREEN.
- Final: fixed (Important) rotina diária sem limite de tempo: tramitação para em 10 minutos; teste RED→GREEN.
- Final: fixed (Important) data ilegível quebrava a página do projeto; teste RED→GREEN.
- Final: fixed (Important) a demonstração podia ser montada em outra base cujo endereço contivesse "demo": só em pglite:./.data/demo.
- Final: fixed (Important) página do projeto repetia consultas; textos longos agora cortados no servidor e consultas em paralelo.
- Final: fixed (Important) andamentos antigos apareciam uma hora adiantados (horário de verão até 2019): datas mostradas em -03:00 fixo.
- Final: fixed (Minor) situação da Câmara pela sequência oficial; chaves únicas nas comissões; aviso de erro da tramitação some após sucesso; foto que falha antes de a página carregar cai nas iniciais; foco no campo da busca; grupos da busca com papel acessível.
- Final: minor (deferred): busca não ignora acentos ("Joao" não acha "João"); comissões não são pedidas de novo com espera quando a fonte falha; contato longo na linha do tempo não se expande.

## Importação do CMS (2026-12-01)

- Ruling (do Djonathan): importar já as exportações do CMS e, antes de o sistema ir ao ar, rodar de novo com uma exportação nova para trazer só o que faltou. As notas do CMS entram (posição, resumo, argumentação inicial e argumentos), como aprovadas e marcadas "Importada do CMS".
- Ruling: script com simulação em vez de tela — arquivo de 10 MB e milhares de consultas às fontes não cabem numa requisição; a migração é única — custo se errado: quem não usa terminal depende de alguém para rodar.
- Ruling: a segunda rodada só acrescenta (projeto novo; nota, responsável, posição e nome curto só onde estão vazios) — o que a equipe mudou no RelGov nunca é sobrescrito — custo se errado: correção feita no CMS depois da primeira rodada não chega.
- Ruling: projeto "CONGRESSO" achado nas duas Casas fica com a ementa mais parecida (Jaccard de palavras com 4+ letras, diferença mínima 0,05); empate fica fora e vai ao relatório — custo se errado: um projeto na Casa errada, visível pela ementa oficial.
- Ruling: responsável casa quando todas as palavras do nome da pessoa no RelGov estão no nome do CMS e só uma pessoa casa — custo se errado: projeto sem responsável, listado no relatório.
- Ruling: a opinião das empresas (Stg_FATO_PROJETOS), os conselhos temáticos, prioridade e tema não entram agora.
