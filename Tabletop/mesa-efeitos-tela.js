// Os efeitos do combate no navegador (M28, onda 1): o tiro, a explosão, o golpe e o som deles, por cima do mapa. A regra
// do que aparece e quando vem do sistema do Foundry 14 (/mesa-efeitos/regras-coreografia.mjs), os sons também
// (/mesa-efeitos/sons/); o servidor já mandou só o que esta pessoa vê (mesa-efeitos.js). Liga-se ao mesa.js por
// window.Mesa:
//   · o desenho entra na camada "tokens" (as marcas da bala, na "chao", sob a luz e a névoa) e só gasta quadro enquanto
//     há efeito vivo. Nada fica na cena;
//   · o som sai de quem atirou (e do alvo, no impacto): cai com a distância até os tokens de quem ouve, vai para o lado
//     dele e sai abafado atrás da parede. Sem token na cena (o mestre sem escolher um), pela metade;
//   · cada pessoa escolhe, na aba Áudio, o quanto aparece e o volume; fica no aparelho. O automático reduz no celular e
//     para quem pediu menos movimento ao sistema (sem tremor, sem clarão no chão e sem partículas).
(() => {
  'use strict';
  const COR = { branco: '#ffffff', amarelo: '#fff27a', ciano: '#00ffd2', magenta: '#ff3df2', vermelho: '#ff3158', faisca: '#ffcf80', poeira: '#8a8578', lasca: '#b8b2a3', metal: '#d0d8e0', marca: '#0a0a0a' };
  const DO_CLARAO = { pequeno: 0.35, medio: 0.5, grande: 0.75, flashbang: 3 };
  const DO_TRACANTE = { amarelo: ['#fffbe0', '#ffd34d'], laranja: ['#ffe2b0', '#ff7a1a'], azul: ['#e6fbff', '#3dc8ff'] };
  const DO_VOADOR = { flecha: ['#e8e6d9', 'risco'], lamina: ['#d8f0ff', 'gira'], chama: ['#ff7a1a', 'chama'], granada: ['#3a4a3a', 'bola'], foguete: ['#d0d0d0', 'bola'], molotov: ['#9a5a1a', 'bola'] };
  const DA_EXPLOSAO = { frag: ['#fff3c4', '#ff8a2a'], fogo: ['#ffe08a', '#ff4a12'], leve: ['#e8f2f4', '#9fb4ba'], emp: ['#e6fbff', '#3dc8ff'] };
  const DA_NUVEM = { fumaca: '#9aa0a3', gas: '#b9c46a', toxina: '#6fbf4a', sono: '#8f7ad6' };
  const VOLTA = Math.PI * 2;
  const rad = graus => (graus * Math.PI) / 180;
  const entre = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------------- As peças ----------------
  // Cada peça recebe o passo, o quadrado (g) e o sorteio do evento e devolve { dura, chao?, desenhar(ctx, p, ms, px) }: p de
  // 0 a 1, ms desde que começou, px um pixel da tela. null: nada a desenhar.
  function jorro({ x, y, n, cor, direcao = null, abertura = 360, velocidade = [200, 500], vida = 300, gravidade = 0, risco = true, raio = 2, alpha = 1 }, g, sorte) {
    const escala = g / 100;
    const partes = Array.from({ length: n }, () => {
      const angulo = rad(direcao === null ? sorte() * 360 : direcao + (sorte() - 0.5) * abertura);
      const v = (velocidade[0] + sorte() * (velocidade[1] - velocidade[0])) * escala;
      return { vx: Math.cos(angulo) * v, vy: Math.sin(angulo) * v, tam: (0.6 + sorte() * 0.8) * raio * escala };
    });
    return { dura: vida, desenhar(ctx, p, ms) {
      const s = ms / 1000;
      ctx.globalAlpha = alpha * (1 - p);
      ctx.strokeStyle = ctx.fillStyle = cor;
      for (const parte of partes) {
        const px = x + parte.vx * s;
        const py = y + parte.vy * s + 0.5 * gravidade * escala * s * s;
        ctx.beginPath();
        if (risco) { ctx.lineWidth = parte.tam; ctx.moveTo(px - parte.vx * 0.03, py - parte.vy * 0.03); ctx.lineTo(px, py); ctx.stroke(); } else { ctx.arc(px, py, parte.tam * (1 + p), 0, VOLTA); ctx.fill(); }
      }
    } };
  }
  const brilho = ({ x, y, raio, cor, dura, alpha = 1, cresce = 0.3 }) => ({ dura, desenhar(ctx, p) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = cor;
    for (const [r, a] of [[1, 0.2], [0.66, 0.35], [0.33, 0.8]]) { ctx.globalAlpha = alpha * a * (1 - p); ctx.beginPath(); ctx.arc(x, y, raio * r * (1 + cresce * p), 0, VOLTA); ctx.fill(); }
  } });
  const anel = ({ x, y, de, ate, cor, largura, dura, racha = false }) => ({ dura, desenhar(ctx, p) {
    const raio = de + (ate - de) * (1 - (1 - p) ** 2);
    ctx.globalAlpha = 0.9 * (1 - p);
    ctx.strokeStyle = cor;
    ctx.lineWidth = largura * (1 - p * 0.6);
    for (let k = 0; k < (racha ? 6 : 1); k += 1) {
      const longe = racha ? Math.max(0, p - 0.4) * ate * 0.6 : 0;
      const meio = rad(k * 60 + 30);
      ctx.beginPath();
      if (racha) ctx.arc(x + Math.cos(meio) * longe, y + Math.sin(meio) * longe, raio, rad(k * 60 + 4), rad(k * 60 + 56)); else ctx.arc(x, y, raio, 0, VOLTA);
      ctx.stroke();
    }
  } });
  const DO_ANEL = { agarrao: '#f8ef02', veneno: '#6fbf4a', radiacao: '#c6ff3d', 'sem-ar': '#6ab7ff', teia: '#d0d8e0' };
  const juntas = (...pecas) => { const lista = pecas.filter(Boolean); return { dura: Math.max(...lista.map(peca => peca.dura)), desenhar(ctx, _p, ms, px) { for (const peca of lista) if (ms < peca.dura) { ctx.save(); peca.desenhar(ctx, ms / peca.dura, ms, px); ctx.restore(); } } }; };
  const doTipo = passo => String(passo.chave || '').split('.')[1];

  function voador(passo, g, arco) {
    const [cor, forma] = DO_VOADOR[doTipo(passo)] || DO_VOADOR.granada;
    const { de, para } = passo;
    if (!de || !para) return null;
    const angulo = Math.atan2(para.y - de.y, para.x - de.x);
    const altura = arco ? Math.min(Math.hypot(para.x - de.x, para.y - de.y) * 0.25, g * 2) : 0;
    return { dura: Math.max(1, passo.duracao), desenhar(ctx, p, _ms, px) {
      ctx.translate(de.x + (para.x - de.x) * p, de.y + (para.y - de.y) * p - altura * Math.sin(Math.PI * p));
      ctx.rotate(angulo + (forma === 'gira' ? p * Math.PI * 4 : 0));
      ctx.globalAlpha = p > 0.92 ? (1 - p) / 0.08 : 1;
      ctx.beginPath();
      if (forma === 'risco' || forma === 'gira') {
        const meio = g * (forma === 'risco' ? 0.18 : 0.13);
        Object.assign(ctx, { strokeStyle: cor, lineWidth: g * 0.035 });
        ctx.moveTo(-meio, 0); ctx.lineTo(meio, 0); ctx.stroke();
        return;
      }
      ctx.arc(0, 0, forma === 'chama' ? g * 0.12 * (0.6 + p * 1.4) : Math.max(3.5 * px, g * 0.1), 0, VOLTA);
      ctx.fillStyle = cor;
      if (forma === 'chama') ctx.globalCompositeOperation = 'lighter';
      ctx.fill();
      if (forma === 'bola') { Object.assign(ctx, { strokeStyle: COR.faisca, lineWidth: Math.max(1.5 * px, g * 0.02) }); ctx.stroke(); }
    } };
  }

  const PECAS = {
    // O clarão: a estrela na borda do token, virada para o alvo, e o chão que acende em volta.
    clarao(passo, g, sorte, { tech, tamanhoDe }) {
      const tipo = doTipo(passo);
      const tamanho = (DO_CLARAO[tipo] || 0.4) * g;
      if (tipo === 'flashbang') return brilho({ ...passo.para, raio: tamanho, cor: COR.branco, dura: 350 });
      const direcao = rad(passo.direcao || 0);
      const borda = tamanhoDe(passo.token) * g / 2;
      const x = passo.para.x + Math.cos(direcao) * borda;
      const y = passo.para.y + Math.sin(direcao) * borda;
      const curto = tamanho * 0.35;
      const estrela = { dura: Math.max(90, passo.duracao), desenhar(ctx, p) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1 - p;
        ctx.translate(x, y);
        ctx.rotate(direcao);
        ctx.scale(0.8 + 0.4 * p, 0.8 + 0.4 * p);
        ctx.fillStyle = tech ? COR.ciano : COR.amarelo;
        ctx.beginPath();
        for (const [px, py] of [[tamanho, 0], [curto * 0.4, curto * 0.4], [0, curto], [-curto * 0.4, curto * 0.4], [-curto, 0], [-curto * 0.4, -curto * 0.4], [0, -curto], [curto * 0.4, -curto * 0.4]]) ctx.lineTo(px, py);
        ctx.fill();
        ctx.fillStyle = COR.branco;
        ctx.beginPath(); ctx.arc(0, 0, curto * 0.6, 0, VOLTA); ctx.fill();
      } };
      return passo.particulas === false ? estrela : juntas(estrela, brilho({ x, y, raio: g * (tamanho > g * 0.5 ? 1.5 : 1), cor: tech ? '#7af3ff' : COR.faisca, dura: 140, alpha: 0.4, cresce: 0.1 }));
    },
    // O traçante: a cabeça e a cauda, do cano ao fim; a curva da Smart; o crítico para um instante antes de bater; o rastro
    // do fuzil de precisão fica um pouco.
    tracante(passo, g, sorte) {
      const [cabeca, cauda] = DO_TRACANTE[doTipo(passo)] || DO_TRACANTE.amarelo;
      const escala = g / 100;
      const largura = (passo.largura || 2) * escala;
      const { de, para } = passo;
      const total = Math.hypot(para.x - de.x, para.y - de.y) || 1;
      const curva = passo.curva ? Math.min(total * 0.15, g * 1.5) * (sorte() < 0.5 ? -1 : 1) : 0;
      const ponto = u => { const s = curva * Math.sin(Math.PI * u) / total; return { x: de.x + (para.x - de.x) * u - (para.y - de.y) * s, y: de.y + (para.y - de.y) * u + (para.x - de.x) * s }; };
      const parada = passo.parada || 0;
      const voo = Math.max(1, passo.duracao - parada);
      const onde = ms => (!parada || ms < 0.9 * voo ? ms / voo : ms < 0.9 * voo + parada ? 0.9 : (ms - parada) / voo);
      const rastro = passo.rastro ? 400 : 60;
      return { dura: passo.duracao + rastro, desenhar(ctx, _p, ms, px) {
        const u = Math.min(1, onde(ms));
        const depois = Math.max(0, ms - passo.duracao);
        const atras = Math.max(0, u - (passo.cauda || 50) * escala / total);
        const u0 = atras + Math.min(1, depois / 60) * (u - atras);
        ctx.lineCap = 'round';
        // O contorno escuro: a luz somada some num piso claro.
        if (u0 < u) { const a = ponto(u0); const b = ponto(u); Object.assign(ctx, { strokeStyle: COR.marca, lineWidth: Math.max(1.5 * px, largura) + 2 * px, globalAlpha: 0.45 }); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        ctx.globalCompositeOperation = 'lighter';
        if (passo.rastro && depois > 0) { Object.assign(ctx, { strokeStyle: COR.branco, lineWidth: Math.max(px, largura * 0.5), globalAlpha: 0.25 * (1 - depois / rastro) }); ctx.beginPath(); ctx.moveTo(de.x, de.y); ctx.lineTo(para.x, para.y); ctx.stroke(); }
        if (u0 >= u) return;
        ctx.strokeStyle = cauda;
        for (let k = 0; k < 6; k += 1) {
          const a = ponto(u0 + (u - u0) * k / 6);
          const b = ponto(u0 + (u - u0) * (k + 1) / 6);
          ctx.globalAlpha = 0.15 + k / 6 * 0.7;
          ctx.lineWidth = Math.max(1.5 * px, largura * (0.6 + k / 10));
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        if (depois) return;
        const c = ponto(u);
        ctx.globalAlpha = 1;
        ctx.fillStyle = cabeca;
        ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(1.5 * px, largura), 0, VOLTA); ctx.fill();
      } };
    },
    projetil: (passo, g) => voador(passo, g, false),
    arco: (passo, g) => voador(passo, g, true),
    // O impacto, pelo desfecho: o núcleo; a armadura que segurou, o anel que racha; o escudo e a cobertura, a placa.
    impacto(passo, g) {
      const { x, y } = passo.para;
      const nucleo = brilho({ x, y, raio: g * (passo.intensidade === 'forte' || passo.desfecho === 'morte' ? 0.45 : 0.3), cor: '#ffe2b0', dura: 180, cresce: 0.5 });
      if (passo.desfecho === 'armadura') return juntas(nucleo, anel({ x, y, de: g * 0.32, ate: g * 0.48, cor: COR.ciano, largura: g * 0.05, dura: 340, racha: true }));
      if (passo.desfecho !== 'escudo') return nucleo;
      const volta = rad((passo.direcao ?? 90) + 180);
      const cx = x + Math.cos(volta) * g * 0.6;
      const cy = y + Math.sin(volta) * g * 0.6;
      return juntas(nucleo, { dura: 420, desenhar(ctx, p) {
        ctx.translate(cx, cy);
        ctx.rotate(volta);
        ctx.globalAlpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) ctx.lineTo(Math.cos(rad(k * 60)) * g * 0.17, Math.sin(rad(k * 60)) * g * 0.35);
        ctx.closePath();
        Object.assign(ctx, { strokeStyle: COR.ciano, fillStyle: 'rgba(0, 255, 210, .18)', lineWidth: g * 0.03 });
        ctx.fill(); ctx.stroke();
      } });
    },
    // O sangue estilizado: riscos vermelhos do lado oposto ao tiro, sem poça.
    sangue: (passo, g, sorte) => jorro({ ...passo.para, n: 8 + Math.floor(sorte() * 8), cor: COR.vermelho, direcao: passo.direcao ?? null, abertura: 50, velocidade: [150, 380], vida: Math.max(300, passo.duracao), gravidade: 400, raio: 2.8 }, g, sorte),
    faisca(passo, g, sorte) {
      const { x, y } = passo.para;
      const tipo = doTipo(passo);
      const cor = tipo === 'armadura' ? COR.faisca : COR.ciano;
      if (passo.particulas === false) return brilho({ x, y, raio: g * 0.15, cor: tipo === 'chao' ? COR.faisca : cor, dura: 150 });
      if (tipo === 'chao') return juntas(jorro({ x, y, n: 5, cor: COR.poeira, velocidade: [20, 60], vida: 550, risco: false, raio: 7, alpha: 0.5 }, g, sorte), jorro({ x, y, n: 5, cor: COR.lasca, velocidade: [120, 260], vida: 400, gravidade: 500, risco: false, raio: 1.6 }, g, sorte), jorro({ x, y, n: 4, cor: COR.faisca, velocidade: [200, 420], vida: 200 }, g, sorte));
      return jorro({ x, y, n: 8 + Math.floor(sorte() * 6), cor, direcao: tipo === 'emp' || passo.direcao == null ? null : passo.direcao + 180, abertura: 70, vida: Math.max(200, passo.duracao), gravidade: 300 }, g, sorte);
    },
    // O avanço: o vulto de quem ataca vai até o alvo e volta (o token não sai do lugar).
    avanco(passo, g, _sorte, { tamanhoDe }) {
      const { de, para } = passo;
      if (!de || !para) return null;
      const r = tamanhoDe(passo.token) * g * 0.44;
      const longe = Math.hypot(para.x - de.x, para.y - de.y) || 1;
      const passada = Math.min(g * 0.4, longe / 2);
      return { dura: Math.max(180, passo.duracao), desenhar(ctx, p) {
        const u = Math.sin(Math.PI * p) * passada / longe;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.3 * Math.sin(Math.PI * p);
        ctx.fillStyle = COR.ciano;
        ctx.beginPath(); ctx.arc(de.x + (para.x - de.x) * u, de.y + (para.y - de.y) * u, r, 0, VOLTA); ctx.fill();
      } };
    },
    // O golpe: a lâmina e as garras riscam um arco na frente do alvo; o soco e o chute, um choque; o chicote, uma linha.
    golpe(passo, g, sorte) {
      const { de, para } = passo;
      const tipo = doTipo(passo);
      const angulo = Math.atan2(para.y - de.y, para.x - de.x);
      const dura = Math.max(200, passo.duracao * 1.6);
      if (tipo === 'chicote') return { dura, desenhar(ctx, p) {
        const u = Math.min(1, p * 2.2);
        const fim = { x: de.x + (para.x - de.x) * u, y: de.y + (para.y - de.y) * u };
        const lado = g * 0.35 * (1 - p);
        Object.assign(ctx, { strokeStyle: '#ff9a3d', lineWidth: g * 0.03, globalAlpha: 1 - p, globalCompositeOperation: 'lighter' });
        ctx.beginPath(); ctx.moveTo(de.x, de.y); ctx.quadraticCurveTo((de.x + fim.x) / 2 - Math.sin(angulo) * lado, (de.y + fim.y) / 2 + Math.cos(angulo) * lado, fim.x, fim.y); ctx.stroke();
      } };
      if (tipo !== 'corte' && tipo !== 'garra') return anel({ x: para.x - Math.cos(angulo) * g * 0.3, y: para.y - Math.sin(angulo) * g * 0.3, de: g * 0.05, ate: g * (tipo === 'contundente' ? 0.5 : 0.35), cor: COR.branco, largura: g * 0.07, dura });
      const lado = sorte() < 0.5 ? -1 : 1;
      const cor = passo.brilho ? COR.vermelho : '#e6fbff';
      return { dura, desenhar(ctx, p) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(para.x, para.y);
        ctx.rotate(angulo + lado * (0.9 - 1.8 * Math.min(1, p * 1.8)));
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = cor;
        for (let k = 0; k < (tipo === 'garra' ? 3 : 1); k += 1) { ctx.lineWidth = g * (tipo === 'garra' ? 0.03 : 0.06) * (1 - p * 0.5); ctx.beginPath(); ctx.arc(-g * 0.55, 0, g * (0.5 + k * 0.11), -0.7, 0.7); ctx.stroke(); }
      } };
    },
    explosao(passo, g, sorte) {
      const { x, y } = passo.para;
      const [dentro, fora] = DA_EXPLOSAO[doTipo(passo)] || DA_EXPLOSAO.frag;
      const raio = g * (passo.intensidade === 'leve' ? 0.9 : 1.8);
      const bola = { dura: 450, desenhar(ctx, p) {
        const r = raio * (0.35 + 0.65 * (1 - (1 - p) ** 3));
        const tinta = ctx.createRadialGradient(x, y, 0, x, y, r);
        tinta.addColorStop(0, dentro); tinta.addColorStop(0.45, fora); tinta.addColorStop(1, 'rgba(0, 0, 0, 0)');
        Object.assign(ctx, { globalCompositeOperation: 'lighter', globalAlpha: (1 - p) ** 1.4, fillStyle: tinta });
        ctx.beginPath(); ctx.arc(x, y, r, 0, VOLTA); ctx.fill();
      } };
      if (passo.particulas === false) return bola;
      return juntas(bola, jorro({ x, y, n: passo.intensidade === 'leve' ? 8 : 26, cor: fora, velocidade: [250, 750], vida: 500, gravidade: 250, raio: 3 }, g, sorte), jorro({ x, y, n: 9, cor: '#4a4642', velocidade: [40, 160], vida: 900, risco: false, raio: 16, alpha: 0.45 }, g, sorte));
    },
    onda: (passo, g) => anel({ ...passo.para, de: g * 0.4, ate: passo.raio || g * 2, cor: doTipo(passo) === 'emp' ? '#3dc8ff' : '#ffe2b0', largura: g * 0.12, dura: 320 }),
    // A nuvem da granada: aparece e some (a que fica a rodada toda vem na onda 2).
    nuvem(passo, g, sorte) {
      const lado = (passo.lado || 10) / 2 * g;
      const cor = DA_NUVEM[doTipo(passo)] || DA_NUVEM.fumaca;
      if (passo.contorno) return { dura: 2500, desenhar(ctx, p, _ms, px) { Object.assign(ctx, { strokeStyle: cor, lineWidth: 3 * px, globalAlpha: 0.8 * (1 - p) }); ctx.strokeRect(passo.para.x - lado / 2, passo.para.y - lado / 2, lado, lado); } };
      const bolas = Array.from({ length: 16 }, () => ({ x: (sorte() - 0.5) * lado * 0.8, y: (sorte() - 0.5) * lado * 0.8, r: lado * (0.14 + sorte() * 0.12) }));
      return { dura: 2500, desenhar(ctx, p) {
        ctx.fillStyle = cor;
        ctx.globalAlpha = 0.3 * Math.min(1, p * 6) * (1 - p);
        const abre = 0.3 + 0.7 * Math.min(1, p * 4);
        for (const bola of bolas) { ctx.beginPath(); ctx.arc(passo.para.x + bola.x * abre, passo.para.y + bola.y * abre, bola.r * (0.7 + p * 0.5), 0, VOLTA); ctx.fill(); }
      } };
    },
    // A esquiva: dois ecos do token escorregam para o lado da linha do tiro.
    esquiva(passo, g, sorte, { tamanhoDe }) {
      const lado = rad((passo.direcao || 0) + (sorte() < 0.5 ? -90 : 90));
      const r = tamanhoDe(passo.token) * g * 0.44;
      return { dura: 380, desenhar(ctx, p) {
        ctx.globalCompositeOperation = 'lighter';
        [COR.ciano, COR.magenta].forEach((cor, i) => {
          const d = g * 0.4 * Math.sin(Math.PI * Math.min(1, p * 1.2)) * (1 + i * 0.5);
          // Entra devagar: os dois ecos ainda juntos, no começo, virariam um clarão branco em cima do token.
          ctx.globalAlpha = 0.35 * (1 - p) * Math.min(1, p * 4);
          ctx.fillStyle = cor;
          ctx.beginPath(); ctx.arc(passo.para.x + Math.cos(lado) * d, passo.para.y + Math.sin(lado) * d, r, 0, VOLTA); ctx.fill();
        });
      } };
    },
    // O glitch no crítico e na morte: faixas que saltam por cima do token. No reduzido, sem saltar.
    glitch(passo, g, sorte, { tamanhoDe }) {
      const r = tamanhoDe(passo.token) * g * 0.48;
      const quadros = Array.from({ length: passo.particulas === false ? 1 : 12 }, () => Array.from({ length: 5 }, () => [(sorte() - 0.5) * 2 * r, (sorte() - 0.5) * r * 0.5, 0.04 + sorte() * 0.1]));
      return { dura: Math.max(250, passo.duracao), desenhar(ctx, p, ms) {
        ctx.beginPath(); ctx.arc(passo.para.x, passo.para.y, r, 0, VOLTA); ctx.clip();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.6 * (1 - p);
        quadros[Math.floor(ms / 60) % quadros.length].forEach(([dy, dx, alto], k) => { ctx.fillStyle = k % 2 ? COR.ciano : COR.vermelho; ctx.fillRect(passo.para.x - r + dx, passo.para.y + dy, r * 2, r * alto * 2); });
      } };
    },
    // O retículo que fecha no alvo e o rótulo curto embaixo dele.
    hud(passo, g, _sorte, { tamanhoDe }) {
      const cor = passo.estilo === 'defesa' ? COR.ciano : COR.vermelho;
      const meio = tamanhoDe(passo.token) * g / 2;
      const { x, y } = passo.para;
      const dura = passo.duracao + 500;
      return { dura, desenhar(ctx, _p, ms, px) {
        const r = meio * (1.6 - 0.5 * Math.min(1, ms / 200));
        ctx.globalAlpha = ms > dura - 200 ? (dura - ms) / 200 : 1;
        Object.assign(ctx, { strokeStyle: cor, lineWidth: Math.max(2 * px, g * 0.03) });
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.moveTo(x + sx * r, y + sy * r * 0.6); ctx.lineTo(x + sx * r, y + sy * r); ctx.lineTo(x + sx * r * 0.6, y + sy * r); ctx.stroke(); }
        escrever(ctx, passo.rotulo, x, y + r + Math.max(12 * px, g * 0.16), cor, Math.max(13 * px, g * 0.19), px);
      } };
    },
    texto(passo, g, _sorte, { lugarDe, tamanhoDe }) {
      const onde = lugarDe(passo.token);
      if (!onde) return null;
      const cor = { acerto: COR.vermelho, defesa: COR.ciano }[passo.estilo] || '#f1f0df';
      return { dura: 1500, desenhar(ctx, p, _ms, px) {
        ctx.globalAlpha = p < 0.7 ? 1 : (1 - p) / 0.3;
        escrever(ctx, passo.texto, onde.x, onde.y - tamanhoDe(passo.token) * g * 0.5 - Math.max(12 * px, g * 0.15) - p * Math.max(22 * px, g * 0.3), cor, Math.max(15 * px, g * 0.24), px);
      } };
    },
    // O anel no token: o agarrão fecha nele; o veneno, a radiação e o sem ar abrem.
    anel(passo, g, _sorte, { tamanhoDe }) {
      const meio = tamanhoDe(passo.token) * g / 2;
      const fecha = doTipo(passo) === 'agarrao';
      return anel({ ...passo.para, de: meio * (fecha ? 1.7 : 0.7), ate: meio * (fecha ? 1 : 1.5), cor: DO_ANEL[doTipo(passo)] || COR.branco, largura: g * 0.08, dura: 600 });
    },
    // A queda: a poeira que sai de baixo dele.
    tomba: (passo, g, sorte) => (passo.particulas === false ? anel({ ...passo.para, de: g * 0.4, ate: g * 0.8, cor: COR.poeira, largura: g * 0.06, dura: 300 })
      : jorro({ ...passo.para, n: 14, cor: COR.poeira, velocidade: [80, 200], vida: 600, risco: false, raio: 9, alpha: 0.5 }, g, sorte)),
    marca(passo, g, sorte) {
      if (passo.particulas === false) return null;
      const angulos = [0, 90, 180, 270].map(a => rad(a + sorte() * 60));
      return { dura: Math.max(600, passo.duracao), chao: true, desenhar(ctx, p) {
        ctx.globalAlpha = 0.8 * Math.min(1, (1 - p) * 6);
        Object.assign(ctx, { fillStyle: COR.marca, strokeStyle: COR.marca, lineWidth: g * 0.012 });
        ctx.beginPath(); ctx.arc(passo.para.x, passo.para.y, g * 0.05, 0, VOLTA); ctx.fill();
        ctx.beginPath();
        for (const a of angulos) { ctx.moveTo(passo.para.x, passo.para.y); ctx.lineTo(passo.para.x + Math.cos(a) * g * 0.11, passo.para.y + Math.sin(a) * g * 0.11); }
        ctx.stroke();
      } };
    },
    // O fogo que pegou (a incendiária): labaredas por um instante; o ícone do token diz que continua.
    chamas: (passo, g, sorte) => (passo.particulas === false ? null : jorro({ ...passo.para, n: 14, cor: '#ff7a1a', direcao: -90, abertura: 70, velocidade: [60, 170], vida: 900, risco: false, raio: 6, alpha: 0.7 }, g, sorte))
  };
  function escrever(ctx, texto, x, y, cor, tamanho, px) {
    Object.assign(ctx, { font: `800 ${tamanho}px Oxanium, 'Segoe UI', sans-serif`, textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', strokeStyle: 'rgba(7, 9, 10, .92)', lineWidth: Math.max(4 * px, tamanho * 0.22), fillStyle: cor });
    ctx.strokeText(texto, x, y);
    ctx.fillText(texto, x, y);
  }

  // ---------------- O que fica ----------------
  // O token em chamas e o que está sendo eletrocutado, enquanto durar (o estado vem no token). parado: sem animação.
  function fogoNoToken(ctx, { x, y, r }, agora, parado) {
    // As labaredas saem da borda do token e sobem: o rosto continua à vista. De trás para a frente.
    const tempo = parado ? 0 : agora / 1000;
    const lingua = (cx, cy, largo, alto, vento, cor) => {
      ctx.fillStyle = cor;
      ctx.beginPath();
      ctx.moveTo(cx - largo, cy);
      ctx.quadraticCurveTo(cx - largo * 1.1, cy - alto * 0.45, cx + vento, cy - alto);
      ctx.quadraticCurveTo(cx + largo * 1.1, cy - alto * 0.45, cx + largo, cy);
      ctx.quadraticCurveTo(cx, cy + largo * 1.2, cx - largo, cy);
      ctx.fill();
    };
    ctx.save();
    // A do alto fica de fora: ali está o ícone das condições.
    for (let k = 1; k < 14; k += 1) {
      const a = -Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (VOLTA / 14);
      const vivo = 0.75 + 0.25 * Math.sin(tempo * 9 + k * 2.3);
      const vento = Math.sin(tempo * 6 + k * 1.7) * r * 0.1;
      const cx = x + Math.cos(a) * r * 0.98;
      const cy = y + Math.sin(a) * r * 0.98 + r * 0.08;
      const alto = r * (0.5 + 0.16 * Math.sin(k * 4.1)) * vivo;
      ctx.globalAlpha = 0.9;
      lingua(cx, cy, r * 0.17, alto, vento, '#e8431a');
      lingua(cx, cy, r * 0.12, alto * 0.72, vento * 0.7, '#ff9a1f');
      lingua(cx, cy, r * 0.06, alto * 0.42, vento * 0.4, '#ffe27a');
    }
    ctx.restore();
  }
  function raiosNoToken(ctx, { x, y, r }, agora, parado) {
    const quadro = parado ? 0 : Math.floor(agora / 90);
    ctx.save();
    Object.assign(ctx, { lineJoin: 'round', globalAlpha: 0.95 });
    for (let k = 0; k < 3; k += 1) {
      const a = quadro * 1.7 + k * 2.1;
      ctx.beginPath();
      for (let i = 0; i <= 4; i += 1) { const longe = r * (0.8 + 0.3 * Math.sin(quadro * 5.3 + i * 2.9 + k)); ctx.lineTo(x + Math.cos(a + i * 0.22) * longe, y + Math.sin(a + i * 0.22) * longe); }
      // O contorno escuro por baixo: aparece no chão claro e no escuro.
      Object.assign(ctx, { strokeStyle: '#0b3a5c', lineWidth: r * 0.12 });
      ctx.stroke();
      Object.assign(ctx, { strokeStyle: '#8fe6ff', lineWidth: r * 0.06 });
      ctx.stroke();
    }
    ctx.restore();
  }
  // Desenha o que fica nos tokens. Devolve true se algo se mexe (pede outro quadro).
  function nosTokens(ctx, tokens, { agora, g, nivel }) {
    if (nivel !== 'completo' && nivel !== 'reduzido') return false;
    const parado = nivel === 'reduzido';
    let algum = false;
    for (const token of tokens) {
      if (token.morto && !token.fogo) continue;
      const lugar = { x: token.vx ?? token.x, y: token.vy ?? token.y, r: (token.tamanho || 1) * g * 0.44 };
      if (token.fogo) { fogoNoToken(ctx, lugar, agora, parado); algum = true; }
      if (token.eletrocucao) { raiosNoToken(ctx, lugar, agora, parado); algum = true; }
    }
    return algum && !parado;
  }
  // A fumaça no chão: parada (fica 20 rodadas, e um mapa que se redesenha sozinho esse tempo todo gastaria a bateria), com
  // os tufos no lugar certo pelo id. Por baixo dos tokens: a mesa continua legível.
  function nuvemNoChao(ctx, desenho) {
    let semente = [...String(desenho.id)].reduce((soma, letra) => (soma * 31 + letra.charCodeAt(0)) >>> 0, 7);
    const sorte = () => { semente = (semente * 1103515245 + 12345) >>> 0; return semente / 4294967296; };
    const cor = DA_NUVEM[desenho.nuvem] || DA_NUVEM.fumaca;
    ctx.save();
    ctx.beginPath(); ctx.rect(desenho.x, desenho.y, desenho.w, desenho.h); ctx.clip();
    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.18;
    ctx.fillRect(desenho.x, desenho.y, desenho.w, desenho.h);
    ctx.globalAlpha = 0.5;
    for (let k = 0; k < 34; k += 1) {
      const raio = desenho.w * (0.14 + sorte() * 0.14);
      const x = desenho.x + desenho.w * (0.08 + sorte() * 0.84);
      const y = desenho.y + desenho.h * (0.08 + sorte() * 0.84);
      const tom = [cor, '#7d8386', '#b9bfc1'][k % 3];
      const tufo = ctx.createRadialGradient(x, y, 0, x, y, raio);
      tufo.addColorStop(0, tom);
      tufo.addColorStop(0.45, tom + 'a0');
      tufo.addColorStop(1, tom + '00');
      ctx.fillStyle = tufo;
      ctx.beginPath(); ctx.arc(x, y, raio, 0, VOLTA); ctx.fill();
    }
    // Até onde vai a área da regra.
    ctx.globalAlpha = 0.35;
    Object.assign(ctx, { strokeStyle: '#e6eaeb', lineWidth: desenho.w * 0.006 });
    ctx.strokeRect(desenho.x, desenho.y, desenho.w, desenho.h);
    ctx.restore();
  }

  // ---------------- O palco ----------------
  // Os roteiros vivos. Passou do teto, o mais velho sai: o efeito nunca fica atrás do jogo.
  const MAX_VIVOS = 6;
  function palco() {
    let vivos = [];
    function comecar(evento, passos, { g, agora, sorte, tech = false }) {
      const lugares = new Map([evento.origem, ...evento.alvos].filter(Boolean).map(p => [p.token, p]));
      const extra = { tech, lugarDe: id => lugares.get(id) || null, tamanhoDe: id => (lugares.get(id) || {}).tamanho || 1 };
      const pecas = [];
      let tremor = null;
      for (const passo of passos) {
        if (passo.passo === 'tremor') { if (!tremor) tremor = { t: passo.t, dura: passo.duracao, forca: passo.intensidade === 'forte' ? 7 : 3, para: passo.para }; continue; }
        const peca = PECAS[passo.passo] && PECAS[passo.passo](passo, g, sorte, extra);
        if (peca) pecas.push({ t: passo.t, peca });
      }
      if (!pecas.length && !tremor) return;
      vivos.push({ inicio: agora, pecas, tremor, fim: Math.max(...pecas.map(({ t, peca }) => t + peca.dura), tremor ? tremor.t + tremor.dura : 0) });
      if (vivos.length > MAX_VIVOS) vivos = vivos.slice(-MAX_VIVOS);
    }
    function desenhar(ctx, agora, px, chao = false) {
      vivos = vivos.filter(vivo => agora - vivo.inicio < vivo.fim);
      for (const vivo of vivos) {
        for (const { t, peca } of vivo.pecas) {
          const ms = agora - vivo.inicio - t;
          if (ms < 0 || ms >= peca.dura || Boolean(peca.chao) !== chao) continue;
          ctx.save();
          peca.desenhar(ctx, ms / peca.dura, ms, px);
          ctx.restore();
        }
      }
    }
    // O tremor da tela agora, em px da tela ({ x, y }): diminui até parar. naTela(ponto): só a explosão que está à vista.
    function tremor(agora, naTela) {
      for (const vivo of vivos) {
        const ms = vivo.tremor ? agora - vivo.inicio - vivo.tremor.t : -1;
        if (ms < 0 || ms >= vivo.tremor.dura || !naTela(vivo.tremor.para)) continue;
        const forca = vivo.tremor.forca * (1 - ms / vivo.tremor.dura);
        return { x: Math.sin(ms / 11) * forca, y: Math.cos(ms / 13) * forca };
      }
      return null;
    }
    return { comecar, desenhar, tremor, limpar() { vivos = []; }, get vivos() { return vivos.length; } };
  }

  // ---------------- O som ----------------
  // R: as contas (regras-sons.mjs); banco: { sons: { chave: [arquivos] } }; onde(): { ouvintes, metro, paredes, volume, calado }.
  const ATRASO_MAXIMO = 400;
  const ABAFADO = 700;
  function som({ R, banco, onde, enxerga, celular = false }) {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    let contexto = null;
    let entrada = null;
    let proxima = 1;
    const prontos = new Map();
    const ultimas = new Map();
    const vozes = new Map();
    const tocados = [];
    function abrir() {
      if (contexto || !Contexto) return contexto;
      contexto = new Contexto();
      entrada = contexto.createGain();
      // O limitador: a explosão por cima da rajada não estoura.
      const limitador = contexto.createDynamicsCompressor();
      Object.assign(limitador.threshold, { value: -6 });
      Object.assign(limitador.ratio, { value: 12 });
      entrada.connect(limitador).connect(contexto.destination);
      return contexto;
    }
    function carregar(src) {
      if (!prontos.has(src)) {
        prontos.set(src, fetch(src).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then(dados => contexto.decodeAudioData(dados)).catch(() => { prontos.delete(src); return null; }));
      }
      return prontos.get(src);
    }
    // O que este som faz aqui: { src, volume, pan, taxa, abafado } ou { motivo }.
    function conta(evento, passo) {
      const { ouvintes, metro, paredes, volume: volumeAqui, calado } = onde();
      const sortear = R.sorteador(R.sementeDoPasso(evento, passo));
      const arquivos = banco.sons[passo.chave] || [];
      const { volume, pan, posicional } = R.volumeDoSom({ chave: passo.chave, origem: passo.para, ouvintes, metro, sorteio: sortear() });
      const motivo = calado ? 'calado' : R.motivoParaNaoTocar({ volumeAqui, arquivos, volume });
      if (motivo) return { motivo };
      const indice = R.escolherVariacao(arquivos.length, sortear(), ultimas.get(passo.chave) ?? -1);
      ultimas.set(passo.chave, indice);
      return { src: arquivos[indice], volume: volume * (passo.parte || 1), pan, taxa: R.pitchDoSom(R.categoriaDoSom(passo.chave), sortear()), abafado: posicional && !ouvintes.some(ouvinte => enxerga(paredes, ouvinte, passo.para)) };
    }
    async function tocar(evento, passo) {
      const feito = conta(evento, passo);
      tocados.push({ chave: passo.chave, ...feito });
      if (tocados.length > 50) tocados.shift();
      if (feito.motivo || !abrir()) return;
      const quando = performance.now() + passo.t;
      const dados = await carregar(feito.src);
      // Ainda sem o clique que o navegador pede, ou o arquivo demorou: o som velho não toca depois.
      const falta = quando - performance.now();
      if (!dados || contexto.state !== 'running' || falta < -ATRASO_MAXIMO) return;
      const cat = R.categoriaDoSom(passo.chave);
      const nova = { categoria: passo.chave.split('.')[0], prioridade: cat.prioridade };
      const { entra, cortar } = R.abrirVoz([...vozes.values()], nova, celular ? R.TETO_DE_VOZES.celular : R.TETO_DE_VOZES.pc);
      for (const id of cortar) { const voz = vozes.get(id); vozes.delete(id); if (voz) voz.fonte.stop(); }
      if (!entra) return;
      const fonte = contexto.createBufferSource();
      fonte.buffer = dados;
      fonte.playbackRate.value = feito.taxa;
      const ganho = contexto.createGain();
      ganho.gain.value = feito.volume;
      let fim = fonte.connect(ganho);
      if (feito.abafado) { const filtro = contexto.createBiquadFilter(); filtro.type = 'lowpass'; filtro.frequency.value = ABAFADO; fim = fim.connect(filtro); }
      if (feito.pan && contexto.createStereoPanner) { const lado = contexto.createStereoPanner(); lado.pan.value = feito.pan; fim = fim.connect(lado); }
      entrada.gain.value = onde().volume;
      fim.connect(entrada);
      const id = proxima;
      proxima += 1;
      vozes.set(id, { id, ...nova, inicio: performance.now(), fonte });
      fonte.onended = () => vozes.delete(id);
      fonte.start(contexto.currentTime + Math.max(0, falta) / 1000);
    }
    return {
      conta, tocar, tocados,
      liberar() { if (abrir() && contexto.state === 'suspended') contexto.resume().catch(() => {}); },
      // Os primeiros de cada chave já baixados, para o primeiro tiro soar na hora.
      async aquecer(respiro = async () => {}) { if (!abrir()) return; for (const lista of Object.values(banco.sons)) { await respiro(); await carregar(lista[0]); } },
      parar() { for (const voz of vozes.values()) voz.fonte.stop(); vozes.clear(); }
    };
  }

  // O servidor já filtrou; aqui sai o que esta tela não mostra (o andar que não se olha, o Ver como). O tiro de quem não
  // está à vista perde a origem. null: nada a mostrar.
  function soOVisto(dados, visto) {
    const origem = dados.origem && visto(dados.origem.token) ? dados.origem : null;
    const alvos = dados.alvos.filter(alvo => visto(alvo.token));
    if (!origem && (!alvos.length || dados.fase === 'disparo')) return null;
    const mudou = alvos.length !== dados.alvos.length;
    return { ...dados, origem, alvos, area: mudou && !alvos.length ? null : dados.area };
  }
  // Os passos que valem aqui. O som não depende do nível (tem o volume dele); o som do disparo que já soou não repete.
  function passosDe(dados, C, { nivel, g, metros, fotossensivel = false, paredes = [] }) {
    if (dados.tipo) return passosDoOutro(dados, C, { nivel, g, metros, fotossensivel });
    const evento = window.mesaEfeitos.eventoDe(dados, C);
    // A coreografia conta em casas de 2 m: o quadrado de 1 m vira meia casa. O desenho usa o quadrado da cena.
    const casa = g * C.METROS_DA_CASA / (metros || 2);
    const tudo = C.roteiro(evento, { nivel: 'completo', casa });
    const vistos = C.pararNaParede(C.roteiro(evento, { nivel, fotossensivel, casa }), (de, ate) => window.mesaEfeitos.colidir(paredes, de, ate), { alcance: 3 * casa });
    // O disparo já soou enquanto o alvo decidia; o golpe não tem disparo, e soa agora.
    const doAtirador = passo => passo.passo === 'som' && Boolean(dados.origem) && passo.token === dados.origem.token;
    const repetido = dados.soou && C.roteiro({ ...evento, fase: 'disparo' }, { nivel: 'completo', casa }).some(doAtirador);
    const sons = tudo.filter(passo => passo.passo === 'som' && !(repetido && doAtirador(passo)));
    return { evento, desenho: vistos.filter(passo => passo.passo !== 'som' && passo.passo !== 'luz'), sons };
  }

  // O que não é ataque: a coreografia do sistema e os passos que faltam nela.
  function passosDoOutro(dados, C, { nivel, g, metros, fotossensivel }) {
    const evento = window.mesaEfeitos.eventoDoOutro(dados, C);
    const casa = g * C.METROS_DA_CASA / (metros || 2);
    const extras = window.mesaEfeitos.extrasDo(dados);
    const sons = [...C.roteiro(evento, { nivel: 'completo', casa }), ...extras].filter(passo => passo.passo === 'som');
    const desenho = [...C.roteiro(evento, { nivel, fotossensivel, casa }), ...C.filtrarPeloNivel(extras, { nivel, fotossensivel })].filter(passo => passo.passo !== 'som');
    return { evento, desenho, sons };
  }

  window.MesaEfeitosTela = { PECAS, palco, som, soOVisto, passosDe, nosTokens, nuvemNoChao };

  // ---------------- Na mesa ----------------
  const M = window.Mesa;
  if (!M) return;
  const { S, $, store, grade } = M;
  const PASTA = '/mesa-efeitos/';
  const NIVEIS = [['auto', 'Automático'], ['completo', 'Completos'], ['reduzido', 'Reduzidos'], ['texto', 'Só o texto'], ['nada', 'Desligados']];
  const P = palco();
  let C = null;
  let R = null;
  let SOM = null;
  let carregando = null;
  const calmo = () => window.mesaLuzTela.calmo();
  const escolha = () => { const valor = store.get('efeitos'); return NIVEIS.some(([id]) => id === valor) ? valor : 'auto'; };
  const volume = () => { const valor = store.get('som:efeitos'); const n = Number(valor); return valor !== null && Number.isFinite(n) ? entre(n, 0, 1) : 0.7; };
  const nivel = () => C.nivelDoNavegador('auto', escolha(), { celular: M.celular(), fotossensivel: calmo(), nucleos: navigator.hardwareConcurrency || 8 });
  const metro = () => grade().tamanho / (grade().metros || 2);
  const paredesDaBala = () => ((S.cena && S.cena.paredes) || []).filter(parede => window.mesaVisao.bloqueiaVista(parede));
  const onde = () => ({ ouvintes: M.quemOuve(), metro: metro(), paredes: (S.cena && S.cena.paredes) || [], volume: volume(), calado: M.somDaAba().calado });

  // As regras e o banco só vêm quando há combate ou o primeiro efeito: quem abre a mesa para ver a ficha não os baixa.
  function carregar() {
    if (!carregando) {
      carregando = Promise.all([import(`${PASTA}regras-coreografia.mjs`), import(`${PASTA}regras.mjs`), import(`${PASTA}regras-sons.mjs`), fetch(`${PASTA}sons/banco.json`).then(r => (r.ok ? r.json() : { sons: {} }))])
        .then(([coreografia, { textoNoToken }, sons, banco]) => {
          C = { ...coreografia, textoNoToken };
          R = sons;
          SOM = som({ R, banco, onde, enxerga: (paredes, de, ate) => window.mesaVisao.enxerga(paredes, de, ate, window.mesaSom.SOM), celular: M.celular() });
          // O navegador deixa tocar depois de um clique: se já houve, o som liga aqui; senão, no próximo.
          if (navigator.userActivation && navigator.userActivation.hasBeenActive) SOM.liberar();
          if (!M.celular() && volume() > 0) SOM.aquecer(() => new Promise(ocioso));
        }).catch(error => {
          // Sem conexão agora, o próximo efeito pede de novo; a mesa segue sem eles.
          carregando = null;
          console.warn('Mesa: os efeitos não carregaram', error);
        });
    }
    return carregando;
  }
  const liberar = () => { if (SOM) SOM.liberar(); };
  document.addEventListener('pointerdown', liberar, true);
  document.addEventListener('keydown', liberar, true);

  function tocar(dados) {
    const vistos = M.vistosAgora();
    // O Map dos tokens guarda os de todos os andares; o values() dá só os do andar que se olha.
    const naTela = new Set([...S.tokens.values()].map(token => token.id));
    const daqui = soOVisto(dados, id => naTela.has(id) && (!vistos || vistos.has(id)));
    if (!daqui) return;
    const { evento, desenho, sons } = passosDe(daqui, C, { nivel: nivel(), g: grade().tamanho, metros: grade().metros, fotossensivel: calmo(), paredes: paredesDaBala() });
    for (const passo of sons) SOM.tocar(evento, passo);
    P.comecar(evento, desenho, { g: grade().tamanho, agora: performance.now(), sorte: R.sorteador(`${evento.id}:${evento.fase}`), tech: Boolean(daqui.arma) && daqui.arma.classe2077 === 'tech' });
    M.redesenhar();
  }
  M.ao('efeito', async dados => {
    await carregar();
    if (C && S.cena && dados.cena === S.cena.id) tocar(dados);
  });
  const ocioso = fn => (window.requestIdleCallback ? window.requestIdleCallback(() => fn(), { timeout: 4000 }) : setTimeout(fn, 500));
  let marcado = false;
  let cenaDosEfeitos = null;
  const conferirCena = () => {
    const id = S.cena ? S.cena.id : null;
    if (id !== cenaDosEfeitos) { cenaDosEfeitos = id; P.limpar(); if (SOM) SOM.parar(); }
    // O começo do combate já é a hora mais cheia da página: os sons esperam ela sossegar. Um efeito antes disso os pede.
    if (S.combate && !carregando && !marcado) { marcado = true; setTimeout(() => ocioso(carregar), 1500); }
  };
  for (const evento of ['estado', 'cena', 'combate']) M.ao(evento, conferirCena);
  M.camada('chao', ({ ctx, agora, px }) => {
    for (const desenho of (S.cena && S.cena.desenhos) || []) if (desenho.nuvem) nuvemNoChao(ctx, desenho);
    P.desenhar(ctx, agora, px, true);
  });
  // O fogo se mexe devagar (uns 12 quadros por segundo): o mapa inteiro a 60, só por ele, pesaria.
  let proximoDoFogo = null;
  M.camada('tokens', ({ ctx, agora, px }) => {
    if ([...S.tokens.values()].some(token => token.fogo || token.eletrocucao)) {
      if (!C) carregar().then(() => { if (C) M.redesenhar(); });
      else {
        const vistos = M.vistosAgora();
        const tokens = [...S.tokens.values()].filter(token => !vistos || vistos.has(token.id));
        if (nosTokens(ctx, tokens, { agora, g: grade().tamanho, nivel: nivel() }) && !proximoDoFogo) proximoDoFogo = setTimeout(() => { proximoDoFogo = null; M.redesenhar(); }, 80);
      }
    }
    S.tremor = null;
    if (!P.vivos) return;
    P.desenhar(ctx, agora, px);
    S.tremor = P.tremor(agora, ponto => ponto.x >= S.vista.x && ponto.y >= S.vista.y && ponto.x <= S.vista.x + M.canvas.width / S.dpr * px && ponto.y <= S.vista.y + M.canvas.height / S.dpr * px);
    M.redesenhar();
  });

  // ---------------- Os controles (a aba Áudio) ----------------
  M.extras.audio = () => `<div class="bloco efeitos-config"><h3>Efeitos do combate</h3>
      <label class="canal-volume" title="O volume dos tiros, golpes e explosões: fica só neste aparelho"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg><input type="range" min="0" max="1" step="0.01" value="${volume()}" data-efeitos-volume aria-label="Volume dos efeitos"><output>${Math.round(volume() * 100)}%</output></label>
      <label class="efeitos-nivel">No mapa <select data-efeitos-nivel title="Só neste aparelho. O automático reduz no celular e para quem pediu menos movimento.">${NIVEIS.map(([id, nome]) => `<option value="${id}"${id === escolha() ? ' selected' : ''}>${nome}</option>`).join('')}</select></label>
    </div>`;
  $('#audio-painel').addEventListener('input', event => {
    if (!event.target.matches('[data-efeitos-volume]')) return;
    store.set('som:efeitos', event.target.value);
    event.target.nextElementSibling.textContent = `${Math.round(event.target.value * 100)}%`;
  });
  // Soltou o volume: um tiro de prova, para ouvir como ficou.
  $('#audio-painel').addEventListener('change', async event => {
    if (event.target.matches('[data-efeitos-nivel]')) { store.set('efeitos', event.target.value); if (event.target.value === 'nada') P.limpar(); }
    if (event.target.matches('[data-efeitos-volume]')) { await carregar(); if (SOM) { SOM.liberar(); SOM.tocar({ id: `prova${Date.now()}`, fase: 'desfecho' }, { chave: 'tiro.pistola', t: 60, para: null }); } }
  });
  // Para a prova no navegador: o que está vivo e o que tocou.
  M.efeitos = { carregar, tocar: dados => carregar().then(() => tocar(dados)), estado: () => ({ vivos: P.vivos, sons: SOM ? [...SOM.tocados] : [], nivel: C ? nivel() : null }) };
})();
