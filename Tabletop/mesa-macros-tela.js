// A barra de atalhos na página (M28, onda 5): os lugares 1 a 9 acima do Painel Tático, as teclas, o editor (botão direito) e
// arrastar para trocar de lugar. Segue quem está no painel, e fica neste aparelho, como as perícias favoritas. No celular,
// não aparece (o dock faz isso). Aqui mora também a escolha da interface que esmaece (o CSS faz o resto).
(() => {
  'use strict';
  const K = window.mesaMacros;
  const M = window.Mesa;
  if (!M) return;
  const { S, $, esc, op, store, tecla } = M;
  const barra = $('#macros');
  const editor = $('#macro-editor');
  let d = null;
  let lista = [];
  let html = '';
  let topoAntes = 0;
  let arrastado = null;
  let editando = null;

  // Quando ela aparece. Em "Quando ajuda" (o padrão), no combate ou com um token escolhido: explorando, a tela fica com
  // poucos controles (a meta do cenário mesa-r2-onda3: até 20 para o mestre e 15 para a jogadora).
  const QUANDO = [['ajuda', 'Quando ajuda'], ['sempre', 'Sempre'], ['nunca', 'Nunca']];
  const quando = () => { const valor = store.get('tela:macros'); return QUANDO.some(([id]) => id === valor) ? valor : 'ajuda'; };
  const ajuda = () => Boolean(S.combate || (d && d.token && (d.token.id === S.selecionado || d.token.id === S.painel.fixo)));
  const ligada = () => !M.celular() && Boolean(S.eu && S.cena) && (quando() === 'sempre' || (quando() === 'ajuda' && ajuda()));
  const chave = () => 'macros:' + K.chaveDe(d);
  const guardar = nova => { store.set(chave(), JSON.stringify(nova)); desenhar(); };

  function desenhar() {
    d = M.noPainel();
    lista = K.ler(store.get(chave()), d, d ? M.favoritasDe(K.chaveDe(d)) : []);
    barra.hidden = !ligada();
    const nova = lista.slice(0, K.visiveis(lista)).map((macro, i) => {
      if (!macro) return '<button type="button" class="vago" data-lugar="' + i + '" title="Pôr um atalho na tecla ' + (i + 1) + '" aria-label="Lugar ' + (i + 1) + ', vago: pôr um atalho">+</button>';
      const m = K.mostrar(macro, d);
      const dica = m.dica + (m.parado ? ' · ' + m.parado : '') + ' · tecla ' + (i + 1) + ' · botão direito: trocar';
      return '<button type="button" draggable="true" class="' + m.classe + (m.parado ? ' parado' : '') + '" data-lugar="' + i + '" title="' + esc(dica) + '" aria-label="' + esc((i + 1) + ': ' + m.dica) + '"' + (m.parado ? ' aria-disabled="true"' : '') + '><kbd>' + (i + 1) + '</kbd><small>' + esc(m.valor) + '</small><span>' + esc(m.nome) + '</span></button>';
    }).join('');
    // Só mexe na página quando muda: o painel se redesenha a cada passo de um token.
    if (nova !== html) {
      const foco = barra.contains(document.activeElement) ? document.activeElement.dataset.lugar : null;
      barra.innerHTML = html = nova;
      const volta = foco !== null && barra.querySelector('[data-lugar="' + foco + '"]');
      if (volta) volta.focus();
    }
  }

  // Acima do painel (ou na base, sem ele), no meio da área livre. O que fica por cima (os itens ao alcance, a defesa) sobe.
  M.ganchos.macros = ({ topo = 0, meio = null } = {}) => {
    desenhar();
    if (editando && editando.chave !== chave()) fecharEditor();
    if (!barra.hidden) {
      const tela = M.canvas.getBoundingClientRect();
      const lado = (seletor, borda, reserva) => { const el = $(seletor); return el && el.offsetParent ? el.getBoundingClientRect()[borda] - tela.left : reserva; };
      const x0 = lado('#ferramentas', 'right', 0) + 8;
      const x1 = Math.min(lado('#painel', 'left', tela.width), lado('#zoom', 'left', tela.width)) - 8;
      const baixo = topo + (topo ? 6 : 12);
      barra.style.maxWidth = Math.max(200, x1 - x0) + 'px';
      barra.style.bottom = baixo + 'px';
      const metade = barra.offsetWidth / 2;
      barra.style.left = Math.round(Math.max(x0 + metade, Math.min(meio === null ? (x0 + x1) / 2 : meio, x1 - metade))) + 'px';
      topo = baixo + barra.offsetHeight;
      document.body.style.setProperty('--painel-topo', topo + 'px');
    }
    // A cena inteira continua no que sobra, enquanto ninguém mexeu na vista.
    const mudou = Math.abs(topo - topoAntes) > 4;
    topoAntes = topo;
    if (mudou && S.enquadrada) { M.enquadrar(); M.redesenhar(); }
  };
  M.obstaculo('#macros', 'base');

  function usar(lugar) {
    const macro = lista[lugar];
    if (!macro) return;
    const m = K.mostrar(macro, d);
    if (m.parado) { M.aviso(m.dica + ': ' + m.parado.toLowerCase() + '.'); return; }
    if (m.acao === 'frase') op('chat', { texto: m.dados.texto, para: 'todos' }).catch(() => {});
    else M.fazerDoPainel(d || { origem: {} }, m.acao, m.dados);
    const botao = barra.querySelector('[data-lugar="' + lugar + '"]');
    if (botao) { botao.classList.add('usou'); setTimeout(() => botao.classList.remove('usou'), 200); }
  }
  for (let n = 1; n <= K.LUGARES; n += 1) {
    tecla(String(n), event => {
      if (barra.hidden || !barra.offsetParent || M.$$('.sobreposto').some(item => !item.hidden)) return false;
      if (!event.repeat) usar(n - 1);
      return true;
    });
  }

  // ---------------- O editor ----------------
  function fecharEditor() { if (!editando) return; const { lugar } = editando; editando = null; editor.hidden = true; const botao = barra.querySelector('[data-lugar="' + lugar + '"]'); if (botao) botao.focus(); }
  const mostrarCampo = () => {
    const qual = editor.elements.oque.value;
    for (const campo of editor.querySelectorAll('[data-campo]')) campo.hidden = campo.dataset.campo !== qual;
  };
  function abrirEditor(lugar) {
    const atual = lista[lugar];
    editando = { lugar, chave: chave() };
    const igual = macro => Boolean(atual) && JSON.stringify(macro) === JSON.stringify(atual);
    const grupos = K.opcoes(d);
    const naLista = grupos.some(([, itens]) => itens.some(([macro]) => igual(macro)));
    const solto = atual && (atual.tipo === 'dados' || atual.tipo === 'frase') ? atual.tipo : '';
    const guardado = atual && !solto && !naLista ? '<option value="' + esc(JSON.stringify(atual)) + '" selected>' + esc(K.mostrar(atual, d).dica) + '</option>' : '';
    editor.innerHTML = '<h3>Tecla ' + (lugar + 1) + (d ? ' · ' + esc(d.nome) : '') + '</h3><label class="campo">O que faz <select name="oque">' + guardado
      + grupos.map(([titulo, itens]) => '<optgroup label="' + esc(titulo) + '">' + itens.map(([macro, nome]) => '<option value="' + esc(JSON.stringify(macro)) + '"' + (igual(macro) ? ' selected' : '') + '>' + esc((macro.tipo === 'recarregar' ? '↻ ' : '') + nome) + '</option>').join('') + '</optgroup>').join('')
      + '<optgroup label="Outros"><option value="dados"' + (solto === 'dados' ? ' selected' : '') + '>Rolar dados…</option><option value="frase"' + (solto === 'frase' ? ' selected' : '') + '>Dizer uma frase no chat…</option></optgroup></select></label>'
      + '<label class="campo" data-campo="dados">Dados <input name="expressao" type="text" maxlength="12" placeholder="2d6+3" value="' + esc(solto === 'dados' ? atual.expressao : '') + '"></label>'
      + '<label class="campo" data-campo="frase">Frase <input name="texto" type="text" maxlength="300" value="' + esc(solto === 'frase' ? atual.texto : '') + '"></label>'
      + '<div class="acoes"><button class="botao pequeno" type="submit">Guardar</button>' + (atual ? '<button class="link" type="button" data-macro="tirar">Tirar</button>' : '') + '<button class="link" type="button" data-macro="padrao" title="As armas à mão e as perícias favoritas">Barra padrão</button></div>';
    editor.hidden = false;
    const botao = barra.querySelector('[data-lugar="' + lugar + '"]').getBoundingClientRect();
    const tela = M.canvas.getBoundingClientRect();
    editor.style.left = Math.max(150, Math.min(botao.left + botao.width / 2 - tela.left, tela.width - 150)) + 'px';
    editor.style.bottom = tela.bottom - botao.top + 8 + 'px';
    mostrarCampo();
    editor.elements.oque.focus();
  }
  editor.addEventListener('change', event => { if (event.target.name === 'oque') mostrarCampo(); });
  editor.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); fecharEditor(); } });
  editor.addEventListener('submit', event => {
    event.preventDefault();
    const { oque, expressao, texto } = editor.elements;
    const macro = K.conferir(oque.value === 'dados' ? { tipo: 'dados', expressao: expressao.value } : oque.value === 'frase' ? { tipo: 'frase', texto: texto.value } : JSON.parse(oque.value));
    if (!macro) { M.aviso(oque.value === 'dados' ? 'Use o formato NdM, como 3d6 ou 1d10+2.' : 'Escreva a frase.', 'erro'); return; }
    guardar(K.por(lista, editando.lugar, macro));
    reposicionar();
    fecharEditor();
  });
  editor.addEventListener('click', event => {
    const acao = event.target.dataset.macro;
    if (!acao) return;
    if (acao === 'tirar') guardar(K.por(lista, editando.lugar, null));
    if (acao === 'padrao') { store.tirar(chave()); desenhar(); }
    reposicionar();
    fecharEditor();
  });
  document.addEventListener('pointerdown', event => { if (editando && !event.target.closest('#macro-editor')) fecharEditor(); });
  // O tamanho da barra mudou: o painel refaz a conta e chama o gancho.
  const reposicionar = () => window.dispatchEvent(new Event('resize'));

  // ---------------- O mouse ----------------
  const lugarDe = event => { const botao = event.target.closest('[data-lugar]'); return botao ? Number(botao.dataset.lugar) : null; };
  barra.addEventListener('click', event => { const lugar = lugarDe(event); if (lugar === null) return; if (lista[lugar]) usar(lugar); else abrirEditor(lugar); });
  barra.addEventListener('contextmenu', event => { event.preventDefault(); const lugar = lugarDe(event); if (lugar !== null) abrirEditor(lugar); });
  const semAlvo = () => { for (const item of barra.querySelectorAll('.alvo')) item.classList.remove('alvo'); };
  barra.addEventListener('dragstart', event => { arrastado = lugarDe(event); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', ''); });
  barra.addEventListener('dragover', event => { const lugar = lugarDe(event); if (arrastado === null || lugar === null) return; event.preventDefault(); semAlvo(); event.target.closest('[data-lugar]').classList.add('alvo'); });
  barra.addEventListener('dragend', () => { arrastado = null; semAlvo(); });
  barra.addEventListener('drop', event => {
    const lugar = lugarDe(event);
    if (arrastado === null || lugar === null) return;
    event.preventDefault();
    if (lugar !== arrastado) guardar(K.trocar(lista, arrastado, lugar));
    semAlvo();
    reposicionar();
  });

  // ---------------- ≡ › Tela: a barra e a interface que esmaece ----------------
  const NIVEIS = [['nao', 'Não'], ['pouco', 'Um pouco'], ['muito', 'Bastante']];
  const nivel = () => { const valor = store.get('tela:esmaece'); return NIVEIS.some(([id]) => id === valor) ? valor : 'pouco'; };
  $('#tela-padrao').insertAdjacentHTML('beforebegin', '<label class="tela-escolha so-mouse" title="Quando ajuda: no combate ou com um token escolhido."><span>Atalhos (1 a 9)</span><select data-macros-ver>' + QUANDO.map(([id, nome]) => '<option value="' + id + '">' + nome + '</option>').join('') + '</select></label>'
    + '<label class="tela-escolha so-mouse" title="Sem o mouse em cima, as ferramentas, o painel e os atalhos ficam mais apagados. O chat, nunca; o painel, não na sua vez."><span>Esmaecer as bordas</span><select data-esmaece>' + NIVEIS.map(([id, nome]) => '<option value="' + id + '">' + nome + '</option>').join('') + '</select></label>');
  const ver = $('[data-macros-ver]');
  const esmaece = $('[data-esmaece]');
  function aplicar() {
    for (const [id] of NIVEIS) document.body.classList.toggle('esmaece-' + id, id === nivel());
    ver.value = quando();
    esmaece.value = nivel();
    reposicionar();
  }
  ver.addEventListener('change', () => { store.set('tela:macros', ver.value); aplicar(); });
  esmaece.addEventListener('change', () => { store.set('tela:esmaece', esmaece.value); aplicar(); });
  $('#tela-padrao').addEventListener('click', () => { store.tirar('tela:macros'); store.tirar('tela:esmaece'); aplicar(); });
  window.addEventListener('resize', () => { if (!S.painel.mostra) M.ganchos.macros(); });
  aplicar();
})();
