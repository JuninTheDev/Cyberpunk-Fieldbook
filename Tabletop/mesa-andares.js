// Os andares na mesma cena (M27, onda 5), como os níveis do Foundry 14: a cena tem andares (o de baixo primeiro), cada um
// com o mapa dele, e cada coisa do mapa (o token, a parede, a luz, o tile, a nota, a região, o som, a área, o ponto de
// acesso e o item no chão) está num andar só. A visão, o passo, o som e o ataque contam só com o que está no mesmo andar.
//
//   · cena.andares: [{ id, nome, imagem, ve }], com dois ou mais (com um só, a cena é como antes). O mapa do primeiro é o
//     da cena (cena.imagem); ve: os andares que aparecem por baixo deste (a sacada que deixa ver o pátio);
//   · cena.andarInicial: onde abre quem não tem token na cena (no Foundry, o initialLevel); sem ele, o primeiro;
//   · item.andar: o andar dele. O que não tem (ou tem um que não existe mais) fica no primeiro: a cena de antes dos andares
//     continua igual.
//
// Roda no servidor (require) e no navegador (window.mesaAndares).
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else root.mesaAndares = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LISTAS = ['tokens', 'paredes', 'luzes', 'tiles', 'notas', 'regioes', 'sons', 'desenhos', 'pontosNet', 'itens'];
  const MAX_ANDARES = 12;

  const varios = cena => Boolean(cena) && Array.isArray(cena.andares) && cena.andares.length > 1;
  const existe = (cena, id) => varios(cena) && cena.andares.some(andar => andar.id === id);
  // O andar de quem abre a cena sem token nela.
  const inicial = cena => (!varios(cena) ? '' : existe(cena, cena.andarInicial) ? cena.andarInicial : cena.andares[0].id);
  // O andar de uma coisa do mapa ('' na cena de um andar só).
  const andarDe = (cena, item) => (!varios(cena) ? '' : existe(cena, item && item.andar) ? item.andar : cena.andares[0].id);
  // O andar pedido, se existe; senão, o inicial.
  const conferir = (cena, id) => (existe(cena, id) ? id : inicial(cena));
  const mesmo = (cena, a, b) => andarDe(cena, a) === andarDe(cena, b);
  // A cena vista de um andar: as listas só com o que está nele (e a névoa dele). Só para ler: mudar a cópia não muda a cena.
  function doAndar(cena, andar) {
    if (!varios(cena)) return cena;
    const copia = { ...cena };
    for (const lista of LISTAS) if (Array.isArray(cena[lista])) copia[lista] = cena[lista].filter(item => andarDe(cena, item) === andar);
    if (cena.nevoa && Array.isArray(cena.nevoa.tracos)) copia.nevoa = { ...cena.nevoa, tracos: cena.nevoa.tracos.filter(traco => andarDe(cena, traco) === andar) };
    return copia;
  }
  // O andar que alguém olha: o do token escolhido dele; senão, o do primeiro token dele; senão, o inicial.
  function deQuemOlha(cena, tokens, escolhido) {
    if (!varios(cena)) return '';
    const doEscolhido = escolhido && tokens.find(token => token.id === escolhido);
    if (doEscolhido) return andarDe(cena, doEscolhido);
    return tokens.length ? andarDe(cena, tokens[0]) : inicial(cena);
  }
  // O destino de quem entra numa escada (a região que leva a outro andar): o andar dela, se existe e não é o mesmo.
  const destinoDaEscada = (cena, regiao) => (regiao && regiao.leva && existe(cena, regiao.leva) && regiao.leva !== andarDe(cena, regiao) ? regiao.leva : '');

  return { LISTAS, MAX_ANDARES, varios, existe, inicial, andarDe, conferir, mesmo, doAndar, deQuemOlha, destinoDaEscada };
});
