// As regiões do mapa (M27, onda 2), como as Regions do Foundry 14: uma ou mais formas (o retângulo, o círculo e o
// polígono; a forma marcada como buraco tira um pedaço) e o que acontece nela:
//   · o terreno difícil: o passo dentro dela custa mais (× 2 é o nadar e o escalar do RED, 2 m de movimento por metro,
//     p. 169);
//   · o teleporte: quem entra vai para outra região da cena (o resto do caminho fica);
//   · o aviso: um texto no chat quando um token entra ou sai (para todos ou só para o mestre).
// As contas, para o servidor (mesa-api.js), a página (mesa.js) e os testes. As medidas ficam em px da cena.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MesaRegioes = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const FORMAS = ['retangulo', 'circulo', 'poligono'];
  const NOMES = { retangulo: 'Retângulo', circulo: 'Círculo', poligono: 'Polígono' };
  // O terreno: de × 1 (normal) a × 4. O difícil do RED é × 2.
  const TERRENO_DIFICIL = 2;
  const TERRENO_MAX = 4;
  const terrenoDe = valor => { const n = Number(valor); return Number.isFinite(n) ? Math.min(TERRENO_MAX, Math.max(1, Math.round(n * 4) / 4)) : 1; };

  // O ponto está na forma? O polígono pela regra par-ímpar (o raio que cruza a borda).
  function naForma(forma, p) {
    if (!forma || !p) return false;
    if (forma.tipo === 'retangulo') return p.x >= forma.x - 1e-6 && p.y >= forma.y - 1e-6 && p.x <= forma.x + forma.w + 1e-6 && p.y <= forma.y + forma.h + 1e-6;
    if (forma.tipo === 'circulo') return Math.hypot(p.x - forma.x, p.y - forma.y) <= forma.raio + 1e-6;
    if (forma.tipo === 'poligono') {
      const pontos = forma.pontos || [];
      let dentro = false;
      for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i, i += 1) {
        const [xi, yi] = pontos[i];
        const [xj, yj] = pontos[j];
        if ((yi > p.y) !== (yj > p.y) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) dentro = !dentro;
      }
      return dentro;
    }
    return false;
  }
  // Na região: numa forma cheia e em nenhum buraco.
  function contem(regiao, p) {
    const formas = (regiao && regiao.formas) || [];
    // (Um ponto num buraco fica de fora pela segunda parte: a primeira não precisa separar.)
    return formas.some(forma => naForma(forma, p)) && !formas.some(forma => forma.buraco && naForma(forma, p));
  }

  // O contorno de uma forma (para desenhar e para o clique), em px da cena.
  function contorno(forma, passos = 48) {
    if (forma.tipo === 'retangulo') return [{ x: forma.x, y: forma.y }, { x: forma.x + forma.w, y: forma.y }, { x: forma.x + forma.w, y: forma.y + forma.h }, { x: forma.x, y: forma.y + forma.h }];
    if (forma.tipo === 'circulo') return Array.from({ length: passos }, (_, i) => { const a = (i / passos) * Math.PI * 2; return { x: forma.x + Math.cos(a) * forma.raio, y: forma.y + Math.sin(a) * forma.raio }; });
    if (forma.tipo === 'poligono') return (forma.pontos || []).map(([x, y]) => ({ x, y }));
    return [];
  }
  // A caixa das formas cheias.
  function caixa(regiao) {
    const pontos = ((regiao && regiao.formas) || []).filter(forma => !forma.buraco).flatMap(forma => contorno(forma, 16));
    if (!pontos.length) return null;
    const xs = pontos.map(p => p.x);
    const ys = pontos.map(p => p.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  // Para onde vai quem chega pelo teleporte: o meio da região, no centro do quadrado da grade (grade: { tamanho, x, y,
  // tipo }). Se o meio cai fora dela (o polígono torto, o buraco), o ponto dela mais perto do meio.
  function lugarNaRegiao(regiao, grade = null) {
    const c = caixa(regiao);
    if (!c) return null;
    const meio = { x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2 };
    const t = grade && grade.tipo !== 'nenhuma' ? Number(grade.tamanho) || 0 : 0;
    const encaixar = p => (t ? { x: (grade.x || 0) + (Math.floor((p.x - (grade.x || 0)) / t) + 0.5) * t, y: (grade.y || 0) + (Math.floor((p.y - (grade.y || 0)) / t) + 0.5) * t } : p);
    if (contem(regiao, encaixar(meio))) return encaixar(meio);
    if (contem(regiao, meio)) return meio;
    // Procura numa grade fina, do mais perto do meio para fora.
    const passo = Math.max(1, Math.min(c.x1 - c.x0, c.y1 - c.y0) / 24);
    let melhor = null;
    for (let y = c.y0 + passo / 2; y <= c.y1; y += passo) {
      for (let x = c.x0 + passo / 2; x <= c.x1; x += passo) {
        const p = encaixar({ x, y });
        if (!contem(regiao, p)) continue;
        const d = Math.hypot(p.x - meio.x, p.y - meio.y);
        if (!melhor || d < melhor.d) melhor = { x: p.x, y: p.y, d };
      }
    }
    return melhor ? { x: melhor.x, y: melhor.y } : null;
  }

  // O fator do terreno num ponto: o maior das regiões que o têm (como no Foundry, a dificuldade maior vale).
  function fatorEm(regioes, p) {
    let fator = 1;
    for (const regiao of regioes || []) if ((regiao.terreno || 1) > fator && contem(regiao, p)) fator = regiao.terreno;
    return fator;
  }
  // Quanto custa um trecho de a até b que mede `metros`: os metros de cada pedaço vezes o fator do meio dele.
  function custoDoTrecho(regioes, a, b, metros, pedacos) {
    const n = Math.max(1, Math.round(pedacos) || 1);
    let custo = 0;
    for (let k = 0; k < n; k += 1) {
      const t = (k + 0.5) / n;
      custo += (metros / n) * fatorEm(regioes, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    return custo;
  }
  // Os pedaços de um trecho: um a cada quarto de quadrado (no mínimo um).
  const pedacosDe = (a, b, quadrado) => Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, (quadrado || 100) / 4)));

  // Onde o caminho entra e sai de cada região, na ordem: { regiao (o id), tipo: 'entrar' | 'sair', ponto (o primeiro
  // ponto do outro lado), trecho (o índice do ponto de onde o trecho sai) }. Quem começa dentro não entra.
  function eventos(regioes, pontos, quadrado) {
    const lista = (regioes || []).filter(regiao => regiao && regiao.id);
    if (!lista.length || !pontos || pontos.length < 2) return [];
    let dentro = new Set(lista.filter(regiao => contem(regiao, pontos[0])).map(regiao => regiao.id));
    const saida = [];
    for (let i = 1; i < pontos.length; i += 1) {
      const a = pontos[i - 1];
      const b = pontos[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, (quadrado || 100) / 10)));
      for (let k = 1; k <= n; k += 1) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        const agora = new Set(lista.filter(regiao => contem(regiao, p)).map(regiao => regiao.id));
        for (const regiao of lista) {
          if (agora.has(regiao.id) && !dentro.has(regiao.id)) saida.push({ regiao: regiao.id, tipo: 'entrar', ponto: p, trecho: i - 1 });
          if (!agora.has(regiao.id) && dentro.has(regiao.id)) saida.push({ regiao: regiao.id, tipo: 'sair', ponto: p, trecho: i - 1 });
        }
        dentro = agora;
      }
    }
    return saida;
  }

  // O que a região faz, em palavras (o cartão do mestre e a lista).
  // andares: os da cena (M27, onda 5), para dizer aonde a escada leva.
  function descrever(regiao, regioes = [], andares = []) {
    const partes = [];
    if ((regiao.terreno || 1) > 1) partes.push(`terreno × ${String(regiao.terreno).replace('.', ',')}`);
    const destino = regiao.teleporte && regioes.find(outra => outra.id === regiao.teleporte);
    if (regiao.teleporte) partes.push(destino ? `teleporte para ${destino.nome || 'outra região'}` : 'teleporte sem destino');
    const andar = regiao.leva && andares.find(item => item.id === regiao.leva);
    if (andar) partes.push(`escada para ${andar.nome}`);
    if (regiao.aviso) partes.push(`aviso ao ${regiao.aviso.quando === 'sair' ? 'sair' : 'entrar'}`);
    return partes.join(' · ') || 'sem efeito';
  }

  return { FORMAS, NOMES, TERRENO_DIFICIL, TERRENO_MAX, terrenoDe, naForma, contem, contorno, caixa, lugarNaRegiao, fatorEm, custoDoTrecho, pedacosDe, eventos, descrever };
});
