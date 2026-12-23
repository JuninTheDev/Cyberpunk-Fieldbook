// Os itens na mesa, a tela (o servidor: mesa-itens.js): os montes e os recipientes no mapa, a janela de cada um (pegar,
// guardar, e o que o mestre muda), os botões do inventário (largar, dar, mostrar) e o inventário completo da wiki aberto
// por cima do mapa. Liga-se ao mesa.js por window.Mesa.
(() => {
  const M = window.Mesa;
  const { S, $, esc, gm, op, aviso, redesenhar, grade } = M;
  const ALCANCE = 4; // metros, como no servidor (ele é quem decide; aqui é só o que oferecer).
  let montes = [];
  // Com andares (M27, onda 5), só os montes do andar que se olha.
  const doAndar = () => montes.filter(monte => !S.andar || !monte.andar || monte.andar === S.andar);
  let aberto = null; // o monte da janela
  let novo = null; // { x, y }: o que o mestre está criando
  let linhaAberta = null; // { ficha, item }: a linha do inventário com as ações abertas ('' é o dinheiro)
  let quem = null; // o token que pega
  const eb = valor => `${Number(valor || 0).toLocaleString('pt-BR')}eb`;
  const fazer = (tipo, dados) => op(tipo, dados).catch(() => null);

  // ---------------- As figuras dos itens (as mesmas do inventário da wiki) ----------------
  let figuras = null;
  import('/foundry-sistema/scripts/compartilhado/imagens-dos-itens.mjs').then(modulo => { figuras = modulo; redesenhar(); desenharJanela(); }).catch(() => {});
  const TIPO_DA_FIGURA = { weapon: 'arma', armor: 'armadura', ammo: 'municao', gear: 'item', cyberware: 'cyberware', clothing: 'roupa', drug: 'droga', cyberdeck: 'cyberdeck', program: 'programa', itemUpgrade: 'upgrade' };
  const figura = item => (figuras && figuras.imagemDoItem({ catalogo: item.catalogo, type: TIPO_DA_FIGURA[item.tipo] || item.tipo }, '/foundry-sistema/icones/itens')) || '';

  // ---------------- O que veio do servidor ----------------
  function receber(lista) {
    montes = lista || [];
    if (aberto && !montes.some(monte => monte.id === aberto)) aberto = null;
    desenharJanela();
    desenharPerto();
    redesenhar();
  }
  M.ao('estado', data => receber(data.itensNoChao));
  M.ao('itens', data => receber(data.itens));
  M.ao('cena', () => { aberto = null; novo = null; desenharJanela(); });
  for (const evento of ['token', 'token.sumir', 'selecao']) M.ao(evento, () => { desenharPerto(); if (linhaAberta) M.renderFichas(); });

  // ---------------- No mapa ----------------
  const nomeDe = monte => monte.nome || (monte.tipo === 'recipiente' ? 'Recipiente' : monte.itens && monte.itens.length === 1 && !monte.eb ? monte.itens[0].nome : 'No chão');
  let previa = null;
  // Debaixo de um token, o monte aparece menor, no canto do quadrado, por cima dele: dá para ver e clicar.
  function lugarDe(monte) {
    const g = grade().tamanho;
    const ponto = previa && previa.id === monte.id ? previa : monte;
    const coberto = [...S.tokens.values()].some(token => Math.abs(token.vx - ponto.x) < g * 0.5 * (token.tamanho || 1) && Math.abs(token.vy - ponto.y) < g * 0.5 * (token.tamanho || 1));
    const lado = Math.max(g * (coberto ? 0.36 : 0.6), (coberto ? 16 : 20) / S.vista.escala);
    return { x: ponto.x + (coberto ? g * 0.32 : 0), y: ponto.y + (coberto ? g * 0.32 : 0), lado, coberto };
  }
  function desenharMonte(ctx, monte, lugar, px) {
    const { x, y, lado } = lugar;
    const meio = lado / 2;
    const canto = lado * 0.2;
    ctx.globalAlpha = monte.escondido ? 0.5 : 1;
    ctx.beginPath();
    ctx.moveTo(x - meio + canto, y - meio);
    ctx.lineTo(x + meio, y - meio);
    ctx.lineTo(x + meio, y + meio - canto);
    ctx.lineTo(x + meio - canto, y + meio);
    ctx.lineTo(x - meio, y + meio);
    ctx.lineTo(x - meio, y - meio + canto);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 14, 16, .88)';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5 * px, lado * 0.04);
    ctx.strokeStyle = monte.id === aberto ? '#ffffff' : monte.tipo === 'recipiente' ? '#02d7f2' : '#f8ef02';
    if (monte.escondido) ctx.setLineDash([4 * px, 3 * px]);
    ctx.stroke();
    ctx.setLineDash([]);
    const itens = monte.itens || [];
    const imagem = monte.tipo === 'chao' && itens.length ? M.imagem(figura(itens[0])) : null;
    if (imagem) {
      const cabe = lado * 0.8 / Math.max(imagem.naturalWidth, imagem.naturalHeight);
      ctx.drawImage(imagem, x - imagem.naturalWidth * cabe / 2, y - imagem.naturalHeight * cabe / 2, imagem.naturalWidth * cabe, imagem.naturalHeight * cabe);
    } else {
      // A caixa (o recipiente) ou o maço (o dinheiro, e o item sem figura).
      const a = lado * 0.28;
      ctx.beginPath();
      if (monte.tipo === 'recipiente') { ctx.rect(x - a, y - a * 0.7, a * 2, a * 1.5); ctx.moveTo(x - a, y - a * 0.1); ctx.lineTo(x + a, y - a * 0.1); ctx.moveTo(x, y - a * 0.3); ctx.lineTo(x, y + a * 0.15); } else { ctx.rect(x - a, y - a * 0.55, a * 2, a * 1.1); ctx.moveTo(x + a * 0.3, y); ctx.arc(x, y, a * 0.3, 0, Math.PI * 2); }
      ctx.stroke();
    }
    const selo = monte.trancado ? '🔒' : itens.length + (monte.eb && itens.length ? 1 : 0) > 1 ? String(itens.length + (monte.eb ? 1 : 0)) : '';
    if (selo) {
      const raio = Math.max(lado * 0.2, 7 * px);
      ctx.beginPath();
      ctx.arc(x + meio, y - meio, raio, 0, Math.PI * 2);
      ctx.fillStyle = monte.trancado ? '#0a0e10' : '#f8ef02';
      ctx.fill();
      ctx.fillStyle = '#0a0e10';
      ctx.font = `700 ${raio * 1.2}px Oxanium, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(selo, x + meio, y - meio + raio * 0.08);
    }
    ctx.globalAlpha = 1;
  }
  // No "ver como", o mestre não vê o escondido, e tudo fica no chão (debaixo do que a visão do token cobre).
  const camada = coberto => ({ ctx, px }) => {
    for (const monte of doAndar()) {
      if (S.como && monte.escondido) continue;
      const lugar = lugarDe(monte);
      if ((lugar.coberto && !S.como) === coberto) desenharMonte(ctx, monte, lugar, px);
    }
  };
  M.camada('chao', camada(false));
  M.camada('tokens', camada(true));
  // O clique num monte abre a janela dele; o mestre arrasta para outro lugar.
  M.alvo(mundo => {
    const monte = [...doAndar()].reverse().find(item => { const l = lugarDe(item); return Math.abs(mundo.x - l.x) <= l.lado / 2 && Math.abs(mundo.y - l.y) <= l.lado / 2; });
    if (!monte) return null;
    return {
      abrir: () => abrir(monte.id),
      ...(gm() ? { mover: ponto => { previa = { id: monte.id, ...ponto }; redesenhar(); }, soltar: ponto => fazer('itens.editar', { monte: monte.id, ...ponto }).then(() => { previa = null; redesenhar(); }) } : {})
    };
  });
  M.ao('itens.novo', ponto => { aberto = null; novo = { ...ponto, pedidos: [] }; desenharJanela(true); });

  // ---------------- Ao alcance: o aviso embaixo do mapa ----------------
  const meusTokens = () => [...S.tokens.values()].filter(token => token.tipo === 'pj' && !token.morto && (gm() ? token.id === S.selecionado : token.meu));
  function desenharPerto() {
    const caixa = $('#itens-perto');
    const ids = new Set(meusTokens().map(token => token.id));
    const perto = doAndar().filter(monte => !monte.escondido && monte.perto.some(id => ids.has(id)));
    caixa.innerHTML = perto.slice(0, 4).map(monte => `<button type="button" data-monte="${esc(monte.id)}"><small>${monte.tipo === 'recipiente' ? (monte.trancado ? 'Trancado' : 'Ao alcance') : 'No chão'}</small> ${esc(nomeDe(monte))}${monte.itens && monte.itens.length > 1 ? ` · ${monte.itens.length} itens` : ''}</button>`).join('');
    const bancas = M.extras.bancasPerto ? M.extras.bancasPerto() : [];
    if (bancas.length) caixa.innerHTML += bancas.slice(0, 4).join('');
    caixa.hidden = !perto.length && !bancas.length;
  }
  M.ao('itens.perto', () => desenharPerto());
  $('#itens-perto').addEventListener('click', event => { const botao = event.target.closest('[data-monte]'); if (botao) abrir(botao.dataset.monte); });

  // ---------------- A janela do monte ----------------
  const janela = $('#itens-janela');
  function abrir(id) { aberto = id; novo = null; desenharJanela(true); redesenhar(); }
  function fechar() { aberto = null; novo = null; desenharJanela(true); redesenhar(); }
  // Quem pode pegar: o jogador, com os tokens dele que alcançam; o mestre, com qualquer personagem da cena.
  function pegadores(monte) {
    const tokens = gm() ? [...S.tokens.values()].filter(token => token.tipo === 'pj') : meusTokens().filter(token => monte.perto.includes(token.id));
    if (!tokens.some(token => token.id === quem)) quem = (tokens.find(token => token.id === S.selecionado) || tokens.find(token => monte.perto.includes(token.id)) || tokens[0] || {}).id || null;
    return tokens;
  }
  const linhaDoItem = (item, botoes) => {
    const src = figura(item);
    return `<li><span class="figura">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}</span><span class="info"><b>${esc(item.nome)}</b>${item.dentro ? `<small>com ${item.dentro === 1 ? 'uma peça' : `${item.dentro} peças`}</small>` : ''}</span>${botoes}</li>`;
  };
  function htmlDoMonte(monte) {
    const tokens = pegadores(monte);
    const pode = monte.aberto && tokens.length > 0;
    const motivo = !monte.aberto ? (monte.trancado ? 'Está trancado.' : `Chegue a ${ALCANCE} m para ver o que há dentro.`) : !tokens.length ? (gm() ? 'Nenhum personagem nesta cena para pegar.' : `Chegue a ${ALCANCE} m, sem parede no meio, para pegar.`) : '';
    const itens = monte.itens || [];
    const lista = itens.map(item => linhaDoItem(item, `${item.qtd > 1 ? (pode ? `<input class="qtd" type="number" min="1" max="${item.qtd}" value="${item.qtd}" data-pegar-qtd="${esc(item.id)}" aria-label="Quantos: ${esc(item.nome)}">` : `<span class="qtd">×${item.qtd}</span>`) : ''}${pode ? `<button class="botao pequeno" type="button" data-pegar="${esc(item.id)}">Pegar</button>` : ''}${gm() ? `<button class="botao vazado pequeno perigo" type="button" data-apagar-item="${esc(item.id)}" aria-label="Apagar ${esc(item.nome)}">×</button>` : ''}`)).join('');
    return `<div class="nota-janela-topo"><h2 id="itens-janela-titulo">${esc(nomeDe(monte))}</h2><button class="nota-janela-fechar" type="button" data-itens-fechar aria-label="Fechar">×</button></div>
      ${motivo ? `<p class="nota">${esc(motivo)}</p>` : ''}
      ${pode && tokens.length > 1 ? `<label class="campo">Quem pega <select data-quem>${tokens.map(token => `<option value="${esc(token.id)}"${token.id === quem ? ' selected' : ''}>${esc(token.nome)}</option>`).join('')}</select></label>` : ''}
      ${monte.aberto ? (itens.length || monte.eb ? `<ul class="inventario itens-lista">${lista}${monte.eb ? `<li><span class="figura">€$</span><span class="info"><b>${eb(monte.eb)}</b></span>${pode ? '<button class="botao pequeno" type="button" data-pegar-eb>Pegar</button>' : ''}</li>` : ''}</ul>` : '<p class="nota">Vazio.</p>') : ''}
      ${pode && itens.length + (monte.eb ? 1 : 0) > 1 ? '<div class="nota-janela-acoes"><button class="botao pequeno principal" type="button" data-pegar-tudo>Pegar tudo</button></div>' : ''}
      ${gm() ? htmlDoMestre(monte) : ''}`;
  }
  const htmlDeItemNovo = () => `<div class="campo-linha itens-novo"><label class="campo">Item do catálogo <input type="text" data-novo-item list="itens-catalogo" autocomplete="off" placeholder="Nome do item"></label><label class="campo">Quantos <input class="qtd" data-novo-qtd type="number" min="1" max="9999" value="1"></label><button class="botao vazado pequeno" type="button" data-novo-por>Pôr</button></div>`;
  function htmlDoMestre(monte) {
    return `<details class="itens-mestre"${monte.itens.length ? '' : ' open'}><summary>Mestre</summary>
      <label class="campo">Nome <input type="text" data-editar="nome" maxlength="60" value="${esc(monte.nome)}" placeholder="${monte.tipo === 'recipiente' ? 'Baú, mala, cofre…' : 'O que está no chão'}"></label>
      <div class="campo-linha"><label class="campo">Dinheiro (eb) <input data-editar="eb" type="number" min="0" value="${monte.eb}"></label>
        <label class="marcar"><input data-editar="escondido" type="checkbox"${monte.escondido ? ' checked' : ''}> Escondido</label>
        ${monte.tipo === 'recipiente' ? `<label class="marcar"><input data-editar="trancado" type="checkbox"${monte.trancado ? ' checked' : ''}> Trancado</label>` : ''}</div>
      ${htmlDeItemNovo()}
      <div class="nota-janela-acoes"><button class="botao vazado pequeno perigo" type="button" data-apagar-monte>Apagar ${monte.tipo === 'recipiente' ? 'o recipiente' : 'tudo'}</button><small class="nota">Arraste no mapa para mudar de lugar.</small></div></details>`;
  }
  const htmlDoNovo = () => `<div class="nota-janela-topo"><h2 id="itens-janela-titulo">Pôr itens na cena</h2><button class="nota-janela-fechar" type="button" data-itens-fechar aria-label="Fechar">×</button></div>
    <label class="campo">Nome <input type="text" data-novo="nome" maxlength="60" value="${esc(novo.nome || '')}" placeholder="Baú, mala, corpo do segurança…"></label>
    <div class="campo-linha"><label class="campo">O que é <select data-novo="recipiente"><option value="">Solto no chão (some quando esvaziar)</option><option value="1"${novo.recipiente ? ' selected' : ''}>Recipiente (continua na cena)</option></select></label>
      <label class="campo">Dinheiro (eb) <input data-novo="eb" type="number" min="0" value="${Number(novo.eb) || 0}"></label></div>
    <div class="campo-linha"><label class="marcar"><input data-novo="escondido" type="checkbox"${novo.escondido ? ' checked' : ''}> Escondido dos jogadores</label>${novo.recipiente ? `<label class="marcar"><input data-novo="trancado" type="checkbox"${novo.trancado ? ' checked' : ''}> Trancado</label>` : ''}</div>
    ${novo.pedidos.length ? `<ul class="inventario itens-lista">${novo.pedidos.map((item, i) => linhaDoItem(item, `<span class="qtd">×${item.qtd}</span><button class="botao vazado pequeno" type="button" data-novo-tirar="${i}" aria-label="Tirar ${esc(item.nome)}">×</button>`)).join('')}</ul>` : ''}
    ${htmlDeItemNovo()}
    <div class="nota-janela-acoes"><button class="botao pequeno" type="button" data-novo-criar>Pôr na cena</button></div>`;
  let pendente = false;
  function desenharJanela(jaFoi = false) {
    const monte = aberto && montes.find(item => item.id === aberto);
    const html = novo ? htmlDoNovo() : monte ? htmlDoMonte(monte) : '';
    // Digitando na janela: o que mudou espera sair do campo.
    if (!jaFoi && html && janela.contains(document.activeElement) && document.activeElement.matches('input:not([type="checkbox"])')) { pendente = true; return; }
    pendente = false;
    const mestreAberto = janela.querySelector('.itens-mestre[open]') && janela.dataset.de === aberto;
    janela.innerHTML = html;
    janela.hidden = !html;
    janela.dataset.de = aberto || '';
    const details = janela.querySelector('.itens-mestre');
    if (details && mestreAberto) details.open = true;
    if (gm() && html) carregarCatalogo();
  }
  janela.addEventListener('focusout', () => setTimeout(() => { if (pendente) desenharJanela(); }, 0));

  // O catálogo da loja, para o mestre achar o item pelo nome: só carrega quando ele abre uma janela destas.
  let catalogo = null;
  function carregarCatalogo() {
    if (catalogo) return;
    catalogo = [];
    const script = document.createElement('script');
    script.src = '/loja-catalogo.js';
    script.onload = () => {
      catalogo = ((window.shopCatalog && window.shopCatalog.itens) || []).filter(item => item.id && item.nome);
      $('#itens-catalogo').innerHTML = catalogo.map(item => `<option value="${esc(item.nome)}"></option>`).join('');
    };
    document.head.append(script);
  }
  // Para a janela do NPC vendedor (mesa-banca-tela.js).
  M.itens = { figura, eb, carregarCatalogo, doCatalogo: texto => doCatalogo(texto), catalogo: () => catalogo || [] };
  const semAcento = texto => String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  function doCatalogo(texto) {
    const alvo = semAcento(texto);
    if (!alvo) return null;
    const exato = (catalogo || []).find(item => semAcento(item.nome) === alvo || semAcento(item.en || '') === alvo);
    if (exato) return exato;
    const parecidos = (catalogo || []).filter(item => semAcento(item.nome).includes(alvo));
    return parecidos.length === 1 ? parecidos[0] : null;
  }
  async function porDoCatalogo() {
    const campo = janela.querySelector('[data-novo-item]');
    const item = doCatalogo(campo.value);
    const qtd = Math.max(1, Math.floor(Number(janela.querySelector('[data-novo-qtd]').value) || 1));
    if (!item) return aviso(campo.value.trim() ? 'Escolha um item da lista: o catálogo não tem um com esse nome exato.' : 'Escreva o nome do item.', 'erro');
    document.activeElement.blur();
    if (novo) { novo.pedidos.push({ id: item.id, catalogo: item.id, nome: item.nome, tipo: item.tipo, qtd }); desenharJanela(true); } else await fazer('itens.editar', { monte: aberto, itens: [{ id: item.id, qtd }] });
    const outro = janela.querySelector('[data-novo-item]');
    if (outro) { outro.value = ''; outro.focus(); }
  }
  janela.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.closest('.itens-novo')) { event.preventDefault(); porDoCatalogo(); }
    if (event.key === 'Escape') { event.stopPropagation(); fechar(); }
  });
  janela.addEventListener('change', event => {
    const campo = event.target;
    const valor = campo.type === 'checkbox' ? campo.checked : campo.type === 'number' ? Number(campo.value) : campo.value;
    if (campo.matches('[data-quem]')) { quem = valor; return; }
    if (campo.dataset.editar) fazer('itens.editar', { monte: aberto, [campo.dataset.editar]: valor });
    if (campo.dataset.novo && novo) { novo[campo.dataset.novo] = campo.dataset.novo === 'recipiente' ? Boolean(valor) : valor; if (campo.dataset.novo === 'recipiente') desenharJanela(); }
  });
  janela.addEventListener('click', async event => {
    const alvo = event.target.closest('button');
    if (!alvo) return;
    const monte = montes.find(item => item.id === aberto);
    if (alvo.matches('[data-itens-fechar]')) return fechar();
    if (alvo.matches('[data-novo-por]')) return porDoCatalogo();
    if (alvo.dataset.novoTirar) { novo.pedidos.splice(Number(alvo.dataset.novoTirar), 1); return desenharJanela(); }
    if (alvo.matches('[data-novo-criar]')) {
      const { x, y, nome, recipiente, escondido, trancado, pedidos } = novo;
      const feito = await fazer('itens.criar', { cena: S.cena.id, x, y, nome, recipiente, escondido, trancado, eb: Number(novo.eb) || 0, itens: pedidos.map(({ id, qtd }) => ({ id, qtd })) });
      if (feito) abrir(feito.resultado.monte);
      return;
    }
    if (!monte) return;
    const pegar = dados => fazer('itens.pegar', { token: quem, monte: monte.id, ...dados }).then(feito => { if (feito && feito.resultado && feito.resultado.erro) aviso(feito.resultado.erro, 'erro'); });
    if (alvo.dataset.pegar) {
      const campo = janela.querySelector(`[data-pegar-qtd="${CSS.escape(alvo.dataset.pegar)}"]`);
      return pegar({ item: alvo.dataset.pegar, ...(campo ? { qtd: Number(campo.value) } : {}) });
    }
    if (alvo.matches('[data-pegar-tudo]')) return pegar({ tudo: true });
    if (alvo.matches('[data-pegar-eb]')) return pegar({ eb: true });
    if (alvo.matches('[data-apagar-item], [data-apagar-monte]')) return apagar({ monte: monte.id, ...(alvo.dataset.apagarItem ? { item: alvo.dataset.apagarItem } : {}) });
  });
  // O que era de um personagem: o servidor recusa e diz o quê; o mestre confirma aqui.
  async function apagar(dados) {
    try { await op('itens.apagar', dados, { quieto: true }); } catch (error) {
      if (/era(m)? de um personagem/.test(error.message)) { if (confirm(`${error.message} Apagar mesmo assim?`)) await fazer('itens.apagar', { ...dados, certeza: true }); } else aviso(error.message, 'erro');
    }
  }

  // ---------------- No inventário da ficha ----------------
  const tokenDa = ficha => [...S.tokens.values()].find(token => token.personagem === ficha.id) || null;
  // Para quem dá: os personagens à vista e perto. O servidor confere a distância e a parede.
  function destinos(token) {
    const perto = ponto => gm() || M.medir(token, ponto).metros <= ALCANCE;
    return {
      pessoas: [...S.tokens.values()].filter(outro => outro.tipo === 'pj' && outro.id !== token.id && perto(outro)),
      recipientes: montes.filter(monte => monte.tipo === 'recipiente' && monte.aberto && perto(monte))
    };
  }
  function htmlDasAcoes(ficha, item, qtd, dinheiro) {
    const token = tokenDa(ficha);
    const { pessoas, recipientes } = token ? destinos(token) : { pessoas: [], recipientes: [] };
    const botao = (acao, texto, alvo = '') => `<button class="botao vazado pequeno" type="button" data-item-acao="${acao}" data-alvo="${esc(alvo)}">${esc(texto)}</button>`;
    return `<li class="itens-acoes" data-ficha="${esc(ficha.id)}" data-item="${esc(item)}">
      ${dinheiro ? `<label class="campo">Quanto (eb) <input class="qtd" type="number" min="1" max="${qtd}" data-acao-qtd></label>` : qtd > 1 ? `<label class="campo">Quantos <input class="qtd" type="number" min="1" max="${qtd}" value="${qtd}" data-acao-qtd></label>` : ''}
      ${token ? `${botao('largar', 'Largar no chão')}${recipientes.map(monte => botao('largar', `Guardar: ${nomeDe(monte)}`, monte.id)).join('')}${pessoas.map(outro => botao('dar', `Dar para ${outro.nome}`, outro.id)).join('')}` : ''}${dinheiro ? '' : botao('mostrar', 'Mostrar no chat')}
      ${token ? (pessoas.length ? '' : `<small class="nota">Para dar a alguém, chegue a ${ALCANCE} m.</small>`) : '<small class="nota">Sem token nesta cena: não dá para largar nem dar.</small>'}</li>`;
  }
  const abreAcoes = (ficha, item, nome) => `<button class="itens-mais" type="button" data-item-mais="${esc(item)}" data-ficha="${esc(ficha.id)}" aria-expanded="${Boolean(linhaAberta && linhaAberta.ficha === ficha.id && linhaAberta.item === item)}" aria-label="Largar, dar ou mostrar: ${esc(nome)}">⋯</button>`;
  const acoesSeAberta = (ficha, item, qtd, dinheiro = false) => (linhaAberta && linhaAberta.ficha === ficha.id && linhaAberta.item === item ? htmlDasAcoes(ficha, item, qtd, dinheiro) : '');
  M.extras.itemDoInventario = (ficha, item) => ({ botao: abreAcoes(ficha, item.id, item.nome), depois: acoesSeAberta(ficha, item.id, item.qtd) });
  M.extras.topoDoInventario = ficha => {
    const dinheiro = Number(ficha.jogo && ficha.jogo.dinheiro) || 0;
    return `<button class="botao vazado pequeno itens-completo" type="button" data-inventario="${esc(ficha.id)}" data-nome="${esc(ficha.apelido || ficha.nome)}">Abrir o inventário completo</button>
      ${dinheiro > 0 ? `<ul class="inventario"><li><span class="info"><b>${eb(dinheiro)}</b><small>dinheiro</small></span>${abreAcoes(ficha, '', 'dinheiro')}</li>${acoesSeAberta(ficha, '', dinheiro, true)}</ul>` : ''}`;
  };
  document.addEventListener('click', async event => {
    const mais = event.target.closest('[data-item-mais]');
    if (mais) {
      const { ficha, itemMais: item } = mais.dataset;
      linhaAberta = linhaAberta && linhaAberta.ficha === ficha && linhaAberta.item === item ? null : { ficha, item };
      M.renderFichas();
      return;
    }
    const completo = event.target.closest('[data-inventario]');
    if (completo) return abrirInventario(completo.dataset.inventario, completo.dataset.nome);
    const botao = event.target.closest('[data-item-acao]');
    if (!botao) return;
    const linha = botao.closest('.itens-acoes');
    const { ficha, item } = linha.dataset;
    const campo = linha.querySelector('[data-acao-qtd]');
    const qtd = campo ? Math.floor(Number(campo.value)) : undefined;
    if (campo && !(qtd > 0)) return aviso(item ? 'Escreva quantos.' : 'Escreva quanto dinheiro.', 'erro');
    if (botao.dataset.itemAcao === 'mostrar') return fazer('itens.mostrar', { personagem: ficha, item });
    const token = tokenDa({ id: ficha });
    if (!token) return;
    const dados = { token: token.id, ...(item ? { item, ...(campo ? { qtd } : {}) } : { eb: qtd }), ...(botao.dataset.itemAcao === 'dar' ? { para: botao.dataset.alvo } : botao.dataset.alvo ? { monte: botao.dataset.alvo } : {}) };
    botao.disabled = true;
    const feito = await fazer(`itens.${botao.dataset.itemAcao}`, dados);
    if (feito) { linhaAberta = null; if (campo) campo.blur(); M.renderFichas(); } else botao.disabled = false;
  });

  // ---------------- O inventário completo: a ficha da wiki, na aba Inventário, por cima do mapa ----------------
  const completo = $('#inventario-janela');
  function abrirInventario(ficha, nome) {
    completo.innerHTML = `<div class="nota-janela-topo"><h2 id="inventario-janela-titulo">Inventário · ${esc(nome)}</h2><button class="nota-janela-fechar" type="button" data-inventario-fechar aria-label="Fechar">×</button></div>
      <iframe src="/?painel=${encodeURIComponent(S.campanha)}&aba=inventario#ficha/${encodeURIComponent(ficha)}" title="Inventário de ${esc(nome)}"></iframe>`;
    completo.hidden = false;
  }
  function fecharInventario() { completo.hidden = true; completo.innerHTML = ''; }
  completo.addEventListener('click', event => { if (event.target.closest('[data-inventario-fechar]')) fecharInventario(); });
  // I: o inventário do meu personagem (o do token escolhido, para o mestre). Esc fecha.
  M.tecla('i', () => {
    if (!completo.hidden) return fecharInventario();
    const token = [...S.tokens.values()].find(item => item.id === S.selecionado && item.personagem && (gm() || item.meu)) || (gm() ? null : [...S.tokens.values()].find(item => item.meu && item.personagem));
    if (!token) { aviso(gm() ? 'Escolha o token de um personagem para abrir o inventário dele.' : 'Você não tem token nesta cena.'); return undefined; }
    return abrirInventario(token.personagem, token.nome);
  });
  M.tecla('escape', () => {
    if (!completo.hidden) { fecharInventario(); return true; }
    if (!janela.hidden) { fechar(); return true; }
    return false;
  });

  // ---------------- No chat e no cartão do NPC ----------------
  M.extras.cartoes.item = entrada => {
    const item = entrada.item || {};
    const src = figura(item);
    return `<li class="item-mostrado" data-id="${esc(entrada.id)}" style="--cor:${esc(entrada.autor.cor)}"><div class="reg-topo"><span><b>${esc(entrada.quem)}</b> mostra um item</span></div>
      <div class="item-cartao"><span class="figura">${src ? `<img src="${esc(src)}" alt="">` : ''}</span><span><b>${esc(item.nome)}${item.qtd > 1 ? ` ×${item.qtd}` : ''}</b>${item.resumo ? `<small>${esc(item.resumo)}</small>` : ''}</span></div></li>`;
  };
  M.extras.acoesDoToken = token => (gm() && token.tipo === 'npc' && !token.saqueado && (token.armas || []).length ? '<button class="botao vazado pequeno" type="button" data-saquear>Pôr as armas no chão</button>' : '');
  document.addEventListener('click', event => {
    if (event.target.closest('[data-saquear]') && S.selecionado) fazer('itens.saquear', { token: S.selecionado }).then(feito => { if (feito) abrir(feito.resultado.monte); });
  });
})();
