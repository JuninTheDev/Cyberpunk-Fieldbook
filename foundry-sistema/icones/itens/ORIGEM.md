# As figuras dos itens

Uma figura por família de item (a pistola pesada, o colete leve, a munição de rifle). Qual item usa qual:
`scripts/compartilhado/imagens-dos-itens.mjs`; a tabela do catálogo sai do `build/familias.mjs`.

- **Como foram feitas:** geradas por IA no Meshy (o modelo de imagem `nano-banana-2-lite`), em 2026-12-15, em folhas de
  três a nove objetos, recortadas e convertidas para WebP com o fundo transparente. O arquivo guarda a marca de "gerado
  por IA" nos metadados.
- **O pedido, em resumo:** objeto sozinho, de lado, desenho de traço cheio com luz neon, numa cor só por tipo (a arma em
  ciano, a munição em âmbar, a droga em rosa, a armadura em prata e o resto em violeta), sem texto e sem marca.
- **O direito de uso:** feitas num plano pago do Meshy, em que as imagens são de quem as gerou. Não copiam arte de livro
  nem de jogo.
- **Uma figura nova:** 256 px ou mais no lado maior, o fundo transparente e o nome da família. O teste do G3
  (`tests/sistema/imagens-dos-itens.test.mjs`) cobra o arquivo de cada família e que nenhum sobre.
