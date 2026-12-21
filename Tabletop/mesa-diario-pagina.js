// O diário da mesa (como os Journals do Foundry): a aba Diário. O mestre escreve entradas em pastas, com páginas de texto ou
// de imagem, e mostra uma entrada ou uma página a todos ou a alguns (abre na tela deles). O jogador lê o que lhe foi
// mostrado. Uma nota do mapa pode levar a uma entrada. Quem decide o que cada um recebe é o servidor (mesa-diario.js).
(() => {
  const M = window.Mesa;
  const { S, $, esc, gm, op, aviso, store, ao, abrirAba } = M;
  const nada = () => {};
  const plano = texto => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const urlDa = midia => (midia ? `/api/mesa/midia/${midia}?campanha=${encodeURIComponent(S.campanha || '')}` : '');
  const SETA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  const MAIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const OLHO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';

  let diario = { entradas: [], leitores: [] };
  let aberta = null;      // { id, versao, dados (o diario.ler), pagina }
  let editando = null;    // { entrada, nome, pasta, paginas: [{ id?, nome, tipo, texto, midia }], pagina }
  let quem = null;        // o painel "Quem lê" aberto: { alvo: 'entrada' | 'pagina' }
  let busca = '';
  let noTexto = null;     // as entradas em que a busca achou o texto (o servidor procura)
  const pastasAbertas = new Set(store.get('diarioPastas') || []);
  let conhecidas = null;  // as entradas que o jogador já tinha (o selo da aba acende com uma nova)

  // ---------------- A aba ----------------
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.setAttribute('role', 'tab');
  botao.dataset.aba = 'diario';
  botao.setAttribute('aria-selected', 'false');
  botao.title = 'Diário';
  botao.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18H6z"/><path d="M9 3v18M12 8h4M12 11.5h4"/></svg><span class="aba-nome">Diário</span><span id="diario-selo" class="selo" hidden></span>';
  const depoisDe = document.querySelector('.abas [data-aba="fichas"]');
  depoisDe.after(botao);
  botao.addEventListener('click', () => {
    if (!M.celular() && S.barraAberta && botao.classList.contains('ativa')) M.barraAberta(false);
    else abrirAba('diario');
  });
  const aba = document.createElement('section');
  aba.className = 'aba aba-diario';
  aba.dataset.aba = 'diario';
  $('.aba[data-aba="fichas"]').after(aba);
  ao('aba', nome => { if (nome === 'diario') { $('#diario-selo').hidden = true; render(); } });
  const abaVisivel = () => botao.classList.contains('ativa') && S.barraAberta;
  if (store.get('aba') === 'diario') abrirAba('diario', { expandir: false });

  // ---------------- O que chega do servidor ----------------
  function receber(dados) {
    if (!dados) return;
    diario = { entradas: dados.entradas || [], leitores: dados.leitores || [] };
    if (!gm()) {
      const ids = new Set(diario.entradas.map(entrada => entrada.id));
      if (conhecidas && [...ids].some(id => !conhecidas.has(id)) && !abaVisivel()) $('#diario-selo').hidden = false;
      conhecidas = ids;
    }
    if (aberta) {
      const agora = diario.entradas.find(entrada => entrada.id === aberta.id);
      if (!agora) aberta = null;
      else if (agora.versao !== aberta.versao && !editando) { ler(aberta.id, aberta.paginaId); return; }
    }
    render();
    opcoesDaNota();
  }
  ao('estado', data => receber(data.diario));
  ao('diario', receber);
  // O mestre mostrou (ou a NET copiou: o aviso vem junto): abre na tela (no celular, a barra também).
  ao('diario.abrir', ({ entrada, pagina, aviso: porque }) => {
    abrir(entrada, pagina);
    const nome = (diario.entradas.find(item => item.id === entrada) || {}).nome;
    if (nome) aviso(`${porque || 'O mestre mostrou'}: ${nome}.`);
  });
  function abrir(entrada, pagina = '') {
    abrirAba('diario');
    if (M.celular()) M.abrirPainel(true);
    editando = null;
    ler(entrada, pagina);
  }
  async function ler(id, paginaId = '') {
    try {
      const { resultado } = await op('diario.ler', { entrada: id }, { quieto: true });
      const lugar = Math.max(0, resultado.paginas.findIndex(pagina => pagina.id === paginaId));
      const lista = diario.entradas.find(entrada => entrada.id === id);
      aberta = { id, versao: lista ? lista.versao : '', dados: resultado, pagina: Math.max(0, Math.min(lugar, resultado.paginas.length - 1)), paginaId: '' };
      aberta.paginaId = (resultado.paginas[aberta.pagina] || {}).id || '';
    } catch { aberta = null; }
    render();
  }

  // ---------------- Quem lê ----------------
  function nomeDosLeitores(mostrar) {
    if (mostrar === 'todos') return 'Todos';
    if (!Array.isArray(mostrar) || !mostrar.length) return 'Só você';
    const nomes = mostrar.map(conta => (diario.leitores.find(item => item.conta === conta) || { nome: 'alguém' }).nome);
    return nomes.length > 2 ? `${nomes.length} jogadores` : nomes.join(' e ');
  }
  const classeDe = mostrar => (mostrar === 'todos' ? 'todos' : Array.isArray(mostrar) && mostrar.length ? 'alguns' : 'mestre');

  // ---------------- A lista ----------------
  function arvore(entradas) {
    const raiz = { filhos: new Map(), entradas: [] };
    for (const entrada of entradas) {
      let no = raiz;
      let caminho = '';
      for (const parte of entrada.pasta ? entrada.pasta.split(' / ') : []) {
        caminho = caminho ? `${caminho} / ${parte}` : parte;
        if (!no.filhos.has(parte)) no.filhos.set(parte, { nome: parte, caminho, filhos: new Map(), entradas: [] });
        no = no.filhos.get(parte);
      }
      no.entradas.push(entrada);
    }
    return raiz;
  }
  const contar = no => no.entradas.length + [...no.filhos.values()].reduce((soma, filho) => soma + contar(filho), 0);
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true });
  function linhaDaEntrada(entrada) {
    const paginas = entrada.paginas.length;
    const proprias = gm() && entrada.paginas.some(pagina => pagina.mostrar !== undefined);
    return `<li class="diario-linha" data-diario-linha="${esc(entrada.id)}"><button type="button" class="diario-abrir" data-diario-abrir="${esc(entrada.id)}"${gm() ? ' title="Arraste para o mapa: vira uma nota ligada a ela. O botão direito: mostrar, editar e apagar."' : ''}>
      <b>${esc(entrada.nome)}</b><small>${paginas} ${paginas === 1 ? 'página' : 'páginas'}${gm() ? ` · <span class="quem ${classeDe(entrada.mostrar)}">${esc(nomeDosLeitores(entrada.mostrar))}</span>${proprias ? ' · páginas à parte' : ''}${entrada.importada ? ' · do Foundry' : ''}` : ''}</small></button></li>`;
  }
  function htmlDoNo(no, procurando) {
    const pastas = [...no.filhos.values()].sort(porNome).map(filho => {
      const aberto = procurando || pastasAbertas.has(filho.caminho);
      return `<div class="diario-pasta"><div class="diario-pasta-linha" data-diario-pasta-linha="${esc(filho.caminho)}"><button type="button" class="grupo-abre" aria-expanded="${aberto}" data-diario-pasta="${esc(filho.caminho)}" title="O botão direito: renomear e entrada nova aqui">${SETA}<span>${esc(filho.nome)}</span><small>${contar(filho)}</small></button></div>
        <div class="diario-dentro" ${aberto ? '' : 'hidden'}>${htmlDoNo(filho, procurando)}</div></div>`;
    }).join('');
    const entradas = no.entradas.slice().sort(porNome).map(linhaDaEntrada).join('');
    return `${pastas}${entradas ? `<ul class="lista diario-entradas">${entradas}</ul>` : ''}`;
  }
  function renderLista() {
    const pedido = plano(busca).trim();
    const achadas = diario.entradas.filter(entrada => !pedido || plano(entrada.nome).includes(pedido) || entrada.paginas.some(pagina => plano(pagina.nome).includes(pedido)) || (noTexto && noTexto.has(entrada.id)));
    const vazio = diario.entradas.length
      ? '<p class="nota">Nada com esse texto no diário.</p>'
      : `<p class="nota">${gm() ? 'Nenhuma entrada ainda. Escreva uma, ou traga as do Foundry pelo importador.' : 'O mestre ainda não mostrou nada do diário.'}</p>`;
    const lista = !achadas.length ? vazio
      : gm() ? htmlDoNo(arvore(achadas), Boolean(pedido))
        : `<ul class="lista diario-entradas">${achadas.map(linhaDaEntrada).join('')}</ul>`;
    const campo = document.activeElement && document.activeElement.id === 'diario-busca';
    const comBusca = (gm() ? diario.entradas.length : diario.entradas.length > 3) || busca;
    const buscar = comBusca ? `<input id="diario-busca" class="busca" type="search" placeholder="Buscar no diário" aria-label="Buscar no diário" value="${esc(busca)}">` : '';
    aba.innerHTML = gm()
      ? `<div class="dir-topo"><div class="dir-acoes diario-acoes-topo"><button class="botao pequeno" type="button" data-diario-nova title="O nome, a pasta e as páginas">${MAIS}<span>Nova entrada</span></button></div>${buscar}</div>
        <div class="dir-corpo"><div class="diario-lista">${lista}</div></div>`
      : `<div class="bloco"><div class="bloco-topo"><h3>O que o mestre mostrou</h3></div>${buscar}<div class="diario-lista">${lista}</div></div>`;
    if (campo) { const novo = $('#diario-busca'); novo.focus(); novo.setSelectionRange(novo.value.length, novo.value.length); }
    if (gm()) for (const linha of aba.querySelectorAll('[data-diario-linha]')) M.arrastavel(linha, 'diario', linha.dataset.diarioLinha, { nome: linha.querySelector('b').textContent });
  }
  let buscaTimer = null;
  aba.addEventListener('input', event => {
    if (event.target.id !== 'diario-busca') return;
    busca = event.target.value;
    clearTimeout(buscaTimer);
    renderLista();
    const pedido = busca.trim();
    if (pedido.length < 3) { noTexto = null; return; }
    buscaTimer = setTimeout(() => op('diario.buscar', { texto: pedido }, { quieto: true }).then(({ resultado }) => {
      if (busca.trim() !== pedido) return;
      noTexto = new Set(resultado.entradas);
      renderLista();
    }).catch(nada), 250);
  });

  // ---------------- A leitura ----------------
  function painelQuemLe(alvo, mostrar) {
    const lista = Array.isArray(mostrar) ? mostrar : [];
    const marcado = mostrar === undefined ? 'pagina' : mostrar === 'todos' ? 'todos' : lista.length ? 'alguns' : 'mestre';
    const opcao = (valor, texto) => `<label class="diario-opcao"><input type="radio" name="diario-para" value="${valor}" ${valor === marcado ? 'checked' : ''}> ${texto}</label>`;
    return `<form class="diario-quem" data-diario-quem="${alvo}">
      <p class="luz-titulo">${alvo === 'pagina' ? 'Quem lê esta página' : 'Quem lê a entrada'}</p>
      ${alvo === 'pagina' ? opcao('pagina', 'Quem lê a entrada') : ''}${opcao('mestre', 'Só você')}${opcao('todos', 'Todos')}${diario.leitores.length ? opcao('alguns', 'Alguns:') : ''}
      ${diario.leitores.length ? `<div class="diario-leitores">${diario.leitores.map(item => `<label class="diario-opcao"><input type="checkbox" name="diario-conta" value="${esc(item.conta)}" ${lista.includes(item.conta) ? 'checked' : ''}> ${esc(item.nome)}</label>`).join('')}</div>` : ''}
      <label class="diario-opcao"><input type="checkbox" name="diario-abrir" checked> Abrir na tela deles</label>
      <div class="combate-acoes"><button class="botao pequeno principal" type="submit">Pronto</button><button class="botao vazado pequeno" type="button" data-diario-quem-fechar>Cancelar</button></div></form>`;
  }
  function renderLeitor() {
    const { dados } = aberta;
    const pagina = dados.paginas[aberta.pagina];
    const lista = diario.entradas.find(entrada => entrada.id === aberta.id) || {};
    const mostrarDaPagina = pagina && gm() ? (lista.paginas || []).find(item => item.id === pagina.id) || {} : {};
    const corpo = !pagina ? '<p class="nota">Esta entrada ainda não tem páginas.</p>'
      : `${pagina.tipo === 'imagem' && pagina.imagem ? `<img class="diario-imagem" src="${esc(pagina.imagem)}" alt="${esc(pagina.nome)}">` : ''}${pagina.texto}`;
    aba.innerHTML = `<div class="diario-leitor">
      <div class="diario-topo"><button class="link" type="button" data-diario-voltar>‹ Diário</button>${gm() ? `<span class="diario-acoes">
        <button class="diario-bt" type="button" data-diario-todos title="Mostrar a todos (abre na tela deles)" aria-label="Mostrar a todos">${OLHO}</button><button class="botao vazado pequeno" type="button" data-diario-editar>Editar</button><button class="diario-bt" type="button" data-diario-leitor-menu title="Quem lê e apagar" aria-label="Mais: ${esc(dados.nome)}">⋯</button></span>` : ''}</div>
      <h3 class="diario-titulo">${esc(dados.nome)}</h3>${gm() && dados.pasta ? `<p class="diario-pasta-nome">${esc(dados.pasta)}</p>` : ''}
      ${dados.paginas.length > 1 ? `<div class="diario-abas" role="tablist">${dados.paginas.map((item, i) => `<button type="button" role="tab" aria-selected="${i === aberta.pagina}" data-diario-pagina="${i}">${esc(item.nome)}</button>`).join('')}</div>` : ''}
      ${gm() ? `<div class="diario-mostrar">
        <button class="diario-quem-linha" type="button" data-diario-quem="entrada" title="Quem lê a entrada">Lê: <b class="quem ${classeDe(dados.mostrar)}">${esc(nomeDosLeitores(dados.mostrar))}</b></button>
        ${pagina && dados.paginas.length > 1 ? `<button class="diario-quem-linha" type="button" data-diario-quem="pagina" title="Quem lê esta página">Esta página: <b class="quem ${mostrarDaPagina.mostrar === undefined ? 'igual' : classeDe(mostrarDaPagina.mostrar)}">${mostrarDaPagina.mostrar === undefined ? 'como a entrada' : esc(nomeDosLeitores(mostrarDaPagina.mostrar))}</b></button>` : ''}
        ${quem ? painelQuemLe(quem.alvo, quem.alvo === 'pagina' ? mostrarDaPagina.mostrar : dados.mostrar) : ''}</div>` : ''}
      <article class="diario-texto">${corpo}</article></div>`;
    if (gm()) for (const aba2 of aba.querySelectorAll('[data-diario-pagina]')) M.arrastavel(aba2, 'diario', `${aberta.id}|${dados.paginas[Number(aba2.dataset.diarioPagina)].id}`, { nome: aba2.textContent });
  }

  // ---------------- O editor (o mestre) ----------------
  const FERRAMENTAS = [['negrito', 'Negrito', '<b>N</b>'], ['italico', 'Itálico', '<i>I</i>'], ['titulo', 'Título', 'T'], ['lista', 'Lista', '•'], ['link', 'Link', '↗'], ['segredo', 'Segredo: só você lê', 'S'], ['imagem', 'Imagem', '▣']];
  function renderEditor() {
    const pagina = editando.paginas[editando.pagina];
    const pastas = [...new Set(diario.entradas.map(entrada => entrada.pasta).filter(Boolean))].sort();
    aba.innerHTML = `<form class="diario-editor" autocomplete="off">
      <div class="diario-topo"><button class="link" type="button" data-diario-cancelar>‹ Sem salvar</button><button class="botao pequeno principal" type="submit">Salvar</button></div>
      <label class="campo">Nome <input id="diario-nome" type="text" maxlength="120" value="${esc(editando.nome)}" required></label>
      <label class="campo">Pasta <input id="diario-pasta" type="text" maxlength="200" list="diario-pastas" placeholder="Ex.: Sessão 3 / Pistas" value="${esc(editando.pasta)}"></label>
      <datalist id="diario-pastas">${pastas.map(nome => `<option value="${esc(nome)}">`).join('')}</datalist>
      <div class="diario-abas" role="tablist">${editando.paginas.map((item, i) => `<button type="button" role="tab" aria-selected="${i === editando.pagina}" data-diario-ir="${i}">${esc(item.nome || 'Página')}</button>`).join('')}<button type="button" class="diario-mais" data-diario-mais title="Página nova">+ Página</button></div>
      ${pagina ? `<div class="campo-linha">
        <label class="campo cresce">Página <input id="diario-pagina-nome" type="text" maxlength="120" value="${esc(pagina.nome)}"></label>
        <label class="campo">Tipo <select id="diario-tipo"><option value="texto" ${pagina.tipo === 'texto' ? 'selected' : ''}>Texto</option><option value="imagem" ${pagina.tipo === 'imagem' ? 'selected' : ''}>Imagem</option></select></label></div>
      ${pagina.tipo === 'imagem' ? `<div class="diario-imagem-campo">${pagina.midia ? `<img class="diario-imagem" src="${esc(urlDa(pagina.midia))}" alt="">` : '<p class="nota">Escolha a imagem (o handout que eles veem).</p>'}
        <label class="botao vazado pequeno arquivo">${pagina.midia ? 'Trocar a imagem' : 'Escolher a imagem'} <input id="diario-imagem" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label></div>` : ''}
      <div class="diario-ferramentas" role="toolbar" aria-label="Formato do texto">${FERRAMENTAS.map(([id, nome, rotulo]) => `<button type="button" data-diario-ferramenta="${id}" title="${nome}" aria-label="${nome}">${rotulo}</button>`).join('')}</div>
      <div id="diario-texto" class="diario-texto diario-escrever" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Texto da página" data-vazio="${pagina.tipo === 'imagem' ? 'A legenda (pode ficar vazia)' : 'Escreva aqui. Colar de outro lugar já entra limpo.'}">${pagina.texto}</div>
      <div class="combate-acoes diario-pagina-acoes"><button class="botao vazado pequeno" type="button" data-diario-mover="-1" ${editando.pagina ? '' : 'disabled'}>‹ Antes</button><button class="botao vazado pequeno" type="button" data-diario-mover="1" ${editando.pagina < editando.paginas.length - 1 ? '' : 'disabled'}>Depois ›</button><button class="botao vazado pequeno perigo" type="button" data-diario-tirar>Tirar a página</button></div>` : '<p class="nota">Sem páginas: a entrada fica só com o nome.</p>'}
    </form>`;
  }
  // O que está na tela do editor volta para o editando (antes de trocar de página e de salvar).
  function guardarEditor() {
    if (!editando) return;
    const nome = $('#diario-nome');
    if (nome) editando.nome = nome.value;
    const pasta = $('#diario-pasta');
    if (pasta) editando.pasta = pasta.value;
    const pagina = editando.paginas[editando.pagina];
    if (!pagina) return;
    const campo = $('#diario-pagina-nome');
    if (campo) pagina.nome = campo.value;
    const texto = $('#diario-texto');
    if (texto) pagina.texto = texto.innerHTML;
  }
  function editar(dados) {
    editando = dados
      ? { entrada: dados.id, nome: dados.nome, pasta: dados.pasta || '', paginas: dados.paginas.map(({ id, nome, tipo, texto, midia }) => ({ id, nome, tipo, texto, midia: midia || '' })), pagina: aberta ? aberta.pagina : 0 }
      : { entrada: '', nome: '', pasta: '', paginas: [{ nome: 'Página 1', tipo: 'texto', texto: '', midia: '' }], pagina: 0 };
    quem = null;
    render();
    const campo = $(dados ? '#diario-texto' : '#diario-nome');
    if (campo) campo.focus();
  }
  async function salvar() {
    guardarEditor();
    if (!editando.nome.trim()) { aviso('Dê um nome à entrada.', 'erro'); $('#diario-nome').focus(); return; }
    const pedido = { ...(editando.entrada ? { entrada: editando.entrada } : {}), nome: editando.nome, pasta: editando.pasta, paginas: editando.paginas.map(({ id, nome, tipo, texto, midia }) => ({ ...(id ? { id } : {}), nome, tipo, texto, midia })) };
    try {
      const { resultado } = await op('diario.salvar', pedido);
      const pagina = resultado.paginas[editando.pagina] || '';
      editando = null;
      if (pedido.pasta) pastasAbertas.add(pedido.pasta.split('/').map(parte => parte.trim()).filter(Boolean).join(' / '));
      await ler(resultado.entrada, pagina);
      aviso('Entrada salva.');
    } catch { /* o op já mostrou */ }
  }
  // Colar: o que vem de um documento ou de um site passa pelo servidor e entra limpo.
  aba.addEventListener('paste', event => {
    if (!event.target.closest('#diario-texto')) return;
    event.preventDefault();
    const html = event.clipboardData.getData('text/html');
    const texto = html || esc(event.clipboardData.getData('text/plain')).replace(/\r?\n/g, '<br>');
    if (!texto) return;
    op('diario.limpar', { texto }, { quieto: true }).then(({ resultado }) => { $('#diario-texto').focus(); document.execCommand('insertHTML', false, resultado.texto); }).catch(nada);
  });
  function ferramenta(id) {
    const caixa = $('#diario-texto');
    if (!caixa) return;
    if (id !== 'imagem') caixa.focus();
    if (id === 'negrito') document.execCommand('bold');
    else if (id === 'italico') document.execCommand('italic');
    else if (id === 'titulo') document.execCommand('formatBlock', false, document.queryCommandValue('formatBlock') === 'h2' ? 'p' : 'h2');
    else if (id === 'lista') document.execCommand('insertUnorderedList');
    else if (id === 'link') {
      const endereco = prompt('O endereço (https://… ou uma página da wiki, com o #):');
      if (endereco) document.execCommand('createLink', false, endereco.trim());
    } else if (id === 'segredo') {
      const escolha = window.getSelection();
      if (!escolha.rangeCount || !caixa.contains(escolha.anchorNode)) return;
      const trecho = escolha.getRangeAt(0);
      const bloco = document.createElement('section');
      bloco.className = 'segredo';
      bloco.appendChild(trecho.collapsed ? Object.assign(document.createElement('p'), { textContent: 'Só você lê isto.' }) : trecho.extractContents());
      trecho.insertNode(bloco);
      // Depois do segredo, um parágrafo comum: o texto que vem a seguir não cai dentro dele.
      if (!bloco.nextElementSibling) bloco.after(Object.assign(document.createElement('p'), { innerHTML: '<br>' }));
    } else if (id === 'imagem') {
      const entrada = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml' });
      const lugar = window.getSelection().rangeCount && caixa.contains(window.getSelection().anchorNode) ? window.getSelection().getRangeAt(0).cloneRange() : null;
      entrada.addEventListener('change', async () => {
        const arquivo = entrada.files[0];
        if (!arquivo) return;
        try {
          const { midia } = await M.enviarMidia(arquivo);
          caixa.focus();
          if (lugar) { const escolha = window.getSelection(); escolha.removeAllRanges(); escolha.addRange(lugar); }
          document.execCommand('insertHTML', false, `<img src="${esc(urlDa(midia))}" data-midia="${esc(midia)}" alt="">`);
        } catch (error) { aviso(error.message || 'A imagem não subiu.', 'erro'); }
      });
      entrada.click();
    }
  }

  // ---------------- Cliques e campos ----------------
  aba.addEventListener('mousedown', event => { if (event.target.closest('[data-diario-ferramenta]')) event.preventDefault(); });
  aba.addEventListener('click', event => {
    const alvo = event.target.closest('button');
    if (!alvo || !aba.contains(alvo)) return;
    const d = alvo.dataset;
    if (d.diarioAbrir) { quem = null; ler(d.diarioAbrir); return; }
    if (d.diarioPasta !== undefined) {
      const caminho = d.diarioPasta;
      if (pastasAbertas.has(caminho)) pastasAbertas.delete(caminho); else pastasAbertas.add(caminho);
      store.set('diarioPastas', [...pastasAbertas]);
      alvo.setAttribute('aria-expanded', String(pastasAbertas.has(caminho)));
      alvo.closest('.diario-pasta').querySelector('.diario-dentro').hidden = !pastasAbertas.has(caminho);
      return;
    }
    if (d.diarioNova !== undefined) { aberta = null; editar(null); return; }
    if (d.diarioVoltar !== undefined) { aberta = null; quem = null; render(); return; }
    if (d.diarioPagina !== undefined) { aberta.pagina = Number(d.diarioPagina); aberta.paginaId = aberta.dados.paginas[aberta.pagina].id; quem = null; render(); return; }
    if (d.diarioEditar !== undefined) { editar(aberta.dados); return; }
    if (d.diarioTodos !== undefined) { mostrarATodos(aberta.id, aberta.dados.nome); return; }
    if (d.diarioLeitorMenu !== undefined) { menuDoLeitor(alvo); return; }
    if (d.diarioQuem) { quem = quem && quem.alvo === d.diarioQuem ? null : { alvo: d.diarioQuem }; render(); return; }
    if (d.diarioQuemFechar !== undefined) { quem = null; render(); return; }
    if (d.diarioFerramenta) { ferramenta(d.diarioFerramenta); return; }
    if (d.diarioCancelar !== undefined) { editando = null; render(); return; }
    if (d.diarioIr !== undefined) { guardarEditor(); editando.pagina = Number(d.diarioIr); render(); return; }
    if (d.diarioMais !== undefined) {
      guardarEditor();
      editando.paginas.push({ nome: `Página ${editando.paginas.length + 1}`, tipo: 'texto', texto: '', midia: '' });
      editando.pagina = editando.paginas.length - 1;
      render();
      $('#diario-pagina-nome').select();
      return;
    }
    if (d.diarioMover) {
      guardarEditor();
      const de = editando.pagina;
      const para = de + Number(d.diarioMover);
      [editando.paginas[de], editando.paginas[para]] = [editando.paginas[para], editando.paginas[de]];
      editando.pagina = para;
      render();
      return;
    }
    if (d.diarioTirar !== undefined) {
      if (!confirm('Tirar esta página da entrada? Ela some quando você salvar.')) return;
      editando.paginas.splice(editando.pagina, 1);
      editando.pagina = Math.max(0, editando.pagina - 1);
      render();
    }
  });
  aba.addEventListener('change', async event => {
    if (!editando) return;
    if (event.target.id === 'diario-tipo') { guardarEditor(); editando.paginas[editando.pagina].tipo = event.target.value; render(); }
    if (event.target.id === 'diario-pagina-nome') { guardarEditor(); const botaoDaPagina = aba.querySelector(`[data-diario-ir="${editando.pagina}"]`); if (botaoDaPagina) botaoDaPagina.textContent = event.target.value || 'Página'; }
    if (event.target.id === 'diario-imagem') {
      const arquivo = event.target.files[0];
      if (!arquivo) return;
      guardarEditor();
      const pagina = editando.paginas[editando.pagina];
      try { pagina.midia = (await M.enviarMidia(arquivo)).midia; } catch (error) { aviso(error.message || 'A imagem não subiu.', 'erro'); }
      render();
    }
  });
  aba.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    if (form.classList.contains('diario-editor')) { salvar(); return; }
    if (!form.dataset.diarioQuem) return;
    const escolha = (form.querySelector('[name="diario-para"]:checked') || {}).value;
    const contas = [...form.querySelectorAll('[name="diario-conta"]:checked')].map(caixa => caixa.value);
    const para = escolha === 'pagina' ? null : escolha === 'alguns' ? contas : escolha;
    if (Array.isArray(para) && !para.length) { aviso('Escolha quem lê.', 'erro'); return; }
    const abrirNaTela = form.querySelector('[name="diario-abrir"]').checked && para !== 'mestre';
    const pagina = form.dataset.diarioQuem === 'pagina' ? aberta.dados.paginas[aberta.pagina].id : undefined;
    op('diario.mostrar', { entrada: aberta.id, ...(pagina ? { pagina } : {}), para, abrir: abrirNaTela }).then(() => { quem = null; render(); }).catch(nada);
  });
  // Marcar um jogador já escolhe "Alguns".
  aba.addEventListener('input', event => {
    if (event.target.name !== 'diario-conta') return;
    const alguns = aba.querySelector('[name="diario-para"][value="alguns"]');
    if (alguns && event.target.checked) alguns.checked = true;
  });

  // ---------------- O botão direito (e o ⋯) ----------------
  // Como nos diretórios do Foundry: o que não é de toda hora sai da linha e vai para o menu.
  function mostrarATodos(id, nome) {
    op('diario.mostrar', { entrada: id, para: 'todos', abrir: true }).then(() => aviso(`"${nome}" abriu na tela dos jogadores.`)).catch(nada);
  }
  function apagarEntrada(id, nome) {
    if (!confirm(`Apagar a entrada "${nome}" e as páginas dela? As notas ligadas a ela ficam sem a ligação.`)) return;
    op('diario.apagar', { entrada: id }).then(() => { if (aberta && aberta.id === id) aberta = null; render(); aviso('Entrada apagada.'); }).catch(nada);
  }
  function renomearPasta(caminho) {
    const nome = prompt('O nome novo da pasta (vazio: as entradas saem dela):', caminho);
    if (nome !== null && nome.trim() !== caminho) op('diario.pasta', { pasta: caminho, nome }).catch(nada);
  }
  const pertoDe = botao => { const r = botao.getBoundingClientRect(); return { x: r.left, y: r.bottom, acima: r.top }; };
  function menuDaEntrada(linha, onde) {
    const entrada = diario.entradas.find(item => item.id === linha.dataset.diarioLinha);
    if (!gm() || !entrada || !M.mostrarMenu) return;
    M.mostrarMenu(entrada.nome, [
      { nome: 'Abrir', fazer: () => { quem = null; ler(entrada.id); } },
      { nome: 'Mostrar a todos', fazer: () => mostrarATodos(entrada.id, entrada.nome) },
      { nome: 'Editar', fazer: async () => { await ler(entrada.id); if (aberta && aberta.id === entrada.id) editar(aberta.dados); } },
      null, { nome: 'Apagar a entrada', perigo: true, fazer: () => apagarEntrada(entrada.id, entrada.nome) }
    ], onde);
  }
  function menuDaPasta(linha, onde) {
    const caminho = linha.dataset.diarioPastaLinha;
    if (!gm() || !M.mostrarMenu) return;
    M.mostrarMenu(caminho.split(' / ').pop(), [
      { nome: 'Entrada nova aqui', fazer: () => { aberta = null; editar(null); editando.pasta = caminho; const campo = $('#diario-pasta'); if (campo) campo.value = caminho; } },
      { nome: 'Renomear a pasta…', fazer: () => renomearPasta(caminho) }
    ], onde);
  }
  function menuDoLeitor(botao) {
    if (!gm() || !aberta || !M.mostrarMenu) return;
    const { dados } = aberta;
    const linhas = [{ nome: 'Quem lê…', fazer: () => { quem = { alvo: 'entrada' }; render(); } }];
    if (dados.paginas.length > 1) linhas.push({ nome: 'Quem lê esta página…', fazer: () => { quem = { alvo: 'pagina' }; render(); } });
    linhas.push(null, { nome: 'Apagar a entrada', perigo: true, fazer: () => apagarEntrada(aberta.id, dados.nome) });
    M.mostrarMenu(dados.nome, linhas, pertoDe(botao));
  }
  M.menuNasLinhas(aba, '[data-diario-linha]', menuDaEntrada);
  M.menuNasLinhas(aba, '[data-diario-pasta-linha]', menuDaPasta);

  function render() {
    if (editando) renderEditor();
    else if (aberta) renderLeitor();
    else renderLista();
  }

  // ---------------- A nota do mapa ----------------
  // Arrastar uma entrada (ou uma página, pela aba dela) para o mapa: uma nota ligada a ela.
  M.soltar.diario = (valor, { x, y }) => {
    const [entrada, pagina = ''] = String(valor).split('|');
    const lista = diario.entradas.find(item => item.id === entrada);
    if (!lista || !S.cena) return;
    const nomeDaPagina = pagina ? (lista.paginas.find(item => item.id === pagina) || {}).nome : '';
    const titulo = (nomeDaPagina || lista.nome).slice(0, 80);
    op('nota.criar', { cena: S.cena.id, x, y, titulo, mostrar: lista.mostrar === 'todos' ? 'sempre' : 'mestre', diario: { entrada, pagina } })
      .then(() => aviso(`A nota "${titulo}" ficou no mapa${lista.mostrar === 'todos' ? '' : ' (só você a vê; mude em Notas)'}.`)).catch(nada);
  };
  // A janela da nota: o botão que abre a entrada ligada (o jogador só o vê se pode ler a entrada).
  ao('nota.aberta', nota => {
    const janela = $('#nota-janela');
    if (!nota || !nota.diario || !janela) return;
    let acoes = janela.querySelector('.nota-janela-acoes');
    if (!acoes) { acoes = document.createElement('div'); acoes.className = 'nota-janela-acoes'; janela.append(acoes); }
    acoes.insertAdjacentHTML('afterbegin', `<button class="botao pequeno" type="button" data-nota-diario>Ler no diário: ${esc(nota.diario.nome)}</button>`);
    acoes.querySelector('[data-nota-diario]').addEventListener('click', () => abrir(nota.diario.entrada, nota.diario.pagina));
  });
  // O editor da nota (o mestre): a entrada ou a página ligada.
  const campoDaNota = document.createElement('label');
  campoDaNota.className = 'campo';
  campoDaNota.innerHTML = 'Entrada do diário <select id="nota-diario"></select>';
  const linkDaNota = $('#nota-link');
  if (linkDaNota) linkDaNota.closest('label').after(campoDaNota);
  function opcoesDaNota() {
    const campo = $('#nota-diario');
    if (!campo || !gm() || document.activeElement === campo) return;
    const nota = S.cena && (S.cena.notas || []).find(item => item.id === S.notaSel);
    const atual = nota && nota.diario ? `${nota.diario.entrada}|${nota.diario.pagina || ''}` : '';
    campo.innerHTML = `<option value="">Nenhuma</option>${diario.entradas.slice().sort(porNome).map(entrada => `<option value="${esc(entrada.id)}|">${esc(entrada.nome)}</option>${entrada.paginas.length > 1 ? entrada.paginas.map(pagina => `<option value="${esc(entrada.id)}|${esc(pagina.id)}">  · ${esc(pagina.nome)}</option>`).join('') : ''}`).join('')}`;
    campo.value = atual;
    if (campo.value !== atual) campo.value = '';
  }
  ao('lista', nome => { if (nome === 'nota') opcoesDaNota(); });
  document.addEventListener('change', event => {
    if (event.target.id !== 'nota-diario' || !S.notaSel) return;
    const [entrada, pagina] = event.target.value.split('|');
    op('nota.editar', { nota: S.notaSel, diario: entrada ? { entrada, pagina } : null }).catch(() => opcoesDaNota());
  });

  M.diario = { abrir, ler: () => diario };
  render();
})();
