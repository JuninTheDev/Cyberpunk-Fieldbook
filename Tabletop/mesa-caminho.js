// O caminho de um token: a origem, as paradas e o fim. A conta é a mesma no servidor (conferir cada trecho, o que cada um
// vê passar, os metros andados) e no navegador (o token que desliza, a régua do movimento). Pontos: { x, y }, em px da cena.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaCaminho = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const MAX_PARADAS = 20;
  // A velocidade do token na tela, em quadrados por segundo, e o tempo do caminho mais curto e do mais longo (ms).
  const VELOCIDADE = 7;
  const DURACAO = { min: 110, max: 2400 };
  const distancia = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const ponto = valor => (valor && Number.isFinite(Number(valor.x)) && Number.isFinite(Number(valor.y)) ? { x: Number(valor.x), y: Number(valor.y) } : null);
  // As paradas que chegaram de fora: só pontos de verdade, até o limite.
  const limparParadas = lista => (Array.isArray(lista) ? lista : []).slice(0, MAX_PARADAS).map(ponto).filter(Boolean);
  // O caminho inteiro, sem dois pontos iguais seguidos.
  function montar(origem, paradas, fim) {
    const pontos = [];
    for (const p of [origem, ...paradas, fim]) {
      const ultimo = pontos[pontos.length - 1];
      if (!ultimo || ultimo.x !== p.x || ultimo.y !== p.y) pontos.push({ x: p.x, y: p.y });
    }
    return pontos;
  }
  const comprimento = pontos => pontos.reduce((soma, p, i) => soma + (i ? distancia(pontos[i - 1], p) : 0), 0);
  // Onde se está depois de andar d px pelo caminho, e em que trecho.
  function noCaminho(pontos, d) {
    let resta = Math.max(0, d);
    for (let i = 1; i < pontos.length; i += 1) {
      const trecho = distancia(pontos[i - 1], pontos[i]);
      if (resta <= trecho && trecho > 0) {
        const t = resta / trecho;
        return { x: pontos[i - 1].x + (pontos[i].x - pontos[i - 1].x) * t, y: pontos[i - 1].y + (pontos[i].y - pontos[i - 1].y) * t, trecho: i - 1 };
      }
      resta -= trecho;
    }
    const fim = pontos[pontos.length - 1];
    return { x: fim.x, y: fim.y, trecho: Math.max(0, pontos.length - 2) };
  }
  // O tempo de andar o caminho, com velocidade constante (o caminho comprido demais anda mais depressa, inteiro).
  const duracao = (pontos, quadrado) => Math.min(DURACAO.max, Math.max(DURACAO.min, comprimento(pontos) / (quadrado * VELOCIDADE) * 1000));
  // Pontos do caminho de passo em passo, com todas as paradas e as pontas. max: quantos no total (o passo cresce).
  function amostras(pontos, passo, max = 60) {
    if (pontos.length < 2) return pontos.map(p => ({ x: p.x, y: p.y }));
    const total = comprimento(pontos);
    const cada = Math.max(passo, total / Math.max(1, max - pontos.length));
    const lista = [{ x: pontos[0].x, y: pontos[0].y }];
    for (let i = 1; i < pontos.length; i += 1) {
      const a = pontos[i - 1];
      const b = pontos[i];
      const n = Math.max(1, Math.ceil(distancia(a, b) / cada - 1e-9));
      for (let k = 1; k <= n; k += 1) lista.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
    }
    return lista;
  }
  // O pedaço do caminho que alguém vê: o do fim ('chegando', quem aparece vem da borda do que se vê) ou o do começo
  // ('saindo', quem some anda até a borda). ve(ponto): se o token aparece ali. Só pontos vistos saem daqui.
  function trechoVisto(lista, ve, sentido = 'chegando') {
    const ordem = sentido === 'saindo' ? lista : [...lista].reverse();
    const vistos = [];
    for (const p of ordem) { if (!ve(p)) break; vistos.push(p); }
    return sentido === 'saindo' ? vistos : vistos.reverse();
  }
  // Tira os pontos no meio de uma reta (o que vai pela rede são só as curvas).
  function enxugar(pontos) {
    return pontos.filter((p, i) => {
      if (!i || i === pontos.length - 1) return true;
      const a = pontos[i - 1];
      const b = pontos[i + 1];
      return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 0.01 * Math.max(1, distancia(a, b));
    });
  }
  // O movimento do RED: MOVE × 2 m por Ação de Movimento; correndo, a Ação vira outro movimento (o dobro).
  function limites(move) { const anda = (Number(move) || 0) * 2; return { anda, corre: anda * 2 }; }
  function faixa(metros, move) {
    const { anda, corre } = limites(move);
    if (!anda) return 'livre';
    return metros <= anda + 1e-6 ? 'anda' : metros <= corre + 1e-6 ? 'corre' : 'alem';
  }

  return { MAX_PARADAS, VELOCIDADE, limparParadas, montar, comprimento, noCaminho, duracao, amostras, trechoVisto, enxugar, limites, faixa };
});
