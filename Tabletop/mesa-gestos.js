// Os gestos da mesa, como no Foundry: escolher vários tokens (o retângulo, Shift), mover, esconder e apagar juntos, copiar e
// colar, desfazer, o menu do token (botão direito, ou segurar o dedo), as condições, a pausa, a tela limpa e os atalhos.
// Liga-se ao mapa pelos ganchos e pelas camadas do mesa.js. Só mostra o que a pessoa pode fazer; quem confere é o servidor
// (mesa-gestos-servidor.js).
(() => {
  const { S, $, $$, esc, gm, op, aviso, redesenhar, grade, canvas, ao, camada, ganchos } = window.Mesa;
  const M = window.Mesa;
  const MC = window.MesaCondicoes;
  const palco = $('#palco');
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const nada = () => {};
  // Duas partes na mesma tecla (o Espaço marca uma parada durante o arrasto): a última registrada vem antes, e a que devolve
  // false passa para a outra.
  const tecla = M.tecla = (combinacao, fn) => { const antes = M.teclas.get(combinacao); M.teclas.set(combinacao, antes ? event => (fn(event) === false ? antes(event) : true) : fn); };

  // ---------------- A escolha ----------------
  // S.selecionados é o conjunto; S.selecionado, o principal (o HUD, o cartão e o painel são dele).
  const escolhidos = () => [...S.selecionados].map(id => S.tokens.get(id)).filter(Boolean);
  let trocando = false;
  function escolher(ids, principal = ids[ids.length - 1]) {
    const lista = [...new Set(ids)].filter(id => S.tokens.has(id));
    S.selecionados = new Set(lista);
    trocando = true;
    M.selecionar(lista.includes(principal) ? principal : lista[lista.length - 1] || null);
    trocando = false;
  }
  ao('selecao', () => { if (!trocando) S.selecionados = new Set(S.selecionado ? [S.selecionado] : []); fecharMenu(); });
  ao('token.sumir', ({ id }) => { if (S.selecionados.delete(id) && !S.selecionado && S.selecionados.size) escolher([...S.selecionados]); });
  const conferirEscolha = () => { const ficam = [...S.selecionados].filter(id => S.tokens.has(id)); if (ficam.length !== S.selecionados.size || (ficam.length && !S.selecionado)) escolher(ficam, S.selecionado); };
  ao('cena', conferirEscolha);
  ao('estado', conferirEscolha);

  // Shift+clique soma e tira. Num token que já está entre os escolhidos, o clique segura o grupo (para arrastar todos); se
  // soltar sem mover, fica só ele.
  let aoSoltar = null;
  ganchos.apertarToken = (token, event) => {
    aoSoltar = null;
    const dentro = S.selecionados.has(token.id);
    if (event.shiftKey && (gm() || token.meu)) {
      if (dentro && S.selecionados.size > 1) aoSoltar = () => escolher([...S.selecionados].filter(id => id !== token.id));
      else if (!dentro) escolher([...escolhidos().filter(item => gm() || item.meu).map(item => item.id), token.id]);
      return true;
    }
    if (!dentro || S.selecionados.size < 2) return false;
    escolher([...S.selecionados], token.id);
    aoSoltar = () => M.selecionar(token.id);
    return true;
  };
  ganchos.clicarToken = () => { const fazer = aoSoltar; aoSoltar = null; if (fazer) fazer(); };

  // O retângulo: entram os tokens com o centro dentro dele (o jogador, só os dele).
  let laco = null;
  ganchos.laco = (inicio, fim, { fim: acabou = false, cancelar = false, somar = false } = {}) => {
    laco = { x0: Math.min(inicio.x, fim.x), y0: Math.min(inicio.y, fim.y), x1: Math.max(inicio.x, fim.x), y1: Math.max(inicio.y, fim.y) };
    if (acabou) {
      const r = laco;
      laco = null;
      if (!cancelar) escolher([...(somar ? S.selecionados : []), ...[...S.tokens.values()].filter(token => (gm() || token.meu) && token.vx >= r.x0 && token.vx <= r.x1 && token.vy >= r.y0 && token.vy <= r.y1).map(token => token.id)]);
    }
    redesenhar();
  };

  // ---------------- Mover juntos ----------------
  function moverJuntos(dx, dy) {
    const vao = escolhidos().filter(token => M.podeMover(token) && !token.dentro);
    if (!vao.length || (!dx && !dy)) return;
    const antes = new Map(vao.map(token => [token.id, { x: token.x, y: token.y }]));
    const tokens = vao.map(token => ({ token: token.id, ...M.dentro({ x: token.x + dx, y: token.y + dy }) }));
    // Já mostra no lugar novo; o que o servidor recusar volta.
    for (const { token: id, x, y } of tokens) Object.assign(S.tokens.get(id), { x, y });
    const voltar = ids => { for (const id of ids) { const token = S.tokens.get(id); if (token) Object.assign(token, antes.get(id)); } redesenhar(); };
    redesenhar();
    op('tokens.mover', { tokens }).then(({ resultado }) => {
      const { recusados = [] } = resultado;
      if (!recusados.length) return;
      voltar(recusados.map(item => item.token).filter(id => antes.has(id)));
      aviso(`${plural(recusados.length, 'token não andou', 'tokens não andaram')}: ${recusados[0].erro}`, 'erro');
    }).catch(() => voltar(antes.keys()));
  }
  ganchos.soltarToken = (token, alvo) => {
    if (S.selecionados.size < 2 || !S.selecionados.has(token.id)) return false;
    moverJuntos(alvo.x - token.x, alvo.y - token.y);
    return true;
  };
  for (const [seta, [x, y]] of Object.entries({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] })) {
    // Um só: o mesa.js move (com a conferência da parede na hora).
    tecla(seta, () => { if (S.selecionados.size < 2 || S.arrasto) return false; moverJuntos(x * grade().tamanho, y * grade().tamanho); return true; });
  }

  // ---------------- No mapa ----------------
  // Os anéis dos outros escolhidos (o do principal é do mesa-token-tela.js).
  camada('tokens', ({ ctx, px }) => {
    for (const token of escolhidos()) {
      if (token.id === S.selecionado) continue;
      // Ciano, como o anel do escolhido (o amarelo é da vez).
      ctx.strokeStyle = '#00ffd2';
      ctx.lineWidth = 2 * px;
      ctx.setLineDash([6 * px, 4 * px]);
      ctx.beginPath();
      ctx.arc(token.vx, token.vy, M.raioDe(token) + 4 * px, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  // As condições no token: o mesa-token-tela.js as desenha junto com ele (o Morto já tem o X).
  ganchos.condicoes = token => MC.doToken(token).filter(item => item.id !== 'morto');
  camada('topo', ({ ctx, px }) => {
    // Quem anda junto com o token arrastado: o lugar em que vai parar.
    const puxado = S.arrasto && S.selecionados.size > 1 && S.selecionados.has(S.arrasto.token) && S.tokens.get(S.arrasto.token);
    if (puxado) {
      const [dx, dy] = [S.arrasto.alvo.x - puxado.x, S.arrasto.alvo.y - puxado.y];
      for (const token of escolhidos()) {
        if (token.id === puxado.id || !M.podeMover(token) || token.dentro) continue;
        const { x, y } = M.dentro({ x: token.x + dx, y: token.y + dy });
        const r = M.raioDe(token);
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#10181a';
        ctx.fill();
        const foto = M.imagem(token.imagem);
        const [largura, altura] = foto ? [foto.naturalWidth, foto.naturalHeight] : [0, 0];
        if (largura && altura) {
          const corte = Math.min(largura, altura);
          ctx.save();
          ctx.clip();
          ctx.drawImage(foto, (largura - corte) / 2, (altura - corte) / 2, corte, corte, x - r, y - r, r * 2, r * 2);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
        ctx.setLineDash([6 * px, 4 * px]);
        ctx.strokeStyle = token.cor;
        ctx.lineWidth = 2 * px;
        ctx.stroke();
        ctx.restore();
      }
    }
    if (!laco) return;
    ctx.fillStyle = 'rgba(0, 255, 210, .1)';
    ctx.strokeStyle = '#00ffd2';
    ctx.lineWidth = 1.5 * px;
    ctx.setLineDash([7 * px, 4 * px]);
    ctx.fillRect(laco.x0, laco.y0, laco.x1 - laco.x0, laco.y1 - laco.y0);
    ctx.strokeRect(laco.x0, laco.y0, laco.x1 - laco.x0, laco.y1 - laco.y0);
  });
  // O nome das condições ao passar o mouse no token.
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || event.buttons) return;
    const caixa = canvas.getBoundingClientRect();
    const token = S.cena && M.tokenEm(M.telaParaMundo(event.clientX - caixa.left, event.clientY - caixa.top));
    const texto = token ? [token.travado ? 'Travado' : '', ...MC.doToken(token).map(item => item.nome)].filter(Boolean).join(' · ') : '';
    if (canvas.title !== texto) canvas.title = texto;
  });

  // A imagem virada: o token passa a apontar para uma cópia espelhada dela (o mapa a desenha como outra qualquer).
  function virar(token) {
    if (!token || !token.virado || !token.imagem || token.imagem.endsWith('#virado')) return;
    const src = token.imagem;
    token.imagem = `${src}#virado`;
    if (S.imagens.has(token.imagem)) return;
    const virada = new Image();
    S.imagens.set(token.imagem, virada);
    const original = new Image();
    original.onload = () => {
      const tela = document.createElement('canvas');
      tela.width = original.naturalWidth || 256;
      tela.height = original.naturalHeight || 256;
      const c = tela.getContext('2d');
      c.translate(tela.width, 0);
      c.scale(-1, 1);
      c.drawImage(original, 0, 0, tela.width, tela.height);
      tela.toBlob(blob => { if (!blob) return; virada.onload = redesenhar; virada.src = URL.createObjectURL(blob); });
    };
    original.src = src;
  }
  const virarTodos = () => { for (const token of S.tokens.values()) virar(token); };
  ao('token', data => virar(S.tokens.get(data.id)));
  ao('cena', virarTodos);
  ao('estado', virarTodos);

  // ---------------- As condições nas telas ----------------
  const CADEADO = '<svg class="cond-icone" viewBox="0 0 24 24" role="img" aria-label="Travado" style="color:#f8ef02"><path d="M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11"/></svg>';
  const icones = itens => itens.map(item => `<span class="cond" title="${esc(item.nome)}">${MC.svg(item.id, { titulo: true })}</span>`).join('');
  ganchos.hud = token => {
    const itens = MC.doToken(token);
    const varios = S.selecionados.size > 1 && S.selecionados.has(token.id);
    return {
      acoes: '<button type="button" data-gesto="menu" title="Mais: condições, virar, copiar…" aria-label="Mais ações deste token" aria-haspopup="menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/></svg></button>',
      linha: `${itens.length || token.travado ? `<div class="cond-linha">${token.travado ? `<span class="cond" title="Travado: só o mestre move">${CADEADO}</span>` : ''}${icones(itens)}</div>` : ''}${varios ? `<p class="hud-grupo">${S.selecionados.size} tokens escolhidos: arrastar e o menu valem para todos</p>` : ''}`
    };
  };
  ganchos.cartao = token => {
    const itens = MC.limpar(token.condicoes).map(id => MC.TODAS.get(id));
    if (!itens.length && !gm()) return '';
    return `<div class="cond-linha cond-nomes">${itens.map(item => `<span class="cond-nome" style="--cor:${item.cor}">${MC.svg(item.id)}${esc(item.nome)}</span>`).join('')}${gm() ? '<button class="link" type="button" data-gesto="condicoes">Condições</button>' : ''}</div>`;
  };
  // No combate, sem repetir o "Morto" e o "Mortal", que a lista já escreve.
  const doCombate = id => icones(MC.doToken(S.tokens.get(id)).filter(item => item.id !== 'morto' && item.id !== 'mortal'));
  ganchos.combate = item => `<span class="cond-linha" data-cond-de="${esc(item.token)}">${doCombate(item.token)}</span>`;
  const acertarCombate = () => { for (const linha of $$('#combate [data-cond-de]')) { const html = doCombate(linha.dataset.condDe); if (linha.innerHTML !== html) linha.innerHTML = html; } };
  for (const evento of ['token', 'cena', 'token.sumir']) ao(evento, acertarCombate);

  // ---------------- O que o mestre faz com os escolhidos ----------------
  const idsEscolhidos = () => escolhidos().map(token => token.id);
  const editar = mudancas => op('tokens.editar', { tokens: idsEscolhidos(), ...mudancas }).catch(nada);
  const noCombate = token => Boolean(S.combate && S.combate.ordem.some(item => item.token === token.id));
  function desfazer() { op('mapa.desfazer').then(({ resultado }) => aviso(resultado.texto)).catch(nada); }
  function avisoComDesfazer(texto) {
    const item = document.createElement('div');
    item.className = 'aviso com-acao';
    item.innerHTML = `<span>${esc(texto)}</span><button class="botao vazado pequeno" type="button">Desfazer</button>`;
    item.querySelector('button').addEventListener('click', () => { item.remove(); desfazer(); });
    $('#avisos').append(item);
    setTimeout(() => item.remove(), 8000);
  }
  function apagar() {
    const tokens = escolhidos();
    if (!gm() || !tokens.length) return;
    op('tokens.apagar', { tokens: tokens.map(token => token.id) }).then(() => avisoComDesfazer(tokens.length === 1 ? `${tokens[0].nome} saiu da cena.` : `${tokens.length} tokens saíram da cena.`)).catch(nada);
  }
  // Copiar guarda quais tokens e a posição de cada um em relação ao principal; colar faz as cópias em volta do ponto do mouse.
  let copiados = [];
  function copiar() {
    const tokens = escolhidos().filter(token => token.tipo !== 'pj');
    if (!tokens.length) { if (S.selecionado) aviso('Um personagem é um só: copiar vale para NPC e token livre.'); return; }
    const base = tokens.find(token => token.id === S.selecionado) || tokens[0];
    copiados = tokens.map(token => ({ token: token.id, dx: token.x - base.x, dy: token.y - base.y, tamanho: token.tamanho }));
    aviso(`${tokens.length === 1 ? `${tokens[0].nome} copiado` : `${tokens.length} tokens copiados`}: Ctrl+V cola onde o mouse está.`);
  }
  let aguardados = null;
  const escolherAguardados = () => { if (aguardados && aguardados.every(id => S.tokens.has(id))) { const ids = aguardados; aguardados = null; escolher(ids); } };
  ao('token', escolherAguardados);
  const escolherQuandoChegar = ids => { aguardados = ids; escolherAguardados(); };
  function colar(ponto = S.mouse || M.meioLivre()) {
    if (!S.cena || !copiados.length) return;
    const centro = M.encaixar(ponto, copiados[0].tamanho);
    op('tokens.colar', { cena: S.cena.id, tokens: copiados.map(({ token, dx, dy }) => ({ token, ...M.dentro({ x: centro.x + dx, y: centro.y + dy }) })) })
      .then(({ resultado }) => escolherQuandoChegar(resultado.tokens)).catch(nada);
  }
  // No HUD, com vários escolhidos, esconder e pôr no combate valem para todos.
  $('#hud').addEventListener('click', event => {
    const acao = event.target.closest('[data-cartao="esconder"], [data-cartao="combate"]');
    if (!acao || S.selecionados.size < 2) return;
    event.stopPropagation();
    const principal = S.tokens.get(S.selecionado);
    if (acao.dataset.cartao === 'esconder') editar({ escondido: !principal.escondido });
    else op('tokens.combate', { tokens: idsEscolhidos() }).catch(nada);
  }, true);
  for (const caixa of ['#hud', '#cartao']) {
    $(caixa).addEventListener('click', event => {
      const botao = event.target.closest('[data-gesto]');
      if (!botao || !S.selecionado) return;
      event.stopPropagation();
      const { left, top, bottom } = botao.getBoundingClientRect();
      abrirMenuDoToken({ x: left, y: bottom + 4, acima: top - 4 }, botao.dataset.gesto);
    });
  }

  // A ficha numa janela: a do personagem (o dono e o mestre) ou, para o mestre, a do NPC; sem ficha, o cartão do token.
  ganchos.abrirFicha = token => {
    const ficha = token.personagem && [...S.personagens, ...S.meus].find(item => item.id === token.personagem);
    if (ficha && (gm() || token.meu)) { M.abrirFichaJanela(ficha.id); return; }
    if (gm() && token.npc) { M.abrirNpcFicha(token.npc, token.id); return; }
    M.abrirCartaoNaBarra(token);
  };

  // ---------------- O menu do token ----------------
  const menu = document.createElement('div');
  menu.className = 'menu-token';
  menu.hidden = true;
  palco.append(menu);
  let menuAberto = null;
  function fecharMenu() {
    if (!menuAberto) return;
    const { foco } = menuAberto;
    menuAberto = null;
    const tinhaFoco = menu.contains(document.activeElement);
    menu.hidden = true;
    if (tinhaFoco && foco && foco.isConnected && foco !== document.body) foco.focus({ preventScroll: true });
  }
  // linhas: { nome, icone?, atalho?, fazer, perigo?, abre?, marcado?, fica? }, { nome, endereco }, null (um traço) ou { html }.
  function mostrarMenu(titulo, linhas, onde, { subtitulo = '' } = {}) {
    const foco = menuAberto ? menuAberto.foco : document.activeElement;
    menuAberto = { linhas, onde, foco };
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', titulo);
    const linhaHtml = (linha, i) => {
      if (!linha) return '<hr>';
      if (linha.html) return linha.html;
      if (linha.endereco) return `<a role="menuitem" href="${esc(linha.endereco)}" target="_blank" rel="noopener">${esc(linha.nome)}</a>`;
      const papel = linha.marcado === undefined ? 'role="menuitem"' : `role="menuitemcheckbox" aria-checked="${linha.marcado}"`;
      return `<button type="button" ${papel} data-linha="${i}"${linha.perigo ? ' class="perigo"' : ''}>${linha.icone || ''}<span>${esc(linha.nome)}</span>${linha.atalho ? `<kbd>${esc(linha.atalho)}</kbd>` : linha.abre ? '<i aria-hidden="true">›</i>' : ''}</button>`;
    };
    menu.innerHTML = `<div class="menu-token-topo"><b>${esc(titulo)}</b>${subtitulo}</div>${linhas.map(linhaHtml).join('')}`;
    menu.classList.toggle('grade', linhas.some(linha => linha && linha.marcado !== undefined));
    menu.hidden = false;
    if (!M.celular()) {
      // Ao lado do ponto, sem sair da tela nem entrar debaixo da barra.
      const caixa = palco.getBoundingClientRect();
      const direita = Math.max(M.areaLivre().x1, onde.x - caixa.left + 1);
      const { offsetWidth: largura, offsetHeight: altura } = menu;
      let y = onde.y - caixa.top;
      if (y + altura > caixa.height - 8) y = Math.max(8, (onde.acima === undefined ? caixa.height - 8 : onde.acima - caixa.top) - altura);
      menu.style.left = `${Math.max(8, Math.min(onde.x - caixa.left, direita - largura - 8))}px`;
      menu.style.top = `${y}px`;
    } else menu.style.left = menu.style.top = '';
    const primeiro = menu.querySelector('button, a');
    if (primeiro) primeiro.focus({ preventScroll: true });
  }
  menu.addEventListener('click', event => {
    if (event.target.closest('a')) { fecharMenu(); return; }
    const botao = event.target.closest('[data-linha]');
    if (!botao || !menuAberto) return;
    const linha = menuAberto.linhas[Number(botao.dataset.linha)];
    const { onde } = menuAberto;
    if (!linha.fica) fecharMenu();
    linha.fazer(onde);
  });
  menu.addEventListener('keydown', event => {
    const passo = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (event.key === 'Tab') { event.preventDefault(); return; }
    if (!passo) return;
    event.preventDefault();
    const itens = [...menu.querySelectorAll('button, a')];
    itens[(itens.indexOf(document.activeElement) + passo + itens.length) % itens.length].focus();
  });
  menu.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('pointerdown', event => { if (menuAberto && !menu.contains(event.target)) fecharMenu(); }, true);
  canvas.addEventListener('wheel', fecharMenu, { passive: true });

  function menuDasCondicoes(onde) {
    const tokens = escolhidos();
    if (!tokens.length) return;
    const ligadas = tokens.map(token => new Set(MC.doToken(token).map(item => item.id)));
    const tem = id => ligadas.every(itens => itens.has(id));
    const linha = item => ({ nome: item.nome, icone: MC.svg(item.id), marcado: tem(item.id), fica: true,
      fazer: () => op('token.condicao', { tokens: idsEscolhidos(), condicao: item.id, ligada: !tem(item.id) }).catch(nada) });
    const daMesa = MC.DA_MESA.filter(item => item.estado || (item.id === 'suprimido' && tem('suprimido')));
    const automaticas = [...new Set(ligadas.flatMap(itens => [...itens]))].map(id => MC.TODAS.get(id)).filter(item => !MC.ehManual(item.id) && !daMesa.includes(item));
    const antes = menu.contains(document.activeElement) ? document.activeElement.dataset.linha : '';
    const refez = menuAberto && menuAberto.qual === 'condicoes';
    mostrarMenu('Condições', [
      ...MC.MANUAIS.map(linha), null, ...daMesa.map(linha),
      ...(automaticas.length ? [{ html: `<p class="menu-token-nota">Pela regra: ${automaticas.map(item => esc(item.nome)).join(', ')}</p>` }] : []),
      { html: '<p class="menu-token-nota">As de cima só avisam: nenhuma conta muda.</p>' }
    ], onde, { subtitulo: `<small>${tokens.length === 1 ? esc(tokens[0].nome) : `${tokens.length} tokens`}</small>` });
    menuAberto.qual = 'condicoes';
    const mesma = refez && antes && menu.querySelector(`[data-linha="${antes}"]`);
    if (mesma) mesma.focus({ preventScroll: true });
  }
  // O estado novo chega pelo evento do token: o menu das condições se refaz com ele.
  ao('token', data => { if (menuAberto && menuAberto.qual === 'condicoes' && S.selecionados.has(data.id)) menuDasCondicoes(menuAberto.onde); });
  function menuDoTamanho(onde) {
    const tokens = escolhidos();
    mostrarMenu('Tamanho', [1, 2, 3, 4].map(n => ({ nome: `${n} × ${n}`, marcado: tokens.every(token => (token.tamanho || 1) === n), fazer: () => editar({ tamanho: n }) })), onde);
  }
  function abrirMenuDoToken(onde, qual = 'menu') {
    const tokens = escolhidos();
    const principal = S.tokens.get(S.selecionado) || tokens[0];
    if (!principal) return;
    if (qual === 'condicoes') { menuDasCondicoes(onde); return; }
    const um = tokens.length < 2;
    const mestre = gm();
    const meu = mestre || principal.meu;
    const linhas = [];
    if (um && meu) linhas.push({ nome: principal.personagem || (mestre && principal.npc) ? 'Abrir a ficha' : 'Abrir o cartão', atalho: 'duplo clique', fazer: () => ganchos.abrirFicha(principal) });
    if (um && meu && principal.personagem) linhas.push({ nome: 'Ficha na wiki ↗', endereco: `/#ficha/${encodeURIComponent(principal.personagem)}` });
    if (um && meu && !principal.morto) linhas.push({ nome: 'Atacar', fazer: () => acionar('atacar') });
    if (mestre) {
      linhas.push(null);
      const fora = tokens.filter(token => !noCombate(token));
      linhas.push(fora.length ? { nome: S.combate ? 'Pôr no combate' : 'Começar um combate', fazer: () => op('tokens.combate', { tokens: fora.map(token => token.id) }).catch(nada) }
        : { nome: 'Tirar do combate', fazer: () => op('tokens.combate', { tokens: idsEscolhidos(), dentro: false }).catch(nada) });
      linhas.push({ nome: principal.escondido ? 'Mostrar aos jogadores' : 'Esconder dos jogadores', atalho: 'H', fazer: () => editar({ escondido: !principal.escondido }) });
      linhas.push({ nome: principal.travado ? 'Destravar' : 'Travar (só o mestre move)', fazer: () => editar({ travado: !principal.travado }) });
      linhas.push({ nome: 'Condições', abre: true, fica: true, fazer: menuDasCondicoes });
      linhas.push({ nome: 'Tamanho', abre: true, fica: true, fazer: menuDoTamanho });
      if (um && M.abrirConfigToken) linhas.push({ nome: 'Configurar o token…', fazer: () => M.abrirConfigToken(principal.id) });
    }
    const viraveis = tokens.filter(token => token.imagem && (mestre || token.meu));
    if (viraveis.length) linhas.push({ nome: 'Virar a imagem', fazer: () => op('tokens.editar', { tokens: viraveis.map(token => token.id), virado: !principal.virado }).catch(nada) });
    linhas.push({ nome: 'Centralizar a tela', fazer: () => M.centrarEm({ x: principal.x, y: principal.y }) });
    if (mestre) {
      linhas.push({ nome: 'Trazer todos para cá', fazer: () => M.fazerPing({ x: principal.x, y: principal.y }, true) });
      linhas.push(null);
      if (tokens.some(token => token.tipo !== 'pj')) linhas.push({ nome: 'Copiar', atalho: 'Ctrl+C', fazer: copiar });
      linhas.push({ nome: um ? 'Tirar da cena' : `Tirar os ${tokens.length} da cena`, atalho: 'Del', perigo: true, fazer: apagar });
    }
    while (linhas[0] === null) linhas.shift();
    const itens = MC.doToken(principal);
    mostrarMenu(um ? principal.nome : `${tokens.length} tokens`, linhas, onde, { subtitulo: um && itens.length ? `<small>${itens.map(item => esc(item.nome)).join(' · ')}</small>` : '' });
  }
  // O mesmo caminho do botão do cartão (o ataque abre com o formulário).
  function acionar(tipo) {
    M.abrirCartaoNaBarra();
    const botao = $(`#cartao [data-cartao="${tipo}"]`);
    if (botao && !(tipo === 'atacar' && S.ataque && S.ataque.token === S.selecionado)) botao.click();
  }
  ganchos.menu = (event, mundo) => {
    const onde = { x: event.clientX, y: event.clientY };
    const token = M.tokenEm(mundo);
    if (token) {
      if (!S.selecionados.has(token.id)) M.selecionar(token.id); else escolher([...S.selecionados], token.id);
      // Um token: o HUD em volta dele, como o botão direito do Foundry (o menu fica no ⋯ do HUD). Vários: o menu.
      if (S.selecionados.size < 2 && M.abrirHud) { M.abrirHud(token.id); return; }
      abrirMenuDoToken(onde);
      return;
    }
    mostrarMenu('Mapa', [
      { nome: 'Ping aqui', atalho: 'P', fazer: () => M.fazerPing(mundo, false) },
      ...(gm() ? [
        { nome: 'Trazer todos para cá', atalho: 'Shift+P', fazer: () => M.fazerPing(mundo, true) },
        ...(copiados.length ? [{ nome: `Colar ${plural(copiados.length, 'token', 'tokens')}`, atalho: 'Ctrl+V', fazer: () => colar(mundo) }] : []),
        { nome: 'Desfazer a última mudança', atalho: 'Ctrl+Z', fazer: desfazer }
      ] : []),
      { nome: 'A cena inteira', atalho: '0', fazer: () => M.enquadrar() }
    ], onde);
  };
  ganchos.segurar = (event, token, mundo) => {
    if (event.pointerType === 'mouse') return false;
    // O dedo ainda está na tela: o HUD (ou o menu, com vários tokens) abre quando ele sai, para não apertar um botão sem
    // querer; é o botão direito do toque. No vazio, o menu do mapa (o ping é a primeira linha).
    canvas.addEventListener('pointerup', () => setTimeout(() => (!token ? ganchos.menu(event, mundo) : S.selecionados.size < 2 && M.abrirHud ? M.abrirHud(token.id) : abrirMenuDoToken({ x: event.clientX, y: event.clientY })), 0), { once: true });
    if (navigator.vibrate) navigator.vibrate(15);
    return true;
  };

  // ---------------- A pausa ----------------
  const meio = document.createElement('div');
  meio.id = 'topo-meio';
  meio.className = 'topo-meio';
  palco.append(meio);
  meio.append($('#vez')); // de quem é a vez: as faixas do alto se empilham, sem uma cobrir a outra
  const faixa = document.createElement('div');
  faixa.className = 'pausa';
  faixa.setAttribute('role', 'status');
  faixa.hidden = true;
  meio.append(faixa);
  function mostrarPausa(pausado) {
    S.pausado = Boolean(pausado);
    faixa.hidden = !S.pausado;
    faixa.innerHTML = !S.pausado ? '' : `<b>Jogo em pausa</b>${gm() ? '<button class="botao pequeno" type="button">Continuar</button>' : '<span>O mestre já volta. Por enquanto, ninguém anda.</span>'}`;
    const botao = $('#menu-pausa');
    if (botao) { botao.hidden = !gm(); botao.textContent = S.pausado ? 'Continuar o jogo' : 'Pausar o jogo'; }
  }
  const pausar = () => op('jogo.pausa').catch(nada);
  faixa.addEventListener('click', event => { if (event.target.closest('button')) pausar(); });
  ao('pausa', data => mostrarPausa(data.pausado));
  ao('estado', data => mostrarPausa(data.pausa));

  // ---------------- A tela limpa ----------------
  // A âncora é o único jeito de voltar no toque: fica à vista (sem o apagado de antes, que sumia no mapa claro), no lugar
  // do menu, e conta as mensagens que chegaram enquanto a tela estava limpa. Furam a tela limpa: a vez, a defesa, a
  // pausa, as mensagens do chat (sem a caixa de escrever), as defesas que o mestre espera e, na sua vez, o Painel Tático.
  let barraAntes = null;
  let novas = 0;
  const voltar = document.createElement('button');
  voltar.type = 'button';
  voltar.className = 'tela-limpa-voltar';
  voltar.setAttribute('aria-label', 'Mostrar tudo (F)');
  voltar.title = 'Mostrar tudo (F)';
  voltar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg><span class="cont" hidden></span>';
  voltar.addEventListener('click', () => telaLimpa(false));
  palco.append(voltar);
  // A âncora carrega o pior aviso escondido: o novo é osso (o contador); o sussurro do mestre, que precisa de você agora,
  // é amarelo, com um clarão. A sua vez faz a âncora pulsar (o CSS, pelo body.minha-vez).
  const contarNovas = n => { novas = n; const cont = voltar.querySelector('.cont'); cont.textContent = n > 9 ? '9+' : String(n); cont.hidden = !n; if (!n) voltar.classList.remove('agora'); };
  ao('registro', entrada => {
    if (!document.body.classList.contains('tela-limpa') || (entrada && entrada.autor && entrada.autor.meu)) return;
    contarNovas(novas + 1);
    if (entrada && entrada.tipo === 'chat' && entrada.para && entrada.autor && entrada.autor.papel === 'mestre') voltar.classList.add('agora');
  });
  // As defesas que o mestre espera moram na barra, que a tela limpa esconde: vêm para o mapa enquanto ela dura.
  const defesas = document.getElementById('defesas-mestre');
  const lugarDasDefesas = defesas && { pai: defesas.parentNode, depois: defesas.nextSibling };
  function telaLimpa(limpa) {
    if (limpa === document.body.classList.contains('tela-limpa')) return;
    if (limpa) { barraAntes = S.barraAberta; M.barraAberta(false, { lembrar: false }); M.abrirPainel(false); }
    document.body.classList.toggle('tela-limpa', limpa);
    if (defesas) { if (limpa) palco.append(defesas); else lugarDasDefesas.pai.insertBefore(defesas, lugarDasDefesas.depois); }
    contarNovas(0);
    if (!limpa) M.barraAberta(barraAntes, { lembrar: false });
    redesenhar();
  }

  // ---------------- Os atalhos ----------------
  // [as teclas, o que faz, quem vê (sem nada, todos)]
  const ATALHOS = [
    ['Tokens', [['Shift + clique', 'soma ou tira um token da escolha'], ['Arrastar no vazio', 'escolhe os tokens do retângulo'], ['Setas', 'andam um quadrado'], ['Tab', 'passa ao próximo token seu'],
      ['C', 'vai até o seu token', 'jogador'], ['Duplo clique', 'abre a ficha'], ['Botão direito', 'abre o menu (no toque, segure o dedo)'], ['Ctrl+Z', 'desfaz o seu último movimento', 'jogador'],
      ['Ctrl+Z', 'desfaz a sua última mudança no mapa', 'mestre'], ['Ctrl+C, Ctrl+V', 'copia e cola NPC onde o mouse está', 'mestre'], ['Delete', 'tira da cena', 'mestre'], ['H', 'esconde ou mostra', 'mestre'],
      ['I', 'abre o inventário do seu personagem', 'jogador'], ['I', 'abre o inventário do personagem escolhido', 'mestre']]],
    ['Combate', [['.', 'passa a vez (e escolhe o token da vez)', 'mestre'], ['.', 'encerra a sua vez', 'jogador'], ['Espaço', 'centraliza no token da vez'], ['1 a 9', 'usam a barra de atalhos (botão direito num deles: trocar)']]],
    ['Mapa', [['Botão direito', 'arrasta o mapa (o do meio também)'], ['Roda', 'aproxima e afasta'], ['0', 'mostra a cena inteira'], ['P', 'faz um ping (ou segure o clique)'], ['Shift+P', 'traz todos para o ponto do mouse', 'mestre'], ['Shift', 'solta da grade ao arrastar']]],
    ['Ferramentas', [['V', 'mover'], ['R', 'régua'], ['A', 'áreas e desenhos'], ['N', 'névoa', 'mestre'], ['W', 'paredes e portas', 'mestre'], ['T', 'tiles', 'mestre'], ['L', 'luzes', 'mestre'], ['S', 'sons com lugar', 'mestre'], ['E', 'regiões', 'mestre'], ['J', 'notas', 'mestre'], ['K', 'pontos da NET', 'mestre'], ['G', 'itens e baús', 'mestre'],
      ['Ctrl + arrastar', 'nas paredes, luzes, sons, tiles, notas, regiões e áreas: escolhe as do retângulo (arraste uma delas para mover todas; Delete tira)', 'mestre'], ['Ctrl + clique', 'soma ou tira uma da escolha', 'mestre']]],
    ['Tela', [['B', 'abre e recolhe a barra lateral'], ['Shift+H', 'recolhe e abre o Painel Tático'], ['O', 'vê o mapa como o token escolhido vê', 'mestre'], ['F', 'limpa a tela (só o mapa)'], ['Shift+Espaço', 'pausa o jogo', 'mestre'], ['Esc', 'solta o que está escolhido'], ['?', 'mostra esta lista']]]
  ];
  const atalhos = document.createElement('div');
  atalhos.className = 'sobreposto';
  atalhos.hidden = true;
  document.body.append(atalhos);
  let focoAntes = null;
  function mostrarAtalhos(abertos) {
    if (abertos) {
      focoAntes = document.activeElement;
      const papel = gm() ? 'mestre' : 'jogador';
      atalhos.innerHTML = `<div class="caixa atalhos-caixa" role="dialog" aria-modal="true" aria-labelledby="atalhos-titulo"><div class="nota-janela-topo"><h2 id="atalhos-titulo">Atalhos</h2><button class="nota-janela-fechar" type="button" aria-label="Fechar">×</button></div>
        <div class="atalhos-grupos">${ATALHOS.map(([titulo, linhas]) => `<section><h3>${titulo}</h3><dl>${linhas.filter(([, , quem]) => !quem || quem === papel).map(([teclas, texto]) => `<div><dt>${teclas}</dt><dd>${texto}</dd></div>`).join('')}</dl></section>`).join('')}</div></div>`;
    }
    atalhos.hidden = !abertos;
    if (abertos) atalhos.querySelector('button').focus(); else if (focoAntes && focoAntes.isConnected) focoAntes.focus();
  }
  atalhos.addEventListener('click', event => { if (event.target === atalhos || event.target.closest('.nota-janela-fechar')) mostrarAtalhos(false); });

  // Os mesmos, no menu da mesa, para quem está no toque.
  const doMenu = document.createElement('div');
  doMenu.className = 'menu-acoes';
  doMenu.innerHTML = '<button id="menu-pausa" class="botao vazado pequeno" type="button" hidden>Pausar o jogo</button><button id="menu-limpa" class="botao vazado pequeno" type="button">Tela limpa</button><button id="menu-atalhos" class="botao vazado pequeno" type="button">Atalhos</button>';
  $('#menu').append(doMenu);
  doMenu.addEventListener('click', event => {
    const { id } = event.target;
    if (!id) return;
    if (!$('#menu').hidden) $('#menu-abrir').click();
    if (id === 'menu-pausa') pausar();
    if (id === 'menu-limpa') telaLimpa(true);
    if (id === 'menu-atalhos') mostrarAtalhos(true);
  });

  // Tab e Espaço são também de quem anda pelos botões com o teclado: só valem com o foco no mapa.
  const focoNoMapa = () => !document.activeElement || document.activeElement === document.body || document.activeElement === canvas;
  const janelaAberta = () => $$('.sobreposto').some(item => !item.hidden);
  const noMapa = fn => event => (S.cena && !S.arrasto && !janelaAberta() ? fn(event) : false);
  const outraCoisaEscolhida = () => S.paredeSel || S.tileSel || S.luzSel || S.notaSel || S.pontoSel || S.areaSel;
  function proximoToken(passo) {
    if (!focoNoMapa()) return false;
    const lista = [...S.tokens.values()].filter(token => (gm() || token.meu) && !token.dentro).sort((a, b) => a.y - b.y || a.x - b.x);
    if (!lista.length) return false;
    const i = lista.findIndex(token => token.id === S.selecionado);
    const token = lista[(i < 0 ? (passo > 0 ? 0 : lista.length - 1) : i + passo + lista.length) % lista.length];
    M.selecionar(token.id);
    M.centrarEm({ x: token.x, y: token.y });
    return true;
  }
  const selecionouTexto = () => String(window.getSelection() || '').trim().length > 0;
  tecla('tab', noMapa(() => proximoToken(1)));
  tecla('shift+tab', noMapa(() => proximoToken(-1)));
  tecla(' ', noMapa(() => {
    if (!focoNoMapa()) return false;
    const token = S.combate && S.tokens.get(S.combate.vez);
    if (token) M.centrarEm({ x: token.x, y: token.y }); else aviso(S.combate ? 'O token da vez não está à vista.' : 'Sem combate agora.');
    return true;
  }));
  tecla('shift+ ', noMapa(() => { if (!gm()) return false; pausar(); return true; }));
  tecla('ctrl+z', noMapa(event => { if (!event.repeat) desfazer(); return true; }));
  tecla('ctrl+c', noMapa(() => { if (!gm() || selecionouTexto() || !S.selecionados.size) return false; copiar(); return true; }));
  tecla('ctrl+v', noMapa(() => { if (!gm() || !copiados.length) return false; colar(); return true; }));
  tecla('delete', noMapa(() => { if (!gm() || outraCoisaEscolhida() || !S.selecionados.size) return false; apagar(); return true; }));
  tecla('h', noMapa(() => {
    const token = S.tokens.get(S.selecionado);
    if (!gm() || S.selecionados.size < 2 || !token) return false;
    editar({ escondido: !token.escondido });
    return true;
  }));
  tecla('f', () => { if (janelaAberta()) return false; telaLimpa(!document.body.classList.contains('tela-limpa')); return true; });
  for (const combinacao of ['?', 'shift+?']) tecla(combinacao, () => { if (atalhos.hidden && janelaAberta()) return false; mostrarAtalhos(atalhos.hidden); return true; });
  tecla('escape', () => {
    if (menuAberto) { fecharMenu(); return true; }
    if (!atalhos.hidden) { mostrarAtalhos(false); return true; }
    if (document.body.classList.contains('tela-limpa')) { telaLimpa(false); return true; }
    return false;
  });

  Object.assign(M, { escolhidos, escolher, escolherQuandoChegar, desfazer, avisoComDesfazer, mostrarMenu, fecharMenu, topoMeio: meio });
})();
