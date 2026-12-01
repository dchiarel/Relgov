# Stakeholders e @menção de pessoas no registro de contato — desenho

Data: 2026-12-01. Construído junto com `2026-11-30-tarefas-mencoes-lembretes-design.md` (mesmo mecanismo de @), depois da importação do CMS.

## Por quê

Registrar uma ação com um deputado precisa ser rápido no celular: escrever o texto e marcar a pessoa com `@` no meio da frase.
E a equipe não lida só com parlamentares: secretários de Estado, ministros, governadores e prefeitos também precisam de
cadastro e de um histórico das ações feitas com eles, como já existe para os deputados.

## Decisões do usuário

- A "ação" é o **registro de contato** que já existe (data, texto, projetos, situação). Nada de novo tipo de registro.
- No registro, `@nome` marca o **deputado** e dá a opção **"com assessor"**.
- A página do deputado mostra as ações feitas com ele (já mostra o "Histórico de contatos"; segue valendo).
- **Stakeholders** são cadastrados à mão e também têm página com histórico.
- A @menção de **colegas** continua só na conversa do projeto (decisão anterior). No registro, a `@` lista **pessoas de fora**: parlamentares e stakeholders.

## O que já existe

- `contact_parties` liga o registro a um parlamentar (`legislator_id`, `via_aide`, `aide_name`) ou a "outra pessoa" em texto livre (`other_name`, `other_role`).
- O formulário de registro tem uma lista de busca de parlamentares e o botão "outra pessoa".
- `/parlamentares/[id]` tem "Histórico de contatos" (`listContactsForLegislator`).

## Desenho

### Stakeholders (migração junto com a das tarefas)

Tabela `stakeholders`: `id`, `name` (1–120), `role` (cargo, 1–120, ex.: "Secretário da Fazenda"), `organization` (órgão, 0–160, ex.: "Governo do Estado do RS"),
`sphere` em (`municipal`,`estadual`,`federal`) ou nulo, `city` (0–80), `email` (opcional, validado), `phone` (opcional), `notes` (0–2000),
`active` (padrão true), `created_by`, `created_at`, `updated_at`.

- Qualquer pessoa da equipe cadastra e edita. Não se apaga quem tem registro; **desativa** ("não ocupa mais o cargo"): some da @ e das listas, a página e o histórico continuam.
- Telas: `/stakeholders` (lista com busca e filtro por esfera; botão "Novo stakeholder"), `/stakeholders/novo`, `/stakeholders/[id]` (perfil no mesmo molde do deputado: nome, cargo, órgão, contatos, "Registrar contato com esta pessoa", **Histórico de ações**) e `/stakeholders/[id]/editar`.
- Navegação: "Stakeholders" entra nos itens extras (com Aderência e Exportar). A busca rápida do topo ganha o grupo "Stakeholders".

### Registro: ligação

`contact_parties` ganha `stakeholder_id uuid null → stakeholders`. A regra passa a ser: exatamente um entre parlamentar, stakeholder e "outra pessoa" (texto).
"Com assessor" (`via_aide` + `aide_name`) vale para parlamentar **e** stakeholder (secretário também tem assessor).

### Registro: @ no texto

- No campo de texto do registro, digitar `@` abre a lista de **parlamentares em exercício e stakeholders ativos**, filtrada pelo que se digita (sem acento),
  com o que diferencia homônimos: partido · Casa para parlamentar, cargo · órgão para stakeholder, e foto/iniciais.
- Escolher insere `@Nome` no texto e **acrescenta a pessoa na lista "Com quem"** do mesmo formulário, onde fica a opção "com assessor" (e o nome do assessor).
- A lista "Com quem" é o que vale (é visível e editável): apagar o `@Nome` do texto **não** tira a pessoa; tirar a pessoa da lista não mexe no texto. Marcar a mesma pessoa duas vezes não duplica.
- A lista de busca atual e o "outra pessoa" continuam, para quem prefere.
- No celular, a lista de @ abre acima do teclado, com alvos de 44 px.
- Na exibição do registro (histórico, linha do tempo), `@Nome` aparece destacado e leva à página da pessoa.

### Onde aparecem as ações

- Página do deputado: "Histórico de contatos" já existente, agora incluindo o "com assessor" dos registros marcados por @ (é a mesma ligação).
- Página do stakeholder: "Histórico de ações", igual.
- Linha do tempo do projeto: "Contato com Secretário X" como já acontece com deputados.
- Exportação `registros.csv`: colunas `interlocutor_tipo` (parlamentar/stakeholder/outro), `interlocutor_cargo`, `interlocutor_orgao`.

## Fora do escopo

- Transformar automaticamente os antigos "outra pessoa" em stakeholders (pode virar um botão "cadastrar como stakeholder" depois).
- Votos de stakeholders, aderência, foto de stakeholder.
- Organização/órgão como cadastro próprio (é texto livre).

## Testes

- Integração: criar/editar/desativar stakeholder; registro com parlamentar via @ com assessor; registro com stakeholder com assessor; desativado some da busca da @ mas a página mostra o histórico;
  registro não aceita parte sem ninguém ou com dois ao mesmo tempo; exportação com as novas colunas.
- e2e (375 px): escrever registro, `@` + nome, marcar "com assessor", salvar; abrir a página do deputado e do stakeholder e ver a ação.
