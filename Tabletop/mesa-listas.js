// As listas da barra do mestre, como os diretórios do Foundry: arrastar um personagem ou um NPC para o mapa, os grupos de NPC
// que abrem e fecham, a busca, as cenas com miniatura, na ordem que ele quiser e fixadas no alto, e a imagem do computador
// solta no mapa. O mesa.js desenha as listas; aqui elas ganham isso depois de prontas (o evento 'lista').
(() => {
  const M = window.Mesa;
  const { S, $, $$, esc, gm, op, aviso, store, redesenhar, canvas, ao, camada } = M;
  const nada = () => {};
  const plano = texto => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  // ---------------- Arrastar para o mapa ----------------
  // soltar[tipo](id, ponto): o que fazer com cada coisa solta no mapa (o diário acrescenta a dele).
  const soltar = {};
  let levado = null; // { tipo, id, tamanho }
  let fantasma = null; // o lugar no mapa, enquanto arrasta por cima dele
  function arrastavel(elemento, tipo, id, { tamanho = 0, nome = '' } = {}) {
    elemento.draggable = true;
    elemento.classList.add('arrastavel');
    elemento.addEventListener('dragstart', event => {
      if (event.target !== elemento) return;
      levado = { tipo, id, tamanho };
      event.dataTransfer.effectAllowed = 'copyMove';
      event.dataTransfer.setData('text/plain', nome || id);
      elemento.classList.add('levado');
    });
    elemento.addEventListener('dragend', () => { levado = null; fantasma = null; elemento.classList.remove('levado'); redesenhar(); });
  }
  const temArquivo = event => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes('Files');
  function pontoDe(event) {
    const caixa = canvas.getBoundingClientRect();
    return M.telaParaMundo(event.clientX - caixa.left, event.clientY - caixa.top);
  }
  canvas.addEventListener('dragover', event => {
    const arquivo = temArquivo(event);
    if (!gm() || !S.cena || (!arquivo && !levado)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    const ponto = pontoDe(event);
    const { tamanho } = levado || { tamanho: 0 };
    fantasma = { ...(tamanho ? M.encaixar(ponto, tamanho) : ponto), tamanho };
    redesenhar();
  });
  canvas.addEventListener('dragleave', () => { fantasma = null; redesenhar(); });
  canvas.addEventListener('drop', event => {
    fantasma = null;
    redesenhar();
    if (!gm() || !S.cena) return;
    const ponto = pontoDe(event);
    S.mouse = ponto;
    if (temArquivo(event)) { event.preventDefault(); soltarArquivo(event.dataTransfer.files[0], ponto, { x: event.clientX, y: event.clientY }); return; }
    if (!levado) return;
    event.preventDefault();
    const { tipo, id, tamanho } = levado;
    if (soltar[tipo]) soltar[tipo](id, tamanho ? M.encaixar(ponto, tamanho) : M.dentro(ponto), event);
  });
  // Um arquivo que erra o mapa não troca a página pela imagem.
  for (const evento of ['dragover', 'drop']) document.addEventListener(evento, event => { if (temArquivo(event) && !event.defaultPrevented && !event.target.closest('input[type="file"]')) { event.preventDefault(); event.dataTransfer.dropEffect = 'none'; } });
  camada('topo', ({ ctx, px }) => {
    if (!fantasma) return;
    const r = fantasma.tamanho ? fantasma.tamanho * M.grade().tamanho * 0.44 : 10 * px;
    ctx.beginPath();
    ctx.arc(fantasma.x, fantasma.y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 255, 210, .2)';
    ctx.fill();
    ctx.setLineDash([6 * px, 4 * px]);
    ctx.strokeStyle = '#00ffd2';
    ctx.lineWidth = 2 * px;
    ctx.stroke();
  });
  const entram = () => { const campo = $('#npc-escondido'); return !campo || campo.checked; };
  const porToken = dados => op('token.criar', { cena: S.cena.id, ...dados }).then(({ resultado }) => M.escolherQuandoChegar([resultado.token])).catch(nada);
  soltar.personagem = (id, { x, y }) => porToken({ personagem: id, x, y });
  soltar.npc = (id, { x, y }) => porToken({ npc: id, escondido: entram(), x, y });
  soltar.cena = id => irPara(id);

  // A imagem do computador: o mestre diz se é do cenário (um tile) ou um token.
  function soltarArquivo(arquivo, ponto, onde) {
    if (!arquivo) return;
    const video = /^video\/(webm|mp4)$/.test(arquivo.type);
    if (!video && !/^image\/(png|jpeg|webp|svg\+xml)$/.test(arquivo.type)) { aviso('Solte uma imagem (PNG, JPEG, WebP ou SVG) ou um vídeo (WebM ou MP4).', 'erro'); return; }
    const nome = arquivo.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'Imagem';
    const falhou = error => { if (error.message && !/^\d+$/.test(error.message)) aviso(error.message, 'erro'); };
    const tile = async () => {
      const { midia, largura, altura } = await M.enviarMidia(arquivo);
      const encolhe = Math.min(1, (S.cena.largura / 2) / (largura || 1), (S.cena.altura / 2) / (altura || 1));
      const [w, h] = [largura, altura].map(lado => Math.max(10, Math.round((lado || 200) * encolhe)));
      const { resultado } = await op('tile.criar', { cena: S.cena.id, midia, x: Math.round(ponto.x - w / 2), y: Math.round(ponto.y - h / 2), largura: w, altura: h });
      M.escolherFerramenta('tiles');
      S.tileSel = resultado.tile;
      redesenhar();
    };
    const token = async () => {
      const { midia } = await M.enviarMidia(arquivo);
      await porToken({ livre: { nome }, midia, escondido: entram(), ...M.encaixar(ponto, 1) });
    };
    M.mostrarMenu(nome, [
      { nome: 'Pôr no cenário (tile)', fazer: () => tile().catch(falhou) },
      ...(video ? [] : [{ nome: 'Pôr como token', fazer: () => token().catch(falhou) }])
    ], onde);
  }

  // ---------------- A busca ----------------
  // Um campo no alto da lista, que só esconde as linhas (a lista continua a mesma). O texto fica de um redesenho para outro.
  const buscas = new Map();
  function comBusca(lista, id, rotulo, linhas) {
    const campo = document.createElement('input');
    Object.assign(campo, { id, type: 'search', className: 'busca', placeholder: rotulo, value: buscas.get(id) || '' });
    campo.setAttribute('aria-label', rotulo);
    const filtrar = () => {
      buscas.set(id, campo.value);
      const pedido = plano(campo.value).trim();
      for (const { texto, elementos } of linhas) { const mostra = plano(texto).includes(pedido); for (const elemento of elementos) elemento.hidden = !mostra; }
    };
    campo.addEventListener('input', event => { event.stopPropagation(); filtrar(); });
    lista.before(campo);
    filtrar();
  }

  // ---------------- As fichas ----------------
  const abertos = new Set((store.get('npcsAbertos') || 'Seus NPCs').split('|'));
  function acertarFichas() {
    if (!gm()) return;
    const naCena = new Set([...S.tokens.values()].map(token => token.personagem).filter(Boolean));
    const linhas = [];
    for (const botao of $$('#fichas [data-abrir-ficha]')) {
      const li = botao.closest('li');
      const id = botao.dataset.abrirFicha;
      const ficha = S.personagens.find(item => item.id === id);
      if (!ficha) continue;
      if (!naCena.has(id)) { arrastavel(li, 'personagem', id, { tamanho: 1, nome: ficha.nome }); li.title = 'Arraste para o mapa'; }
      const aberta = li.nextElementSibling && li.nextElementSibling.matches('.ficha-aberta') ? [li.nextElementSibling] : [];
      linhas.push({ texto: `${ficha.nome} ${ficha.apelido || ''}`, elementos: [li, ...aberta] });
    }
    if (linhas.length > 5) comBusca(linhas[0].elementos[0].parentElement, 'personagem-busca', 'Buscar personagem', linhas);

    const buscando = Boolean(($('#npc-busca') || {}).value);
    for (const botao of $$('#fichas [data-por-npc]')) {
      const npc = S.npcs.find(item => item.id === botao.dataset.porNpc);
      if (!npc) continue;
      const li = botao.closest('li');
      arrastavel(li, 'npc', npc.id, { tamanho: npc.tipo === 'veiculo' ? 2 : 1, nome: npc.nome });
      li.title = 'Arraste para o mapa';
    }
    for (const lista of new Set($$('#fichas [data-por-npc]').map(botao => botao.closest('ul')))) {
      const titulo = lista.previousElementSibling;
      const grupo = titulo.textContent;
      const aberto = buscando || abertos.has(grupo);
      const cabeca = document.createElement('button');
      cabeca.type = 'button';
      cabeca.className = 'grupo-npc grupo-abre';
      cabeca.setAttribute('aria-expanded', String(aberto));
      cabeca.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg><span>${esc(grupo)}</span><small>${lista.children.length}</small>`;
      lista.hidden = !aberto;
      cabeca.addEventListener('click', event => {
        event.stopPropagation();
        lista.hidden = !lista.hidden;
        cabeca.setAttribute('aria-expanded', String(!lista.hidden));
        if (buscando) return;
        if (lista.hidden) abertos.delete(grupo); else abertos.add(grupo);
        store.set('npcsAbertos', [...abertos].join('|'));
      });
      titulo.replaceWith(cabeca);
    }
  }

  // ---------------- As cenas ----------------
  const irPara = id => { if (!S.cena || S.cena.id !== id) op('cena.ver', { cena: id === S.cenaAtiva ? null : id }).catch(nada); };
  const ESTRELA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>';
  const miniatura = cena => (cena.miniatura ? `<img src="${esc(cena.miniatura)}" alt="" loading="lazy" draggable="false">` : `<i aria-hidden="true">${esc(M.iniciais(cena.nome))}</i>`);
  function acertarCenas() {
    if (!gm()) return;
    const linhas = [];
    for (const botao of $$('#cena-painel [data-cena-apagar]')) {
      const id = botao.dataset.cenaApagar;
      const cena = S.cenas.find(item => item.id === id);
      if (!cena) continue;
      const li = botao.closest('li');
      li.classList.add('cena-linha');
      li.insertAdjacentHTML('afterbegin', `<span class="cena-mini">${miniatura(cena)}<button type="button" class="cena-fixar" aria-pressed="${Boolean(cena.fixada)}" title="${cena.fixada ? 'Tirar do alto da tela' : 'Fixar no alto da tela'}" aria-label="Fixar ${esc(cena.nome)} no alto da tela">${ESTRELA}</button></span>`);
      li.querySelector('.cena-fixar').addEventListener('click', event => { event.stopPropagation(); op('cena.fixar', { cena: id, fixada: !cena.fixada }).catch(nada); });
      arrastavel(li, 'cena', id, { nome: cena.nome });
      li.title = 'Arraste na lista para mudar a ordem, ou para o mapa para ir até ela';
      // Soltar em cima de outra: entra antes ou depois dela.
      const depois = event => { const caixa = li.getBoundingClientRect(); return event.clientY > caixa.top + caixa.height / 2; };
      li.addEventListener('dragover', event => {
        if (!levado || levado.tipo !== 'cena' || levado.id === id) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        li.classList.toggle('cai-depois', depois(event));
        li.classList.toggle('cai-antes', !depois(event));
      });
      li.addEventListener('dragleave', () => li.classList.remove('cai-antes', 'cai-depois'));
      li.addEventListener('drop', event => {
        li.classList.remove('cai-antes', 'cai-depois');
        if (!levado || levado.tipo !== 'cena' || levado.id === id) return;
        event.preventDefault();
        const ordem = S.cenas.map(item => item.id).filter(item => item !== levado.id);
        ordem.splice(ordem.indexOf(id) + (depois(event) ? 1 : 0), 0, levado.id);
        op('cenas.ordem', { cenas: ordem }).catch(nada);
      });
      linhas.push({ texto: cena.nome, elementos: [li] });
    }
    if (linhas.length > 5) comBusca(linhas[0].elementos[0].parentElement, 'cena-busca', 'Buscar cena', linhas);
  }
  ao('lista', nome => (nome === 'fichas' ? acertarFichas() : acertarCenas()));

  // As fixadas, ao lado da escolha da cena: um clique troca.
  const barra = document.createElement('nav');
  barra.id = 'barra-cenas';
  barra.className = 'barra-cenas';
  barra.setAttribute('aria-label', 'Cenas fixadas');
  barra.hidden = true;
  $('#pastilha .topo-cena').after(barra);
  function renderBarra() {
    const fixadas = gm() ? S.cenas.filter(cena => cena.fixada) : [];
    barra.hidden = !fixadas.length;
    barra.innerHTML = fixadas.map(cena => `<button type="button" data-cena="${esc(cena.id)}"${S.cena && S.cena.id === cena.id ? ' aria-current="true"' : ''} title="${esc(cena.nome)}${cena.ativa ? ' (aberta para os jogadores)' : ''}">${miniatura(cena)}<span>${esc(cena.nome)}</span>${cena.ativa ? '<b aria-hidden="true"></b>' : ''}</button>`).join('');
  }
  barra.addEventListener('click', event => { const botao = event.target.closest('[data-cena]'); if (botao) irPara(botao.dataset.cena); });
  for (const evento of ['cenas', 'cena', 'estado']) ao(evento, renderBarra);

  // As miniaturas: o navegador do mestre encolhe o mapa (uma vez por mapa) e guarda. Uma de cada vez, quando ele abre a aba
  // Cena ou a cena.
  const [LARGURA, ALTURA] = [240, 135];
  const tentadas = new Set();
  let fazendo = false;
  function abrirMapa(cena) {
    return new Promise((resolve, reject) => {
      const item = document.createElement(cena.video ? 'video' : 'img');
      item.onerror = () => reject(new Error('sem mapa'));
      if (cena.video) { Object.assign(item, { muted: true, playsInline: true, preload: 'auto' }); item.onloadeddata = () => resolve([item, item.videoWidth, item.videoHeight]); } else item.onload = () => resolve([item, item.naturalWidth, item.naturalHeight]);
      item.src = cena.mapa;
    });
  }
  async function fazerMiniaturas(soEsta = null) {
    if (fazendo || !gm()) return;
    fazendo = true;
    try {
      for (;;) {
        const cena = S.cenas.find(item => item.mapa && !item.miniatura && !tentadas.has(item.mapa) && (!soEsta || item.id === soEsta));
        if (!cena) break;
        tentadas.add(cena.mapa);
        try {
          const [item, largura, altura] = await abrirMapa(cena);
          const tela = document.createElement('canvas');
          [tela.width, tela.height] = [LARGURA, ALTURA];
          const escala = Math.max(LARGURA / largura, ALTURA / altura);
          tela.getContext('2d').drawImage(item, (LARGURA - largura * escala) / 2, (ALTURA - altura * escala) / 2, largura * escala, altura * escala);
          const blob = await new Promise(resolve => tela.toBlob(resolve, 'image/webp', 0.8));
          if (!blob) continue;
          const { midia } = await M.enviarMidia(blob);
          await op('cena.miniatura', { cena: cena.id, midia });
        } catch { /* sem miniatura: ficam as letras */ }
      }
    } finally { fazendo = false; }
  }
  ao('aba', nome => { if (nome === 'cena') setTimeout(() => fazerMiniaturas(), 400); });
  ao('cena', () => { if (S.cena) setTimeout(() => fazerMiniaturas(S.cena && S.cena.id), 1500); });

  Object.assign(M, { soltar, arrastavel, comBusca });
  // Depois de outra aba: o campo da busca de cenas não segura a lista velha.
  document.addEventListener('focusout', event => { if (event.target.id === 'cena-busca') renderBarra(); });
})();
