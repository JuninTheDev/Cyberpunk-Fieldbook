// As janelas da mesa da wiki (como as do Foundry): a ficha, a ficha do NPC e o item abrem numa janela por cima do mapa,
// que se arrasta pelo título, muda de tamanho pelo canto, minimiza (o – ou o duplo clique no título), vem para a frente
// com o clique e fecha no × ou no Esc. Várias ao mesmo tempo; a mesma coisa de novo traz a janela que já está aberta.
// Cada tipo lembra o lugar e o tamanho no aparelho. No celular, a janela ocupa a tela, sem arrastar.
// As contas (encaixar na área, onde a nova abre) valem também no Node, para o teste (mesa-janelas.test.js).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MesaJanelas = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const MINIMO = { largura: 280, altura: 160 };
  const CASCATA = 28;
  const MAXIMO = 8;

  // A caixa inteira dentro da área: encolhe até caber (não abaixo do mínimo) e encosta na borda que passou.
  function encaixar(caixa, area) {
    const largura = Math.max(MINIMO.largura, Math.min(Number(caixa.largura) || MINIMO.largura, area.largura));
    const altura = Math.max(MINIMO.altura, Math.min(Number(caixa.altura) || MINIMO.altura, area.altura));
    const x = Math.min(Math.max(Number(caixa.x) || 0, 0), Math.max(0, area.largura - largura));
    const y = Math.min(Math.max(Number(caixa.y) || 0, 0), Math.max(0, area.altura - altura));
    return { x: Math.round(x), y: Math.round(y), largura: Math.round(largura), altura: Math.round(altura) };
  }

  // Onde a nova abre: no lugar lembrado do tipo; sem ele, no meio, um pouco para cima. Uma já aberta no mesmo lugar
  // empurra a nova 28 px para baixo e para a direita (em cascata), para as duas ficarem à vista.
  function ondeAbrir({ lembrada = null, tamanho, area, ocupadas = [] }) {
    const base = lembrada && Number.isFinite(Number(lembrada.x)) && Number.isFinite(Number(lembrada.y))
      ? { largura: lembrada.largura || tamanho.largura, altura: lembrada.altura || tamanho.altura, x: lembrada.x, y: lembrada.y }
      : { ...tamanho, x: (area.largura - tamanho.largura) / 2, y: Math.max(0, (area.altura - tamanho.altura) / 3) };
    let caixa = encaixar(base, area);
    const ocupado = alvo => ocupadas.some(outra => Math.abs(outra.x - alvo.x) < 8 && Math.abs(outra.y - alvo.y) < 8);
    for (let passo = 1; passo <= MAXIMO && ocupado(caixa); passo += 1) {
      const proxima = encaixar({ ...caixa, x: base.x + CASCATA * passo, y: base.y + CASCATA * passo }, area);
      // Encostou no canto: volta ao alto, à esquerda, e continua a cascata de lá.
      caixa = ocupado(proxima) && proxima.x === caixa.x && proxima.y === caixa.y ? encaixar({ ...caixa, x: CASCATA * passo, y: CASCATA * passo }, area) : proxima;
    }
    return caixa;
  }

  // O lugar lembrado (o texto guardado no aparelho); o que não for número não vale.
  function lerLembrada(texto) {
    try {
      const dado = JSON.parse(texto || 'null');
      if (!dado || typeof dado !== 'object') return null;
      const caixa = {};
      for (const campo of ['x', 'y', 'largura', 'altura']) {
        const valor = Number(dado[campo]);
        if (!Number.isFinite(valor)) return null;
        caixa[campo] = Math.round(valor);
      }
      return caixa;
    } catch { return null; }
  }

  // ---------------- Na página ----------------
  // camada: o lugar das janelas (por cima do mapa, à esquerda da barra); store: o do aparelho (get e set); celular():
  // a tela estreita; aoFechar(chave): a página esquece o que guardava da janela.
  function gerente({ camada, store, celular = () => false, aoFechar = () => {} }) {
    const abertas = new Map();
    let ordem = 10;
    const area = () => ({ largura: camada.clientWidth, altura: camada.clientHeight });
    const caixaDe = el => ({ x: el.offsetLeft, y: el.offsetTop, largura: el.offsetWidth, altura: el.offsetHeight });
    const colocar = (el, caixa) => Object.assign(el.style, { left: `${caixa.x}px`, top: `${caixa.y}px`, width: `${caixa.largura}px`, height: `${caixa.altura}px` });

    function frente(el) {
      ordem += 1;
      el.style.zIndex = String(ordem);
      for (const janela of abertas.values()) janela.el.classList.toggle('na-frente', janela.el === el);
    }
    function guardar(janela) {
      if (celular() || janela.el.classList.contains('minimizada')) return;
      store.set(`janela:${janela.tipo}`, JSON.stringify(caixaDe(janela.el)));
    }
    function minimizar(chave, minimizada) {
      const janela = abertas.get(chave);
      if (!janela) return;
      const agora = minimizada ?? !janela.el.classList.contains('minimizada');
      if (agora) { janela.altura = janela.el.offsetHeight; janela.el.style.height = ''; } else if (janela.altura) janela.el.style.height = `${janela.altura}px`;
      janela.el.classList.toggle('minimizada', agora);
      janela.el.querySelector('[data-janela="minimizar"]').setAttribute('aria-expanded', String(!agora));
    }
    function fechar(chave) {
      const janela = abertas.get(chave);
      if (!janela) return;
      guardar(janela);
      if (janela.observador) janela.observador.disconnect();
      janela.el.remove();
      abertas.delete(chave);
      aoFechar(chave);
    }

    // Arrastar pela alça (o título): a janela vai junto, sem sair da área; solta, lembra o lugar.
    // seletor: só começa ali dentro (a alça que a página redesenha).
    function arrastavel(el, alca, aoSoltar = () => {}, seletor = '') {
      alca.addEventListener('pointerdown', event => {
        if (event.button !== 0 || celular() || event.target.closest('button, input, select, a') || (seletor && !event.target.closest(seletor))) return;
        event.preventDefault();
        // Pelo retângulo na tela (o offsetLeft não conta o transform das janelas antigas).
        const r = el.getBoundingClientRect();
        const pai = (el.offsetParent || document.body).getBoundingClientRect();
        const inicio = { x: event.clientX, y: event.clientY, caixa: { x: r.left - pai.left, y: r.top - pai.top, largura: r.width, altura: r.height } };
        // As janelas antigas (a nota, o NPC…) ficavam no meio com o transform: daqui em diante, pelo left e top.
        if (getComputedStyle(el).transform !== 'none') { el.style.transform = 'none'; Object.assign(el.style, { left: `${inicio.caixa.x}px`, top: `${inicio.caixa.y}px` }); }
        alca.setPointerCapture(event.pointerId);
        el.classList.add('arrastando');
        const mover = evento => {
          const dentro = { largura: el.offsetParent ? el.offsetParent.clientWidth : innerWidth, altura: el.offsetParent ? el.offsetParent.clientHeight : innerHeight };
          const caixa = encaixar({ ...inicio.caixa, x: inicio.caixa.x + evento.clientX - inicio.x, y: inicio.caixa.y + evento.clientY - inicio.y }, dentro);
          Object.assign(el.style, { left: `${caixa.x}px`, top: `${caixa.y}px` });
        };
        const soltar = () => {
          alca.removeEventListener('pointermove', mover);
          alca.removeEventListener('pointerup', soltar);
          alca.removeEventListener('pointercancel', soltar);
          el.classList.remove('arrastando');
          aoSoltar();
        };
        alca.addEventListener('pointermove', mover);
        alca.addEventListener('pointerup', soltar);
        alca.addEventListener('pointercancel', soltar);
      });
    }

    // abrir: a chave diz o que é (ficha:<id>, item:<ficha>:<item>, npc:<id>); o tipo, o que divide o lugar lembrado.
    // Devolve { el, corpo, nova }: a página desenha no corpo.
    function abrir({ chave, tipo, titulo, largura = 560, altura = 520, classe = '', cor = '' }) {
      const ja = abertas.get(chave);
      if (ja) { minimizar(chave, false); frente(ja.el); return { el: ja.el, corpo: ja.corpo, nova: false }; }
      if (abertas.size >= MAXIMO) fechar(abertas.keys().next().value);
      const el = document.createElement('section');
      el.className = `janela${classe ? ` ${classe}` : ''}`;
      el.setAttribute('role', 'dialog');
      el.dataset.chave = chave;
      el.dataset.tipo = tipo;
      if (cor) el.style.setProperty('--cor', cor);
      el.innerHTML = `<header class="janela-topo" title="Arraste para mover · duplo clique minimiza"><h2 class="janela-titulo"></h2>
          <button type="button" class="janela-botao" data-janela="minimizar" aria-expanded="true" title="Minimizar" aria-label="Minimizar">–</button>
          <button type="button" class="janela-botao" data-janela="fechar" title="Fechar (Esc)" aria-label="Fechar">×</button></header>
        <div class="janela-corpo"></div>`;
      el.querySelector('.janela-titulo').textContent = titulo;
      el.setAttribute('aria-label', titulo);
      const janela = { el, tipo, corpo: el.querySelector('.janela-corpo'), altura: 0, observador: null };
      const lembrada = lerLembrada(store.get(`janela:${tipo}`));
      const caixa = ondeAbrir({ lembrada, tamanho: { largura, altura }, area: area(), ocupadas: [...abertas.values()].map(outra => caixaDe(outra.el)) });
      if (!celular()) colocar(el, caixa);
      camada.append(el);
      abertas.set(chave, janela);
      frente(el);
      const topo = el.querySelector('.janela-topo');
      arrastavel(el, topo, () => guardar(janela));
      topo.addEventListener('dblclick', event => { if (!event.target.closest('button')) minimizar(chave); });
      el.addEventListener('pointerdown', () => frente(el), true);
      el.addEventListener('click', event => {
        const botao = event.target.closest('[data-janela]');
        if (!botao || botao.closest('.janela') !== el) return;
        if (botao.dataset.janela === 'fechar') fechar(chave);
        if (botao.dataset.janela === 'minimizar') minimizar(chave);
      });
      // Mudou de tamanho pelo canto: lembra (um pouco depois, quando a mão para).
      if (typeof ResizeObserver === 'function') {
        let espera = null;
        janela.observador = new ResizeObserver(() => { clearTimeout(espera); espera = setTimeout(() => guardar(janela), 250); });
        janela.observador.observe(el);
      }
      return { el, corpo: janela.corpo, nova: true };
    }

    // O Esc fecha a da frente (a de z-index maior); devolve se fechou alguma.
    function fecharDaFrente() {
      let frenteDe = null;
      for (const [chave, janela] of abertas) if (!frenteDe || Number(janela.el.style.zIndex) > Number(abertas.get(frenteDe).el.style.zIndex)) frenteDe = chave;
      if (!frenteDe) return false;
      fechar(frenteDe);
      return true;
    }
    // A tela mudou de tamanho: as janelas voltam para dentro.
    function reencaixar() {
      if (celular()) return;
      for (const janela of abertas.values()) if (!janela.el.classList.contains('minimizada')) colocar(janela.el, encaixar(caixaDe(janela.el), area()));
    }

    return {
      abrir, fechar, minimizar, frente, fecharDaFrente, reencaixar, arrastavel,
      aberta: chave => (abertas.has(chave) ? { el: abertas.get(chave).el, corpo: abertas.get(chave).corpo } : null),
      chaves: () => [...abertas.keys()],
      titulo: (chave, texto) => { const janela = abertas.get(chave); if (janela) { janela.el.querySelector('.janela-titulo').textContent = texto; janela.el.setAttribute('aria-label', texto); } }
    };
  }

  return { MINIMO, CASCATA, MAXIMO, encaixar, ondeAbrir, lerLembrada, gerente };
});
