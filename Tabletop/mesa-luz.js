// A conta da luz da mesa: os campos que uma luz guarda (conferidos no servidor), a queda do centro para a borda, a cor, a
// escuridão da cena e a animação. É conta pura, sem desenho: o servidor usa para conferir, o navegador para desenhar
// (mesa-luz-tela.js) e os testes rodam no Node.
//
// Uma luz: { x, y, claro, penumbra, cor, escondida, intensidade (0 a 1), angulo (graus, 360 = círculo), direcao (graus,
// como no Foundry: 0 aponta para baixo e cresce no sentido horário), animacao ('', 'tremular', 'pulsar', 'neon', 'estrobo',
// 'sirene', 'faisca', 'onda'), velocidade (1 a 10), trevas (a fonte de escuridão: no raio dela, nenhuma luz clareia) }.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaLuz = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const ANIMACOES = ['', 'tremular', 'pulsar', 'neon', 'estrobo', 'sirene', 'faisca', 'onda'];
  const NOMES_DAS_ANIMACOES = {
    '': 'Parada', tremular: 'Tremular (fogo, vela)', pulsar: 'Pulsar (alarme)', neon: 'Neon falhando', estrobo: 'Estroboscópio (boate)',
    sirene: 'Sirene (giroflex)', faisca: 'Faísca (curto-circuito)', onda: 'Onda (respira devagar)'
  };
  const prender = (valor, min, max) => Math.min(max, Math.max(min, valor));
  const numero = (valor, min, max, reserva) => (valor === undefined || valor === null || valor === '' || !Number.isFinite(Number(valor)) ? reserva : prender(Number(valor), min, max));
  const suave = (a, b, t) => { const s = prender((t - a) / (b - a), 0, 1); return s * s * (3 - 2 * s); };
  const misturar = (a, b, t) => a + (b - a) * t;

  // ---------------- Os campos ----------------
  // O que a luz tem além do lugar, dos raios e da cor. alpha: o nome antigo da intensidade (as cenas já gravadas). atual: a
  // luz de antes (editar troca só o que veio).
  function camposDaLuz(luz = {}, atual = {}) {
    const antes = numero(atual.intensidade ?? atual.alpha, 0, 1, 0.5);
    const angulo = numero(luz.angulo ?? atual.angulo, 0, 360, 360);
    const direcao = numero(luz.direcao ?? atual.direcao, -36000, 36000, 0);
    const animacao = luz.animacao ?? atual.animacao;
    return {
      intensidade: Math.round(numero(luz.intensidade ?? luz.alpha, 0, 1, antes) * 100) / 100,
      angulo: angulo < 1 ? 360 : Math.round(angulo), direcao: Math.round(((direcao % 360) + 360) % 360) % 360,
      animacao: ANIMACOES.includes(animacao) ? animacao : '',
      velocidade: Math.round(numero(luz.velocidade ?? atual.velocidade, 1, 10, 5))
    };
  }

  // A luz como está guardada. As cenas gravadas antes do cone guardaram um ângulo que nada usava, e sem a direção: ali ela
  // continua um círculo.
  const guardada = luz => ({ ...camposDaLuz(luz), ...(luz.direcao === undefined ? { angulo: 360 } : {}) });

  // ---------------- A queda ----------------
  // O quanto a luz ilumina a t do centro (0) à borda (1). clara: a parte clara do raio (claro ÷ raio). O centro é cheio, a
  // borda da parte clara ainda ilumina bem, e a penumbra some devagar até zero, sem degrau. A luz só de penumbra é mais
  // fraca.
  function queda(t, clara) {
    if (!(t < 1)) return 0;
    const c = prender(clara, 0, 1);
    const meia = Math.min(0.82, c + (1 - c) * 0.45);
    const forca = misturar(0.62, 1, Math.min(1, c / 0.25));
    return forca * (1 - suave(0.66, 1, t)) / (1 + Math.pow(Math.max(0, t) / meia, 3.2));
  }
  // As paradas do degradê que desenha a queda: [[t, nivel], ...].
  const paradasDaQueda = (clara, n = 16) => Array.from({ length: n + 1 }, (_, i) => [i / n, queda(i / n, clara)]);
  const raioDa = luz => Math.max(Number(luz.claro) || 0, Number(luz.penumbra) || 0);
  // O quanto esta luz ilumina o ponto, sem contar as paredes (0 a 1): a queda e o cone.
  function nivelNoPonto(luz, p, noCone = () => true) {
    const raio = raioDa(luz);
    if (!(raio > 0)) return 0;
    const d = Math.hypot(p.x - luz.x, p.y - luz.y);
    return d >= raio || !noCone(luz, p) ? 0 : queda(d / raio, (Number(luz.claro) || 0) / raio);
  }

  // ---------------- A cor ----------------
  function rgb(cor) {
    const n = parseInt(String(cor || '#ffffff').slice(1), 16);
    return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255) : [1, 1, 1];
  }
  // A cor que ilumina o mapa: quase branca, com um tom da cor da luz (o mapa continua com as cores dele), e a que tinge o
  // centro: mais viva, e fraca na luz quase branca (que estouraria o que já está claro).
  function coresDaLuz(luz) {
    const base = rgb(luz.cor);
    const maior = Math.max(...base, 0.001);
    const viva = base.map(v => v / maior);
    return { ilumina: viva.map(v => misturar(1, v, luz.cor ? 0.42 : 0)), tinge: luz.cor ? viva.map(v => v * misturar(0.35, 1, 1 - Math.min(...viva))) : [0.3, 0.3, 0.3] };
  }
  // A força de cada luz pela intensidade: ilumina (o mapa aparece) e tinge (o brilho colorido do centro). A de
  // intensidade 0 ainda ilumina um pouco; o brilho some.
  const forcaDaLuz = intensidade => ({ ilumina: 0.7 + 0.6 * prender(intensidade ?? 0.5, 0, 1), tinge: 1.5 * prender(intensidade ?? 0.5, 0, 1) });

  // ---------------- A escuridão ----------------
  // A cor que multiplica o mapa onde nenhuma luz chega: branca de dia, azul escura de noite. O mestre vê a noite mais
  // clara, para trabalhar.
  const NOITE = { jogador: [0.115, 0.135, 0.21], mestre: [0.3, 0.335, 0.44] };
  function ambienteDaCena(escuridao = 0, mestre = false) {
    const d = prender(Number(escuridao) || 0, 0, 1);
    return NOITE[mestre ? 'mestre' : 'jogador'].map(v => misturar(1, v, Math.pow(d, 0.9)));
  }
  // A cor do que já foi explorado e não se vê agora: a penumbra fria, sempre mais escura que o que se vê.
  function penumbraDoExplorado(escuridao = 0) {
    const [r, g, b] = ambienteDaCena(escuridao);
    const nivel = prender((r + g + b) / 3 * 0.4, 0.11, 0.36);
    return [nivel * 0.82, nivel * 0.98, nivel * 1.2];
  }
  // ---------------- A treva (a fonte de escuridão) ----------------
  // Como a luz ao contrário do Foundry: no raio dela, a cena fica no escuro mesmo de dia e com a luz global, e nenhuma
  // luz clareia; só a visão no escuro (o cyberware) enxerga. A parte "clara" do raio é a treva cheia, e a penumbra some
  // devagar até a borda. A cor dela, para o jogador e para o mestre (que vê mais claro, para trabalhar).
  function quedaDaTreva(t, clara) {
    if (!(t < 1)) return 0;
    const c = prender(clara, 0, 1);
    return t <= c ? 1 : 1 - suave(c, 1, t);
  }
  const paradasDaTreva = (clara, n = 16) => Array.from({ length: n + 1 }, (_, i) => [i / n, quedaDaTreva(i / n, clara)]);
  const TREVA = { jogador: [0.02, 0.022, 0.035], mestre: [0.2, 0.22, 0.3] };
  const corDaTreva = (mestre = false) => TREVA[mestre ? 'mestre' : 'jogador'];

  // A visão no escuro: o quanto ela clareia o que está no alcance dela (nada de dia, tudo de noite), em tom frio.
  function visaoNoEscuro(escuridao = 0) {
    const d = suave(0.05, 0.75, prender(Number(escuridao) || 0, 0, 1));
    return { forca: d, cor: [0.4, 0.58, 0.64] };
  }

  // ---------------- A animação ----------------
  // Um número de 0 a 1 que parece ao acaso, sempre o mesmo para o mesmo n.
  const acaso = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const ruido = t => { const i = Math.floor(t); const f = t - i; return misturar(acaso(i), acaso(i + 1), f * f * (3 - 2 * f)); };
  // O nível (multiplica a força) e o raio (multiplica o tamanho) da luz no instante agora (ms). semente: um número por
  // luz, para duas velas lado a lado não tremerem juntas. Discreta: a luz parada é 1.
  function animar(luz, agora, semente = 0) {
    const v = prender(Number(luz.velocidade) || 5, 1, 10) / 5;
    const s = agora / 1000;
    if (luz.animacao === 'tremular') {
      const n = 0.65 * ruido(s * 5 * v + semente * 37) + 0.35 * ruido(s * 13 * v + semente * 91);
      return { nivel: 0.78 + 0.24 * n, raio: 0.97 + 0.04 * n };
    }
    if (luz.animacao === 'pulsar') {
      const n = 0.5 - 0.5 * Math.cos((s * 0.45 * v + semente * 0.37) * Math.PI * 2);
      return { nivel: 0.5 + 0.5 * n, raio: 0.93 + 0.07 * n };
    }
    if (luz.animacao === 'neon') {
      // De tempos em tempos, o tubo falha: pisca algumas vezes em menos de meio segundo e volta.
      const t = s * v + semente * 5.3;
      const bloco = Math.floor(t / 2.2);
      const dentro = t - bloco * 2.2;
      const falha = acaso(bloco + semente * 13) < 0.55 && dentro < 0.45;
      if (falha) return { nivel: acaso(Math.floor(t / 0.06) + semente * 7) < 0.5 ? 0.22 : 0.92, raio: 1 };
      return { nivel: 0.97 + 0.03 * acaso(Math.floor(t * 20)), raio: 1 };
    }
    if (luz.animacao === 'estrobo') {
      // O flash curto da boate: acende um quarto do tempo, uns 6 por segundo na velocidade do meio.
      const t = s * 6 * v + semente * 0.73;
      return { nivel: t - Math.floor(t) < 0.25 ? 1 : 0.22, raio: 1 };
    }
    if (luz.animacao === 'sirene') {
      // O giroflex: o feixe passa uma vez por volta, forte e rápido, e no resto fica fraco.
      const volta = s * 1.2 * v + semente;
      const feixe = Math.pow(Math.max(0, Math.cos((volta - Math.floor(volta)) * Math.PI * 2)), 6);
      return { nivel: 0.3 + 0.7 * feixe, raio: 0.96 + 0.04 * feixe };
    }
    if (luz.animacao === 'faisca') {
      // O curto-circuito: quase apagada, com estalos ao acaso (um bloco de 90 ms em cada cinco acende).
      const bloco = Math.floor((s * v + semente * 9.1) / 0.09);
      const estalo = acaso(bloco + semente * 17) < 0.2;
      return { nivel: estalo ? 0.85 + 0.15 * acaso(bloco * 3.1) : 0.25 + 0.1 * acaso(bloco * 1.7), raio: estalo ? 1 : 0.92 };
    }
    if (luz.animacao === 'onda') {
      // A luz que respira devagar: cresce e encolhe junto com a força.
      const n = 0.5 - 0.5 * Math.cos((s * 0.18 * v + semente * 0.41) * Math.PI * 2);
      return { nivel: 0.65 + 0.35 * n, raio: 0.9 + 0.1 * n };
    }
    return { nivel: 1, raio: 1 };
  }

  return { ANIMACOES, NOMES_DAS_ANIMACOES, camposDaLuz, guardada, queda, paradasDaQueda, raioDa, nivelNoPonto, rgb, coresDaLuz, forcaDaLuz, ambienteDaCena, penumbraDoExplorado, visaoNoEscuro, quedaDaTreva, paradasDaTreva, corDaTreva, animar };
});
