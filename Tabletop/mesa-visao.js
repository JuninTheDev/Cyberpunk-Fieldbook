// A visão pelas paredes da mesa: a mesma conta no servidor (quem vê qual token, quem abre qual porta, por onde o token
// passa) e no navegador (a sombra do que o token não vê). Como no Foundry com a visão dos tokens ligada.
//
// As paredes vêm com os números do Foundry: porta 0 nenhuma, 1 porta, 2 secreta; estado 0 fechada, 1 aberta, 2 trancada;
// visao, luz e movimento 0 não bloqueia, 10 limitada (vê através de uma, não de duas), 20 ou mais bloqueia.
//
// A luz, como no Foundry 12: com a luz global, a cena toda está clara e o token vê tudo o que nenhuma parede tapa. Sem
// ela, o token vê o que está no alcance da visão dele ou iluminado por uma luz (do cenário ou de um token), e a parede
// de luz segura a luz.
//
// As contas olham só as paredes perto do caminho (um índice das paredes por célula do mapa): a cena com milhares de
// paredes continua rápida.
//
// A luz pode ser um cone (angulo menor que 360, com a direcao em graus como no Foundry: 0 aponta para baixo e cresce no
// sentido horário): fora dele, ela não ilumina.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mesaVisao = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const aberta = parede => Boolean(parede.porta) && parede.estado === 1;
  const bloqueiaVista = parede => parede.visao > 0 && !aberta(parede);
  const bloqueiaPasso = parede => parede.movimento > 0 && !aberta(parede);
  // A parede sem o número da luz segura a luz como segura a vista.
  const luzDa = parede => (parede.luz ?? parede.visao);
  const bloqueiaLuz = parede => luzDa(parede) > 0 && !aberta(parede);
  const VISTA = { bloqueia: bloqueiaVista, limitada: parede => parede.visao < 20 };
  const LUZ = { bloqueia: bloqueiaLuz, limitada: parede => luzDa(parede) < 20 };

  // Os segmentos ab e cd se cruzam de verdade (encostar na ponta não conta: a vista passa rente ao canto).
  function cruza(a, b, c, d) {
    const lado = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
    return lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0;
  }

  // ---------------- O índice ----------------
  // Cada parede fica nas células que a caixa dela toca, com 1 px de folga (a parede que passa num canto de célula fica
  // nas quatro). A célula tem uns dois vãos médios entre paredes. O índice fica guardado pela lista: o servidor e o
  // navegador trocam a lista inteira quando uma parede entra ou sai, e a porta que abre não muda de lugar.
  const VAZIO = [];
  const indices = new WeakMap();
  const chaveDa = (cx, cy) => (cx + 1048576) * 2097152 + (cy + 1048576);
  function indice(paredes) {
    let idx = indices.get(paredes);
    if (idx) return idx;
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const parede of paredes) {
      const [ax, ay, bx, by] = parede.c;
      x0 = Math.min(x0, ax, bx); y0 = Math.min(y0, ay, by); x1 = Math.max(x1, ax, bx); y1 = Math.max(y1, ay, by);
    }
    const area = paredes.length ? Math.max(1, (x1 - x0) * (y1 - y0)) : 1;
    const lado = Math.max(32, Math.sqrt(area / Math.max(1, paredes.length)) * 2);
    const celulas = new Map();
    paredes.forEach((parede, i) => {
      const [ax, ay, bx, by] = parede.c;
      for (let cx = Math.floor((Math.min(ax, bx) - 1) / lado); cx <= Math.floor((Math.max(ax, bx) + 1) / lado); cx += 1) {
        for (let cy = Math.floor((Math.min(ay, by) - 1) / lado); cy <= Math.floor((Math.max(ay, by) + 1) / lado); cy += 1) {
          const chave = chaveDa(cx, cy);
          const lista = celulas.get(chave);
          if (lista) lista.push(i); else celulas.set(chave, [i]);
        }
      }
    });
    // As paredes em números corridos e as pontas sem repetição (a quina de duas paredes é uma ponta só), para o polígono.
    const n = paredes.length;
    const c = new Float64Array(n * 4);
    const pontaDe = new Int32Array(n * 2);
    const porPonta = new Map();
    const px = [];
    const py = [];
    paredes.forEach((parede, i) => {
      for (let k = 0; k < 4; k += 1) c[i * 4 + k] = parede.c[k];
      for (let k = 0; k < 2; k += 1) {
        const x = parede.c[k * 2];
        const y = parede.c[k * 2 + 1];
        const linha = porPonta.get(x) || porPonta.set(x, new Map()).get(x);
        let numero = linha.get(y);
        if (numero === undefined) { numero = px.length; px.push(x); py.push(y); linha.set(y, numero); }
        pontaDe[i * 2 + k] = numero;
      }
    });
    idx = { lado, celula: (cx, cy) => celulas.get(chaveDa(cx, cy)) || VAZIO, c, pontaDe, px: Float64Array.from(px), py: Float64Array.from(py), marca: new Int32Array(n), volta: 0 };
    indices.set(paredes, idx);
    return idx;
  }
  // Andar de célula em célula pela reta (Amanatides e Woo): a célula de agora e o t em que cada eixo troca de célula.
  function caminhada(lado, o, dx, dy) {
    const cx = Math.floor(o.x / lado);
    const cy = Math.floor(o.y / lado);
    return {
      cx, cy, passoX: dx > 0 ? 1 : -1, passoY: dy > 0 ? 1 : -1,
      tMX: dx ? (dx > 0 ? (cx + 1) * lado - o.x : o.x - cx * lado) / Math.abs(dx) : Infinity,
      tMY: dy ? (dy > 0 ? (cy + 1) * lado - o.y : o.y - cy * lado) / Math.abs(dy) : Infinity,
      tDX: dx ? lado / Math.abs(dx) : Infinity, tDY: dy ? lado / Math.abs(dy) : Infinity
    };
  }
  const avancar = w => { if (w.tMX < w.tMY) { w.cx += w.passoX; w.tMX += w.tDX; } else { w.cy += w.passoY; w.tMY += w.tDY; } };
  // Passa por cada parede que o segmento ab cruza de verdade, uma vez cada, sem criar nada: é a conta que mais roda num
  // passo (a vista de cada token para cada pessoa). por(parede): true para parar. Devolve se parou.
  // marca: em que volta cada parede já foi olhada (uma por célula do caminho se repete). filtro(parede): só as que valem.
  function cruzadas(paredes, a, b, filtro, por) {
    const idx = indice(paredes);
    const { c, marca, lado } = idx;
    const { x: ax, y: ay } = a;
    const { x: bx, y: by } = b;
    const dx = bx - ax;
    const dy = by - ay;
    idx.volta += 1;
    if (idx.volta > 2000000000) { marca.fill(0); idx.volta = 1; }
    const { volta } = idx;
    // Andar de célula em célula (a mesma conta da caminhada, em números soltos).
    let cx = Math.floor(ax / lado);
    let cy = Math.floor(ay / lado);
    const fx = Math.floor(bx / lado);
    const fy = Math.floor(by / lado);
    const passoX = dx > 0 ? 1 : -1;
    const passoY = dy > 0 ? 1 : -1;
    let tMX = dx ? (dx > 0 ? (cx + 1) * lado - ax : ax - cx * lado) / Math.abs(dx) : Infinity;
    let tMY = dy ? (dy > 0 ? (cy + 1) * lado - ay : ay - cy * lado) / Math.abs(dy) : Infinity;
    const tDX = dx ? lado / Math.abs(dx) : Infinity;
    const tDY = dy ? lado / Math.abs(dy) : Infinity;
    for (let passos = 0; passos < 1e6; passos += 1) {
      const celula = idx.celula(cx, cy);
      for (let j = 0; j < celula.length; j += 1) {
        const i = celula[j];
        if (marca[i] === volta) continue;
        marca[i] = volta;
        const parede = paredes[i];
        if (!filtro(parede)) continue;
        // O mesmo que cruza(a, b, as pontas da parede), com os números do índice.
        const px = c[i * 4]; const py = c[i * 4 + 1]; const qx = c[i * 4 + 2]; const qy = c[i * 4 + 3];
        if (Math.sign(dx * (py - ay) - dy * (px - ax)) * Math.sign(dx * (qy - ay) - dy * (qx - ax)) >= 0) continue;
        const sx = qx - px;
        const sy = qy - py;
        if (Math.sign(sx * (ay - py) - sy * (ax - px)) * Math.sign(sx * (by - py) - sy * (bx - px)) >= 0) continue;
        if (por(parede)) return true;
      }
      if ((cx === fx && cy === fy) || Math.min(tMX, tMY) > 1) break;
      if (tMX < tMY) { cx += passoX; tMX += tDX; } else { cy += passoY; tMY += tDY; }
    }
    return false;
  }

  // ---------------- Ver, iluminar, passar ----------------
  // De um ponto se vê o outro: nenhuma parede inteira no caminho, nem duas limitadas. tipo: VISTA (padrão) ou LUZ.
  function enxerga(paredes, de, ate, tipo = VISTA) {
    let limitadas = 0;
    return !cruzadas(paredes, de, ate, tipo.bloqueia, parede => { limitadas += 1; return limitadas >= 2 || !tipo.limitada(parede); });
  }
  const dentroDoRaio = (a, b, raio) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= raio ** 2;
  // O ponto está dentro do cone da luz (a luz em círculo alcança todos os lados; a ponta do cone é dela).
  const emCone = luz => Number(luz.angulo) > 0 && Number(luz.angulo) < 360;
  function noCone(luz, p) {
    if (!emCone(luz)) return true;
    const dx = p.x - luz.x;
    const dy = p.y - luz.y;
    if (!dx && !dy) return true;
    const desvio = Math.atan2(dy, dx) * 180 / Math.PI - ((Number(luz.direcao) || 0) + 90);
    return Math.abs(((desvio % 360) + 540) % 360 - 180) <= luz.angulo / 2 + 1e-6;
  }
  // Alguma luz alcança o ponto: dentro do raio e do cone dela e sem parede de luz no caminho. luzes: [{ x, y, raio,
  // angulo, direcao }], em px e graus.
  const iluminado = (paredes, luzes, p) => luzes.some(luz => luz.raio > 0 && dentroDoRaio(luz, p, luz.raio) && noCone(luz, p) && enxerga(paredes, luz, p, LUZ));
  // O ponto está numa treva (a fonte de escuridão): dentro do raio dela e sem parede de luz no meio. trevas: [{ x, y,
  // raio }], em px.
  const naTreva = (paredes, trevas, p) => trevas.some(treva => treva.raio > 0 && dentroDoRaio(treva, p, treva.raio) && enxerga(paredes, treva, p, LUZ));
  // O ponto aparece para quem olha: um olho o vê e ele está claro. olhos: [{ x, y, alcance, escuro }] (alcance em px; sem
  // ele, sem limite; escuro: a visão no escuro, do cyberware). ambiente: { global, luzes, trevas } (sem ele, a luz
  // global). Na treva, nem a luz global nem as luzes valem: só a visão no escuro, no alcance dela.
  function pontoVisto(olhos, p, paredes, ambiente = {}) {
    const global = ambiente.global !== false;
    let claro = null;
    let treva = null;
    return olhos.some(olho => {
      if (!enxerga(paredes, olho, p)) return false;
      const perto = dentroDoRaio(olho, p, olho.alcance ?? Infinity);
      if (treva === null) treva = Boolean(ambiente.trevas && ambiente.trevas.length) && naTreva(paredes, ambiente.trevas, p);
      if (treva) return Boolean(olho.escuro) && perto;
      if (global || perto) return true;
      if (claro === null) claro = iluminado(paredes, ambiente.luzes || [], p);
      return claro;
    });
  }
  // O alvo aparece se algum olho vê o centro dele ou um dos quatro pontos em volta (meio corpo para fora da quina já
  // aparece).
  function algumVe(olhos, alvo, paredes, raio, ambiente) {
    const pontos = [{ x: alvo.x, y: alvo.y }, { x: alvo.x - raio, y: alvo.y }, { x: alvo.x + raio, y: alvo.y }, { x: alvo.x, y: alvo.y - raio }, { x: alvo.x, y: alvo.y + raio }];
    return pontos.some(ponto => pontoVisto(olhos, ponto, paredes, ambiente));
  }
  // O caminho do token atravessa parede (ou porta fechada) que bloqueia o passo.
  const SIM = () => true;
  const atravessa = (paredes, de, ate) => cruzadas(paredes, de, ate, bloqueiaPasso, SIM);
  // O caminho com paradas (a origem, as paradas e o fim): o primeiro trecho que uma parede fecha, ou -1.
  function trechoBloqueado(paredes, pontos) {
    for (let i = 1; i < pontos.length; i += 1) if (atravessa(paredes, pontos[i - 1], pontos[i])) return i - 1;
    return -1;
  }

  // As paredes fechadas que tocam o quadrado do raio em volta do ponto (as únicas que mudam o polígono dele) e a marca
  // delas: com a mesma marca, o polígono de antes serve (a porta que abriu longe não conta).
  function pertoDe(paredes, p, raio, tipo = VISTA) {
    const perto = [];
    let marca = 17;
    const juntar = n => { marca = (Math.imul(marca, 31) + Math.round(n * 8)) | 0; };
    const x0 = p.x - raio; const x1 = p.x + raio; const y0 = p.y - raio; const y1 = p.y + raio;
    for (let i = 0; i < paredes.length; i += 1) {
      const parede = paredes[i];
      const { c } = parede;
      if ((c[0] < x0 && c[2] < x0) || (c[0] > x1 && c[2] > x1) || (c[1] < y0 && c[3] < y0) || (c[1] > y1 && c[3] > y1)) continue;
      if (!tipo.bloqueia(parede)) continue;
      perto.push(parede);
      juntar(c[0]); juntar(c[1]); juntar(c[2]); juntar(c[3]); juntar(tipo.limitada(parede) ? 1 : 2);
    }
    return { perto, marca };
  }

  // ---------------- O polígono ----------------
  // O pedaço do segmento dentro da caixa (Liang e Barsky), ou nada.
  function recortar(c, x0, y0, x1, y1) {
    const [ax, ay, bx, by] = c;
    const dx = bx - ax;
    const dy = by - ay;
    let t0 = 0;
    let t1 = 1;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (p === 0) { if (q < 0) return null; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    return [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy];
  }
  // Onde a semirreta que sai de o (de dentro da caixa) deixa a caixa.
  function saida(o, dx, dy, x0, y0, x1, y1) {
    const tx = dx > 0 ? (x1 - o.x) / dx : dx < 0 ? (x0 - o.x) / dx : Infinity;
    const ty = dy > 0 ? (y1 - o.y) / dy : dy < 0 ? (y0 - o.y) / dy : Infinity;
    return Math.max(0, Math.min(tx, ty));
  }
  // Os pontos do polígono sem os que caem no meio de um lado reto (a parede comprida tem dezenas de raios batendo nela).
  function semOsDoMeio(pontos) {
    if (pontos.length < 4) return pontos;
    const ficam = [];
    let a = pontos[pontos.length - 1];
    for (let i = 0; i < pontos.length; i += 1) {
      const p = pontos[i];
      const b = pontos[(i + 1) % pontos.length];
      const ux = p.x - a.x; const uy = p.y - a.y;
      const vx = b.x - p.x; const vy = b.y - p.y;
      // No meio: a volta é quase nenhuma (menos de 1/200 px fora da reta) e continua no mesmo sentido.
      const comprimento = Math.hypot(b.x - a.x, b.y - a.y);
      if (comprimento > 1e-9 && Math.abs(ux * vy - uy * vx) / comprimento < 0.005 && ux * vx + uy * vy >= 0) continue;
      ficam.push(p);
      a = p;
    }
    return ficam.length >= 3 ? ficam : pontos;
  }
  // O polígono do que um olho vê (ou do que uma luz ilumina, com tipo LUZ) dentro da cena (largura × altura, mais a
  // margem em volta) e, com raio, dentro do quadrado do raio. Um raio vai para cada ponta de parede (e um pouco antes e
  // depois dela, para passar rente) e para cada canto, e para na primeira parede inteira ou na segunda limitada. O raio
  // anda de célula em célula do índice e para cedo: só olha as paredes perto dele.
  function poligono(paredes, olho, largura, altura, margem = { x: 0, y: 0 }, { tipo = VISTA, raio = Infinity } = {}) {
    let [x0, y0, x1, y1] = [-margem.x, -margem.y, largura + margem.x, altura + margem.y];
    if (raio < Infinity) { x0 = Math.max(x0, olho.x - raio); y0 = Math.max(y0, olho.y - raio); x1 = Math.min(x1, olho.x + raio); y1 = Math.min(y1, olho.y + raio); }
    if (x0 >= x1 || y0 >= y1) return [];
    const o = { x: Math.min(x1, Math.max(x0, olho.x)), y: Math.min(y1, Math.max(y0, olho.y)) };
    const idx = indice(paredes);
    const { c, pontaDe, px, py, lado } = idx;
    const n = paredes.length;
    // O que cada parede faz agora (a porta abre sem a lista mudar): 0 deixa passar, 1 limitada, 2 inteira.
    const faz = new Uint8Array(n);
    const pontaVista = new Uint8Array(px.length);
    const angulos = [];
    const juntar = (x, y) => { const angulo = Math.atan2(y - o.y, x - o.x); angulos.push(angulo - 0.00005, angulo, angulo + 0.00005); };
    const naCaixa = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const juntarPonta = numero => { if (!pontaVista[numero]) { pontaVista[numero] = 1; juntar(px[numero], py[numero]); } };
    // As pontas das paredes dentro da caixa (a que sai da caixa vale onde sai) e os cantos.
    for (let i = 0; i < n; i += 1) {
      const parede = paredes[i];
      if (!tipo.bloqueia(parede)) continue;
      faz[i] = tipo.limitada(parede) ? 1 : 2;
      const a = pontaDe[i * 2];
      const b = pontaDe[i * 2 + 1];
      if (naCaixa(px[a], py[a]) && naCaixa(px[b], py[b])) { juntarPonta(a); juntarPonta(b); continue; }
      const dentro = recortar(parede.c, x0, y0, x1, y1);
      if (dentro) { juntar(dentro[0], dentro[1]); juntar(dentro[2], dentro[3]); }
    }
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) juntar(x, y);
    const ordem = Float64Array.from(angulos).sort();
    const marca = new Int32Array(n);
    const pontos = [];
    let anterior = NaN;
    for (let k = 0; k < ordem.length; k += 1) {
      const angulo = ordem[k];
      if (angulo - anterior < 1e-9) continue;
      anterior = angulo;
      const numero = k + 1;
      const dx = Math.cos(angulo);
      const dy = Math.sin(angulo);
      const tFim = saida(o, dx, dy, x0, y0, x1, y1);
      const w = caminhada(lado, o, dx, dy);
      // A parede inteira mais perto, e as duas limitadas mais perto: o raio para na primeira delas.
      let inteira = tFim;
      let limitada1 = Infinity;
      let limitada2 = Infinity;
      for (let passos = 0; passos < 1e6; passos += 1) {
        const tSai = Math.min(w.tMX, w.tMY, tFim);
        const celula = idx.celula(w.cx, w.cy);
        for (let j = 0; j < celula.length; j += 1) {
          const i = celula[j];
          if (marca[i] === numero) continue;
          marca[i] = numero;
          if (!faz[i]) continue;
          // Onde a semirreta bate na parede: o t ao longo dela, com u dentro do segmento.
          const ax = c[i * 4] - o.x;
          const ay = c[i * 4 + 1] - o.y;
          const sx = c[i * 4 + 2] - c[i * 4];
          const sy = c[i * 4 + 3] - c[i * 4 + 1];
          const den = dx * sy - dy * sx;
          if (den < 1e-12 && den > -1e-12) continue;
          const u = (ax * dy - ay * dx) / den;
          if (u < -1e-9 || u > 1 + 1e-9) continue;
          const t = (ax * sy - ay * sx) / den;
          if (t <= 1e-6 || t >= tFim) continue;
          if (faz[i] === 2) { if (t < inteira) inteira = t; } else if (t < limitada1) { limitada2 = limitada1; limitada1 = t; } else if (t < limitada2) limitada2 = t;
        }
        // Batida antes de sair desta célula: nenhuma parede mais longe pode ser mais perto.
        if (Math.min(inteira, limitada2) <= tSai || tSai >= tFim) break;
        avancar(w);
      }
      const t = Math.min(inteira, limitada2);
      pontos.push({ x: o.x + dx * t, y: o.y + dy * t });
    }
    return semOsDoMeio(pontos);
  }

  return { aberta, bloqueiaVista, bloqueiaPasso, bloqueiaLuz, VISTA, LUZ, cruza, enxerga, emCone, noCone, iluminado, naTreva, pontoVisto, algumVe, atravessa, trechoBloqueado, pertoDe, poligono, indice };
});
