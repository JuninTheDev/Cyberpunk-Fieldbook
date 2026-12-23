// Os dados 3D no navegador (M28, onda 4): rolam por cima do mapa quando chega um cartão com rolagem, e param na face que o
// servidor rolou. Uma tela própria (o mapa não se redesenha por eles) e nenhuma biblioteca. Quem recebe o cartão vê os
// dados; enquanto rolam, o cartão novo fica embaçado no chat. Cada um escolhe, na aba Áudio, de quem ver.
(() => {
  'use strict';
  const D = window.mesaDados;
  const QUEM = [['todos', 'De todos'], ['meus', 'Só os meus'], ['nada', 'Desligados']];
  const CORES = { dano: '#e64539', contra: '#3a4650' };
  const TAMANHO = { 4: 1.05, 6: 1.12, 8: 1.05, 10: 1.05, 12: 1, 20: 1.02 };

  const rgb = cor => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(cor) || [0, 'd8', 'd2', 'b8']; return m.slice(1).map(v => parseInt(v, 16)); };
  const claro = ([r, g, b]) => (r * 0.299 + g * 0.587 + b * 0.114) / 255 > 0.55;
  const tom = (cor, luz) => 'rgb(' + cor.map(v => Math.round(Math.min(255, v * luz))).join(',') + ')';
  const LUZ = [-0.4, 0.5, 0.77];

  // Um dado: as faces viradas para quem olha, com a luz e o número. lado: o raio, em px.
  function desenharDado(ctx, { forma, numeros, cor, critico }, movimento, x, y, lado, parado) {
    const { pontas, faces } = D.solido(forma);
    const raio = lado * TAMANHO[forma] * (1 + movimento.alto * 0.45);
    const alto = movimento.alto * lado * 1.1;
    ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.45 - movimento.alto * 0.25) + ')';
    ctx.beginPath();
    ctx.ellipse(x + lado * 0.12 + alto * 0.3, y + lado * 0.3 + alto * 0.3, raio * 0.95, raio * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    const base = rgb(cor);
    const naTela = p => { const [px, py, pz] = D.aplicar(movimento.giro, p); const k = raio / (1 - pz * 0.12); return [x + px * k, y - alto - py * k]; };
    const vistas = pontas.map(naTela);
    if (parado && critico) {
      const brilho = ctx.createRadialGradient(x, y, raio * 0.7, x, y, raio * 1.6);
      brilho.addColorStop(0, critico === 'sucesso' ? 'rgba(248, 239, 2, .9)' : 'rgba(255, 49, 88, .9)');
      brilho.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = brilho;
      ctx.beginPath();
      ctx.arc(x, y, raio * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    faces.forEach((face, i) => {
      const cantos = face.pontas.map(n => vistas[n]);
      // De costas para quem olha: a volta dela na tela sai ao contrário.
      const area = cantos.reduce((s, [ax, ay], n) => { const [bx, by] = cantos[(n + 1) % cantos.length]; return s + ax * by - bx * ay; }, 0);
      if (area >= 0) return;
      const normal = D.aplicar(movimento.giro, face.normal);
      const luz = 0.5 + 0.62 * Math.max(0, normal[0] * LUZ[0] + normal[1] * LUZ[1] + normal[2] * LUZ[2]);
      ctx.beginPath();
      cantos.forEach(([cx, cy], n) => (n ? ctx.lineTo(cx, cy) : ctx.moveTo(cx, cy)));
      ctx.closePath();
      ctx.fillStyle = tom(base, luz);
      ctx.fill();
      ctx.strokeStyle = claro(base) ? 'rgba(10, 12, 14, .55)' : 'rgba(255, 255, 255, .5)';
      ctx.lineWidth = Math.max(1, lado * 0.035);
      ctx.lineJoin = 'round';
      ctx.stroke();
      // O número deitado na face: os eixos dela, na tela.
      const [ox, oy] = naTela(face.centro);
      const direita = [face.cima[1] * face.normal[2] - face.cima[2] * face.normal[1], face.cima[2] * face.normal[0] - face.cima[0] * face.normal[2], face.cima[0] * face.normal[1] - face.cima[1] * face.normal[0]];
      const [dx, dy] = naTela(face.centro.map((v, k) => v + direita[k] * 0.1)).map((v, k) => (v - [ox, oy][k]) * 10);
      const [bx, by] = naTela(face.centro.map((v, k) => v - face.cima[k] * 0.1)).map((v, k) => (v - [ox, oy][k]) * 10);
      const texto = String(numeros[i]) + (forma > 6 && (numeros[i] === 6 || numeros[i] === 9) ? '.' : '');
      ctx.save();
      ctx.transform(dx / 100, dy / 100, bx / 100, by / 100, ox, oy);
      ctx.font = '700 ' + Math.round(face.raio * (texto.length > 1 ? 105 : 130)) + 'px Oxanium, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = claro(base) ? '#0b0d0f' : '#ffffff';
      ctx.fillText(texto, 0, face.raio * 6);
      ctx.restore();
    });
  }

  // O palco: os lances vivos, cada um na sua fileira. area: { x0, y0, x1, y1 } livre no mapa.
  function palco({ area }) {
    let lances = [];
    function comecar({ id, dados, cor, agora }) {
      const sorte = D.sorteador(id);
      // Os que já pararam dão lugar; os que ainda rolam, não: este vai na fileira de baixo.
      lances = lances.filter(l => agora - l.inicio < D.paraEm(l.dados));
      let fileira = 0;
      while (lances.some(l => l.fileira === fileira)) fileira += 1;
      lances.push({ inicio: agora, fileira, dados: dados.map(dado => {
        const forma = D.formaDe(dado.faces);
        return { ...dado, forma, cor: CORES[dado.cor] || cor, numeros: D.numeros(dado.faces, dado.valor, D.solido(forma).faces.length), lance: D.lance(sorte) };
      }) });
    }
    // Devolve se ainda há dado na tela.
    function desenhar(ctx, agora) {
      lances = lances.filter(l => agora - l.inicio < D.acabaEm(l.dados));
      const { x0, y0, x1, y1 } = area();
      const lado = Math.min(34, Math.max(20, Math.min(x1 - x0, y1 - y0) * 0.05));
      const porFila = Math.max(1, Math.min(6, Math.floor((x1 - x0) / (lado * 2.7))));
      for (const l of lances) {
        const ms = agora - l.inicio;
        ctx.globalAlpha = Math.min(1, Math.max(0, (D.acabaEm(l.dados) - ms) / D.TEMPO.some));
        l.dados.forEach((dado, i) => {
          const movimento = D.emMovimento(D.solido(dado.forma).faces[0], dado.lance, ms - (dado.segundo ? D.TEMPO.segundo : 0));
          if (!movimento) return;
          const fila = Math.floor(i / porFila);
          const nesta = Math.min(porFila, l.dados.length - fila * porFila);
          const x = (x0 + x1) / 2 + (i % porFila - (nesta - 1) / 2) * lado * 2.7;
          const y = y0 + (y1 - y0) * 0.36 + (fila + l.fileira % 3 * 1.1) * lado * 2.7;
          desenharDado(ctx, dado, movimento, x + dado.lance.de[0] * (x1 - x0) * movimento.longe, y + dado.lance.de[1] * (y1 - y) * movimento.longe, lado, movimento.longe === 0);
        });
      }
      ctx.globalAlpha = 1;
      return lances.length > 0;
    }
    return { comecar, desenhar, limpar() { lances = []; }, get vivos() { return lances.length; } };
  }

  window.mesaDadosTela = { palco, desenharDado };
  const M = window.Mesa;
  if (!M) return;
  const { $, store } = M;
  const escolha = () => { const valor = store.get('dados3d'); return QUEM.some(([id]) => id === valor) ? valor : 'todos'; };
  const P = palco({ area: M.areaLivre });
  const tela = $('#dados-3d');
  const ctx = tela.getContext('2d');
  let girando = false;
  function quadro(agora) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [largura, altura] = [Math.round(M.canvas.clientWidth * dpr), Math.round(M.canvas.clientHeight * dpr)];
    if (tela.width !== largura || tela.height !== altura) { tela.width = largura; tela.height = altura; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, largura, altura);
    girando = P.desenhar(ctx, agora);
    tela.hidden = !girando;
    if (girando) requestAnimationFrame(quadro);
  }

  // O som: batidas curtas de plástico na mesa, feitas aqui (nenhum arquivo), no volume dos efeitos do combate.
  let contexto = null;
  function batidas(dados, sorte) {
    const guardado = store.get('som:efeitos');
    const volume = guardado === null || !Number.isFinite(Number(guardado)) ? 0.7 : Math.min(1, Math.max(0, Number(guardado)));
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!volume || !Contexto || M.somDaAba().calado || !(navigator.userActivation && navigator.userActivation.hasBeenActive)) return;
    contexto = contexto || new Contexto();
    if (contexto.state === 'suspended') contexto.resume().catch(() => {});
    dados.slice(0, 5).forEach(dado => [0.2, 0.6, 0.85].forEach((em, n) => {
      const quando = contexto.currentTime + ((dado.segundo ? D.TEMPO.segundo : 0) + D.TEMPO.rola * (em + sorte() * 0.06)) / 1000;
      const buffer = contexto.createBuffer(1, Math.round(contexto.sampleRate * 0.03), contexto.sampleRate);
      const onda = buffer.getChannelData(0);
      for (let i = 0; i < onda.length; i += 1) onda[i] = (Math.random() * 2 - 1) * (1 - i / onda.length) ** 6;
      const fonte = contexto.createBufferSource();
      fonte.buffer = buffer;
      const filtro = contexto.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.frequency.value = 1500 + sorte() * 1400;
      filtro.Q.value = 2.5;
      const ganho = contexto.createGain();
      ganho.gain.value = volume * [0.55, 0.35, 0.2][n];
      fonte.connect(filtro).connect(ganho).connect(contexto.destination);
      fonte.start(quando);
    }));
  }

  // O que o chat pede (mesa.js): rola o que o cartão tem de novo e devolve em quantos ms tudo para (0: nada rolou). antes: o
  // cartão como estava. Aba escondida ou menos movimento no aparelho: nada.
  M.ganchos.dados = (entrada, antes = null) => {
    const quem = escolha();
    if (quem === 'nada' || (quem === 'meus' && !entrada.autor.meu) || document.hidden || window.mesaLuzTela.calmo()) return 0;
    const dados = D.dadosNovos(entrada, antes);
    if (!dados.length) return 0;
    P.comecar({ id: entrada.id + ':' + dados[0].chave, dados, cor: entrada.autor.cor, agora: performance.now() });
    batidas(dados, D.sorteador(entrada.id));
    if (!girando) { girando = true; requestAnimationFrame(quadro); }
    return D.paraEm(dados);
  };

  const doAudio = M.extras.audio;
  M.extras.audio = () => (doAudio ? doAudio() : '') + '<div class="bloco efeitos-config"><h3>Dados 3D</h3><label class="efeitos-nivel">Ver rolar <select data-dados-3d title="Só neste aparelho. O som usa o volume dos efeitos do combate.">'
    + QUEM.map(([id, nome]) => '<option value="' + id + '"' + (id === escolha() ? ' selected' : '') + '>' + nome + '</option>').join('') + '</select></label></div>';
  $('#audio-painel').addEventListener('change', event => {
    if (!event.target.matches('[data-dados-3d]')) return;
    store.set('dados3d', event.target.value);
    if (event.target.value === 'nada') P.limpar();
  });
  M.dados3d = { palco: P };
})();
