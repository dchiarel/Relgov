# RelGov premium: linha do tempo, parlamentares e demonstração

Pedido do Djonathan em 18/11/2026: deixar o RelGov "o mais premium possível" para convencer os
gestores a adotar o sistema, enquanto a VPS não sai. Escolhidas três frentes.

## Para que serve

A apresentação aos gestores decide a adoção. O sistema precisa mostrar, numa conversa de poucos
minutos, que reúne o que hoje está espalhado (tramitação, contatos, pauta, votos, nota) e que é
cuidadoso nos detalhes. Fracassa se a demonstração mostrar telas vazias, dados quebrados ou se
parecer um protótipo.

## 1. Linha do tempo do projeto, com tramitação oficial

- Na página do projeto, uma seção "Linha do tempo" junta, do mais recente para o mais antigo:
  andamentos oficiais da tramitação, itens de pauta, contatos registrados, votações e versões da
  nota técnica (aprovada, substituída). Cada tipo com seu ícone e cor discreta; filtro por tipo.
- **Tramitação** lida das fontes oficiais: Câmara (`/proposicoes/{id}/tramitacoes`), Senado
  (processo) e ALRS (situações da proposição). Guardada no banco, atualizada pela rotina diária
  para os projetos acompanhados e por um botão "Atualizar tramitação" na página. Se a fonte
  falhar, a linha do tempo mostra o que já foi lido e a data da última leitura.
- **Situação atual** (último andamento) aparece no topo do projeto e na lista de projetos.
- Projetos manuais (MAN) não têm tramitação oficial; a linha do tempo mostra o resto.
- Escopo a confirmar por teste das fontes (spike curto antes de construir): o formato de cada
  API de tramitação. Se uma Casa não oferecer tramitação legível, ela fica de fora e isso é dito
  na tela.

## 2. Parlamentares com foto e perfil

- **Foto oficial** das três Casas, baixada pela rotina semanal de parlamentares e guardada no
  próprio sistema (não depende do site da Casa na hora de abrir a tela). Sem foto: iniciais.
- Foto na busca de parlamentar do registro de contato, nas votações, na aderência e no perfil.
- **Perfil do parlamentar** caprichado: foto, partido, UF, Casa, comissões de que participa
  (quando a fonte informar), aderência à Fecomércio, contatos registrados e votações, numa
  composição de cabeçalho com destaque e seções.

## 3. Dados de demonstração e acabamento

- **Base de demonstração** separada da base real (outro banco), preenchida por um script:
  projetos reais acompanhados (dados públicos das fontes), com contatos, pautas, votações e notas
  técnicas fictícios, marcados como exemplo. Uma faixa fixa "Base de demonstração" aparece em
  todas as telas quando ela está em uso, para que nada fictício seja tomado como real.
- **Busca rápida** em todo o sistema (ícone de lupa no topo; Ctrl+K no computador): projetos,
  parlamentares e registros num só lugar.
- **Acabamento:** telas de carregamento no formato do conteúdo, transições suaves entre telas
  (respeitando quem pede menos movimento no sistema operacional), revisão visual de todas as telas
  em celular e computador.

## Fora do escopo

Painel gerencial e relatório mensal (não escolhidos agora); notificação no celular; IA.

## Abordagem

Uma etapa por frente, cada uma com testes, revisão independente e conferência visual, na ordem:
3 (base de demonstração primeiro, porque é sobre ela que as outras duas são vistas e testadas),
2, 1. Tudo em branches próprios, juntados ao master com a aprovação do Djonathan.
