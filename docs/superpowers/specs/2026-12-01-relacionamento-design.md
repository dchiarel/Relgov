# Relacionamento — mapa de calor dos contatos (desenho curto)

Aprovado por Djonathan em 2026-12-01.

## Por quê
Manter a relação aquecida: a equipe não deve passar mais de 3 ou 4 meses sem falar com um
parlamentar ou stakeholder. A página mostra de relance com quem a relação está esfriando.

## O que é
Página **Relacionamento** (`/relacionamento`, no menu "Mais"). Lista de pessoas com a cor do tempo
desde o último contato e, no topo, um mapa (um quadradinho por pessoa, do mais frio ao mais quente).

- **Quem entra:** os 55 deputados estaduais (ALRS), os deputados federais e senadores do RS, qualquer
  parlamentar de outro estado com contato registrado, e todos os stakeholders ativos. Quem saiu do
  cargo ou do mandato fica de fora.
- **Faixas (decisão do usuário):** azul até 60 dias; de 60 a 150 a cor muda aos poucos; vermelho
  acima de 150. Os limites ficam num lugar só.
- **Cor:** escala divergente azul (marca) → cinza → vermelho (perigo), para continuar legível.
- **O que conta:** registro de contato concluído (status `done`), pela data do contato; falar com o
  assessor conta. Comentários e votações não contam.
- **Ordem:** do mais frio ao mais quente; quem nunca teve contato fica numa seção própria abaixo.
- **Filtros:** Todos, Dep. estaduais, Dep. federais, Senadores, Stakeholders; busca por nome.
- **Resumo:** quantos frios, esfriando, em dia e sem contato.
- **Toque:** leva à página da pessoa (lá está "Registrar contato").

## Abordagens
1. **Cálculo na leitura, sem banco novo (escolhida):** o último contato sai de `contacts` +
   `contact_parties`. Sem migração, sempre atual.
2. Guardar "último contato" em cada pessoa: mais rápido para ler, mas precisa manter em dia a cada
   registro, edição e exclusão. Desnecessário para ~150 pessoas.

## Fora por enquanto
Aviso por e-mail quando alguém passa de 150 dias (pode entrar no lembrete de segunda).
