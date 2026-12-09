# Figuras nos argumentos da nota técnica — desenho curto

## Por quê

Algumas notas ficam mais claras com um gráfico ou um fluxograma ao lado de um argumento. A âncora visual
facilita a leitura da nota. Hoje o editor só aceita texto, e por isso as notas não têm imagens. O uso será
eventual: a maioria das notas continua só com texto.

## O que muda

- Cada argumento pode ter **uma figura** (opcional), com **legenda** e **posição**: antes ou depois do
  texto do argumento. Basta isso (decisão do usuário: "no fim ou no começo do argumento já é suficiente").
- A figura aparece na página da nota, no rascunho e na versão para imprimir (e no PDF que sai dela),
  numerada na ordem da nota: "Figura 1 — legenda".
- O argumento sem figura fica exatamente como hoje.

## Fora do escopo

- Imagem no meio do texto, negrito, listas ou outras formatações. O editor continua de texto simples.
- Mais de uma figura por argumento, e figura no Resumo.
- Editar ou recortar a imagem dentro do RelGov.

## Abordagens consideradas

1. **Figura anexada ao argumento** (escolhida): o editor continua simples, a impressão fica previsível e
   o recurso combina com o uso eventual.
2. **Editor com formatação** (tipo Word): imagem em qualquer ponto do texto e mais formatações. Seria bem
   mais trabalho, deixaria a impressão menos previsível e mudaria o editor de todas as notas.

## Decisões minhas (o usuário pode corrigir)

- **Formatos:** PNG, JPG ou WebP, até 5 MB. O tipo é conferido pelo conteúdo do arquivo, não só pelo nome.
  É o que se exporta do Excel, do PowerPoint ou de ferramentas de fluxograma.
- **Legenda:** obrigatória quando há figura, até 200 caracteres. Também serve de texto alternativo para
  leitores de tela.
- **Posição padrão:** depois do texto.
- **Onde fica guardada:** no próprio banco, como as fotos dos parlamentares. Assim entra na cópia de
  segurança diária sem passo novo. A imagem guardada não muda. Uma nova versão da nota e o "Reaproveitar
  de outra nota" usam a mesma imagem, sem copiar o arquivo.
- **Quem vê:** só quem está logado no RelGov, como o resto da nota.
- **No formulário do argumento** (novo e editar): campo "Figura (opcional)" com escolha do arquivo (no
  celular abre a galeria ou a câmera), uma prévia, a legenda, a posição ("Antes do texto" / "Depois do
  texto") e "Remover figura". Só no rascunho, como o resto da edição.
- **Na impressão:** a figura ocupa a largura do texto, com altura máxima de cerca de 10 cm, e não se
  parte entre páginas.
- **Exportação:** o CSV de argumentos ganha a coluna `figura_legenda`. O arquivo da imagem não vai no CSV.
- **Base de demonstração:** um argumento da nota de exemplo ganha um gráfico simples, gerado pelo próprio
  script, para a cena do vídeo.

## Fica a cargo de quem constrói

Nomes de tabelas e colunas, a rota que serve a imagem (com cache adequado e só para quem está logado) e
o jeito de mostrar a prévia antes de salvar.

## Vídeo

Uma cena nova sobre a nota técnica. Antes dela, o print do editor do CMS antigo, só com texto. Na cena, um
argumento recebe um gráfico com legenda, e depois aparece a nota impressa com a "Figura 1".
