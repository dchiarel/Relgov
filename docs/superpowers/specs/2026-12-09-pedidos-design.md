# Pedidos e taxa de sucesso — desenho

## Por quê

No CMS antigo, as ações de relacionamento traziam o que a Fecomércio-RS pediu ao parlamentar (voto em
comissão, parecer ao relator, pedido de vista…) e se ele atendeu. Disso saía a taxa de sucesso da área.
O registro do RelGov não guarda isso: o resultado é texto livre. A equipe quer continuar medindo.

**Sucesso:** a taxa do período, por tipo de pedido e por parlamentar, sai do RelGov sem planilha à parte,
com o histórico do CMS incluído, e os pedidos não ficam esquecidos em "aguardando".

**Fora do escopo:** taxa por pessoa da equipe (decisão do usuário: só geral e por parlamentar);
vários pedidos num mesmo registro.

**Anti-objetivo:** deixar o registro pelo celular mais lento. O pedido é opcional e fica em "Mais detalhes".

## Abordagens consideradas

- **Um pedido por registro, resultado por pessoa** — escolhida. Reproduz a contagem por parlamentar do
  CMS e mantém o formulário curto. Dois pedidos na mesma reunião viram dois registros.
- Vários pedidos por registro — cobre a reunião com mais de um pedido, mas pesa o formulário no celular.
- Um resultado só por registro — erra quando o pedido foi a vários parlamentares e só parte atendeu.

## O que muda

### Registro
- Em "Mais detalhes", campo **Pedido** (opcional), com estes tipos:
  voto em comissão · voto em plenário · parecer ao relator · pedido de vista · relatoria ·
  emenda · apoio à tramitação · inclusão ou retirada de pauta · comparecer a evento · outro.
- Com um pedido escolhido, cada pessoa marcada no registro mostra o resultado:
  **Aguardando** (padrão) · **Atendeu** · **Não atendeu**. Pessoa marcada "via assessor" conta para o
  parlamentar.
- Só pessoas com cadastro (parlamentar ou stakeholder) entram na taxa por pessoa; "outra pessoa (sem
  cadastro)" entra só na taxa geral.
- O resultado pode ser mudado depois por quem pode editar o registro, sem abrir a edição inteira:
  um toque na linha da pessoa, no histórico do projeto e na lista de pendentes.

### Taxa
- **Taxa = Atendeu ÷ (Atendeu + Não atendeu)**; Aguardando fica de fora e aparece contado ao lado.
- Contagem por pessoa: um registro com pedido a 3 parlamentares conta 3 vezes, como no CMS.

### Página "Pedidos" (no menu, junto de Aderência)
- Período (padrão: últimos 12 meses) e casa.
- Números do topo: taxa, atendidos, não atendidos, aguardando.
- Taxa por tipo de pedido.
- Lista de parlamentares e stakeholders com taxa e totais, ordenável; quem tem menos de 3 pedidos
  respondidos aparece sem porcentagem ("poucos dados").
- **Aguardando resposta:** os pedidos em aberto, do mais antigo ao mais novo, com Atendeu/Não atendeu
  em um toque.

### Página do parlamentar (e do stakeholder)
- Cartão "Pedidos atendidos" ao lado do de aderência nas votações: taxa e totais, com link para os
  pedidos dele.

### Lembrete na votação
- Ao lançar uma votação de um projeto, o RelGov lista os pedidos de voto (comissão ou plenário) em
  aberto daquele projeto, para os parlamentares que votaram.
- Se o voto registrado for igual à orientação da votação, sugere "Atendeu"; se for contrário, sugere
  "Não atendeu"; abstenção, ausência ou orientação "liberado" não sugerem nada. A equipe confirma; nada
  é marcado sozinho.

### Histórico do CMS
- As ações importadas do CMS (tabela `cms_actions`) com resultado entram na taxa.
- O tipo vem da descrição da ação, por correspondência com a lista acima ("Solicitação de voto em
  comissão" → voto em comissão; sem correspondência → outro). Ações sem resultado não contam.
- Na taxa por parlamentar, só entram as ações de um parlamentar só (cerca de 2,1 mil das 2,6 mil com
  resultado) cujo nome corresponde a um parlamentar do RelGov; as demais entram só na taxa geral e
  por tipo. Nenhum registro do CMS é alterado.
- Os números do CMS aparecem somados aos do RelGov, com a origem indicada na lista de cada parlamentar.

## Restrições
- Mesmo padrão de permissões dos registros: quem edita o registro muda o resultado.
- Mudança de resultado guarda quem e quando (como a edição de registro já guarda).
- Exportação de registros (CSV) ganha as colunas pedido e resultado por pessoa.

## Deixado para quem constrói
- Nomes de tabelas e colunas; se o tipo do pedido fica no registro e o resultado na pessoa do registro
  (caminho natural pelo modelo atual).
- Regras de correspondência de nomes do CMS (normalizar acentos e títulos como "Dep."; nome ambíguo
  não entra).
- Layout das telas, seguindo o padrão das páginas Aderência e Relacionamento.
