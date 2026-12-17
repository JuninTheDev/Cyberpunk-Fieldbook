// "Ver como": o mestre vê o mapa com os olhos de um token (a tecla O, ou o botão do olho). Os olhos são os de quem joga
// com ele: todos os tokens dessa pessoa na cena. O token sem dono (um guarda) vê só com os dele. O mestre continua com
// tudo na mão: só o desenho do mapa muda.
// O servidor usa olhosDe; a página, tudo.
((raiz, criar) => {
  if (typeof module === 'object' && module.exports) module.exports = criar();
  else raiz.mesaVerComo = criar();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  // Os ids dos tokens que olham junto com o escolhido.
  function olhosDe(tokens, escolhido) {
    if (!escolhido) return [];
    return tokens.filter(token => token.id === escolhido.id || (escolhido.dono && token.dono === escolhido.dono)).map(token => token.id);
  }
  // O que aparece no mapa para estes olhos (a mesma regra do servidor para o jogador). p: { VIS (mesa-visao.js), visao (a da
  // cena), olhos (em px), ids (Set dos que olham), paredes, ambiente, quadrado, nevoaMostra(x, y) }.
  function vistos(p, { tokens = [], notas = [] }) {
    const { VIS } = p;
    const tokenVisto = token => p.ids.has(token.id) || (!token.escondido && p.nevoaMostra(token.x, token.y)
      && (!p.visao || VIS.algumVe(p.olhos, token, p.paredes, (token.tamanho || 1) * p.quadrado * 0.4, p.ambiente)));
    const notaVista = nota => nota.mostrar === 'sempre' || (nota.mostrar === 'vista' && p.nevoaMostra(nota.x, nota.y)
      && (!p.visao || VIS.pontoVisto(p.olhos, nota, p.paredes, p.ambiente)));
    return new Set([...tokens.filter(tokenVisto), ...notas.filter(notaVista)].map(item => item.id));
  }

  // A página: o botão, a tecla e o fim quando o token sai da cena.
  function ligar(Mesa) {
    const { S } = Mesa;
    const botao = Mesa.$('[data-acao="ver-como"]');
    const marcar = () => { botao.classList.toggle('ativa', Boolean(S.como)); botao.setAttribute('aria-pressed', String(Boolean(S.como))); };
    function trocar() {
      if (!Mesa.gm()) return false;
      if (S.como) { Mesa.verComo(null); return true; }
      const token = S.tokens.get(S.selecionado);
      if (!token) { Mesa.aviso('Escolha um token primeiro: o mapa aparece como ele vê.'); return true; }
      if (!S.cena.visao) { Mesa.aviso('Esta cena está sem a visão: todos veem o mapa inteiro. Ligue na aba Cena.'); return true; }
      Mesa.op('visao.como', { token: token.id }).catch(() => {});
      return true;
    }
    botao.addEventListener('click', trocar);
    Mesa.tecla('o', trocar);
    Mesa.ao('visao.como', marcar);
    Mesa.ao('token.sumir', data => { if (S.como && S.como.token === data.id) Mesa.verComo(null); });
    marcar();
  }
  return { olhosDe, vistos, ligar };
});
