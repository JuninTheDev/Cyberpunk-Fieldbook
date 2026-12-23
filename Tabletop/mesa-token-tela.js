// O desenho de um token no mapa: o corpo (a foto ou as letras, com o anel da cor do dono), o ferimento, a vez, o HP e o
// nome, legíveis de longe e de perto. O corpo, que quase nunca muda, fica pronto numa tela à parte: a cada quadro só se
// carimba ele. O que se mexe (a vez, o Mortalmente Ferido) vai por cima.
(() => {
  'use strict';
  const FERIMENTO = { 'Levemente Ferido': ['#f8ef02', 1 / 3], 'Gravemente Ferido': ['#ff8a3d', 2 / 3], 'Mortalmente Ferido': ['#ff3158', 1] };
  const TAMANHOS = [32, 48, 64, 96, 128, 192, 256, 384, 512];
  const FOLGA = 1.24;   // a figura vai além do token: a sombra
  const VOLTA = Math.PI * 2;

  // ctx: a tela da mesa. rotulo: o texto com fundo (mesa.js). calmo(): sem movimento (prefers-reduced-motion).
  function novo({ ctx, rotulo, calmo }) {
    const corpos = new Map();
    function corpo(token, foto, letras, ladoNaTela) {
      const lado = TAMANHOS.find(t => t >= ladoNaTela) || TAMANHOS[TAMANHOS.length - 1];
      const chave = `${foto ? token.imagem : letras}|${token.cor}|${token.escondido ? 1 : 0}|${token.morto ? 1 : 0}|${lado}`;
      let tela = corpos.get(chave);
      if (tela) return tela;
      tela = document.createElement('canvas');
      tela.width = lado;
      tela.height = lado;
      const c = tela.getContext('2d');
      const m = lado / 2;
      const r = m / FOLGA;
      const roda = (raio, cor, largura) => { c.beginPath(); c.arc(m, m, raio, 0, VOLTA); c.strokeStyle = cor; c.lineWidth = largura; c.stroke(); };
      // A sombra no chão, um pouco para baixo.
      const sombra = c.createRadialGradient(m, m + r * 0.07, r * 0.86, m, m + r * 0.07, m * 0.99);
      sombra.addColorStop(0, 'rgba(0, 0, 0, .7)');
      sombra.addColorStop(1, 'rgba(0, 0, 0, 0)');
      c.fillStyle = sombra;
      c.fillRect(0, 0, lado, lado);
      c.save();
      c.beginPath();
      c.arc(m, m, r, 0, VOLTA);
      c.clip();
      c.fillStyle = '#171c1f';
      c.fillRect(0, 0, lado, lado);
      if (foto) {
        const [fl, fa] = [foto.naturalWidth || foto.videoWidth, foto.naturalHeight || foto.videoHeight];
        const corte = Math.min(fl, fa);
        c.imageSmoothingQuality = 'high';
        if (token.morto) c.filter = 'grayscale(1) brightness(.55)';
        c.drawImage(foto, (fl - corte) / 2, (fa - corte) / 2, corte, corte, m - r, m - r, r * 2, r * 2);
        c.filter = 'none';
      } else {
        const fundo = c.createRadialGradient(m, m - r * 0.4, r * 0.1, m, m, r);
        fundo.addColorStop(0, '#2b3438');
        fundo.addColorStop(1, '#11161a');
        c.fillStyle = fundo;
        c.fillRect(0, 0, lado, lado);
        c.fillStyle = token.cor;
        c.font = `700 ${r * 0.74}px Oxanium, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(letras, m, m + r * 0.04);
      }
      // A borda de dentro escurece: o retrato assenta no anel.
      const borda = c.createRadialGradient(m, m, r * 0.72, m, m, r);
      borda.addColorStop(0, 'rgba(0, 0, 0, 0)');
      borda.addColorStop(1, 'rgba(0, 0, 0, .55)');
      c.fillStyle = borda;
      c.fillRect(0, 0, lado, lado);
      c.restore();
      const anel = Math.max(2, r * 0.115);
      roda(r - anel * 0.2, '#07090a', anel * 1.7);
      if (token.escondido) c.setLineDash([r * 0.24, r * 0.17]);
      roda(r - anel * 0.2, token.cor, anel);
      c.setLineDash([]);
      if (corpos.size > 240) corpos.delete(corpos.keys().next().value);
      corpos.set(chave, tela);
      return tela;
    }

    // O token dinâmico (mesa-arte-tela.js): a base no chão, com o anel da cor do dono, e a figura em pé por cima. arte: {
    // imagem, x, y, l, a (o quadro na folha), chave, escala, deitado (a pose de morto), falha (o glitch da troca, de 1 a 0) }.
    function chaoDe(token, ladoNaTela) {
      const lado = TAMANHOS.find(t => t >= ladoNaTela) || TAMANHOS[TAMANHOS.length - 1];
      return guardar(`base|${token.cor}|${token.escondido ? 1 : 0}|${lado}`, lado, lado, c => {
        const m = lado / 2;
        const r = m / FOLGA;
        const chao = c.createRadialGradient(m, m, r * 0.2, m, m, r);
        chao.addColorStop(0, 'rgba(7, 9, 10, .55)');
        chao.addColorStop(1, 'rgba(7, 9, 10, .28)');
        c.fillStyle = chao;
        c.beginPath(); c.arc(m, m, r, 0, VOLTA); c.fill();
        const anel = Math.max(2, r * 0.07);
        const roda = (cor, largura) => { c.beginPath(); c.arc(m, m, r - anel, 0, VOLTA); c.strokeStyle = cor; c.lineWidth = largura; c.stroke(); };
        roda('#07090a', anel * 1.9);
        if (token.escondido) c.setLineDash([r * 0.24, r * 0.17]);
        roda(token.cor, anel);
      });
    }
    // negra: só o contorno, para escurecer a figura no escuro.
    function figura(token, arte, altoNaTela, negra = false) {
      const alto = TAMANHOS.find(t => t >= altoNaTela) || TAMANHOS[TAMANHOS.length - 1];
      const largo = Math.max(1, Math.round(alto * arte.l / arte.a));
      const filtro = negra ? 'brightness(0)' : token.morto && !arte.deitado ? 'grayscale(1) brightness(.55)' : 'none';
      return guardar(`fig|${arte.chave}|${filtro}|${alto}`, largo, alto, c => {
        c.imageSmoothingQuality = 'high';
        c.filter = filtro;
        c.drawImage(arte.imagem, arte.x, arte.y, arte.l, arte.a, 0, 0, largo, alto);
      });
    }
    function guardar(chave, largura, altura, pintar) {
      let tela = corpos.get(chave);
      if (tela) return tela;
      tela = document.createElement('canvas');
      tela.width = largura;
      tela.height = altura;
      pintar(tela.getContext('2d'));
      if (corpos.size > 240) corpos.delete(corpos.keys().next().value);
      corpos.set(chave, tela);
      return tela;
    }

    // As condições (mesa-condicoes.js): ícones em arco por cima da borda, do alto para os lados; o meio do token (a foto, as
    // letras) e a barra de HP continuam à vista. Pequeno demais na tela, não desenha (o HUD e o cartão mostram).
    const tracados = new Map();
    function desenharCondicoes(x, y, r, px, itens) {
      if ((r * 2) / px < 20) return;
      const lado = Math.min(Math.max(r * 0.46, 13 * px), 32 * px);
      const raio = r + lado * 0.12;
      const passo = 2 * Math.asin(Math.min(1, (lado * 1.06) / (2 * raio)));
      const cabem = Math.max(2, Math.floor((Math.PI * 1.3) / passo) + 1);
      const mostra = itens.length > cabem ? itens.slice(0, cabem - 1) : itens;
      const quantos = Math.min(itens.length, cabem);
      const lugar = i => { const angulo = -Math.PI / 2 + (i - (quantos - 1) / 2) * passo; return [x + Math.cos(angulo) * raio - lado / 2, y + Math.sin(angulo) * raio - lado / 2]; };
      mostra.forEach((item, i) => {
        const [cx, cy] = lugar(i);
        if (!tracados.has(item.id)) tracados.set(item.id, new Path2D(item.d));
        ctx.fillStyle = 'rgba(11, 13, 15, .88)';
        ctx.fillRect(cx, cy, lado, lado);
        ctx.save();
        ctx.translate(cx + lado * 0.1, cy + lado * 0.1);
        ctx.scale((lado * 0.8) / 24, (lado * 0.8) / 24);
        Object.assign(ctx, { strokeStyle: item.cor, lineWidth: 2.2, lineCap: 'round', lineJoin: 'round' });
        ctx.stroke(tracados.get(item.id));
        ctx.restore();
      });
      if (mostra.length === itens.length) return;
      const [cx, cy] = lugar(mostra.length);
      ctx.fillStyle = '#f8ef02';
      ctx.fillRect(cx, cy, lado, lado);
      Object.assign(ctx, { fillStyle: '#0b0d0f', font: `700 ${lado * 0.55}px Oxanium, 'Segoe UI', sans-serif`, textAlign: 'center', textBaseline: 'middle' });
      ctx.fillText(`+${itens.length - mostra.length}`, cx + lado / 2, cy + lado / 2);
    }

    // p: { agora, px, g (o quadrado), r (o raio do token), e (px da tela por px do mapa), foto, letras, nome, vez, escolhido,
    // fantasma, nivel (a luz no lugar dele, 0 a 1), sobre (o mouse em cima), estados: [[texto, fundo]], condicoes: [{ id, cor, d }] }.
    function desenhar(token, x, y, p) {
      const { agora, px, g, r, fantasma } = p;
      const roda = (raio, cor, largura, de = 0, ate = VOLTA) => { ctx.beginPath(); ctx.arc(x, y, raio, de, ate); ctx.strokeStyle = cor; ctx.lineWidth = largura; ctx.stroke(); };
      const parado = calmo();
      const antes = ctx.globalAlpha;
      if (token.escondido || fantasma) ctx.globalAlpha = antes * (fantasma ? 0.35 : 0.55);
      const base = ctx.globalAlpha;
      const lado = r * 2 * FOLGA;
      if (p.arte) ctx.drawImage(chaoDe(token, lado * p.e), x - lado / 2, y - lado / 2, lado, lado);
      else ctx.drawImage(corpo(token, p.foto, p.letras, lado * p.e), x - lado / 2, y - lado / 2, lado, lado);
      // No escuro o token escurece um pouco com o chão (o próprio e o escolhido, menos: nunca se perdem).
      const sombra = (1 - Math.min(1, p.nivel ?? 1)) * (token.meu || p.escolhido ? 0.25 : 0.5);
      if (sombra > 0.02) { ctx.globalAlpha = base * sombra; ctx.beginPath(); ctx.arc(x, y, r, 0, VOLTA); ctx.fillStyle = '#05080f'; ctx.fill(); ctx.globalAlpha = base; }
      // A figura cobre o token inteiro (a maior medida do quadro, vezes o tamanho escolhido), por cima do escuro do chão dela.
      if (p.arte) {
        const { l, a, escala, sobe } = p.arte;
        const cabe = r * 2 * escala / Math.max(l, a);
        // A pose que mudou (o ferimento, a queda, a arma): um glitch curto, com a figura em faixas fora do lugar.
        if (p.arte.falha > 0 && !parado) {
          const pe = figura(token, p.arte, a * cabe * p.e);
          for (let i = 0; i < 6; i += 1) {
            const lado_ = Math.sin(i * 2.4 + p.arte.falha * 18) * r * 0.35 * p.arte.falha;
            ctx.drawImage(pe, 0, pe.height * i / 6, pe.width, pe.height / 6, x - l * cabe / 2 + lado_, y - a * cabe / 2 + a * cabe * i / 6, l * cabe, a * cabe / 6);
          }
        }
        const por = negra => ctx.drawImage(figura(token, p.arte, a * cabe * p.e, negra), x - l * cabe / 2, y - a * cabe / 2 - (parado ? 0 : sobe), l * cabe, a * cabe);
        if (!(p.arte.falha > 0) || parado) por(false);
        if (sombra > 0.02) { ctx.globalAlpha = base * sombra; por(true); ctx.globalAlpha = base; }
      }
      if (!fantasma) {
        const fora = r + Math.max(g * 0.045, 2.5 * px);
        // O ferimento: um arco que fecha conforme piora (um terço, dois terços, a volta toda, que pulsa).
        const ferida = !token.morto && FERIMENTO[token.estado];
        if (ferida) {
          const [cor, parte] = ferida;
          const largura = Math.max(g * 0.05, 3 * px);
          roda(fora, 'rgba(7, 9, 10, .8)', largura * 1.6, -Math.PI / 2, -Math.PI / 2 + VOLTA * parte);
          if (parte === 1 && !parado) ctx.globalAlpha = base * (0.68 + 0.32 * Math.sin(agora / 180));
          roda(fora, cor, largura, -Math.PI / 2, -Math.PI / 2 + VOLTA * parte);
          ctx.globalAlpha = base;
        }
        // A vez no combate: quatro arcos amarelos que giram em volta (o amarelo é a cor da vez, como a faixa do topo), e uma
        // luz fraca por baixo. O escolhido fica com o anel ciano (antes eram trocados: o amarelo parecia a vez).
        if (p.vez) {
          const giro = parado ? 0 : agora / 1400;
          const longe = fora + Math.max(g * 0.06, 4 * px);
          ctx.lineCap = 'round';
          for (let i = 0; i < 4; i += 1) {
            const a = giro + i * Math.PI / 2;
            roda(longe, 'rgba(248, 239, 2, .22)', Math.max(g * 0.11, 8 * px), a, a + 0.95);
            roda(longe, '#f8ef02', Math.max(g * 0.04, 3 * px), a, a + 0.95);
          }
          ctx.lineCap = 'butt';
        }
        if (p.escolhido) { roda(r + g * 0.015, 'rgba(7, 9, 10, .7)', Math.max(g * 0.05, 4 * px)); roda(r + g * 0.015, '#00ffd2', Math.max(g * 0.028, 2 * px)); }
        if (token.morto && !(p.arte && p.arte.deitado)) {
          const braco = r * 0.5;
          for (const [cor, largura] of [['rgba(7, 9, 10, .8)', Math.max(g * 0.11, 5 * px)], ['#ff3158', Math.max(g * 0.065, 3 * px)]]) {
            ctx.beginPath();
            ctx.moveTo(x - braco, y - braco); ctx.lineTo(x + braco, y + braco);
            ctx.moveTo(x + braco, y - braco); ctx.lineTo(x - braco, y + braco);
            ctx.strokeStyle = cor;
            ctx.lineWidth = largura;
            ctx.stroke();
          }
        }
        // Os estados que todos veem, empilhados em cima do token: Suprimido e os da luta (M9b). O agarrão tem um rótulo só,
        // no meio do par (desenharRotulosDosAgarroes).
        p.estados.forEach(([texto, fundo], i) => rotulo(texto, x, y - r - (18 + i * 15) * px, px, { tamanho: 9, cor: '#140a04', fundo }));
        if (p.condicoes && p.condicoes.length) desenharCondicoes(x, y, r, px, p.condicoes);
      }
      ctx.globalAlpha = antes;
      if (fantasma) return;
      let baixo = y + r + Math.max(g * 0.05, 4 * px);
      const ferido = FERIMENTO[token.estado];
      if (ferido || p.vez) baixo += Math.max(g * 0.05, 4 * px);
      // A barra de HP só no ferido (ou no escolhido e no do mouse, para conferir): dez barras cheias só faziam barulho.
      if (token.hp && token.hp.max && (token.hp.atual < token.hp.max || p.escolhido || p.sobre)) {
        const largura = Math.max(r * 1.7, 26 * px);
        const fracao = Math.max(0, Math.min(1, token.hp.atual / token.hp.max));
        const alto = Math.max(g * 0.065, 5 * px);
        ctx.fillStyle = fracao > 0 ? 'rgba(7, 9, 10, .92)' : 'rgba(112, 12, 34, .95)';
        ctx.fillRect(x - largura / 2 - 1.5 * px, baixo - 1.5 * px, largura + 3 * px, alto + 3 * px);
        ctx.fillStyle = fracao > 0.5 ? '#57e389' : fracao > 0 ? '#ff8a3d' : '#ff3158';
        ctx.fillRect(x - largura / 2, baixo, largura * fracao, alto);
        ctx.fillStyle = 'rgba(255, 255, 255, .25)';
        ctx.fillRect(x - largura / 2, baixo, largura * fracao, alto * 0.35);
        baixo += alto + 4 * px;
      }
      // O nome: de longe, com a grade pequena na tela, ele só cobriria os outros; fica o do mouse, o escolhido e o da vez.
      if (g / px >= 30 || p.sobre || p.escolhido || p.vez) rotulo(p.nome, x, baixo, Math.max(px, g * 0.0115), { tamanho: 12, cor: token.escondido ? '#a9aeaa' : '#f1f0df' });
    }
    return { desenhar };
  }
  window.mesaTokenTela = { novo };
})();
