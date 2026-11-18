# Design

Sistema visual do RelGov Fecomércio-RS. Os tokens vivem em `app/globals.css` (`@theme`); os componentes
base em `components/ui/`. Contexto e princípios em [PRODUCT.md](PRODUCT.md).

## Leitura

Ferramenta interna de acompanhamento legislativo, usada no celular em trânsito e no computador
no escritório. Linguagem institucional e de confiança: sóbria, contida, sem enfeite.
Ousadia visual baixa, movimento mínimo (só para estado), densidade média.

Tema claro único. Cena de uso: corredores da Assembleia e escritórios bem iluminados, durante o
expediente. Não há modo escuro nesta versão.

## Cor

Estratégia contida: neutros frios + azul da marca nas ações. O dourado é marca, não interface.

| Papel | Token | Valor | Uso |
|---|---|---|---|
| Fundo | `canvas` | `oklch(0.972 0.004 254)` | Fundo da página |
| Superfície | `surface` | `oklch(0.996 0.001 254)` | Painéis, barras, campos |
| Rebaixado | `sunken` | `oklch(0.955 0.006 254)` | Cabeçalho de grupo, selo neutro, caixa de detalhe |
| Filete | `line` / `line-strong` | `0.912` / `0.82` | Bordas de painel / bordas de campo |
| Texto | `ink` / `ink-soft` / `ink-faint` | `0.245` / `0.41` / `0.505` | Principal / secundário / terciário (todos ≥ 4,5:1 sobre branco) |
| Marca azul | `brand` | `#1b5595` | Botão principal, links, item ativo, foco (7,5:1 sobre branco) |
| Marca azul, hover | `brand-strong` / `brand-deep` | | Hover e pressionado |
| Azul de fundo | `brand-soft` / `brand-tint` | | Item ativo, ícone em selo, aviso informativo |
| Dourado | `gold` | `#c69532` | Filete da marca e marcadores. Nunca texto sobre branco (2,7:1) |
| Dourado de texto | `gold-ink` / `gold-soft` | `#7a5812` / fundo | Selos "Aberto", "Lançado à mão", "Senha provisória" |
| Estados | `ok`, `warn`, `danger` (+ `-soft`) | | Sempre com ícone ou texto, nunca só cor |

## Tipografia

IBM Plex Sans, uma família, pesos 400, 500, 600 e 700. Escala fixa em rem:

- Título de página: 22 px no celular, 24 px no computador, 600, `tracking -0.01em`.
- Título de painel: 15 px, 600.
- Corpo: 15 px; texto auxiliar 13 px.
- Datas, horas e números de projeto com algarismos tabulares (`time`, `.tabular`).

## Forma

- Raio: 8 px em controles (botão, campo, selo, chip), 12 px em painéis. Nada mais.
- Sombra só no painel (`shadow-panel`, quase imperceptível) e em listas suspensas (`shadow-raised`).
- Um nível de painel. Nunca painel dentro de painel; dentro de um painel, linhas separadas por filete.

## Componentes

| Componente | Arquivo | Notas |
|---|---|---|
| `Button`, `ButtonLink` | `ui/button.tsx` | primary, secondary, ghost, danger; sm 36 px, md 44 px, lg 48 px; `active:scale-[0.98]` |
| `Field`, `inputClass`, `textareaClass` | `ui/field.tsx` | Rótulo acima, dica e erro abaixo, fora do `<label>`; foco com anel azul de 15% |
| `Notice`, `Badge`, `EmptyState` | `ui/feedback.tsx` | Aviso com borda inteira tingida, nunca faixa lateral |
| `PageHeader`, `Panel`, `RowList` | `ui/layout.tsx` | Cabeçalho com volta e ações; painel com título opcional |
| `BrandMark`, `Wordmark` | `brand.tsx` | Quadrado azul com filete dourado; não imita o logotipo oficial |
| `BottomNav`, `SideNav` | `nav.tsx` | Celular: barra inferior com Registrar em destaque. Computador: lateral |

## Ícones

Tabler Icons (`@tabler/icons-react`), traço único, `stroke` 1,75 (2 em ícones dentro de botões
principais), na cor do texto ao lado. Uma família só.

## Leiaute

- Celular: barra superior 56 px, barra inferior 64 px, margem lateral 16 px, conteúdo em coluna.
- Computador (≥ 1024 px): barra lateral de 248 px fixa; conteúdo com largura máxima de 768 px.
- Alvos de toque ≥ 44 px. Texto corrido ≤ 68 caracteres por linha.

## Movimento

150 a 200 ms, `ease-out-quart`, só em cor, borda e o leve aperto do botão. Seta de "Mais
detalhes" gira ao abrir. `prefers-reduced-motion` desliga tudo.

## Texto

Português direto, sem travessão. Rótulos curtos ("Registrar contato", "Acompanhar", "Salvar").
Estados vazios dizem o que fazer, não só que não há nada.
