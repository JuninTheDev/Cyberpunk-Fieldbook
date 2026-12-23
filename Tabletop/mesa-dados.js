// Os dados 3D (M28, onda 4), a parte sem tela: quais dados cada cartão do chat rolou, a forma de cada um e como ele rola até
// a face que saiu. O servidor já rolou; aqui nada sorteia o resultado. Quem desenha é a mesa-dados-tela.js.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaDados = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const MAX = 12;   // por cartão: mais que isso não se lê
  const TEMPO = { rola: 900, segundo: 750, fica: 1500, some: 350 };

  // ---------------- Os dados do cartão ----------------
  const facesDe = (texto, padrao) => { const m = /(\d+)d(\d+)/.exec(String(texto || '')); return m ? Number(m[2]) : padrao; };
  // O d10 do sistema: o 10 e o 1 rolam outro, que vem depois (segundo).
  function doTeste(chave, teste, cor) {
    if (!teste || !Number.isInteger(teste.dado)) return [];
    const critico = teste.dado === 10 ? 'sucesso' : teste.dado === 1 ? 'falha' : '';
    return [{ chave, faces: 10, valor: teste.dado, cor, critico }, ...(teste.extra ? [{ chave: chave + '+', faces: 10, valor: Math.abs(teste.extra), cor, critico, segundo: true }] : [])];
  }
  const doMonte = (chave, dados, faces, cor) => (Array.isArray(dados) ? dados : []).filter(Number.isInteger).map((valor, i) => ({ chave: chave + '.' + i, faces, valor, cor }));
  // cor: 'autor' (a de quem rolou), 'dano' (o vermelho) ou 'contra' (quem se defende).
  function dadosDaEntrada(entrada) {
    const lista = [];
    const por = (...dados) => lista.push(...dados.flat());
    const doDano = (chave, dano) => {
      if (!dano) return;
      por(doMonte(chave, dano.dados, 6, 'dano'));
      (dano.lesoes || []).forEach((lesao, i) => por(doMonte(chave + '.lesao' + i, lesao.dados, 6, 'dano')));
    };
    const { rolagem: r, ataque: a, perigo: p } = entrada || {};
    if (r) {
      por(doTeste('teste', r, 'autor'));
      const faces = { dados: () => facesDe(r.rotulo, 6), instalacao: () => facesDe(r.conta, 6), reconhecimento: () => 10 }[r.tipo];
      por(doMonte('dados', r.dados, faces ? faces() : 6, 'autor'));
    }
    if (a) {
      por(doTeste('ataque', a.rolagem, 'autor'), doTeste('segunda', a.segunda, 'autor'));
      // Na área, os dados do dano são os mesmos para todos: rolam uma vez.
      const vistos = new Set();
      (a.alvos || []).forEach((alvo, i) => {
        por(doTeste('defesa' + i, alvo.defesa, 'contra'), doTeste('segunda' + i, alvo.segundaChance, 'autor'));
        // O dano que ficou na cobertura ou no escudo humano também rolou.
        const dano = alvo.dano || { dados: alvo.rolou };
        const iguais = JSON.stringify((dano || {}).dados || []);
        doDano('dano' + i, dano && (a.modo === 'explosivo' || a.modo === 'cartucho') && vistos.has(iguais) ? { ...dano, dados: [] } : dano);
        vistos.add(iguais);
        if (alvo.efeito) { por(doTeste('resiste' + i, alvo.efeito.teste, 'contra')); por(doMonte('direto' + i, (alvo.efeito.direto || {}).dados, 6, 'dano')); }
      });
    }
    for (const cartao of [entrada && entrada.luta, entrada && entrada.net]) ((cartao || {}).rolagens || []).forEach((item, i) => por(doTeste('rolagem' + i, item.rolagem, i ? 'contra' : 'autor')));
    doDano('dano', entrada && entrada.dano);
    if (p) { por(doTeste('perigo', p.teste, 'autor')); por(doMonte('direto', (p.direto || {}).dados, 6, 'dano')); }
    if (entrada && entrada.deathSave) por(doTeste('deathsave', { dado: entrada.deathSave.dado }, 'autor'));
    if (entrada && entrada.tratamento) por(doTeste('tratamento', entrada.tratamento.teste, 'autor'));
    return lista;
  }
  // Os que ainda não rolaram na tela: o cartão que muda (o ataque resolvido) só rola o que é novo; o desfeito, nada.
  function dadosNovos(entrada, antes = null) {
    if (!entrada || entrada.desfeito) return [];
    const ja = new Set(antes ? dadosDaEntrada(antes).map(dado => dado.chave) : []);
    return dadosDaEntrada(entrada).filter(dado => !ja.has(dado.chave)).slice(0, MAX);
  }

  // ---------------- As formas ----------------
  const soma = (a, b) => a.map((v, i) => v + b[i]);
  const vezes = (a, k) => a.map(v => v * k);
  const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vetorial = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unitario = a => vezes(a, 1 / Math.hypot(...a));
  const FI = (1 + Math.sqrt(5)) / 2;
  const sinais = (...bases) => bases.flatMap(base => [0, 1, 2, 3, 4, 5, 6, 7].map(n => base.map((v, i) => (n >> i & 1 ? -v : v))))
    .filter((p, i, todos) => todos.findIndex(q => q.every((v, k) => Math.abs(v - p[k]) < 1e-9)) === i);
  const PONTAS = {
    4: () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
    6: () => sinais([1, 1, 1]),
    8: () => sinais([1, 0, 0], [0, 1, 0], [0, 0, 1]),
    // O trapezoedro: dez pontas em ziguezague na cintura, na altura que deixa cada face plana, e os dois bicos.
    10: () => { const alto = 1.05; const z = alto * (1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5)); return [...Array.from({ length: 10 }, (_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5), i % 2 ? z : -z]), [0, 0, alto], [0, 0, -alto]]; },
    12: () => sinais([1, 1, 1], [0, 1 / FI, FI], [1 / FI, FI, 0], [FI, 0, 1 / FI]),
    20: () => sinais([0, 1, FI], [1, FI, 0], [FI, 0, 1])
  };
  const prontos = new Map();
  // { faces: [{ pontas (os índices, em volta), normal, centro, cima (para onde o número aponta), raio }], pontas }
  function solido(forma) {
    if (prontos.has(forma)) return prontos.get(forma);
    const cruas = PONTAS[forma]();
    const maior = Math.max(...cruas.map(p => Math.hypot(...p)));
    const pontas = cruas.map(p => vezes(p, 1 / maior));
    const faces = [];
    for (let i = 0; i < pontas.length; i += 1) for (let j = i + 1; j < pontas.length; j += 1) for (let k = j + 1; k < pontas.length; k += 1) {
      let normal = vetorial(soma(pontas[j], vezes(pontas[i], -1)), soma(pontas[k], vezes(pontas[i], -1)));
      if (Math.hypot(...normal) < 1e-6) continue;
      normal = unitario(normal);
      let d = escalar(normal, pontas[i]);
      if (d < 0) { normal = vezes(normal, -1); d = -d; }
      if (pontas.some(p => escalar(normal, p) > d + 1e-6) || faces.some(face => escalar(face.normal, normal) > 1 - 1e-6)) continue;
      const dela = pontas.map((_, n) => n).filter(n => Math.abs(escalar(normal, pontas[n]) - d) < 1e-6);
      const centro = vezes(dela.map(n => pontas[n]).reduce(soma), 1 / dela.length);
      const lado = unitario(soma(pontas[dela[0]], vezes(centro, -1)));
      const outro = vetorial(normal, lado);
      const angulo = n => { const v = soma(pontas[n], vezes(centro, -1)); return Math.atan2(escalar(v, outro), escalar(v, lado)); };
      dela.sort((a, b) => angulo(a) - angulo(b));
      // O número aponta para o bico; no cubo, para o meio de um lado.
      const alvo = forma === 6 ? vezes(soma(pontas[dela[0]], pontas[dela[1]]), 0.5) : pontas[forma === 10 ? Math.max(...dela) : dela[0]];
      const cima = unitario(soma(alvo, vezes(centro, -1)));
      const raio = Math.min(...dela.map((n, m) => { const a = pontas[n]; const b = pontas[dela[(m + 1) % dela.length]]; return Math.hypot(...soma(vezes(soma(a, b), 0.5), vezes(centro, -1))); }));
      faces.push({ pontas: dela, normal, centro, cima, raio });
    }
    const feito = { pontas, faces };
    prontos.set(forma, feito);
    return feito;
  }
  // A forma de um dado de tantas faces: a dele, ou a menor em que ele cabe (o d3 no cubo; o d100 no de vinte).
  const formaDe = faces => [4, 6, 8, 10, 12, 20].find(n => faces <= n) || 20;
  // Os números das faces: o que saiu na primeira (a que termina para cima), e os outros sem repetir.
  function numeros(faces, valor, quantas) {
    const outros = Array.from({ length: Math.min(faces, 40) }, (_, i) => i + 1).filter(n => n !== valor);
    return Array.from({ length: quantas }, (_, i) => (i ? outros[(i - 1) % outros.length] ?? valor : valor));
  }

  // ---------------- O movimento ----------------
  // As matrizes: três linhas. girar(eixo, angulo): a de Rodrigues.
  const aplicar = (m, v) => m.map(linha => escalar(linha, v));
  const multiplicar = (a, b) => a.map(linha => [0, 1, 2].map(k => linha[0] * b[0][k] + linha[1] * b[1][k] + linha[2] * b[2][k]));
  function girar([x, y, z], angulo) {
    const [c, s] = [Math.cos(angulo), Math.sin(angulo)];
    const t = 1 - c;
    return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]];
  }
  // A face virada para quem olha, com o número em pé.
  const paraCima = face => [vetorial(face.cima, face.normal), face.cima, face.normal];
  // O sorteio do lance (de onde vem, quanto gira): a mesma semente dá o mesmo lance para todos da mesa.
  function sorteador(semente) {
    let n = [...String(semente)].reduce((s, letra) => Math.imul(s ^ letra.charCodeAt(0), 16777619), 2166136261) >>> 0;
    return () => { n = (n + 0x6D2B79F5) >>> 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function lance(sorte) {
    return { eixo: unitario([sorte() - 0.5, sorte() - 0.5, (sorte() - 0.5) * 0.6 + 0.01]), voltas: (2 + sorte() * 1.5) * Math.PI * 2, inclina: [0.2 + sorte() * 0.1, (sorte() - 0.5) * 0.4], de: [(sorte() - 0.5) * 0.7, 1 + sorte() * 0.25] };
  }
  // O dado aos ms do lance dele: { giro (a matriz), longe (1 na saída, 0 parado), alto (o pulo, de 1 a 0) }. null: não saiu.
  function emMovimento(face, l, ms) {
    if (ms < 0) return null;
    const t = Math.min(1, ms / TEMPO.rola);
    const falta = (1 - t) ** 3;
    const parado = multiplicar(multiplicar(girar([1, 0, 0], l.inclina[0]), girar([0, 1, 0], l.inclina[1])), paraCima(face));
    return { giro: t < 1 ? multiplicar(girar(l.eixo, l.voltas * falta), parado) : parado, longe: falta, alto: t < 1 ? Math.abs(Math.cos(t * Math.PI * 2.5)) * (1 - t) ** 1.5 : 0 };
  }
  // Quando todos param (ms desde o começo), e quando o lance sai da tela.
  const paraEm = dados => (dados.length ? TEMPO.rola + (dados.some(dado => dado.segundo) ? TEMPO.segundo : 0) : 0);
  const acabaEm = dados => paraEm(dados) + TEMPO.fica + TEMPO.some;

  return { MAX, TEMPO, dadosDaEntrada, dadosNovos, solido, formaDe, numeros, aplicar, multiplicar, girar, sorteador, lance, emMovimento, paraEm, acabaEm };
});
