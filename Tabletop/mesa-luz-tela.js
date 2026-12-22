// O desenho da luz e da visão por cima do mapa (a conta está em mesa-luz.js e mesa-visao.js).
//
// A luz não cobre o mapa: ela é um mapa de luz (a cor do ambiente mais a soma das luzes) MULTIPLICADO por ele. Onde não
// há luz, o mapa escurece; onde há, ele aparece com as cores dele. Por cima, o brilho: a cor de cada luz realça o que já
// está claro (color-dodge) e um pouco dela fica no ar (screen).
//
// Para ser rápido:
//   - cada luz vira uma figura pronta (a queda, o cone e a sombra das paredes), refeita só quando ela muda ou quando uma
//     parede no alcance dela muda. A animação só muda a força da figura: não refaz polígono;
//   - as figuras são feitas aos poucos, com um limite de tempo por quadro;
//   - o mapa de luz é feito em telas menores que a da mesa (as bordas ficam suaves de graça) e só de novo quando algo muda.
(() => {
  'use strict';
  const VIS = window.mesaVisao;
  const LUZ = window.mesaLuz;
  const EXP = window.mesaExplorado;
  const LIMITE_POR_QUADRO = 6;   // ms para fazer figuras de luz em cada quadro
  const TROCA = 260;             // ms: a porta abre, e a luz e a vista passam de uma para a outra
  const AMOSTRAS = 8;            // pontos da lâmpada: a sombra de cada um, somada, dá a borda suave
  const calmo = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const css = (cor, alfa = 1) => `rgba(${cor.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(', ')}, ${alfa})`;
  const nova = () => { const tela = document.createElement('canvas'); return { tela, c: tela.getContext('2d') }; };
  function medida(item, largura, altura) {
    if (item.tela.width !== largura || item.tela.height !== altura) { item.tela.width = largura; item.tela.height = altura; }
    item.c.setTransform(1, 0, 0, 1, 0, 0);
    item.c.globalAlpha = 1;
  }
  function preencher(item, cor) {
    item.c.setTransform(1, 0, 0, 1, 0, 0);
    item.c.globalAlpha = 1;
    item.c.globalCompositeOperation = 'source-over';
    item.c.fillStyle = cor;
    item.c.fillRect(0, 0, item.tela.width, item.tela.height);
  }
  function noPoligono(pontos, p) {
    let dentro = false;
    for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i, i += 1) {
      const a = pontos[i];
      const b = pontos[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) dentro = !dentro;
    }
    return dentro;
  }
  function caminhoDe(poligonos) {
    const caminho = new Path2D();
    for (const pontos of poligonos) {
      if (pontos.length < 3) continue;
      pontos.forEach((p, i) => (i ? caminho.lineTo(p.x, p.y) : caminho.moveTo(p.x, p.y)));
      caminho.closePath();
    }
    return caminho;
  }

  // ---------------- A figura de uma luz ----------------
  const rascunho = nova();
  // Um degradê em leque com o cone da luz, com a borda suave. Sem o leque (navegador antigo), a fatia seca.
  function cortarCone(c, luz, raio) {
    const meio = ((luz.direcao || 0) + 90) * Math.PI / 180;
    const meia = luz.angulo / 720;
    c.globalCompositeOperation = 'destination-in';
    if (c.createConicGradient) {
      const borda = Math.min(0.025, meia * 0.3);
      const leque = c.createConicGradient(meio - Math.PI, luz.x, luz.y);
      leque.addColorStop(0, 'rgba(0, 0, 0, 0)');
      leque.addColorStop(Math.max(0, 0.5 - meia - borda * 0.3), 'rgba(0, 0, 0, 0)');
      leque.addColorStop(0.5 - meia + borda, '#000');
      leque.addColorStop(0.5 + meia - borda, '#000');
      leque.addColorStop(Math.min(1, 0.5 + meia + borda * 0.3), 'rgba(0, 0, 0, 0)');
      leque.addColorStop(1, 'rgba(0, 0, 0, 0)');
      c.fillStyle = leque;
      c.fillRect(luz.x - raio, luz.y - raio, raio * 2, raio * 2);
    } else {
      c.fillStyle = '#000';
      c.beginPath();
      c.moveTo(luz.x, luz.y);
      c.arc(luz.x, luz.y, raio * 1.5, meio - meia * Math.PI * 2, meio + meia * Math.PI * 2);
      c.closePath();
      c.fill();
    }
  }
  // figura: { ilumina, brilho } (duas telas), o lugar e o raio dela no mapa. ponto: o tamanho da lâmpada (px do mapa).
  // A treva: a figura é a cor da escuridão (a do mestre, mais clara), cheia no meio e sumindo na penumbra, que cobre o mapa
  // de luz por cima das luzes.
  function fazerFigura(figura, luz, perto, { largura, altura, margem, lado, ponto, amostras, mestre }) {
    const raio = LUZ.raioDa(luz);
    const clara = raio ? luz.claro / raio : 0;
    const semLimite = { x: margem.x + raio, y: margem.y + raio };
    medida(rascunho, lado, lado);
    const r = rascunho.c;
    r.globalCompositeOperation = 'source-over';
    r.clearRect(0, 0, lado, lado);
    const e = lado / (raio * 2);
    r.setTransform(e, 0, 0, e, (raio - luz.x) * e, (raio - luz.y) * e);
    r.globalCompositeOperation = 'lighter';
    r.fillStyle = '#fff';
    const quantas = perto.length ? amostras : 1;
    r.globalAlpha = 1 / quantas;
    for (let i = 0; i < quantas; i += 1) {
      const a = i * 2.39996;
      const d = quantas > 1 ? ponto * Math.sqrt((i + 0.35) / quantas) : 0;
      let p = { x: luz.x + Math.cos(a) * d, y: luz.y + Math.sin(a) * d };
      // O pedaço da lâmpada que cairia do outro lado de uma parede não existe: vale o centro.
      if (d && perto.some(parede => VIS.cruza(luz, p, { x: parede.c[0], y: parede.c[1] }, { x: parede.c[2], y: parede.c[3] }))) p = luz;
      const pontos = VIS.poligono(perto, p, largura, altura, semLimite, { tipo: VIS.LUZ, raio: raio + ponto });
      if (!i) figura.pontos = pontos;
      r.fill(caminhoDe([pontos]));
    }
    r.globalAlpha = 1;
    if (VIS.emCone(luz)) cortarCone(r, luz, raio);
    const { ilumina, tinge } = LUZ.coresDaLuz(luz);
    const pintar = (item, tamanho, cor, potencia, paradas = LUZ.paradasDaQueda(clara, 20)) => {
      medida(item, tamanho, tamanho);
      const c = item.c;
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, tamanho, tamanho);
      c.drawImage(rascunho.tela, 0, 0, tamanho, tamanho);
      c.globalCompositeOperation = 'source-in';
      const meio = tamanho / 2;
      const degrade = c.createRadialGradient(meio, meio, 0, meio, meio, meio);
      for (const [t, nivel] of paradas) degrade.addColorStop(t, css(cor, Math.round(Math.pow(nivel, potencia) * 1000) / 1000));
      c.fillStyle = degrade;
      c.fillRect(0, 0, tamanho, tamanho);
    };
    if (luz.trevas) pintar(figura.ilumina, lado, LUZ.corDaTreva(mestre), 1, LUZ.paradasDaTreva(clara, 20));
    else {
      pintar(figura.ilumina, lado, ilumina, 1);
      pintar(figura.brilho, Math.max(32, lado >> 1), tinge, 1.7);
    }
    Object.assign(figura, { x: luz.x, y: luz.y, raio, claro: luz.claro, penumbra: luz.penumbra, angulo: luz.angulo, direcao: luz.direcao, trevas: Boolean(luz.trevas), celulas: null });
  }

  // ---------------- O motor ----------------
  function novo() {
    const L = nova();      // o mapa de luz
    const G = nova();      // o brilho
    const M = nova();      // o que se vê agora (a máscara dos olhos), com a borda suave
    const M2 = nova();
    const vagas = new Map();
    const sobras = [];     // figuras que ninguém usa, para reaproveitar as telas
    let olhos = null;      // { chave, caminhos, antes, desde }
    let chaveDoQuadro = '';
    let esperas = 0;
    let escalaDeAntes = 0;
    let mudouDeEscala = -Infinity;
    let obras = 0;         // conta cada mudança de figura: entra na chave do quadro
    let explorado = null;  // { mapa (mesa-explorado.js), tela, sujo, marcado }
    const figuraNova = () => sobras.pop() || { ilumina: nova(), brilho: nova() };
    const soltar = figura => { if (figura && sobras.length < 12) sobras.push(figura); };

    // As figuras das luzes: refaz as que mudaram, dentro do limite de tempo. Devolve se ainda falta alguma.
    function cuidarDasLuzes(luzes, cena, versao, agora, e, limite, mestre) {
      // No meio do zoom, vale a figura que já existe, esticada: a mais fina vem quando ele para.
      if (e !== escalaDeAntes) { escalaDeAntes = e; mudouDeEscala = agora; }
      const zoom = agora - mudouDeEscala < 160;
      const comeco = performance.now();
      const quadrado = cena.quadrado;
      let falta = false;
      let feitas = 0;
      const vistas = new Set();
      for (const luz of luzes) {
        const raio = LUZ.raioDa(luz);
        if (!(raio > 0)) continue;
        vistas.add(luz.chave);
        let vaga = vagas.get(luz.chave);
        if (!vaga) { vaga = { figura: null, antes: null, desde: agora, marca: null, versao: null, forma: '' }; vagas.set(luz.chave, vaga); }
        // O tamanho da figura: o que a tela mostra dela, em passos (o zoom não refaz a cada quadro).
        const querLado = Math.min(luzes.length > 60 ? 256 : 512, Math.max(64, 2 ** Math.ceil(Math.log2(raio * 2 * Math.min(e, 1) * 0.55))));
        const lado = vaga.figura ? Math.max(vaga.lado, luz.andando || zoom ? 0 : querLado) : querLado;
        if (zoom && vaga.figura && lado < querLado) falta = true;
        const forma = `${luz.x.toFixed(1)},${luz.y.toFixed(1)},${raio},${luz.claro},${luz.cor || ''},${luz.angulo || 360},${luz.direcao || 0}${luz.trevas ? (mestre ? ',tm' : ',t') : ''}`;
        if (vaga.versao === versao && vaga.forma === forma && vaga.lado >= lado) continue;
        // Sem tempo neste quadro (a vista custou caro): nem confere, fica para o próximo.
        if (!limite && vaga.figura && !luz.andando) { falta = true; continue; }
        const { perto, marca } = VIS.pertoDe(cena.paredes, luz, raio + quadrado * 0.2, VIS.LUZ);
        if (vaga.forma === forma && vaga.marca === marca && vaga.lado >= lado) { vaga.versao = versao; continue; }
        // A luz que anda (a de um token, a que o mestre arrasta) não espera: ficaria para trás.
        if (!(luz.andando && vaga.figura) && (feitas || !limite) && performance.now() - comeco >= limite) { falta = true; continue; }
        feitas += 1;
        const figura = figuraNova();
        fazerFigura(figura, luz, perto, { ...cena, lado, ponto: Math.min(quadrado * 0.16, raio * 0.08), amostras: luz.andando ? 3 : AMOSTRAS, mestre });
        obras += 1;
        // A porta mudou (a luz é a mesma): uma figura passa para a outra. A luz que anda troca na hora.
        soltar(vaga.antes);
        const passar = vaga.figura && vaga.forma === forma && vaga.marca !== marca && !calmo.matches;
        if (passar) { vaga.antes = vaga.figura; vaga.desde = agora; } else { soltar(vaga.figura); if (vaga.figura) vaga.desde = -1e9; else vaga.desde = agora; vaga.antes = null; }
        Object.assign(vaga, { figura, marca, versao, forma, lado });
      }
      for (const [chave, vaga] of vagas) if (!vistas.has(chave)) { soltar(vaga.figura); soltar(vaga.antes); vagas.delete(chave); obras += 1; }
      return falta;
    }

    // O que os olhos veem: o polígono de cada um, refeito quando um olho anda ou uma parede muda.
    function cuidarDosOlhos(lista, cena, versao, agora) {
      const chave = `${versao}|${lista.map(o => `${o.x.toFixed(1)},${o.y.toFixed(1)},${Math.round(o.alcance)},${o.escuro ? 1 : 0}`).join(';')}`;
      if (olhos && olhos.chave === chave) return false;
      const partes = lista.map(olho => {
        const antes = olhos && olhos.versao === versao && olhos.partes.find(p => p.x === olho.x && p.y === olho.y);
        const pontos = antes ? antes.pontos : VIS.poligono(cena.paredes, olho, cena.largura, cena.altura, cena.margem);
        return { ...olho, pontos, caminho: caminhoDe([pontos]) };
      });
      // A porta (a versão das paredes) ou um salto: a vista de antes some e a nova aparece. Andando, troca na hora.
      const salto = olhos && (olhos.versao !== versao || olhos.partes.length !== partes.length || partes.some((p, i) => Math.hypot(p.x - olhos.partes[i].x, p.y - olhos.partes[i].y) > cena.quadrado * 0.9));
      olhos = { chave, versao, partes, todos: caminhoDe(partes.map(p => p.pontos)), antes: salto && !calmo.matches ? { partes: olhos.partes, todos: olhos.todos } : null, desde: agora };
      obras += 1;
      return true;
    }

    // ---------------- O explorado ----------------
    // Marca o que os olhos veem agora (com o que as luzes alcançam, sem a luz global) e refaz a tela dele. Só para
    // desenhar: quem guarda o de cada conta é o servidor.
    function marcarExplorado(global) {
      if (!explorado || !olhos) return;
      // Com a luz global, as luzes não mudam o que se vê; as trevas, sim.
      const trevas = [...vagas.values()].some(vaga => vaga.figura && vaga.figura.trevas);
      const chave = `${olhos.chave}|${global}|${global && !trevas ? '' : obras}`;
      if (explorado.marcado === chave && !explorado.sujo) return;
      explorado.marcado = chave;
      const { mapa } = explorado;
      // As células de uma figura (o polígono, o raio e o cone), guardadas nela.
      const celulasDa = figura => {
        if (!figura.celulas) {
          const celulas = [];
          EXP.percorrer(mapa, figura.pontos, (i, coluna, linha) => {
            const p = { x: (coluna + 0.5) * mapa.celula, y: (linha + 0.5) * mapa.celula };
            if ((p.x - figura.x) ** 2 + (p.y - figura.y) ** 2 <= figura.raio ** 2 && VIS.noCone(figura, p)) celulas.push(i);
          });
          figura.celulas = celulas;
        }
        return figura.celulas;
      };
      let escuras = null;
      for (const { figura } of vagas.values()) {
        if (!figura || !figura.pontos || !figura.trevas) continue;
        escuras = escuras || new Uint8Array(mapa.vistas.length);
        for (const i of celulasDa(figura)) escuras[i] = 1;
      }
      let claras = null;
      if (!global) {
        claras = new Uint8Array(mapa.vistas.length);
        for (const { figura } of vagas.values()) {
          if (!figura || !figura.pontos) continue;
          for (const i of celulasDa(figura)) claras[i] = 1;
        }
      }
      let novas = 0;
      for (const olho of olhos.partes) novas += EXP.marcar(mapa, olho, olho.pontos, claras, escuras);
      if (!novas && !explorado.sujo) return;
      explorado.sujo = false;
      explorado.versao += 1;
      const { colunas, linhas, vistas } = mapa;
      medida(explorado.tela, colunas, linhas);
      const imagem = explorado.tela.c.createImageData(colunas, linhas);
      for (let i = 0; i < vistas.length; i += 1) if (vistas[i]) { imagem.data[i * 4] = 255; imagem.data[i * 4 + 1] = 255; imagem.data[i * 4 + 2] = 255; imagem.data[i * 4 + 3] = 255; }
      explorado.tela.c.putImageData(imagem, 0, 0);
    }

    // Desenha a luz (e a vista) por cima do que já está em ctx. p: { ctx, vista: { x, y, escala }, dpr, cena: { largura,
    // altura, margem, quadrado, paredes }, versao (das paredes), luzes: [{ chave, x, y, claro, penumbra, cor, intensidade,
    // angulo, direcao, animacao, velocidade, semente, andando }], escuridao, global, mestre, olhos: [{ x, y, alcance,
    // escuro }] (null: sem a visão, quem olha vê o mapa todo) }. Devolve quando quer o próximo
    // quadro: 0 (não quer), 1 (já) ou 2 (a animação: uns 30 por segundo).
    function desenhar(p, agora) {
      const { ctx, vista, dpr, cena } = p;
      const tela = ctx.canvas;
      const e = vista.escala * dpr;
      // Os olhos primeiro: no quadro em que a vista custou caro (um aparelho lento), as luzes ficam para depois, mas não
      // mais que três quadros seguidos.
      const comeco = performance.now();
      const andou = p.olhos && cuidarDosOlhos(p.olhos, cena, p.versao, agora);
      esperas = andou && performance.now() - comeco >= LIMITE_POR_QUADRO / 2 && esperas < 3 ? esperas + 1 : 0;
      const falta = cuidarDasLuzes(p.luzes, cena, p.versao, agora, e, esperas ? 0 : LIMITE_POR_QUADRO, p.mestre);
      // O explorado espera as luzes ficarem prontas: marcar a cada uma que entra custava quadros num aparelho lento.
      if (!p.olhos) olhos = null; else if (!falta || (explorado && explorado.sujo)) marcarExplorado(p.global);

      const calma = calmo.matches;
      const animadas = !calma && p.luzes.some(luz => luz.animacao);
      let passando = false;
      const passo = (desde, quanto = TROCA) => { const t = calma ? 1 : Math.min(1, (agora - desde) / quanto); if (t < 1) passando = true; return t * t * (3 - 2 * t); };
      for (const vaga of vagas.values()) if (vaga.figura) vaga.t = passo(vaga.desde);
      for (const vaga of vagas.values()) if (vaga.antes && vaga.t >= 1) { soltar(vaga.antes); vaga.antes = null; }
      const tOlhos = olhos && olhos.antes ? passo(olhos.desde) : 1;
      if (olhos && tOlhos >= 1) olhos.antes = null;

      const tique = animadas ? Math.floor(agora / 33) : 0;
      const chave = [vista.x, vista.y, e, tela.width, tela.height, obras, tique, p.escuridao, p.global, p.mestre, explorado ? explorado.versao : 0, p.luzes.map(luz => luz.intensidade).join(), passando ? agora : 0, falta].join('|');
      // Fora da tela, a luz não entra na conta.
      const x1 = vista.x + tela.width / e;
      const y1 = vista.y + tela.height / e;
      if (chave !== chaveDoQuadro) { chaveDoQuadro = chave; montar(p, agora, e, tOlhos, x1, y1, calma); }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      ctx.rect(-vista.x * e, -vista.y * e, cena.largura * e, cena.altura * e);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      const [lw, lh] = [tela.width, tela.height];
      if (p.escuridao > 0 || p.olhos || p.luzes.some(luz => luz.trevas)) { ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(L.tela, 0, 0, lw, lh); }
      if (p.luzes.length) { ctx.globalCompositeOperation = 'color-dodge'; ctx.drawImage(G.tela, 0, 0, lw, lh);
        // O ar em volta da luz: um pouco da cor aparece até no chão preto.
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.14 + 0.26 * Math.min(1, p.escuridao || 0);
        ctx.drawImage(G.tela, 0, 0, lw, lh);
      }
      ctx.restore();
      return falta || passando ? 1 : animadas ? 2 : 0;
    }

    function montar(p, agora, e, tOlhos, x1, y1, calma) {
      const { vista, dpr, cena } = p;
      const { width: lw, height: lh } = p.ctx.canvas;
      const fator = dpr > 1.5 ? 1 / 3 : 1 / 2;
      const ajustar = (item, f) => { medida(item, Math.max(1, Math.ceil(lw * f)), Math.max(1, Math.ceil(lh * f))); return item.tela.width / lw; };
      const noMapa = (item, f, dx = 0, dy = 0) => item.c.setTransform(e * f, 0, 0, e * f, -vista.x * e * f + dx, -vista.y * e * f + dy);
      const fl = ajustar(L, fator);
      const fg = ajustar(G, fator / 2);
      const escuro = Math.max(0, Math.min(1, p.escuridao || 0));
      const ambiente = LUZ.ambienteDaCena(escuro, p.mestre);

      // O que se vê agora, com a borda suave: a máscara numa tela pequena, somada com ela mesma em quatro posições.
      if (olhos) {
        const fm = ajustar(M2, fator / 2);
        ajustar(M, fator / 2);
        preencher(M2, '#000');
        noMapa(M2, fm);
        M2.c.fillStyle = '#fff';
        M2.c.globalCompositeOperation = 'lighter';
        if (olhos.antes) { M2.c.globalAlpha = 1 - tOlhos; M2.c.fill(olhos.antes.todos); }
        M2.c.globalAlpha = olhos.antes ? tOlhos : 1;
        M2.c.fill(olhos.todos);
        preencher(M, '#000');
        M.c.globalCompositeOperation = 'lighter';
        M.c.globalAlpha = 0.25;
        for (const [dx, dy] of [[-0.9, -0.4], [0.4, -0.9], [0.9, 0.4], [-0.4, 0.9]]) M.c.drawImage(M2.tela, dx, dy);
      }
      const soOndeSeVe = item => {
        if (!olhos) return;
        item.c.setTransform(1, 0, 0, 1, 0, 0);
        item.c.globalAlpha = 1;
        item.c.globalCompositeOperation = 'multiply';
        item.c.imageSmoothingEnabled = true;
        item.c.drawImage(M.tela, 0, 0, item.tela.width, item.tela.height);
      };

      // O mapa de luz: o ambiente (com a visão e sem a luz global, só no alcance de cada olho) mais a soma das luzes.
      if (olhos && !p.global) {
        preencher(L, '#000');
        noMapa(L, fl);
        L.c.globalCompositeOperation = 'lighten';
        const alcances = (partes, alfa, cor) => {
          for (const olho of partes) {
            if (!(olho.alcance > 0)) continue;
            const raio = Math.min(olho.alcance, (cena.largura + cena.altura) * 4);
            const degrade = L.c.createRadialGradient(olho.x, olho.y, 0, olho.x, olho.y, raio);
            degrade.addColorStop(0, css(cor)); degrade.addColorStop(0.84, css(cor)); degrade.addColorStop(1, '#000');
            L.c.globalAlpha = alfa;
            L.c.fillStyle = degrade;
            L.c.beginPath();
            L.c.arc(olho.x, olho.y, raio, 0, Math.PI * 2);
            L.c.fill();
          }
        };
        if (olhos.antes) alcances(olhos.antes.partes, 1 - tOlhos, ambiente);
        alcances(olhos.partes, 1, ambiente);
      } else {
        preencher(L, css(ambiente));
      }
      // A visão no escuro: o que está no alcance do olho aparece em tom frio, mesmo sem luz.
      const noEscuro = olhos ? olhos.partes.filter(olho => olho.escuro && olho.alcance > 0) : [];
      const enxergar = escuridao => {
        const { forca, cor } = LUZ.visaoNoEscuro(escuridao);
        noMapa(L, fl);
        L.c.globalCompositeOperation = 'lighten';
        for (const olho of noEscuro) {
          const degrade = L.c.createRadialGradient(olho.x, olho.y, 0, olho.x, olho.y, olho.alcance);
          const tom = cor.map(v => v * forca);
          degrade.addColorStop(0, css(tom)); degrade.addColorStop(0.7, css(tom)); degrade.addColorStop(1, '#000');
          L.c.globalAlpha = 1;
          L.c.fillStyle = degrade;
          L.c.fill(olho.caminho);
        }
      };
      if (noEscuro.length && (escuro > 0 || !p.global)) enxergar(escuro);
      preencher(G, '#000');
      for (const luz of p.luzes) {
        const vaga = vagas.get(luz.chave);
        if (!vaga || !vaga.figura || luz.trevas) continue;
        const { nivel, raio: estica } = calma || !luz.animacao ? { nivel: 1, raio: 1 } : LUZ.animar(luz, agora, luz.semente);
        const forca = LUZ.forcaDaLuz(luz.intensidade);
        // De dia, o brilho é mais leve: a luz acesa ao sol quase não aparece.
        const brilho = forca.tinge * (0.2 + 0.28 * escuro) * nivel;
        for (const [figura, alfa] of [[vaga.antes, 1 - vaga.t], [vaga.figura, vaga.t]]) {
          if (!figura || alfa <= 0.004) continue;
          const { x, y, raio } = figura;
          if (x + raio < vista.x || y + raio < vista.y || x - raio > x1 || y - raio > y1) continue;
          const por = (item, f, figuraDela, r, quanto) => {
            item.c.globalCompositeOperation = 'lighter';
            noMapa(item, f);
            // Mais de 1: soma duas vezes.
            for (let resto = quanto; resto > 0.004; resto -= 1) { item.c.globalAlpha = Math.min(1, resto); item.c.drawImage(figuraDela.tela, x - r, y - r, r * 2, r * 2); }
          };
          por(L, fl, figura.ilumina, raio, forca.ilumina * nivel * alfa);
          por(G, fg, figura.brilho, raio * estica, brilho * alfa);
        }
      }
      // As trevas por cima das luzes: apagam a luz e o brilho no raio delas. Lá dentro, só a visão no escuro clareia, como
      // na noite fechada.
      const trevas = p.luzes.filter(luz => luz.trevas);
      if (trevas.length) {
        const caminho = new Path2D();
        for (const luz of trevas) {
          const vaga = vagas.get(luz.chave);
          if (!vaga || !vaga.figura) continue;
          for (const [figura, alfa] of [[vaga.antes, 1 - vaga.t], [vaga.figura, vaga.t]]) {
            if (!figura || alfa <= 0.004) continue;
            const { x, y, raio } = figura;
            if (x + raio < vista.x || y + raio < vista.y || x - raio > x1 || y - raio > y1) continue;
            for (const [item, f] of [[L, fl], [G, fg]]) {
              noMapa(item, f);
              item.c.globalCompositeOperation = 'source-over';
              item.c.globalAlpha = alfa;
              item.c.drawImage(figura.ilumina.tela, x - raio, y - raio, raio * 2, raio * 2);
            }
            caminho.moveTo(x + raio, y);
            caminho.arc(x, y, raio, 0, Math.PI * 2);
          }
        }
        if (noEscuro.length) {
          L.c.save();
          noMapa(L, fl);
          L.c.clip(caminho);
          enxergar(1);
          L.c.restore();
        }
      }
      soOndeSeVe(L);
      soOndeSeVe(G);
      // O que já foi explorado e não se vê agora: a penumbra.
      if (olhos && explorado) {
        ajustar(M2, fator / 2);
        preencher(M2, '#000');
        noMapa(M2, M2.tela.width / lw);
        M2.c.imageSmoothingEnabled = true;
        M2.c.drawImage(explorado.tela.tela, 0, 0, explorado.mapa.colunas * explorado.mapa.celula, explorado.mapa.linhas * explorado.mapa.celula);
        M2.c.setTransform(1, 0, 0, 1, 0, 0);
        M2.c.globalCompositeOperation = 'multiply';
        M2.c.fillStyle = css(LUZ.penumbraDoExplorado(escuro));
        M2.c.fillRect(0, 0, M2.tela.width, M2.tela.height);
        L.c.setTransform(1, 0, 0, 1, 0, 0);
        L.c.globalAlpha = 1;
        L.c.globalCompositeOperation = 'lighten';
        L.c.drawImage(M2.tela, 0, 0, L.tela.width, L.tela.height);
      }
    }

    return {
      desenhar,
      // A luz num ponto do mapa (0 a 1), para o token escurecer com o chão: o ambiente mais as luzes que chegam ali.
      claridade(p, escuridao, mestre) {
        const ambiente = LUZ.ambienteDaCena(escuridao, mestre);
        let nivel = (ambiente[0] + ambiente[1] + ambiente[2]) / 3;
        const temTreva = [...vagas.values()].some(vaga => vaga.figura && vaga.figura.trevas);
        if (nivel >= 0.99 && !temTreva) return 1;
        let treva = 0;
        for (const { figura } of vagas.values()) {
          if (!figura) continue;
          if (figura.trevas) {
            const d = Math.hypot(p.x - figura.x, p.y - figura.y);
            if (d < figura.raio && noPoligono(figura.pontos, p)) treva = Math.max(treva, LUZ.quedaDaTreva(d / figura.raio, figura.claro / figura.raio));
            continue;
          }
          if (nivel >= 1) continue;
          const soma = LUZ.nivelNoPonto(figura, p, VIS.noCone);
          if (soma > 0.02 && noPoligono(figura.pontos, p)) nivel += soma;
        }
        const fundo = LUZ.corDaTreva(mestre);
        return Math.min(1, nivel) * (1 - treva) + ((fundo[0] + fundo[1] + fundo[2]) / 3) * treva;
      },
      // O que esta conta já viu da cena, como o servidor guardou (null: nada ainda). O que já estava na tela, fica.
      abrirExplorado(guardado, largura, altura) { explorado = { mapa: EXP.abrir(guardado, largura, altura), tela: nova(), sujo: true, marcado: '', versao: (explorado ? explorado.versao : 0) + 1 }; },
      explorado: () => explorado && explorado.mapa,
      // Outra cena: nada da anterior passa para ela.
      esquecer() { for (const vaga of vagas.values()) { soltar(vaga.figura); soltar(vaga.antes); } vagas.clear(); olhos = null; explorado = null; chaveDoQuadro = ''; }
    };
  }

  window.mesaLuzTela = { novo, calmo: () => calmo.matches };
})();
