// Motor da wiki: menu, busca por seção, índice "Nesta página", ferramentas de mesa e mapa.
// É o mesmo para a visão do mestre (index.html) e a dos jogadores (jogadores.html).
// O conteúdo da campanha vem de window.wikiConfig; as regras, dos arquivos system-*.js.
(() => {
  const config = window.wikiConfig || {};
  const campaigns = config.campaigns || [];
  const markdownDocs = config.markdownDocs || {};
  const markdownCache = {};
  const storagePrefix = config.storagePrefix || 'night-city';
  const localGet = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const localSet = (key, value) => { try { if (value === null || value === undefined) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* armazenamento indisponível */ } };

  // ---------------- Preferências na conta ----------------
  // Fixadas, grupos recolhidos, barra compacta e recentes acompanham a conta (o jogador, ou o mestre): ficam no
  // servidor (api/eu/preferencias) e numa cópia no aparelho, e valem iguais no celular e no computador. Visitante e
  // wiki sem servidor: só no aparelho. O que o aparelho já tinha e a conta ainda não sobe na primeira vez.
  // O menu da conta e a visão dos jogadores guardam aqui as deles (wikiApp.prefs) e ouvem "wiki:preferencias",
  // quando o servidor responde.
  const SYNCED = ['fixadas', 'grupos-fechados', 'grupos-abertos', 'barra-compacta', 'recentes'];
  const prefs = (() => {
    let owner = localGet('night-city-dono') || 'aparelho'; // a conta do último que entrou neste aparelho
    let server = null; // null = sem conta (ou ainda não leu)
    let pending = {};
    let early = {}; // gravado antes de o servidor responder: entra na conta quando ele responder (se ela ainda não tiver)
    let timer = null;
    const localKey = key => `night-city-pref-${owner}-${key}`;
    // keepalive: o pedido sobrevive à página sendo fechada ou recarregada (o que mudou logo antes não se perde).
    function flush() {
      clearTimeout(timer);
      timer = null;
      const valores = pending;
      pending = {};
      if (!Object.keys(valores).length) return Promise.resolve();
      return fetch('api/eu/preferencias', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ valores }), cache: 'no-store', keepalive: true })
        .then(response => {
          // A conta saiu (deste ou de outro aparelho): para de mandar; fica só no aparelho.
          if (response.status === 401) { server = null; pending = {}; return; }
          if (!response.ok) throw new Error(response.status);
        })
        .catch(() => { if (server) pending = { ...valores, ...pending }; }); // sem rede: tenta na próxima mudança
    }
    const schedule = () => { if (server && !timer) timer = setTimeout(flush, 800); };
    const put = (key, value) => { if (!server) { early[key] = value; return; } if (value === null || value === undefined) delete server[key]; else server[key] = value; pending[key] = value === undefined ? null : value; schedule(); };
    return {
      get(key) {
        if (server && key in server) return server[key];
        const raw = localGet(localKey(key));
        if (raw === null) return undefined;
        try { return JSON.parse(raw); } catch { return undefined; }
      },
      set(key, value) { localSet(localKey(key), value === null || value === undefined ? null : JSON.stringify(value)); put(key, value); },
      // As chaves da própria wiki (SYNCED): no servidor como "<prefixo>:<chave>"; no aparelho, com o nome de sempre.
      rawGet: key => (server && `${storagePrefix}:${key}` in server ? server[`${storagePrefix}:${key}`] : undefined),
      rawSet: (key, value) => put(`${storagePrefix}:${key}`, value),
      async load() {
        if (location.protocol === 'file:') return;
        let data = null;
        try { const response = await fetch('api/eu/preferencias', { cache: 'no-store' }); if (response.ok) data = await response.json(); } catch { /* sem rede */ }
        if (!data || !data.dono) return; // visitante: só no aparelho
        owner = data.dono;
        localSet('night-city-dono', owner);
        server = { ...(data.valores || {}) };
        for (const [key, value] of Object.entries(early)) if (!(key in server) && value !== null && value !== undefined) { server[key] = value; pending[key] = value; }
        early = {};
        for (const key of SYNCED) {
          const name = `${storagePrefix}:${key}`;
          const raw = localGet(`${storagePrefix}-${key}`);
          if (name in server) localSet(`${storagePrefix}-${key}`, server[name]);
          else if (raw !== null && raw !== '') { server[name] = raw; pending[name] = raw; }
        }
        schedule();
        document.dispatchEvent(new CustomEvent('wiki:preferencias'));
      },
      loaded: () => Boolean(server),
      flush: () => { if (server) flush(); },
      // Sair da conta: manda o que falta e para de sincronizar (o que vier depois fica só no aparelho).
      forget: () => { const last = server ? flush() : Promise.resolve(); server = null; pending = {}; early = {}; return last; }
    };
  })();
  // Fechar, recarregar ou trocar de aba: manda o que falta.
  window.addEventListener('pagehide', () => prefs.flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') prefs.flush(); });
  const storage = {
    get: key => { const synced = SYNCED.includes(key) ? prefs.rawGet(key) : undefined; return synced !== undefined ? synced : localGet(`${storagePrefix}-${key}`); },
    set: (key, value) => { localSet(`${storagePrefix}-${key}`, value); if (SYNCED.includes(key)) prefs.rawSet(key, value); }
  };
  // ---------------- Tema ----------------
  // Fieldbook (o amarelo de sempre) ou 2077 (o vermelho do menu do jogo, netwire.css), escolhido no menu da conta. Fica
  // na conta (prefs "tema"), igual no celular e no computador; o script do <head> já aplica a cópia do aparelho antes de
  // desenhar, para não piscar o outro tema.
  // O Fieldbook se aposentou na reestruturação de UX de 2026-12: o 2077 é o tema único (a escolha velha não vale mais).
  const THEMES = { 2077: { nome: '2077', cor: '#191a1e' } };
  // O tema de quem ainda não escolheu (config.temaPadrao): o 2077, nas duas wikis (decisão de 2026-10-29); o Fieldbook
  // fica como variação. Só a escolha diferente do padrão fica gravada (o script do <head> de cada página sabe o padrão).
  const defaultTheme = THEMES[config.temaPadrao] ? config.temaPadrao : '2077';
  const theme = {
    list: () => Object.entries(THEMES).map(([id, item]) => ({ id, nome: item.nome })),
    get: () => (THEMES[prefs.get('tema')] ? prefs.get('tema') : defaultTheme),
    apply() {
      const id = theme.get();
      if (id === 'fieldbook') delete document.documentElement.dataset.tema;
      else document.documentElement.dataset.tema = id;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[id].cor);
    },
    set(id) {
      if (!THEMES[id]) return;
      prefs.set('tema', id === defaultTheme ? null : id);
      theme.apply();
      document.dispatchEvent(new CustomEvent('wiki:tema', { detail: { id } }));
    }
  };
  // A casca: só a NetWire (as abas do topo e, no celular, a barra de baixo). A clássica (a barra lateral com as abas
  // Campanhas e Sistema) se aposentou na reestruturação de UX de 2026-12: a escolha velha gravada não vale mais.
  const shell = {
    get: () => 'netwire',
    apply() { delete document.documentElement.dataset.casca; },
    set() { shell.apply(); }
  };
  // O tamanho da leitura (o menu da conta, prefs "leitura"): Compacto, Confortável (o padrão) ou Grande. A letra da wiki
  // é toda em rem: a raiz muda, e tudo acompanha (e o tamanho de letra do navegador também vale).
  const READING = { compacto: 'Compacto', confortavel: 'Confortável', grande: 'Grande' };
  const reading = {
    list: () => Object.entries(READING).map(([id, nome]) => ({ id, nome })),
    get: () => (READING[prefs.get('leitura')] ? prefs.get('leitura') : 'confortavel'),
    apply() {
      const id = reading.get();
      if (id === 'confortavel') delete document.documentElement.dataset.leitura;
      else document.documentElement.dataset.leitura = id;
    },
    set(id) {
      if (!READING[id]) return;
      prefs.set('leitura', id === 'confortavel' ? null : id);
      reading.apply();
    }
  };
  // O som da loja (a fase 6c da reestruturação de UX, opcional): desligado por padrão (o menu da conta, prefs "som").
  // Feito pelo WebAudio, sem arquivo nem licença: um clique ao pôr no pedido e uma "transferência" (dois bipes que sobem)
  // no pedido enviado e no aprovado. Baixo, curto, e nada sem um clique antes (o navegador exige).
  const sound = {
    on: () => prefs.get('som') === 'ligado',
    set(on) { prefs.set('som', on ? 'ligado' : null); },
    play(kind) {
      if (!sound.on()) return;
      try {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        const context = sound.context || (sound.context = new Context());
        const notes = kind === 'transferencia' ? [[660, 0, 0.08], [990, 0.1, 0.12]] : [[1200, 0, 0.03]];
        for (const [frequency, start, length] of notes) {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = 'square';
          oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0.04, context.currentTime + start);
          gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + start + length);
          oscillator.connect(gain).connect(context.destination);
          oscillator.start(context.currentTime + start);
          oscillator.stop(context.currentTime + start + length + 0.02);
        }
      } catch { /* sem áudio: nada */ }
    }
  };
  window.wikiSound = sound;
  reading.apply();
  shell.apply();
  theme.apply();
  shell.apply();
  document.addEventListener('wiki:preferencias', () => { theme.apply(); shell.apply(); });

  const mapPages = ['campaignMap', ...(config.mapPages || [])];
  const mapData = () => (config.mapData ? config.mapData() : window.campaignMapData);
  // A largura de cada página nas telas largas (netwire.css §12 e o fim do wiki.css, "Telas largas"): os painéis crescem
  // até 2200 px, os catálogos (a Loja e Personagens inclusive) e o Escudo até 2800 px, e as de leitura (o padrão:
  // sessões, documentos, regras) ficam na medida de sempre. Uma página pode dizer a dela (page.largura, config.larguras).
  const PAGE_WIDTHS = Object.assign({
    home: 'painel', ficha: 'painel', personagem: 'painel', agenda: 'painel', campanhas: 'painel', notes: 'painel', inicio: 'painel', pvHome: 'painel',
    loja: 'catalogo', personagens: 'catalogo', weapons2077: 'catalogo', cyberware2077: 'catalogo', cyberware: 'catalogo', gear: 'catalogo', modsArmas: 'catalogo',
    quickhacks: 'catalogo', netArsenal: 'catalogo', npcs: 'catalogo', bcArmas: 'catalogo', bcCyberware: 'catalogo', bcModa: 'catalogo', bcEquipamento: 'catalogo', bcVeiculos: 'catalogo',
    screen: 'referencia', sessao: 'tela',
    // As regras em grade (o "Ficou para depois" do relatório de UX de 2026-12-04): as seções lado a lado, em colunas de
    // leitura. O Elenco e os Lugares em zonas: os títulos e as tabelas na largura toda, as pessoas e os lugares em colunas.
    checks: 'regras', combat: 'regras', damage: 'regras', humanity: 'regras', economy: 'regras', roles: 'regras', creation: 'regras',
    lifepath: 'regras', advancement: 'regras', netrunning: 'regras', encounters: 'regras', skills: 'regras', bcGuia: 'regras',
    people: 'zonas', lugares: 'zonas'
  }, config.larguras || {});

  const systemSections = [
    // "Consulta rápida": "Na mesa" dizia o mesmo que o grupo do mestre e o Foundry (a fase 4 da reestruturação de UX).
    { group: 'Consulta rápida', pages: [
      { id: 'screen', label: 'Escudo do mestre', icon: 'GM' },
      { id: 'skills', label: 'Perícias por STAT', icon: 'SK' },
      { id: 'npcs', label: 'Fichas de NPC', icon: 'NPC' },
      { id: 'encounters', label: 'Encontros de 2077', icon: 'EN' },
      { id: 'glossary', label: 'Glossário', icon: 'G' },
      { id: 'indice', label: 'Índice A–Z', icon: 'AZ' }
    ]},
    { group: 'Regras', pages: [
      { id: 'checks', label: 'Testes e dificuldades', icon: 'R' },
      { id: 'combat', label: 'Combate', icon: 'C' },
      { id: 'damage', label: 'Dano, ferimentos e cura', icon: 'D' },
      { id: 'humanity', label: 'Humanidade e drogas', icon: 'H' },
      { id: 'economy', label: 'Economia', icon: 'EB' },
      { id: 'roles', label: 'Roles', icon: 'F' },
      { id: 'creation', label: 'Criação de personagens', icon: 'P' },
      { id: 'lifepath', label: 'Lifepath', icon: 'LP' },
      { id: 'advancement', label: 'Avanço e Pontos de Melhoria', icon: 'IP' }
    ]},
    { group: 'Netrunning', pages: [
      { id: 'netrunning', label: 'Regras de netrunning', icon: 'N' },
      { id: 'quickhacks', label: 'Quickhacks', icon: 'QH' },
      { id: 'netArsenal', label: 'Arsenal: ICE, programas, upgrades', icon: 'ICE' }
    ]},
    { group: 'Catálogos', pages: [
      { id: 'weapons2077', label: 'Armas de 2077', icon: 'W' },
      { id: 'cyberware2077', label: 'Cyberware de 2077', icon: 'CW' },
      { id: 'cyberware', label: 'Cyberware do RED', icon: 'K' },
      { id: 'gear', label: 'Armas e equipamento do RED', icon: 'E' },
      { id: 'modsArmas', label: 'Modificações de armas', icon: 'MA' }
    ]},
    { group: 'Black Chrome', pages: [
      { id: 'bcGuia', label: 'Como usar o Black Chrome', icon: 'BC' },
      { id: 'bcArmas', label: 'Armas', icon: 'BW' },
      { id: 'bcCyberware', label: 'Cyberware', icon: 'BCW' },
      { id: 'bcModa', label: 'Moda e armadura', icon: 'BM' },
      { id: 'bcEquipamento', label: 'Equipamento e apps', icon: 'BE' },
      { id: 'bcQuadros', label: 'Quadros lineares', icon: 'LF' },
      { id: 'bcVeiculos', label: 'Veículos', icon: 'BV' },
      { id: 'bcMercados', label: 'Mercados Noturnos', icon: 'NM' }
    ]},
    { group: 'Fontes', pages: [
      { id: 'supplement2077', label: 'Suplemento de fã', icon: '77' },
      { id: 'sources', label: 'Livros de referência', icon: 'L' }
    ]}
  ];

  // Páginas de regra que viraram parte de outra quando as regras foram unificadas (Mission Kit sobre o RED; do suplemento
  // de fã, só os itens aprovados): o endereço antigo continua abrindo. Cada wiki pode somar os dela (config.aliases).
  const aliases = {
    net2077: { id: 'netrunning', section: 'quickhacks-no-neuroport' },
    roles2077: { id: 'roles', section: 'nos-anos-2070' },
    os2077: { id: 'cyberware2077', section: 'berserk-e-sandevistan' },
    ...(config.aliases || {})
  };
  const pageContent = Object.assign({}, window.systemCatalog || {}, (window.systemRules || {}).pages || {}, (window.systemNet || {}).pages || {}, (window.system2077 || {}).pages || {}, (window.systemBlackChrome || {}).pages || {}, (window.systemModificacoes || {}).pages || {}, (window.systemGlossary || {}).pages || {}, (window.fieldbookSobDemanda || window.characterCreator || {}).pages || {}, config.pageContent || {});
  Object.entries(markdownDocs).forEach(([id, doc]) => {
    pageContent[id] = { eyebrow: doc.eyebrow, title: doc.title, lede: doc.lede, html: `<div class="md-doc" id="md-doc">Carregando ${doc.file}…</div>` };
  });
  applyGmNotes(config.gmNotes || []);
  // Um nome próprio para uma página de regra nesta wiki (config.rotulos: { id: 'Nome' }): no menu, no título e na busca.
  // Os jogadores leem o Escudo do mestre como "Tabelas rápidas".
  Object.entries(config.rotulos || {}).forEach(([id, label]) => {
    systemSections.forEach(group => group.pages.forEach(page => { if (page.id === id) page.label = label; }));
    if (pageContent[id]) pageContent[id] = { ...pageContent[id], title: label };
  });
  // O modo sessão, na wiki do mestre (config.modoSessao; a fase 5 da reestruturação de UX): a página dos painéis
  // (setupSessionMode) e a tecla M. Dentro de um painel (?painel, a moldura), a página não empilha histórico.
  const EMBED = document.documentElement.hasAttribute('data-painel');
  if (config.modoSessao) {
    pageContent.sessao = { eyebrow: 'Bastidores / durante a sessão', title: 'Modo sessão', lede: 'As páginas da sessão lado a lado: o roteiro ou o Narrar, os NPCs, o Escudo, o Estado da campanha e a Loja. Cada painel troca pela lista no alto dele; a tecla <kbd>M</kbd> abre e fecha este modo.', html: '<div class="sessao-loja" data-sessao-loja hidden></div><div class="sessao" data-sessao></div>' };
  }
  // Índice A–Z: montado na hora a partir do índice de busca (setupIndex).
  pageContent.indice = {
    eyebrow: 'Na mesa / tudo que tem cartão', title: 'Índice A–Z',
    lede: 'Todos os itens da wiki numa lista só: armas, cyberware, programas, ICE, quickhacks, pessoas e fichas. Digite para filtrar e clique para abrir o cartão.',
    html: '<div class="section" data-toc="Filtrar"><h3>Filtrar</h3><label class="skill-search"><input id="index-filter" type="search" placeholder="Nome, tipo ou página" autocomplete="off"></label><p class="note-status" id="index-count"></p></div><div id="index-list"></div>'
  };
  // Uma entrada do menu pode reunir várias páginas em abas (tabs: [{ id, label }]): só a entrada aparece na barra
  // lateral, e cada página ganha a barra de abas no topo. As páginas continuam com o próprio endereço e na busca.
  const withTabs = page => [page.id, ...(page.tabs || []).map(tab => tab.id).filter(id => id !== page.id)];
  const pageWorkspace = Object.fromEntries([
    ...campaigns.flatMap(campaign => campaign.groups.flatMap(group => group.pages.flatMap(page => withTabs(page).map(id => [id, 'campaigns'])))),
    ...systemSections.flatMap(group => group.pages.map(page => [page.id, 'system']))
  ]);

  // Notas de campanha só existem na visão do mestre: entram aqui, no fim da seção ou do cartão indicado.
  function applyGmNotes(notes) {
    const byPage = {};
    notes.forEach(note => (byPage[note.page] = byPage[note.page] || []).push(note));
    Object.entries(byPage).forEach(([id, pageNotes]) => {
      const page = pageContent[id];
      if (!page) return;
      const holder = document.createElement('div');
      holder.innerHTML = page.html;
      pageNotes.forEach(note => {
        const target = note.name ? holder.querySelector(`[data-toc="${CSS.escape(note.name)}"]`) : holder;
        if (target) target.insertAdjacentHTML('beforeend', note.html);
        else console.warn('Nota do mestre sem destino:', note.page, note.name);
      });
      page.html = holder.innerHTML;
    });
  }

    const navigation = document.getElementById('navigation');
    const content = document.getElementById('content');
    const search = document.getElementById('search');
    let currentPage = 'home';
    let pageBeforeSession = '';
    let currentWorkspace = storage.get('workspace') || 'campaigns';
    // Um painel do modo sessão abre na campanha de quem o abriu (?painel=<campanha>) e não muda a escolhida no aparelho.
    const frameCampaign = EMBED ? new URLSearchParams(location.search).get('painel') : '';
    let activeCampaignId = (campaigns.some(item => item.id === frameCampaign) && frameCampaign) || storage.get('active-campaign') || (campaigns[0] || {}).id;
    let campaignMapCategory = 'all';
    let campaignMapAct = 'all';
    let campaignMapView = { x: 0, y: 0, width: 5600, height: 5320 };
    let campaignMapBounds = { ...campaignMapView };
    let campaignMapTiles = null;
    let campaignMapCleanup = null;
    let campaignMapUI = null;
    let campaignMapSelected = null;
    let campaignMapQuery = '';

    // ---------------- Campanha ativa ----------------
    // Cada campanha tem as suas páginas (config.campaigns[].groups). A página inicial é config.homePage se a campanha
    // a tiver; senão, a primeira dela. Trocar de campanha muda a cor e o nome no topo e avisa as páginas (evento
    // "wiki:campanha"), que recarregam o que é da campanha (personagens, loja, Publicar).
    const activeCampaign = () => campaigns.find(item => item.id === activeCampaignId) || campaigns[0] || null;
    const pagesOf = campaign => (campaign ? campaign.groups.flatMap(group => group.pages.flatMap(withTabs)) : []);
    // A entrada do menu que tem esta página como aba (a da campanha ativa primeiro); null se a página não é aba.
    function tabHost(id) {
      for (const campaign of [activeCampaign(), ...campaigns].filter(Boolean)) {
        for (const group of campaign.groups) for (const page of group.pages) if (page.tabs && page.tabs.some(tab => tab.id === id)) return page;
      }
      return null;
    }
    // O botão do menu que fica aceso para esta página: o dela, ou o da entrada que a tem como aba.
    const navIdOf = id => (tabHost(id) || { id }).id;
    function homePage() {
      const pages = pagesOf(activeCampaign()).filter(id => pageContent[id]);
      return pages.includes(config.homePage) || !pages.length ? config.homePage || 'home' : pages[0];
    }
    // O hub das campanhas (hub.js): fora do menu de cada campanha, para quem tem campanha. '' sem ele.
    const hubPage = () => (!EMBED && config.hubPage && pageContent[config.hubPage] ? config.hubPage : '');
    function showCampaign() {
      const campaign = activeCampaign();
      if (!campaign) return;
      document.documentElement.style.setProperty('--campanha-cor', campaign.color || '');
      const meta = document.querySelector('.top-meta');
      if (meta && config.topMeta) meta.textContent = config.topMeta(campaign);
    }
    function setCampaign(id) {
      if (!campaigns.some(item => item.id === id) || id === activeCampaignId) return false;
      activeCampaignId = id;
      if (!EMBED) storage.set('active-campaign', id);
      // A mesa (relógios e bloco) é de cada campanha: lê a da nova.
      table = null;
      loadTable();
      showCampaign();
      buildNavigation();
      document.dispatchEvent(new CustomEvent('wiki:campanha', { detail: activeCampaign() }));
      return true;
    }

    // ---------------- Barra lateral ----------------
    // Duas áreas, nas abas de cima da barra: Campanhas (os grupos da campanha, o primeiro com o nome dela) e Sistema (os
    // das regras). As fixadas aparecem nas duas. Os grupos recolhem (clique no nome; a conta lembra) e, fechados, mostram
    // quantas páginas têm. Também há os selos de novidade nas páginas (setBadges) e o botão ☰ da barra de cima: no
    // computador deixa a barra compacta (só os ícones); no celular abre a gaveta.
    const narrow = window.matchMedia('(max-width: 820px)');
    const badges = {};
    const readSet = key => { try { return new Set(JSON.parse(storage.get(key) || '[]')); } catch { return new Set(); } };
    const closedGroups = () => readSet('grupos-fechados');
    const openedGroups = () => readSet('grupos-abertos');
    // Começam fechados os grupos das regras que não são de mesa. O que a pessoa abre ou fecha fica como ela deixou.
    const CLOSED_BY_DEFAULT = new Set(['system:Netrunning', 'system:Catálogos', 'system:Black Chrome', 'system:Fontes']);
    const isClosed = (key, closed, opened) => closed.has(key) || (CLOSED_BY_DEFAULT.has(key) && !opened.has(key));
    const compact = () => document.body.classList.contains('sidebar-compact') && !narrow.matches;

    // ---------------- Páginas fixadas ----------------
    // O botão "Fixar" ao lado do título põe a página no grupo Fixadas, no topo da barra lateral (nas duas abas). Até 8; a
    // mais antiga sai quando passa disso.
    const PIN_LIMIT = 8;
    const pinned = () => { try { return JSON.parse(storage.get('fixadas') || '[]').filter(id => pageContent[id]); } catch { return []; } };
    const pinnable = id => Boolean(pageContent[id]) && id !== 'criador';
    // Rótulo e ícone do menu (o mesmo da página no menu dela); página fora do menu usa o título.
    function navEntry(id) {
      for (const group of [...campaigns.flatMap(campaign => campaign.groups), ...systemSections]) {
        const page = group.pages.find(item => item.id === id);
        if (page) return { id, label: page.label, icon: page.icon };
      }
      const host = tabHost(id);
      if (host) return { id, label: `${host.label} › ${host.tabs.find(tab => tab.id === id).label}`, icon: host.icon };
      return { id, label: escapeHtml(String(pageContent[id].title).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()), icon: '★' };
    }
    const pinButton = id => {
      const on = pinned().includes(id);
      return `<button type="button" class="pin-page" data-pin="${id}" aria-pressed="${on}" title="${on ? 'Tirar das fixadas' : 'Fixar no topo da barra lateral'}">${on ? '★ Fixada' : '☆ Fixar'}</button>`;
    };
    function togglePin(id) {
      const list = pinned();
      if (list.includes(id)) list.splice(list.indexOf(id), 1);
      else { list.push(id); if (list.length > PIN_LIMIT) list.shift(); }
      storage.set('fixadas', JSON.stringify(list));
      buildNavigation();
      // A lista da página ao lado (as fixadas).
      drawSplit();
      const button = content.querySelector(`[data-pin="${id}"]`);
      if (button) button.outerHTML = pinButton(id);
    }

    function buildNavigation() {
      const campaign = activeCampaign();
      activeCampaignId = campaign.id;
      // key: a área e o nome original do grupo (o primeiro grupo da campanha aparece com o nome dela). Fixadas: nas duas
      // abas.
      const pins = pinned().map(navEntry);
      const groups = [...(pins.length ? [{ key: 'fixadas', group: 'Fixadas', pages: pins, shared: true }] : []), ...(currentWorkspace === 'campaigns'
        ? campaign.groups.map((group, index) => ({ ...group, key: `campaigns:${group.group}`, group: index === 0 ? campaign.name : group.group, campaignLabel: index === 0 }))
        : systemSections.map(group => ({ ...group, key: `system:${group.group}` })))];
      // Páginas que não existem nesta visão (ex.: só do mestre) somem do menu.
      const visibleGroups = groups.map(group => ({ ...group, pages: group.pages.filter(page => pageContent[page.id]) })).filter(group => group.pages.length);
      const campaignPicker = currentWorkspace === 'campaigns' && campaigns.length > 1
        ? `<label class="campaign-picker"><span class="nav-label">Campanha ativa</span><select id="campaign-picker">${campaigns.map(item => `<option value="${escapeHtml(item.id)}" ${item.id === campaign.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>`
        : '';
      // A volta para o hub das campanhas, em cima da campanha (as duas wikis, para quem tem o hub).
      const hubLink = hubPage() && currentWorkspace === 'campaigns' ? `<button class="nav-item nav-hub${currentPage === hubPage() ? ' active' : ''}" data-page="${hubPage()}" type="button"${compact() ? ' title="Todas as campanhas"' : ''}><span class="nav-icon" aria-hidden="true">◂</span><span class="nav-text">Todas as campanhas</span></button>` : '';
      const closed = closedGroups();
      const opened = openedGroups();
      const rail = compact();
      const item = page => `<button class="nav-item ${page.className || ''}" data-page="${page.id}" type="button"${rail ? ` title="${escapeHtml(String(page.label).replace(/<[^>]+>/g, ''))}"` : ''}><span class="nav-icon">${page.icon}</span><span class="nav-text">${page.label}</span>${badges[page.id] ? `<span class="nav-badge" aria-label="${badges[page.id]} novidade(s)">${badges[page.id]}</span>` : ''}</button>`;
      // A fixada também abre ao lado (a tela dividida, nas telas largas: o CSS mostra o botão).
      const pinItem = page => `<div class="nav-pin-linha">${item(page)}<button type="button" class="nav-lado" data-lado-abrir="${page.id}" aria-label="Abrir ${escapeHtml(String(page.label).replace(/<[^>]+>/g, ''))} ao lado" title="Abrir ao lado">◫</button></div>`;
      navigation.innerHTML = `${hubLink}${campaignPicker}${visibleGroups.map(group => {
        const key = group.key;
        const shut = isClosed(key, closed, opened) && !group.pages.some(page => page.id === navIdOf(currentPage));
        const news = group.pages.reduce((sum, page) => sum + (badges[page.id] || 0), 0);
        // A contagem do grupo fechado vem do data-count, pelo CSS: o texto do botão fica só com o nome.
        return `<div class="nav-group${shut ? ' collapsed' : ''}${group.shared ? ' nav-pinned' : ''}" data-group-key="${escapeHtml(key)}"><button type="button" class="nav-label nav-group-toggle${group.campaignLabel ? ' nav-campaign' : ''}" aria-expanded="${!shut}" data-count="${group.pages.length}">${escapeHtml(group.group)}${shut && news ? `<span class="nav-badge">${news}</span>` : ''}<span class="nav-chevron" aria-hidden="true"></span></button><div class="nav-items">${group.pages.map(group.shared ? pinItem : item).join('')}</div></div>`;
      }).join('')}`;
      document.querySelectorAll('.workspace-tab').forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.workspace === currentWorkspace)));
      document.getElementById('tab-campaigns').classList.toggle('active', currentWorkspace === 'campaigns');
      document.getElementById('tab-system').classList.toggle('active', currentWorkspace === 'system');
      document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.page === navIdOf(currentPage)));
      drawTopTabs();
    }
    // Selos de novidade: { idDaPágina: quantidade } (0 tira o selo). A visão dos jogadores marca o que o mestre
    // publicou desde a última vez que o jogador abriu a página.
    function setBadges(map) {
      Object.entries(map).forEach(([id, count]) => { if (count > 0) badges[id] = count; else delete badges[id]; });
      buildNavigation();
      // O total também vai no título da aba do navegador ("(3) Night City Fieldbook"): quem deixa a wiki aberta numa
      // aba vê que chegou novidade sem olhar para ela.
      const total = Object.values(badges).reduce((sum, count) => sum + count, 0);
      document.title = total ? `(${total}) ${baseTitle}` : baseTitle;
    }
    const baseTitle = document.title;

    // ---------------- Abas do topo (a casca NetWire) ----------------
    // O menu principal, como o menu do jogo: cada aba reúne páginas (pela lista e pelos nomes dos grupos da campanha) e
    // abre a última que a pessoa viu nela. A barra lateral continua com tudo, nas duas áreas (Campanhas e Sistema): a aba
    // com area 'system' é a área Sistema. No celular, a barra de baixo, com até 4 abas e Menu (a gaveta).
    // config.topTabs: [{ id, label, curto?, inicio? (a página inicial da campanha), paginas?, grupos?, area?, pagina?, celular?,
    //   icone? }].
    // Aba sem nenhuma página nesta campanha (Sessões, numa campanha sem sessões) some.
    const topTabs = config.topTabs || [];
    const lastOfTab = {};
    let topNav = null;
    function ownPages(tab) {
      if (tab.area === 'system') return systemSections.flatMap(group => group.pages.map(page => page.id)).filter(id => pageContent[id]);
      const campaign = activeCampaign();
      const fromGroups = campaign ? campaign.groups.filter(group => (tab.grupos || []).includes(group.group)).flatMap(group => group.pages.flatMap(withTabs)) : [];
      return [...new Set([...(tab.inicio ? [homePage()] : []), ...(tab.paginas || []), ...fromGroups])].filter(id => pageContent[id]);
    }
    // Uma página fica só na primeira aba que a tem (o Resumo do mestre está no grupo da campanha, mas é do Início).
    function tabPages(tab) {
      const taken = new Set();
      for (const item of topTabs) {
        const pages = ownPages(item).filter(id => !taken.has(id));
        if (item === tab) return pages;
        pages.forEach(id => taken.add(id));
      }
      return [];
    }
    // A aba da página aberta: a primeira que a tem; página de regra (ou só da área Sistema) fica na aba da área.
    function activeTopTab() {
      const ids = [currentPage, navIdOf(currentPage)];
      return topTabs.find(tab => tab.area !== 'system' && tabPages(tab).some(id => ids.includes(id)))
        || (currentWorkspace === 'system' || pageWorkspace[currentPage] === 'system' ? topTabs.find(tab => tab.area === 'system') : null)
        || null;
    }
    // Os ícones da barra de baixo do celular (traço de 24 px, na cor da aba): config.topTabs[].icone, ou o id da aba.
    const TAB_ICONS = {
      inicio: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
      campanha: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
      sessoes: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/>',
      mensagens: '<path d="M4 5h16v11H9l-5 4z"/>',
      mesa: '<path d="M7 8h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.8A3 3 0 0 1 3 13v-1a4 4 0 0 1 4-4z"/><path d="M8 10v3M6.5 11.5h3M15.5 11h.01M17.5 12.5h.01"/>',
      bastidores: '<rect x="5" y="4" width="14" height="17" rx="1"/><path d="M9 3h6v3H9zM8 10h8M8 14h8M8 18h5"/>',
      personagens: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5a3 3 0 0 1 0 6M18 14a6 6 0 0 1 3 6"/>',
      personagem: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
      mapa: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
      sistema: '<path d="M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h8"/>',
      menu: '<path d="M4 7h16M4 12h16M4 17h16"/>'
    };
    TAB_ICONS.regras = TAB_ICONS.sistema;
    const tabIcon = id => (TAB_ICONS[id] ? `<svg class="top-tab-icon" viewBox="0 0 24 24" aria-hidden="true">${TAB_ICONS[id]}</svg>` : '');
    // As abas da barra de baixo: as que têm config.topTabs[].celular (na ordem desse número), ou as 4 primeiras.
    function mobileTabs(tabs) {
      const chosen = tabs.filter(tab => tab.celular).sort((x, y) => x.celular - y.celular);
      return chosen.length ? chosen : tabs.slice(0, 4);
    }
    let lastTopTab = null;
    function drawTopTabs() {
      if (!topNav) return;
      const current = activeTopTab();
      // Trocou de aba: a aba nova "pisca" uma vez (o glitch do menu do jogo; netwire.css).
      const changed = lastTopTab !== null && current && current.id !== lastTopTab;
      lastTopTab = current ? current.id : lastTopTab;
      const shown = topTabs.filter(tab => tabPages(tab).length);
      const mobile = mobileTabs(shown);
      topNav.innerHTML = `${shown.map(tab => {
        const news = tabPages(tab).reduce((sum, id) => sum + (badges[id] || 0), 0);
        const slot = mobile.indexOf(tab);
        return `<button type="button" class="top-tab${tab === current && changed ? ' nw-glitch' : ''}${slot >= 0 ? ' top-tab-cel' : ''}" data-top-tab="${escapeHtml(tab.id)}" aria-label="${escapeHtml(tab.label)}${news ? `, ${news} novidade(s)` : ''}"${slot >= 0 ? ` style="--cel: ${slot}"` : ''}${tab === current ? ' aria-current="page"' : ''}>${tabIcon(tab.icone || tab.id)}<span class="top-tab-long">${escapeHtml(tab.label)}</span><span class="top-tab-short" aria-hidden="true">${escapeHtml(tab.curto || tab.label)}</span>${news ? `<span class="top-tab-badge" aria-label="${news} novidade(s)">${news}</span>` : ''}</button>`;
      }).join('')}<button type="button" class="top-tab top-tab-more" data-top-more aria-label="Menu: o menu inteiro">${tabIcon('menu')}<span class="top-tab-short">Menu</span></button>`;
    }
    if (topTabs.length) {
      topNav = document.createElement('nav');
      topNav.className = 'top-tabs';
      topNav.setAttribute('aria-label', 'Menu principal');
      const brand = document.querySelector('.topbar .brand');
      if (brand) brand.after(topNav); else document.querySelector('.topbar')?.append(topNav);
      topNav.addEventListener('click', event => {
        if (event.target.closest('[data-top-more]')) { setDrawer(!document.body.classList.contains('sidebar-open')); return; }
        const button = event.target.closest('[data-top-tab]');
        const tab = button && topTabs.find(item => item.id === button.dataset.topTab);
        if (!tab) return;
        const pages = tabPages(tab);
        const target = [lastOfTab[tab.id], tab.pagina, ...pages].find(id => id && pages.includes(id));
        if (tab.area === 'system') setWorkspace('system');
        if (target) openPage(target);
      });
      // A última página vista em cada aba: voltar a ela pelo menu é voltar para onde estava.
      document.addEventListener('wiki:pagina', event => { const tab = activeTopTab(); if (tab) lastOfTab[tab.id] = event.detail.id; });
    }

    // O botão ☰ (criado aqui, nas duas wikis) e o fundo escuro da gaveta do celular.
    const menuButton = document.createElement('button');
    menuButton.type = 'button';
    menuButton.className = 'nav-toggle';
    menuButton.setAttribute('aria-controls', 'navigation');
    menuButton.innerHTML = '<span></span><span></span><span></span>';
    document.querySelector('.topbar')?.prepend(menuButton);
    const backdrop = document.createElement('div');
    backdrop.className = 'nav-backdrop';
    document.body.append(backdrop);
    const mapMenuClose = document.createElement('button');
    mapMenuClose.type = 'button';
    mapMenuClose.className = 'map-menu-close';
    mapMenuClose.textContent = '× Fechar menu';
    document.querySelector('aside').prepend(mapMenuClose);
    let drawerInvoker = null;
    let mapDrawerAttributes = null;
    function labelMenuButton() {
      const label = narrow.matches ? (document.body.classList.contains('sidebar-open') ? 'Fechar o menu' : 'Abrir o menu') : compact() ? 'Mostrar a barra lateral inteira ( [ )' : 'Deixar a barra lateral compacta ( [ )';
      menuButton.setAttribute('aria-label', label);
      menuButton.title = label;
      menuButton.setAttribute('aria-expanded', String(narrow.matches ? document.body.classList.contains('sidebar-open') : !compact()));
    }
    function setCompact(on) {
      document.body.classList.toggle('sidebar-compact', on);
      storage.set('barra-compacta', on ? '1' : '');
      buildNavigation();
      labelMenuButton();
    }
    function setDrawer(open) {
      const aside = document.querySelector('aside');
      if (open && document.body.classList.contains('map-immersive')) {
        if (!mapDrawerAttributes) {
          drawerInvoker = document.activeElement;
          mapDrawerAttributes = Object.fromEntries(['role', 'aria-modal', 'aria-label'].map(name => [name, aside.getAttribute(name)]));
        }
        aside.setAttribute('role', 'dialog'); aside.setAttribute('aria-modal', 'true'); aside.setAttribute('aria-label', 'Navegação da wiki');
        document.querySelector('main').inert = true;
      }
      document.body.classList.toggle('sidebar-open', open);
      document.querySelector('[data-map-action="menu"]')?.setAttribute('aria-expanded', String(open));
      labelMenuButton();
      if (open) (navigation.querySelector('.nav-item.active') || navigation.querySelector('.nav-item'))?.focus({ preventScroll: true });
      else if (mapDrawerAttributes) {
        document.querySelector('main').inert = false;
        Object.entries(mapDrawerAttributes).forEach(([name, value]) => value === null ? aside.removeAttribute(name) : aside.setAttribute(name, value));
        mapDrawerAttributes = null;
        if (drawerInvoker?.isConnected) drawerInvoker.focus({ preventScroll: true });
        drawerInvoker = null;
      }
    }
    const toggleSidebar = () => (narrow.matches || document.body.classList.contains('map-immersive') ? setDrawer(!document.body.classList.contains('sidebar-open')) : setCompact(!compact()));
    menuButton.addEventListener('click', toggleSidebar);
    mapMenuClose.addEventListener('click', () => setDrawer(false));
    backdrop.addEventListener('click', () => setDrawer(false));
    narrow.addEventListener('change', () => { setDrawer(false); buildNavigation(); labelMenuButton(); });
    document.addEventListener('keydown', event => {
      if (!mapDrawerAttributes) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setDrawer(false); return; }
      if (event.key !== 'Tab') return;
      const items = [...document.querySelector('aside').querySelectorAll('button, a[href], input, select, [tabindex="0"]')]
        .filter(item => !item.disabled && item.getClientRects().length);
      const index = items.indexOf(document.activeElement);
      if (!items.length) return;
      if (event.shiftKey && index <= 0) { event.preventDefault(); items.at(-1).focus(); }
      else if (!event.shiftKey && (index < 0 || index === items.length - 1)) { event.preventDefault(); items[0].focus(); }
    }, true);
    if (storage.get('barra-compacta') === '1') document.body.classList.add('sidebar-compact');
    // Abreviação das abas para a barra compacta (CAM, SIS, REG).
    document.querySelectorAll('.workspace-tab').forEach(tab => { tab.dataset.short = tab.textContent.trim().slice(0, 3).toUpperCase(); });
    navigation.addEventListener('click', event => {
      const toggle = event.target.closest('.nav-group-toggle');
      if (!toggle) return;
      const group = toggle.closest('.nav-group');
      const key = group.dataset.groupKey;
      const closed = closedGroups();
      const opened = openedGroups();
      const shut = group.classList.toggle('collapsed');
      if (shut) { closed.add(key); opened.delete(key); } else { closed.delete(key); opened.add(key); }
      toggle.setAttribute('aria-expanded', String(!shut));
      storage.set('grupos-fechados', JSON.stringify([...closed]));
      storage.set('grupos-abertos', JSON.stringify([...opened]));
    });

    function setWorkspace(workspace) {
      if (workspace !== 'campaigns' && workspace !== 'system') return;
      currentWorkspace = workspace;
      storage.set('workspace', workspace);
      buildNavigation();
    }

    // ---------------- Endereço: #página ou #página/seção ----------------
    // Trocar de página empilha no histórico (o Voltar do navegador funciona); ir a uma seção só troca o endereço atual.
    const slug = text => foldForSearch(String(text)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    let routedHash = null;
    const pageHash = (id, unit) => `#${id}${unit ? `/${slug(unitTitle(unit))}` : ''}`;
    function readHash() {
      let hash = location.hash.slice(1);
      try { hash = decodeURIComponent(hash); } catch { /* endereço malformado: usa como está */ }
      const [id, section] = hash.split('/');
      return { id, section };
    }
    // mode: 'push' (nova entrada no histórico), 'replace' (troca a atual) ou 'none' (não mexe).
    function writeHash(hash, mode) {
      if (mode === 'none') return;
      // Num painel do modo sessão, trocar de página não empilha: o Voltar do navegador é o da página de fora.
      if (EMBED && mode === 'push') mode = 'replace';
      routedHash = hash;
      if (location.hash === hash) return;
      try { history[mode === 'push' ? 'pushState' : 'replaceState'](null, '', hash); } catch { /* navegador sem history API */ }
    }
    function routeFromHash() {
      if (location.hash === routedHash) return;
      routedHash = location.hash;
      const { id, section } = readHash();
      // Página que saiu e virou parte de outra (aliases: #docQuemEQuem → Pessoas e facções, na tabela).
      const alias = !pageContent[id] && aliases[id];
      if (alias) { openPage(alias.id, { section: section || alias.section }, 'replace'); return; }
      if (!pageContent[id]) { openPage(homePage(), undefined, 'replace'); return; }
      openPage(id, section ? { section } : undefined, 'none');
    }
    window.addEventListener('popstate', routeFromHash);
    window.addEventListener('hashchange', routeFromHash);

    // Unidade de destino: por índice (resultado de busca) ou pelo nome da seção no endereço.
    function resolveTarget(target) {
      if (!target) return null;
      const units = searchUnits(content);
      if (target.unit !== undefined) return units[target.unit] || null;
      // Nome exato da seção; senão, a que começa com ele ("neuralware" acha "Neuralware / 12 entradas").
      if (target.section) return units.find(unit => slug(unitTitle(unit)) === target.section) || units.find(unit => slug(unitTitle(unit)).startsWith(target.section)) || null;
      return null;
    }

    // target (opcional): { unit, term } ou { section } abre a página já na seção indicada, com o termo destacado.
    function openPage(id, target, historyMode = 'push') {
      const alias = !pageContent[id] && aliases[id];
      if (alias) return openPage(alias.id, target || (alias.section ? { section: alias.section } : undefined), historyMode);
      const page = pageContent[id];
      if (!page) return;
      stopCampaignMap();
      const targetWorkspace = pageWorkspace[id];
      if (targetWorkspace && targetWorkspace !== currentWorkspace) setWorkspace(targetWorkspace);
      // Página que só existe em outra campanha (um resultado de busca do mestre): troca para ela.
      const owners = campaigns.filter(campaign => pagesOf(campaign).includes(id));
      if (owners.length && !owners.some(campaign => campaign.id === activeCampaignId)) setCampaign(owners[0].id);
      currentPage = id;
      search.value = '';
      // Páginas com manterAlvo (ficha e criador) guardam no endereço o id do que mostram: #ficha/<id>.
      const keepTarget = page.manterAlvo && target && target.section;
      writeHash(keepTarget ? `#${id}/${encodeURIComponent(target.section)}` : pageHash(id), historyMode);
      if (!page.manterAlvo) rememberRecent(id);
      // As abas da entrada do menu (Sessão 01: Resumo, Roteiro completo, Handouts...), logo abaixo do título.
      const host = tabHost(id);
      const tabs = host ? `<nav class="page-tabs" aria-label="Partes de ${escapeHtml(String(host.label).replace(/<[^>]+>/g, ''))}"><span class="page-tabs-label">${host.label}</span>${host.tabs.map(tab => `<button type="button" class="page-tab" data-page="${tab.id}"${tab.id === id ? ' aria-current="page"' : ''}>${tab.label}</button>`).join('')}</nav>` : '';
      // A linha em ciano (o eyebrow) em cima do título, como nos exemplos de 2026.
      // A coluna da direita troca junto (o índice volta quando a página monta o dela).
      sideDetail = null;
      side.innerHTML = '';
      content.innerHTML = `<header class="page-head"><div class="page-title"><p class="eyebrow">${page.eyebrow || ''}</p><h2 class="cyber-h" tabindex="-1">${page.title}</h2></div>${pinnable(id) ? `<div class="page-actions">${pinButton(id)}<button type="button" class="pin-page" data-copy-link title="Copiar o endereço desta página (com a seção)">⧉ Copiar link</button></div>` : ''}</header>${tabs}<p class="lede">${page.lede}</p>${page.html}`;
      content.dataset.largura = page.largura || PAGE_WIDTHS[id] || 'leitura';
      tocClicked = -1;
      // A página nova entra com um esmaecer curto (netwire.css; só a opacidade: as medidas da página não mudam).
      if (historyMode !== 'none') { content.classList.remove('nw-entra'); void content.offsetWidth; content.classList.add('nw-entra'); }
      document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.page === navIdOf(id)));
      drawTopTabs();
      // A página aberta sempre aparece no menu (o grupo recolhido abre); no celular, a gaveta fecha.
      navigation.querySelector('.nav-item.active')?.closest('.nav-group.collapsed')?.classList.remove('collapsed');
      if (document.body.classList.contains('sidebar-open')) setDrawer(false);
      document.dispatchEvent(new CustomEvent('wiki:pagina', { detail: { id, target } }));
      // Quem usa o leitor de tela ouve o título da página nova (o foco vai para ele), e não a página inteira (o #content
      // não é mais uma região "aria-live": a fase 3 da auditoria de 2026-11-16). Só na troca pelo menu, não na primeira.
      if (historyMode !== 'none' && !target) content.querySelector('h2.cyber-h')?.focus({ preventScroll: true });
      const setup = { notes: setupNotes, campaignMap: setupCampaignMap, screen: setupScreen, skills: setupSkills, indice: setupIndex, sessao: setupSessionMode, ...(config.pageSetup || {}) }[id]
        || (mapPages.includes(id) ? setupCampaignMap : null);
      if (setup) setup(content, { recentPages, clockState, openPage, escapeHtml, target });
      // Páginas com lógica própria (filtros, tabelas) trazem setup(content) no arquivo de dados.
      if (typeof page.setup === 'function') page.setup(content, { openPage, storage, escapeHtml, target, rollTable, rollDice, showRoll, linkGlossary });
      linkGlossary(content);
      cardTables(content);
      catalogLayout(content);
      if (config.pedirNaLoja) catalogOrder(content, id);
      catalogWide(content, id, target);
      if (markdownDocs[id]) {
        window.scrollTo({ top: 0 });
        showMarkdownDoc(id, target);
        return;
      }
      buildToc();
      const unit = keepTarget ? null : resolveTarget(target);
      if (unit) focusUnit(unit, target.term);
      else window.scrollTo({ top: 0 });
    }

    // ---------------- Recentes e relógios (para a página inicial) ----------------
    function recentPages() {
      try { return JSON.parse(storage.get('recentes') || '[]'); } catch { return []; }
    }
    // Guarda a página (e a seção, quando há) entre as 8 últimas abertas neste aparelho.
    function rememberRecent(id, unit) {
      if (!pageContent[id] || id === homePage() || id === hubPage()) return;
      const title = String(pageContent[id].title).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const list = recentPages().filter(item => item.id !== id);
      list.unshift({ id, hash: pageHash(id, unit), title, section: unit ? unitTitle(unit) : '' });
      storage.set('recentes', JSON.stringify(list.slice(0, 8)));
    }
    // Valor atual de cada relógio de config.clocks (as mesmas chaves que setupClock grava).
    function clockState() {
      return Object.entries(config.clocks || {}).map(([name, steps]) => ({ name, steps, value: clockValue(name) }));
    }

    // ---------------- Mesa do mestre: relógios e bloco de notas ----------------
    // Na wiki do mestre pelo servidor (config.tableUrl), ficam no servidor, por campanha: entram no backup e aparecem
    // iguais em qualquer aparelho. Sem servidor, no navegador, como antes (o navegador guarda sempre uma cópia). O que
    // estava só no navegador sobe na primeira vez. Um relógio marcado "Mostrar aos jogadores" aparece no Resumo deles.
    const tableUrl = (campaign = activeCampaignId) => (config.tableUrl && location.protocol !== 'file:' ? config.tableUrl(campaign) : '');
    let table = null; // { campanha, relogios, notas, publicos, atualizado } da campanha ativa
    let tableState = 'local'; // local · carregando · salvo · salvando · erro
    const tablePending = new Map(); // endereço → o que falta mandar
    let tableTimer = null;
    const localClockKey = (name, campaign = activeCampaignId) => `night-city-clock-${name}-${campaign}`;
    const localNotesKey = (campaign = activeCampaignId) => `night-city-fieldbook-notes-${campaign}`;
    const tableHere = () => (table && table.campanha === activeCampaignId ? table : null);
    function clockValue(name) { const here = tableHere(); return here ? Number(here.relogios[name]) || 0 : Number(localGet(localClockKey(name))) || 0; }
    function notesValue() { const here = tableHere(); return here ? here.notas || '' : localGet(localNotesKey()) || ''; }
    function showTableStatus() {
      const status = document.getElementById('note-status');
      if (!status) return;
      status.textContent = { local: 'Salvo automaticamente neste navegador.', carregando: 'Carregando do servidor…', salvo: `Salvo no servidor${table && table.atualizado ? ` às ${new Date(table.atualizado).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}: entra no backup e aparece em qualquer aparelho seu.`, salvando: 'Salvando no servidor…', erro: 'Sem conexão com o servidor: ficou salvo só neste navegador, e vai na próxima mudança.' }[tableState];
    }
    async function loadTable() {
      const url = tableUrl();
      if (!url) return null;
      const campaign = activeCampaignId;
      try {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) return null;
        let data = await response.json();
        if (campaign !== activeCampaignId) return null;
        if (!data.atualizado) {
          // Primeira vez com o servidor: os relógios e o bloco que estavam só neste navegador sobem.
          const relogios = Object.fromEntries(Object.keys(config.clocks || {}).map(name => [name, Number(localGet(localClockKey(name, campaign))) || 0]).filter(([, value]) => value));
          const notas = localGet(localNotesKey(campaign)) || '';
          if (Object.keys(relogios).length || notas) {
            const up = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ relogios, notas }) });
            if (up.ok) data = await up.json();
          }
        }
        table = { ...data, campanha: campaign };
        tableState = 'salvo';
        document.dispatchEvent(new CustomEvent('wiki:mesa', { detail: table }));
        return table;
      } catch { return null; }
    }
    async function flushTable() {
      tableTimer = null;
      for (const [url, body] of [...tablePending]) {
        tablePending.delete(url);
        try {
          const response = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
          if (!response.ok) throw new Error(response.status);
          const saved = await response.json();
          if (table && url === tableUrl(table.campanha)) table.atualizado = saved.atualizado;
          tableState = 'salvo';
        } catch {
          // Sem rede: junta com o que vier depois e tenta de novo na próxima mudança.
          const later = tablePending.get(url) || {};
          tablePending.set(url, { ...body, ...later, relogios: { ...(body.relogios || {}), ...(later.relogios || {}) }, publicos: { ...(body.publicos || {}), ...(later.publicos || {}) } });
          tableState = 'erro';
        }
      }
      showTableStatus();
    }
    // Fechar ou recarregar a página com algo por mandar: manda já.
    window.addEventListener('pagehide', () => { if (tablePending.size) { clearTimeout(tableTimer); flushTable(); } });
    // Muda a mesa (só o que mudou): na hora na tela e no navegador; no servidor, logo depois.
    function saveTable(patch) {
      for (const [name, value] of Object.entries(patch.relogios || {})) localSet(localClockKey(name), String(value));
      if (patch.notas !== undefined) localSet(localNotesKey(), patch.notas);
      const here = tableHere();
      const url = tableUrl();
      if (!here || !url) return;
      Object.assign(here.relogios, patch.relogios || {});
      if (patch.notas !== undefined) here.notas = patch.notas;
      for (const [name, value] of Object.entries(patch.publicos || {})) { if (value) here.publicos[name] = value; else delete here.publicos[name]; }
      const before = tablePending.get(url) || {};
      tablePending.set(url, { ...before, ...(patch.notas !== undefined ? { notas: patch.notas } : {}), relogios: { ...(before.relogios || {}), ...(patch.relogios || {}) }, publicos: { ...(before.publicos || {}), ...(patch.publicos || {}) } });
      tableState = 'salvando';
      showTableStatus();
      clearTimeout(tableTimer);
      tableTimer = setTimeout(flushTable, 600);
    }

    // Volta à página atual como estava no endereço (Esc na busca, busca apagada).
    function reopenCurrent() {
      const { id, section } = readHash();
      openPage(currentPage, id === currentPage && section ? { section } : undefined, 'none');
    }

    // Uma "unidade" é o trecho para onde o índice da página e a busca apontam:
    // cada .section e cada cartão de pessoa; nos documentos .md, cada título de seção (# e ##; na busca, também ###).
    // data-unit-skip: blocos montados pela própria página (a tabela comparável), que não são seções do conteúdo.
    const unitSelector = '.section:not([data-unit-skip]), .person';

    // Índice "Nesta página": só as unidades de primeiro nível.
    function pageUnits(container) {
      const doc = container.querySelector('#md-doc');
      if (doc) return [...doc.querySelectorAll(':scope > h3')];
      return [...container.querySelectorAll(unitSelector)].filter(element => !element.parentElement.closest(unitSelector));
    }

    // Busca: também cada cartão (.entry) dentro das seções, para abrir direto num Black ICE ou quickhack. Nos .md, cada
    // ### também (um NPC, uma cena, uma ficha dentro de uma seção grande): a busca e o endereço #pagina/secao vão direto.
    function searchUnits(container) {
      const doc = container.querySelector('#md-doc');
      if (doc) return [...doc.querySelectorAll(':scope > h3, :scope > h4')];
      return [...container.querySelectorAll(`${unitSelector}, .entry`)];
    }

    function unitTitle(element) {
      if (element.dataset.toc) return element.dataset.toc;
      const heading = element.matches('h3, h4') ? element : element.querySelector('h3, summary');
      if (!heading) return '';
      return (heading.firstChild && heading.firstChild.nodeType === Node.TEXT_NODE ? heading.firstChild.textContent : heading.textContent).trim();
    }

    // Nos documentos .md, uma seção é o título mais tudo até o próximo título do mesmo nível (ou de um nível acima).
    // own: só o texto da própria seção, sem as subseções (na busca, cada ### tem a sua entrada).
    function unitBlock(element, own = false) {
      if (!element.matches('#md-doc > h3, #md-doc > h4')) return [element];
      const stop = own || element.matches('h4') ? 'h3, h4' : 'h3';
      const block = [element];
      for (let next = element.nextElementSibling; next && !next.matches(stop); next = next.nextElementSibling) block.push(next);
      return block;
    }

    // A barra fixa "Nesta página: <seção atual> ▾" (abaixo da largura da coluna da direita): o botão abre a lista das
    // seções por cima da página, sem a rolagem lateral dos chips de antes. Os itens da lista são os [data-toc-index].
    const tocNowLabel = count => `${count} seções`;
    function buildToc() {
      content.querySelector('.page-toc')?.remove();
      const units = pageUnits(content);
      if (units.length >= 4) {
        const toc = document.createElement('nav');
        toc.className = 'page-toc';
        toc.setAttribute('aria-label', 'Nesta página');
        toc.innerHTML = `<button type="button" class="page-toc-current" aria-expanded="false" aria-controls="page-toc-list"><span class="page-toc-label">Nesta página</span><span class="page-toc-now">${tocNowLabel(units.length)}</span><span class="page-toc-caret" aria-hidden="true">▾</span></button><div class="page-toc-list" id="page-toc-list">${units.map((unit, index) => `<button type="button" data-toc-index="${index}">${escapeHtml(unitTitle(unit))}</button>`).join('')}</div>`;
        content.querySelector('.lede').after(toc);
      }
      drawSide();
    }
    function toggleTocList(open) {
      const toc = content.querySelector('.page-toc');
      if (!toc) return;
      const show = open ?? !toc.classList.contains('open');
      toc.classList.toggle('open', show);
      toc.querySelector('.page-toc-current')?.setAttribute('aria-expanded', String(show));
      // A seção atual à vista dentro da lista (só a lista rola, a página fica parada).
      const list = toc.querySelector('.page-toc-list');
      const active = list?.querySelector('.active');
      if (show && active) list.scrollTop = active.offsetTop - list.clientHeight / 3;
    }
    // Esc fecha a lista aberta (antes dos outros Esc da página, como o de sair da busca).
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !content.querySelector('.page-toc.open')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleTocList(false);
      content.querySelector('.page-toc-current')?.focus();
    }, true);

    // ---------------- Coluna da direita (a casca NetWire, nas telas largas) ----------------
    // "Nesta página" em lista, com os mesmos data-toc-index dos chips (o clique e a rolagem valem para os dois; os chips
    // continuam no lugar e o CSS os esconde quando a coluna aparece), e o quadro de contexto de cada wiki
    // (config.sidePanel(página) devolve o HTML, ou '' para nada). Coluna vazia não ocupa espaço.
    const side = document.createElement('aside');
    side.className = 'nw-side';
    side.setAttribute('aria-label', 'Contexto da página');
    document.querySelector('main')?.append(side);
    // O cartão do item escolhido na tabela do catálogo (catalogWide), no lugar do "Nesta página": a lista é das seções
    // dos cartões, que a vista de tabela esconde.
    let sideDetail = null;
    function drawSide() {
      // A página ao lado ocupa o lugar da coluna (os chips do "Nesta página" voltam ao alto da página).
      if (splitShown()) { side.replaceChildren(); return; }
      if (sideDetail) {
        side.replaceChildren(sideDetail);
        if (config.sidePanel) side.insertAdjacentHTML('beforeend', config.sidePanel(currentPage) || '');
        return;
      }
      const chips = [...content.querySelectorAll('.page-toc [data-toc-index]')];
      const toc = chips.length ? `<nav class="nw-pad nw-side-toc" aria-label="Índice da página"><p class="nw-pad-title">Nesta página</p>${chips.map(chip => `<button type="button" class="nw-toc-link" data-toc-index="${chip.dataset.tocIndex}">${escapeHtml(chip.textContent)}</button>`).join('')}<button type="button" class="nw-toc-top" data-toc-top>Voltar ao topo</button></nav>` : '';
      side.innerHTML = `${toc}${config.sidePanel ? config.sidePanel(currentPage) || '' : ''}`;
    }

    // ---------------- Tela dividida (as ideias do relatório de UX de 2026-12-04) ----------------
    // Nas telas de 1600 px ou mais, uma página fixada abre numa segunda coluna, ao lado da página (o botão ◫ dela no grupo
    // Fixadas), numa moldura com a sua rolagem: a mesma dos painéis do modo sessão (?painel=<campanha>, sem o topo). A
    // coluna troca de página pela lista das fixadas, abre a dela na página inteira (↗), vai para uma janela própria
    // ("Destacar", para o segundo monitor) ou fecha. A escolha fica no aparelho (dividida).
    const SPLIT_MIN = 1600;
    const split = document.createElement('section');
    split.className = 'nw-dividida';
    split.setAttribute('aria-label', 'Página ao lado');
    split.hidden = true;
    document.querySelector('main')?.append(split);
    const splitPage = () => { const id = storage.get('dividida') || ''; return pageContent[id] && id !== 'sessao' ? id : ''; };
    const splitShown = () => !EMBED && window.innerWidth >= SPLIT_MIN && Boolean(splitPage());
    const panelAddress = (hash, extra = '') => `${location.pathname}?painel=${encodeURIComponent((activeCampaign() || {}).id || '1')}${extra}${hash}`;
    const labelOf = id => String(navEntry(id).label).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    // A página que a moldura mostra agora (ela pode ter navegado): [id, seção], ou a de antes se a moldura ainda carrega.
    function framePage(frame, fallback) {
      let hash = '';
      try { hash = frame.contentWindow.location.hash; } catch { /* a moldura ainda carregando */ }
      let [id, section] = [fallback, ''];
      try { [id, section = ''] = decodeURIComponent(hash.slice(1)).split('/'); } catch { /* endereço malformado: o escolhido */ }
      return pageContent[id] ? [id, section] : [fallback, ''];
    }
    // Destacar: a página da moldura numa janela própria, sem o topo (o index.html marca a janela aberta pela wiki como
    // painel). Devolve se a janela abriu (o navegador pode bloquear).
    function detachPanel(frame, fallback) {
      const [id, section] = framePage(frame, fallback);
      const opened = window.open(panelAddress(`#${encodeURIComponent(id)}${section ? `/${encodeURIComponent(section)}` : ''}`), `fieldbook-${id}`, 'popup,width=960,height=1000');
      return Boolean(opened);
    }
    let splitWasShown = false;
    function drawSplit() {
      const id = splitShown() ? splitPage() : '';
      splitWasShown = Boolean(id);
      document.querySelector('main')?.classList.toggle('com-dividida', Boolean(id));
      if (!id) { split.hidden = true; split.replaceChildren(); delete split.dataset.pagina; return; }
      split.hidden = false;
      const choices = [...new Set([...pinned(), id])];
      const select = `<select aria-label="Página ao lado" data-lado-escolha>${choices.map(item => `<option value="${item}"${item === id ? ' selected' : ''}>${escapeHtml(labelOf(item))}</option>`).join('')}</select>`;
      const campaign = (activeCampaign() || {}).id || '';
      // A mesma página na mesma campanha: a moldura fica (com a rolagem dela); só a lista muda.
      if (split.dataset.pagina === id && split.dataset.campanha === campaign && split.querySelector('iframe')) {
        split.querySelector('[data-lado-escolha]').outerHTML = select;
        return;
      }
      Object.assign(split.dataset, { pagina: id, campanha: campaign });
      split.innerHTML = `<header class="sessao-painel-head">${select}
        <button type="button" class="sessao-abrir" data-lado-aqui aria-label="Abrir na página inteira" title="Abrir na página inteira">↗</button>
        <button type="button" class="sessao-abrir" data-lado-destacar aria-label="Destacar numa janela própria" title="Destacar: abrir numa janela própria (o segundo monitor)">⧉</button>
        <button type="button" class="sessao-abrir" data-lado-fechar aria-label="Fechar a página ao lado" title="Fechar">✕</button></header>
        <iframe src="${panelAddress(`#${encodeURIComponent(id)}`)}" title="${escapeHtml(labelOf(id))}"></iframe>`;
    }
    function setSplit(id) {
      storage.set('dividida', id || '');
      drawSplit();
      drawSide();
    }
    split.addEventListener('change', event => { if (event.target.closest('[data-lado-escolha]')) setSplit(event.target.value); });
    split.addEventListener('click', event => {
      const frame = split.querySelector('iframe');
      if (event.target.closest('[data-lado-fechar]')) { setSplit(''); return; }
      if (event.target.closest('[data-lado-aqui]')) {
        const [id, section] = framePage(frame, splitPage());
        setSplit('');
        openPage(id, section ? { section } : undefined);
        return;
      }
      // Destacada, a página sai da coluna (foi para a janela dela); bloqueada, a coluna fica.
      if (event.target.closest('[data-lado-destacar]') && detachPanel(frame, splitPage())) setSplit('');
    });
    navigation.addEventListener('click', event => {
      const open = event.target.closest('[data-lado-abrir]');
      if (open) setSplit(open.dataset.ladoAbrir);
    });
    window.addEventListener('resize', () => {
      if (splitShown() === splitWasShown) return;
      drawSplit();
      drawSide();
    });
    document.addEventListener('wiki:campanha', () => drawSplit());
    drawSplit();

    // Rolagem suave própria: a do navegador (behavior: 'smooth') às vezes é ignorada logo depois de trocar de página.
    // Pula direto se a aba estiver oculta ou se o sistema pedir menos animação; a roda do mouse interrompe.
    let scrollAnimation = 0;
    const stopScrollAnimation = () => { cancelAnimationFrame(scrollAnimation); scrollAnimation = 0; };
    window.addEventListener('wheel', stopScrollAnimation, { passive: true });
    window.addEventListener('touchstart', stopScrollAnimation, { passive: true });
    // topOf: função que mede o destino agora. É medida de novo no fim, porque o layout pode mudar durante a rolagem
    // (fontes terminando de carregar, links do glossário entrando no texto).
    function scrollWindow(topOf, smooth) {
      stopScrollAnimation();
      const clamp = top => Math.max(0, Math.min(top, document.documentElement.scrollHeight - window.innerHeight));
      const settle = () => { const final = clamp(topOf()); if (Math.abs(window.scrollY - final) > 2) window.scrollTo(0, final); };
      const target = clamp(topOf());
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!smooth || reduce || document.visibilityState === 'hidden') { window.scrollTo(0, target); return; }
      const start = window.scrollY;
      const distance = target - start;
      const duration = Math.min(450, 160 + Math.abs(distance) / 10);
      const startTime = performance.now();
      const step = now => {
        const progress = Math.min(1, (now - startTime) / duration);
        window.scrollTo(0, start + distance * (1 - Math.pow(1 - progress, 3)));
        if (progress < 1) scrollAnimation = requestAnimationFrame(step);
        else { scrollAnimation = 0; settle(); }
      };
      scrollAnimation = requestAnimationFrame(step);
      // Se o navegador não desenhar quadros (aba em segundo plano), pula direto ao destino no fim do tempo previsto.
      const animation = scrollAnimation;
      setTimeout(() => {
        // Nenhum quadro rodou (o id não mudou) e ninguém rolou na mão (a roda zera o id).
        if (scrollAnimation === animation) { stopScrollAnimation(); settle(); }
      }, duration + 150);
    }

    // Altura ocupada no topo pelas barras fixas (a da busca e a "Nesta página", quando existe).
    function stickyHeight() {
      const toc = content.querySelector('.page-toc');
      return toc ? toc.getBoundingClientRect().height + document.querySelector('.topbar').offsetHeight : document.querySelector('.topbar').offsetHeight;
    }

    // A busca pula direto (consulta rápida); os chips do índice rolam suavemente.
    function focusUnit(unit, term, smooth = false) {
      if (!unit) return;
      const details = unit.matches('details') ? unit : unit.closest('details');
      if (details) details.open = true;
      const block = unitBlock(unit);
      if (term) highlightTerm(block, term);
      // Termo dentro de um bloco recolhido do cartão (as perícias de uma ficha, por exemplo): abre o bloco.
      block.forEach(element => element.querySelectorAll('details:not([open])').forEach(inner => { if (inner.querySelector('mark')) inner.open = true; }));
      // Numa seção longa (uma tabela grande, por exemplo), o termo pode estar fora da tela: centraliza nele.
      const firstMark = term ? block.map(element => element.querySelector('mark')).find(Boolean) : null;
      const markIsFar = firstMark && firstMark.getBoundingClientRect().top - unit.getBoundingClientRect().top > window.innerHeight / 2;
      // A rolagem é calculada pela altura real da barra do topo e da barra "Nesta página" (que muda com os chips):
      // assim a seção para logo abaixo delas e o chip certo fica marcado.
      const topOf = () => (markIsFar
        ? firstMark.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2
        : unit.getBoundingClientRect().top + window.scrollY - stickyHeight() - 8);
      scrollWindow(topOf, smooth);
      block.forEach(element => {
        element.classList.remove('flash');
        void element.offsetWidth;
        element.classList.add('flash');
      });
      // A seção vai para o endereço: recarregar ou mandar o link abre aqui.
      writeHash(pageHash(currentPage, unit), 'replace');
      rememberRecent(currentPage, unit);
    }

    // ---------------- Glossário: links automáticos ----------------
    // A primeira menção de cada termo em cada seção (ou cartão) vira um link para o glossário, com a definição no title.
    const glossary = window.systemGlossary;
    const glossarySkipPages = new Set(['glossary', 'playerView', 'notes', ...mapPages]);
    const glossarySkip = 'h1, h2, h3, h4, h5, a, button, summary, code, pre, input, textarea, select, option, label, th, .page-toc, .eyebrow, .entry-tag, .npc-stats, .gloss, .home-desk, .view-switch, .compare-panel, .cy-top';
    let glossaryMatchers = null;
    function buildGlossaryMatchers() {
      const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const loose = new Map();
      const exact = new Map();
      glossary.terms.filter(term => !term.semLink).forEach(term => {
        [term.termo, ...term.formas].forEach(form => (term.exato ? exact : loose).set(term.exato ? form : form.toLocaleLowerCase('pt-BR'), term));
      });
      // Sem letra (nem número, antes) colada: "DV" acha "DV13", mas "MOVE" não acha "REMOVE".
      const build = (map, flags) => map.size ? new RegExp(`(?<![\\p{L}\\p{N}])(${[...map.keys()].sort((a, b) => b.length - a.length).map(escapeRegex).join('|')})(?![\\p{L}])`, flags) : null;
      return [
        { regex: build(loose, 'giu'), lookup: text => loose.get(text.toLocaleLowerCase('pt-BR')) },
        { regex: build(exact, 'gu'), lookup: text => exact.get(text) }
      ].filter(matcher => matcher.regex);
    }
    // O modo sessão (a fase 5 da reestruturação de UX): até 5 painéis lado a lado, cada um com uma página que já existe,
    // numa moldura (?painel: sem o topo e a barra lateral, e cada página no desenho estreito dela). Quantos aparecem vem da
    // largura: 1 abaixo de 1200 px (com um trilho para trocar), 2 até 1919, 3 em 1920, 4 em 2560 e 5 a partir de 3000. A
    // escolha de cada painel fica guardada por campanha, no aparelho.
    const SESSION_PANELS = 5;
    const sessionColumns = () => { const width = window.innerWidth; return width < 1200 ? 1 : width < 1920 ? 2 : width < 2560 ? 3 : width < 3000 ? 4 : 5; };
    // O padrão: o Narrar (ou o roteiro) e os NPCs da última sessão do menu, o Escudo, o Estado da campanha e a Loja. Só
    // páginas que a campanha tem no menu (available): o Estado da campanha é "notes" na Morana e "notas" nas outras.
    function sessionDefaults(available) {
      const groups = activeCampaign() ? activeCampaign().groups : [];
      const sessions = groups.filter(group => /^(Sessões|Roteiros)/.test(group.group)).flatMap(group => group.pages);
      const last = sessions[sessions.length - 1];
      const tabs = last ? (last.tabs || []).map(tab => tab.id) : [];
      const pick = pattern => tabs.find(id => pattern.test(id));
      return [pick(/narrar$/i) || pick(/roteiro$/i) || (last && last.id), pick(/npcs$/i), 'screen', 'notes', 'notas', 'loja', homePage(), 'npcs', 'combat']
        .filter((id, index, list) => id && available.has(id) && list.indexOf(id) === index);
    }
    // Segurar os pedidos da Loja durante a sessão (a fase 6 da reestruturação de UX): a mesma chave da engrenagem da Loja
    // (segurarNaSessao), à mão no alto do modo sessão, com o que ela faz agora (segurando até o fim da sessão da Agenda).
    async function setupSessionHold(content) {
      const bar = content.querySelector('[data-sessao-loja]');
      const campaign = (activeCampaign() || {}).id;
      if (!bar || !campaign) return;
      const address = `api/loja/regras?campanha=${encodeURIComponent(campaign)}`;
      const read = () => fetch(address, { cache: 'no-store' }).then(response => (response.ok ? response.json() : null)).catch(() => null);
      const hour = iso => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const draw = (data, problem = '') => {
        const on = data.regras.segurarNaSessao === true;
        const note = problem || (!on ? 'Desligada: os pedidos dos jogadores chegam na hora.'
          : data.segurando ? `Segurando até ${hour(data.segurando.ate)}, o fim da sessão na Agenda: os pedidos esperam você.`
            : 'Ligada, mas nenhuma sessão desta campanha está no horário da Agenda agora: os pedidos chegam na hora.');
        bar.innerHTML = `<label class="cc-presente"><input type="checkbox" data-sessao-segurar${on ? ' checked' : ''}> Segurar os pedidos da Loja durante a sessão</label><small class="note-status${problem ? ' cc-bad' : ''}" role="status" data-sessao-segurar-nota>${escapeHtml(note)}</small>`;
        bar.hidden = false;
      };
      let data = await read();
      if (!data || !data.regras || !bar.isConnected) return;
      draw(data);
      bar.onchange = async event => {
        const box = event.target.closest('[data-sessao-segurar]');
        if (!box) return;
        box.disabled = true;
        // As regras de agora (outro aparelho pode tê-las mudado), só com a chave trocada.
        const fresh = await read();
        const rules = { ...((fresh && fresh.regras) || data.regras), segurarNaSessao: box.checked };
        const saved = await fetch(address, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rules) }).then(response => response.ok).catch(() => false);
        const again = saved ? await read() : null;
        if (again && again.regras) { data = again; draw(data); } else draw(data, 'Não consegui gravar a chave: tente de novo.');
      };
    }
    function setupSessionMode(content) {
      setupSessionHold(content);
      const holder = content.querySelector('[data-sessao]');
      if (!holder) return;
      const key = `sessao-${(activeCampaign() || {}).id || 'geral'}`;
      // Guardada como JSON (o armazenamento do aparelho guarda texto).
      let saved = [];
      try { saved = JSON.parse(storage.get(key) || '[]'); } catch { /* guardado estragado: fica o padrão */ }
      // Cada painel escolhe entre as páginas da paleta (as do menu desta campanha e as das Regras).
      const options = paletteCommands().filter(item => item.kind === 'pagina' && item.id !== 'sessao' && pageContent[item.id]);
      const available = new Set(options.map(item => item.id));
      const chosen = (Array.isArray(saved) ? saved : []).filter((id, index, list) => available.has(id) && list.indexOf(id) === index).slice(0, SESSION_PANELS);
      for (const id of sessionDefaults(available)) if (chosen.length < SESSION_PANELS && !chosen.includes(id)) chosen.push(id);
      const label = id => (options.find(item => item.id === id) || {}).label || plain(navEntry(id).label);
      const frameSrc = id => `${location.pathname}?painel=${encodeURIComponent((activeCampaign() || {}).id || '1')}#${encodeURIComponent(id)}`;
      const panel = index => {
        const id = chosen[index];
        return `<section class="sessao-painel" data-sessao-painel="${index}">
          <header class="sessao-painel-head"><select aria-label="Página do painel ${index + 1}" data-sessao-escolha="${index}">${options.map(item => `<option value="${item.id}"${item.id === id ? ' selected' : ''}>${escapeHtml(item.label)}${item.hint ? ` · ${escapeHtml(item.hint)}` : ''}</option>`).join('')}</select>
            <button type="button" class="sessao-abrir" data-sessao-abrir="${index}" aria-label="Abrir este painel na página inteira" title="Abrir na página inteira">↗</button>
            <button type="button" class="sessao-abrir" data-sessao-destacar="${index}" aria-label="Destacar este painel numa janela própria" title="Destacar: abrir numa janela própria (o segundo monitor)">⧉</button></header>
          <iframe src="${frameSrc(id)}" title="${escapeHtml(label(id))}"></iframe></section>`;
      };
      let columns = 0;
      let only = 0;
      const draw = () => {
        columns = sessionColumns();
        const shown = columns === 1 ? [only] : chosen.slice(0, columns).map((_, index) => index);
        holder.style.setProperty('--sessao-colunas', String(shown.length));
        holder.innerHTML = `${columns === 1 ? `<nav class="sessao-trilho map-filter-list" aria-label="Painéis da sessão">${chosen.map((id, index) => `<button type="button" class="map-filter${index === only ? ' active' : ''}" data-sessao-ver="${index}" aria-pressed="${index === only}">${escapeHtml(label(id))}</button>`).join('')}</nav>` : ''}
          <div class="sessao-grade">${shown.map(panel).join('')}</div>`;
      };
      draw();
      holder.onchange = event => {
        const select = event.target.closest('[data-sessao-escolha]');
        if (!select) return;
        const index = Number(select.dataset.sessaoEscolha);
        // A página que já está noutro painel troca de lugar com a deste (nada aparece duas vezes).
        const other = chosen.indexOf(select.value);
        if (other >= 0 && other !== index) chosen[other] = chosen[index];
        chosen[index] = select.value;
        storage.set(key, JSON.stringify(chosen));
        if (other >= 0 && other !== index) { draw(); return; }
        const frame = holder.querySelector(`[data-sessao-painel="${index}"] iframe`);
        if (frame) { frame.src = frameSrc(select.value); frame.title = label(select.value); }
        const rail = holder.querySelector(`[data-sessao-ver="${index}"]`);
        if (rail) rail.textContent = label(select.value);
      };
      holder.onclick = event => {
        const show = event.target.closest('[data-sessao-ver]');
        if (show) { only = Number(show.dataset.sessaoVer); draw(); return; }
        // Destacar: o painel numa janela própria (o segundo monitor); ele continua aqui também.
        const detach = event.target.closest('[data-sessao-destacar]');
        if (detach) { const index = Number(detach.dataset.sessaoDestacar); detachPanel(holder.querySelector(`[data-sessao-painel="${index}"] iframe`), chosen[index]); return; }
        const open = event.target.closest('[data-sessao-abrir]');
        if (!open) return;
        // A página do painel como está agora (o painel pode ter navegado), na página inteira.
        const index = Number(open.dataset.sessaoAbrir);
        const [id, section] = framePage(holder.querySelector(`[data-sessao-painel="${index}"] iframe`), chosen[index]);
        openPage(id, section ? { section } : undefined);
      };
      // A janela mudou e o número de colunas também: desenha de novo (sai quando a página deixa de ser o modo sessão).
      const onResize = () => {
        if (!holder.isConnected) { window.removeEventListener('resize', onResize); return; }
        if (sessionColumns() !== columns) draw();
      };
      window.addEventListener('resize', onResize);
    }
    // As tabelas no celular (a fase 4 da reestruturação de UX): com 4 colunas ou mais, cada linha vira um cartão, com o
    // nome da coluna antes de cada valor (data-rotulo, lido pelo CSS). A de alcance (a primeira coluna fixa) e as com
    // células juntas (colspan, rowspan) ficam como estão.
    function cardTables(root) {
      if (!root) return;
      root.querySelectorAll('.table-wrap > table:not(.range-table):not(.tabela-cartao)').forEach(table => {
        const heads = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
        if (heads.length < 4 || table.querySelector('[colspan], [rowspan]')) return;
        table.classList.add('tabela-cartao');
        table.querySelectorAll('tbody tr').forEach(row => [...row.children].forEach((cell, index) => { if (heads[index]) cell.dataset.rotulo = heads[index]; }));
      });
    }
    // O modelo de catálogo (a fase 4 da reestruturação de UX, 2026-12-05): numa página de itens (as armas, o cyberware, o
    // Black Chrome), a grade vem primeiro. As seções de regras que vinham antes do primeiro item (até 3 telas de texto)
    // ficam recolhidas num bloco com um chip por seção; o chip, o "Nesta página" e a busca abrem o bloco (focusUnit abre
    // o <details> da seção). E a linha "Recursos: —" de um item sem recurso sai do cartão.
    function catalogLayout(root) {
      if (!root || root.querySelectorAll('.entry').length < 8) return;
      root.querySelectorAll('.entry-excellent').forEach(line => { if (/^Recursos:\s*—$/.test(line.textContent.trim())) line.remove(); });
      const sections = [...root.children].filter(element => element.matches('.section') && !element.classList.contains('compare-panel'));
      const firstItems = sections.findIndex(section => section.querySelector('.entry'));
      const rules = firstItems < 0 ? [] : sections.slice(0, firstItems).filter(section => section.querySelector('h3'));
      if (rules.length < 2) return;
      const titleOf = section => section.dataset.toc || section.querySelector('h3').textContent.trim();
      const box = document.createElement('div');
      box.className = 'catalogo-regras';
      box.innerHTML = `<p class="catalogo-regras-chips"><span class="shop-label">Regras da página</span>${rules.map((section, index) => `<button type="button" class="map-filter shop-chip" data-regra="${index}">${escapeHtml(titleOf(section))}</button>`).join('')}</p><details class="catalogo-regras-corpo"><summary>Ver as ${rules.length} seções de regras</summary></details>`;
      rules[0].before(box);
      const body = box.querySelector('details');
      rules.forEach(section => body.appendChild(section));
      box.addEventListener('click', event => {
        const chip = event.target.closest('[data-regra]');
        if (chip) focusUnit(rules[Number(chip.dataset.regra)], undefined, true);
      });
    }
    // "Pedir na loja" nos cartões do catálogo (a fase 4 da reestruturação de UX, na wiki dos jogadores: config.pedirNaLoja).
    // O cartão que é um item da Loja (pelo nome, em português ou em inglês) ganha o botão, que abre a Loja do personagem
    // escolhido já nesse item. Depois de a página aparecer, baixa só o catálogo da Loja (sob-demanda.js), não o criador.
    const ORDER_SKIP = new Set(['glossary', 'indice', 'npcs']);
    let shopNames = null;
    function catalogOrder(root, pageId) {
      const loader = window.fieldbookSobDemanda;
      if (!root || ORDER_SKIP.has(pageId) || !loader || !loader.catalogo || root.querySelectorAll('.entry').length < 8) return;
      loader.catalogo().then(() => {
        if (currentPage !== pageId || !window.shopCatalog) return;
        if (!shopNames) {
          shopNames = new Map();
          for (const item of window.shopCatalog.itens) for (const name of [item.nome, item.en]) if (name && !shopNames.has(name)) shopNames.set(name, item);
        }
        root.querySelectorAll('.entry').forEach(entry => {
          const item = shopNames.get(unitTitle(entry));
          if (!item || entry.querySelector('[data-pedir-loja]')) return;
          const line = document.createElement('p');
          line.className = 'entry-pedir';
          line.innerHTML = `<button type="button" class="action cc-ghost" data-pedir-loja="${escapeHtml(item.id)}" aria-label="Pedir na loja: ${escapeHtml(item.nome)}">Pedir na loja</button>`;
          line.firstChild.onclick = () => openPage('loja', { item: item.id });
          entry.appendChild(line);
        });
      }).catch(() => { /* sem rede: os cartões ficam sem o botão */ });
    }
    // Lista e detalhe nos catálogos com a tabela de comparação (a fase 4 da reestruturação de UX; a tabela é do
    // compareTable, em system-2077.js): a partir de 1600 px, a Tabela é a vista padrão (enquanto a pessoa não escolher
    // uma), e o clique numa linha mostra o cartão do item fixo na coluna da direita (380 px), em vez de voltar aos
    // cartões. As linhas recebem o foco pelo Tab e abrem com Enter. Abaixo de 1600 px, tudo como antes.
    const WIDE_CATALOG = '(min-width: 1600px)';
    function catalogWide(root, pageId, target) {
      const panel = root.querySelector('.compare-panel');
      const tbody = panel && panel.querySelector('.compare-table tbody');
      if (!tbody) return;
      const wide = window.matchMedia(WIDE_CATALOG);
      const viewKey = `vista-${pageId}`;
      let chosen = '';
      const box = document.createElement('section');
      box.className = 'nw-pad compare-detalhe';
      box.setAttribute('aria-label', 'Item escolhido na tabela');
      const entryOf = card => [...root.querySelectorAll('.entry')].find(entry => slug(unitTitle(entry)) === card);
      const rowsReady = () => tbody.querySelectorAll('tr[data-card]').forEach(row => {
        row.tabIndex = wide.matches ? 0 : -1;
        row.classList.toggle('compare-ativa', row.dataset.card === chosen);
        if (row.dataset.card === chosen) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
      });
      const show = card => {
        const entry = entryOf(card);
        if (!entry) return;
        chosen = card;
        const copy = entry.cloneNode(true);
        copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
        copy.removeAttribute('id');
        box.innerHTML = '<p class="nw-pad-title">Na tabela</p>';
        box.append(copy);
        box.insertAdjacentHTML('beforeend', `<p class="compare-detalhe-acoes"><button type="button" class="action cc-ghost" data-detalhe-abrir="${escapeHtml(card)}">Ver na página de cartões</button></p>`);
        rowsReady();
      };
      // Na tela larga, com a tabela à vista: o cartão na coluna da direita (o primeiro da lista, se nada foi escolhido).
      const sync = () => {
        if (!root.isConnected || currentPage !== pageId) { wide.removeEventListener('change', sync); return; }
        const on = wide.matches && !panel.hidden;
        if (on) {
          const first = tbody.querySelector('tr[data-card]');
          if ((!chosen || !entryOf(chosen)) && first) show(first.dataset.card);
          else rowsReady();
        } else rowsReady();
        const next = on && chosen ? box : null;
        if (next !== sideDetail) { sideDetail = next; drawSide(); }
      };
      new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
      new MutationObserver(rowsReady).observe(tbody, { childList: true });
      wide.addEventListener('change', sync);
      // Antes do clique do compareTable (que volta aos cartões): na tela larga, a linha só troca o cartão da direita.
      const pick = (event, row) => { event.stopPropagation(); event.preventDefault(); show(row.dataset.card); sync(); };
      panel.addEventListener('click', event => {
        const row = wide.matches && event.target.closest('tr[data-card]');
        if (row) pick(event, row);
      }, true);
      panel.addEventListener('keydown', event => {
        const row = wide.matches && (event.key === 'Enter' || event.key === ' ') && event.target.closest('tr[data-card]');
        if (row) pick(event, row);
      });
      box.addEventListener('click', event => {
        const order = event.target.closest('[data-pedir-loja]');
        if (order) { openPage('loja', { item: order.dataset.pedirLoja }); return; }
        const open = event.target.closest('[data-detalhe-abrir]');
        if (open) openPage(pageId, { section: open.dataset.detalheAbrir });
      });
      // A Tabela como padrão na tela larga, enquanto a pessoa não escolher a vista no "Ver como" (o compareTable guarda a
      // vista toda vez que a mostra; a escolha de quem clicou fica à parte). Depois de o compareTable escolher a dele (o
      // setTimeout dele); a vista guardada volta a ser os cartões, o padrão das telas menores. Quem abre num cartão (a
      // busca, um link) fica nos cartões.
      const choiceKey = `vista-escolhida-${pageId}`;
      let automatic = false;
      root.querySelector('.view-switch')?.addEventListener('click', event => {
        if (!automatic && event.target.closest('[data-view]')) storage.set(choiceKey, '1');
      });
      setTimeout(() => {
        if (currentPage !== pageId || target || storage.get(choiceKey) || !wide.matches || !panel.hidden) return;
        automatic = true;
        root.querySelector('.view-switch [data-view="table"]')?.click();
        automatic = false;
        storage.set(viewKey, 'cards');
      }, 0);
    }
    function linkGlossary(root) {
      if (!glossary || glossarySkipPages.has(currentPage) || !root) return;
      glossaryMatchers = glossaryMatchers || buildGlossaryMatchers();
      const linked = new Map();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(node => {
        const parent = node.parentElement;
        if (!parent || parent.closest(glossarySkip) || !node.data.trim()) return;
        const scope = parent.closest('.entry, .section, .person, #md-doc') || root;
        const scopeTitle = slug(unitTitle(scope) || '');
        if (!linked.has(scope)) linked.set(scope, new Set());
        const used = linked.get(scope);
        const hits = [];
        glossaryMatchers.forEach(({ regex, lookup }) => {
          regex.lastIndex = 0;
          for (let match = regex.exec(node.data); match; match = regex.exec(node.data)) {
            const term = lookup(match[1]);
            if (term) hits.push({ start: match.index, end: match.index + match[1].length, term });
          }
        });
        if (!hits.length) return;
        hits.sort((a, b) => a.start - b.start || b.end - a.end);
        const fragment = document.createDocumentFragment();
        let from = 0;
        hits.forEach(({ start, end, term }) => {
          // Uma vez por termo em cada seção; nunca dentro da seção que é a própria regra do termo.
          if (start < from || used.has(term.id) || (term.pagina === currentPage && slug(term.secao) && scopeTitle.startsWith(slug(term.secao)))) return;
          used.add(term.id);
          fragment.append(node.data.slice(from, start));
          const link = document.createElement('a');
          link.className = 'gloss';
          link.href = `#glossary/${term.id}`;
          link.title = `${term.termo}: ${term.def.replace(/<[^>]+>/g, '')}`;
          link.textContent = node.data.slice(start, end);
          fragment.append(link);
          from = end;
        });
        if (!from) return;
        fragment.append(node.data.slice(from));
        node.replaceWith(fragment);
      });
    }

    // O glossário abre com um toque (a fase 4 da reestruturação de UX): o termo vira um cartão pequeno ao lado dele, com a
    // definição, "Abrir a regra" e "Ver no glossário". O title continua para o mouse; Ctrl/Cmd+clique abre o glossário.
    let glossCard = null;
    function closeGlossCard() { if (glossCard) { glossCard.remove(); glossCard = null; } }
    function openGlossCard(link) {
      const term = glossary && glossary.terms.find(item => `#glossary/${item.id}` === link.getAttribute('href'));
      if (!term) return false;
      closeGlossCard();
      glossCard = document.createElement('div');
      glossCard.className = 'gloss-card';
      glossCard.setAttribute('role', 'dialog');
      glossCard.setAttribute('aria-label', `Glossário: ${term.termo}`);
      glossCard.innerHTML = `<p class="gloss-card-head"><b>${escapeHtml(term.termo)}</b>${term.en ? ` <small>${escapeHtml(term.en)}</small>` : ''}<button type="button" class="gloss-card-close" aria-label="Fechar">×</button></p>
        <p class="gloss-card-def">${term.def}</p>
        <p class="gloss-card-actions">${pageContent[term.pagina] ? '<button type="button" class="action" data-gloss-rule>Abrir a regra</button>' : ''}<button type="button" class="action ghost" data-gloss-all>Ver no glossário</button></p>`;
      document.body.append(glossCard);
      const box = link.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 24);
      glossCard.style.width = `${width}px`;
      glossCard.style.left = `${Math.max(12, Math.min(box.left, window.innerWidth - width - 12)) + window.scrollX}px`;
      const below = box.bottom + 8 + glossCard.offsetHeight < window.innerHeight;
      glossCard.style.top = `${(below ? box.bottom + 8 : Math.max(8, box.top - 8 - glossCard.offsetHeight)) + window.scrollY}px`;
      glossCard.onclick = event => {
        if (event.target.closest('.gloss-card-close')) { closeGlossCard(); link.focus(); return; }
        if (event.target.closest('[data-gloss-rule]')) { closeGlossCard(); openPage(term.pagina, term.secao ? { section: slug(term.secao) } : undefined); return; }
        if (event.target.closest('[data-gloss-all]')) { closeGlossCard(); openPage('glossary', { section: term.id }); }
      };
      glossCard.querySelector('[data-gloss-rule], [data-gloss-all]').focus({ preventScroll: true });
      return true;
    }
    document.addEventListener('click', event => {
      const link = event.target.closest('a.gloss');
      if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        if (openGlossCard(link)) event.preventDefault();
        return;
      }
      if (glossCard && !event.target.closest('.gloss-card')) closeGlossCard();
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && glossCard) closeGlossCard(); });
    document.addEventListener('wiki:pagina', closeGlossCard);

    // terms: lista de trechos já normalizados (foldForSearch), ou um texto solto.
    function highlightTerm(elements, terms) {
      const needles = (Array.isArray(terms) ? terms : [foldForSearch(String(terms).trim())]).filter(Boolean);
      if (!needles.length) return;
      elements.forEach(element => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(node => {
          if (node.parentElement.closest('mark, select, option, button')) return;
          const characters = Array.from(node.data);
          const ranges = matchRanges(foldForSearch(node.data), needles);
          if (!ranges.length) return;
          const fragment = document.createDocumentFragment();
          let from = 0;
          ranges.forEach(([start, end]) => {
            fragment.append(characters.slice(from, start).join(''));
            const mark = document.createElement('mark');
            mark.textContent = characters.slice(start, end).join('');
            fragment.append(mark);
            from = end;
          });
          fragment.append(characters.slice(from).join(''));
          node.replaceWith(fragment);
        });
      });
    }

    let tocFrame = 0;
    // O chip clicado. Numa página curta, a última seção não chega ao topo, e a rolagem acenderia o chip anterior: no fim
    // da página, com a seção clicada na tela, ele continua aceso, até o leitor rolar por conta própria.
    let tocClicked = -1;
    const releaseToc = () => { tocClicked = -1; };
    window.addEventListener('wheel', releaseToc, { passive: true });
    window.addEventListener('touchstart', releaseToc, { passive: true });
    window.addEventListener('keydown', releaseToc);
    window.addEventListener('scroll', () => {
      if (tocFrame) return;
      tocFrame = requestAnimationFrame(() => {
        tocFrame = 0;
        const toc = content.querySelector('.page-toc');
        if (!toc) return;
        // Com a coluna da direita, os chips ficam escondidos (sem altura): a seção atual é a que passou da barra de cima.
        const limit = Math.max(toc.getBoundingClientRect().bottom, document.querySelector('.topbar').getBoundingClientRect().bottom) + 24;
        // A atual é a que passou por último (a mais perto da barra): nas regras em colunas, a ordem do texto não é a da
        // altura na tela, e a primeira seção da segunda coluna já começa no alto.
        let current = -1;
        let currentTop = -Infinity;
        const units = pageUnits(content);
        units.forEach((unit, index) => { const top = unit.getBoundingClientRect().top; if (top <= limit && top > currentTop) { current = index; currentTop = top; } });
        const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
        if (tocClicked > current && atBottom && units[tocClicked] && units[tocClicked].getBoundingClientRect().top < window.innerHeight) current = tocClicked;
        toc.querySelectorAll('[data-toc-index]').forEach(chip => chip.classList.toggle('active', Number(chip.dataset.tocIndex) === current));
        const now = toc.querySelector('.page-toc-now');
        if (now) now.textContent = units[current] ? unitTitle(units[current]) : tocNowLabel(units.length);
        side.querySelectorAll('[data-toc-index]').forEach(link => link.classList.toggle('active', Number(link.dataset.tocIndex) === current));
      });
    }, { passive: true });

    function updateStickyOffset() {
      document.documentElement.style.setProperty('--topbar-h', `${document.querySelector('.topbar').offsetHeight}px`);
    }
    window.addEventListener('resize', updateStickyOffset);
    // A barra de cima muda de altura sem a janela mudar (a conta entra depois, a busca quebra a linha): a barra lateral e
    // a faixa "Nesta página" grudam logo abaixo dela.
    if (window.ResizeObserver) new ResizeObserver(updateStickyOffset).observe(document.querySelector('.topbar'));

    function setupScreen() {
      const data = window.systemRules && window.systemRules.data;
      const weapon = document.getElementById('dv-weapon');
      const distance = document.getElementById('dv-distance');
      if (!data || !weapon) return;
      const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
      const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* armazenamento indisponível */ } };
      if (read('night-city-dv-weapon')) weapon.value = read('night-city-dv-weapon');
      if (read('night-city-dv-distance')) distance.value = read('night-city-dv-distance');
      const update = () => {
        const selected = data.rangeDV.find(item => item.id === weapon.value) || data.rangeDV[0];
        const meters = Math.max(0, Number(distance.value) || 0);
        const band = data.rangeBandLimits.findIndex(limit => meters <= limit);
        const dv = band < 0 ? null : selected.dv[band];
        const autofire = selected.autofire ? (band < 0 ? null : selected.autofire[band] ?? null) : undefined;
        // O DV grande ao lado dos campos (a faixa aparece em cima dele pelo CSS) e, embaixo, uma caixa por faixa, com a
        // da distância acesa, como no exemplo do Escudo.
        document.getElementById('dv-result').innerHTML = dv === null
          ? '<span class="dv-big">Fora de alcance</span>'
          : `<span class="dv-big">DV ${dv}</span><small>Faixa ${data.rangeBands[band]}</small>`;
        const note = document.getElementById('dv-note');
        if (note) note.textContent = [autofire === undefined ? '' : `Autofogo: ${autofire === null ? 'fora de alcance' : `DV ${autofire}`}.`, 'Alvo com REF 8+ pode trocar a DV por DEX + Evasão + 1d10.'].filter(Boolean).join(' ');
        document.getElementById('dv-row').innerHTML = data.rangeBands.map((label, index) => `<div class="${index === band ? 'on' : ''}">${label}<b>${selected.dv[index] === null ? '—' : selected.dv[index]}</b></div>`).join('');
        write('night-city-dv-weapon', weapon.value);
        write('night-city-dv-distance', distance.value);
      };
      weapon.onchange = update;
      distance.oninput = update;
      update();
    }

    // ---------------- Roladores de tabela ----------------
    // Os arquivos de dados registram tabelas em window.rollTables[id] = { dado: '1d10' | '1d6' | '2d6' | 'd100', linhas: [[de, até, html]] }.
    // Um botão data-roll="id" rola a tabela e mostra o resultado logo abaixo dele.
    const rollDie = sides => 1 + Math.floor(Math.random() * sides);
    function rollDice(spec) {
      if (spec === 'd100') return rollDie(100);
      const [count, sides] = String(spec).split('d').map(Number);
      let total = 0;
      for (let i = 0; i < (count || 1); i += 1) total += rollDie(sides);
      return total;
    }
    function rollTable(id) {
      const table = (window.rollTables || {})[id];
      if (!table) return null;
      const value = rollDice(table.dado);
      const row = table.linhas.find(([from, to]) => value >= from && value <= to);
      return { value, dado: table.dado, html: row ? row[2] : '—' };
    }
    function showRoll(button, html) {
      // Botões agrupados em .roll-buttons dividem um só resultado, logo abaixo do grupo.
      const anchor = button.closest('.roll-buttons') || button;
      let output = anchor.nextElementSibling;
      if (!output || !output.classList.contains('roll-result')) {
        output = document.createElement('div');
        output.className = 'roll-result';
        output.setAttribute('role', 'status');
        anchor.after(output);
      }
      output.innerHTML = html;
      // Quem quiser completar o resultado (o "Montar na Loja" do Night Market, no criador.js) ouve aqui.
      button.dispatchEvent(new CustomEvent('wiki:rolagem', { bubbles: true, detail: { output } }));
      output.classList.remove('flash');
      void output.offsetWidth;
      output.classList.add('flash');
    }

    function rollCritical(kind) {
      const data = window.systemRules && window.systemRules.data;
      const output = document.getElementById('crit-result');
      if (!data || !output) return;
      const rows = kind === 'head' ? data.critHead : data.critBody;
      const first = 1 + Math.floor(Math.random() * 6);
      const second = 1 + Math.floor(Math.random() * 6);
      const [roll, name, effect, quick, treatment] = rows.find(row => row[0] === first + second);
      output.innerHTML = `<p class="crit-roll">${kind === 'head' ? 'Cabeça' : 'Corpo'}: ${first} + ${second} = <b>${roll}</b></p><h4>${name}</h4><p>${effect}</p><p><b>Correção rápida:</b> ${quick}<br><b>Tratamento:</b> ${treatment}</p><p class="note-status">+5 de dano direto no HP. Se o alvo já tem essa lesão, role de novo.</p>`;
    }

    // Índice A–Z: cada cartão e cada pessoa das páginas desta visão, por letra, com filtro.
    function setupIndex() {
      searchIndex = searchIndex || buildSearchIndex();
      const items = searchIndex
        .filter(entry => (entry.kind === 'entry' || entry.kind === 'person') && entry.title && !['glossary', 'indice'].includes(entry.id))
        .map(entry => ({ ...entry, key: foldForSearch(`${entry.title} ${entry.tag} ${entry.pageTitle}`) }))
        .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
      const letterOf = item => { const first = foldForSearch(item.title).charAt(0).toUpperCase(); return /[A-Z]/.test(first) ? first : '#'; };
      const letters = [...new Set(items.map(letterOf))];
      document.getElementById('index-list').innerHTML = letters.map(letter => `<div class="section index-letter" data-toc="${letter}"><h3>${letter}</h3><div class="index-grid">${items.filter(item => letterOf(item) === letter).map(item => `<button type="button" class="index-item" data-page="${item.id}" data-unit="${item.unit}" data-key="${escapeHtml(item.key)}"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml([item.tag, item.pageTitle].filter(Boolean).join(' · '))}</small></button>`).join('')}</div></div>`).join('');
      const input = document.getElementById('index-filter');
      const count = document.getElementById('index-count');
      const apply = () => {
        const needles = foldForSearch(input.value.trim()).split(/\s+/).filter(Boolean);
        let shown = 0;
        content.querySelectorAll('.index-letter').forEach(section => {
          let visible = 0;
          section.querySelectorAll('.index-item').forEach(item => {
            const match = needles.every(needle => item.dataset.key.includes(needle));
            item.hidden = !match;
            if (match) visible += 1;
          });
          section.hidden = !visible;
          shown += visible;
        });
        count.textContent = needles.length ? `${shown} de ${items.length} itens` : `${items.length} itens`;
      };
      input.addEventListener('input', apply);
      apply();
    }

    function setupSkills() {
      const table = document.getElementById('skill-table');
      const filter = document.getElementById('skill-filter');
      const chips = document.getElementById('skill-stat-filter');
      if (!table) return;
      let stat = 'all';
      const apply = () => {
        const needle = foldForSearch(filter.value.trim());
        table.querySelectorAll('tbody tr').forEach(row => {
          row.hidden = (stat !== 'all' && row.dataset.stat !== stat) || (needle && !foldForSearch(row.textContent).includes(needle));
        });
      };
      chips.onclick = event => {
        const chip = event.target.closest('[data-skill-stat]');
        if (!chip) return;
        stat = chip.dataset.skillStat;
        chips.querySelectorAll('[data-skill-stat]').forEach(item => item.setAttribute('aria-pressed', String(item === chip)));
        apply();
      };
      filter.oninput = apply;
    }

    function escapeHtml(value) {
      return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
    }

    // Links nos textos em Markdown: [texto](#pagina/secao) abre uma página da wiki; [texto](https://...) abre fora, em
    // outra aba; [texto](arquivo.md) e o nome de um documento entre crases (`diario-da-campanha.md`) abrem a página
    // daquele documento. Outro destino (javascript:, data:...) fica só como texto.
    // O documento inteiro, não uma página que mostra só um pedaço dele ou uma visão dele (vista: os handouts de uma
    // sessão, o resumo, as páginas montadas da base da campanha).
    const docPageFor = name => { const base = String(name).split('/').pop(); const ids = Object.keys(markdownDocs).filter(id => markdownDocs[id].file.split('/').pop() === base); return ids.find(id => !markdownDocs[id].vista) || ids[0] || ''; };
    function linkHref(target) {
      const value = target.replace(/&amp;/g, '&');
      if (/^#[\w-]+(\/[\w-]+)?$/.test(value)) return value;
      if (/^https?:\/\/[^\s"'<>]+$/.test(value)) return target;
      const [name, section] = value.split('#');
      const doc = /\.md$/i.test(name) ? docPageFor(name) : '';
      return doc ? `#${doc}${section && /^[\w-]+$/.test(section) ? `/${section}` : ''}` : '';
    }
    // [[Nome]] e [[Nome|texto]] (a forma do Obsidian): o link que config.wikiLink(nome, texto em HTML) devolver (na wiki
    // do mestre, o registro da base da campanha); sem ele, só o texto.
    const fromHtml = html => html.replace(/&(amp|lt|gt|quot|#39);/g, (match, entity) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[entity]);
    const wikiLink = (target, label) => { const text = (label || target).trim(); return (config.wikiLink && config.wikiLink(fromHtml(target.trim()), text)) || text; };
    // ![nome](caminho): uma imagem do próprio site (os retratos da aba NPCs: api/campanhas/<id>/imagens/<nome>). Outro
    // endereço (https:, data:, //, ..) fica só como o nome. Sozinha num parágrafo, vira um retrato ao lado do texto.
    const imageSrc = target => (/^[a-z0-9][\w./-]*$/i.test(target) && !target.includes('..') ? target : '');
    const IMAGE_ALONE = /^!\[[^\]]*\]\([^)\s]+\)$/;
    function renderInlineMarkdown(text) {
      return escapeHtml(text)
        .replace(/`([^`]+)`/g, (match, code) => { const doc = /\.md$/i.test(code) ? docPageFor(code) : ''; return doc ? `<a href="#${doc}"><code>${code}</code></a>` : `<code>${code}</code>`; })
        // O que está entre crases fica como está.
        .replace(/(<code>[\s\S]*?<\/code>)|\[\[([^[\]|]+)(?:\|([^[\]]+))?\]\]/g, (match, code, target, label) => code || wikiLink(target, label))
        .replace(/(<code>[\s\S]*?<\/code>)|!\[([^\]]*)\]\(([^)\s]+)\)/g, (match, code, alt, target) => code || (imageSrc(target) ? `<img class="md-img" src="${imageSrc(target)}" alt="${alt}" title="${alt}" loading="lazy">` : alt))
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, target) => {
          const href = linkHref(target);
          if (!href) return label;
          return `<a href="${href}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>`;
        })
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1<i>$2</i>');
    }

    // Conversor mínimo para os documentos da campanha: títulos, parágrafos, listas, tabelas, citações e linhas.
    function renderMarkdown(source) {
      const lines = source.replace(/\r/g, '').split('\n');
      const isBlockStart = line => /^(#{1,4}\s|\||>|\s*[-*]\s+|\s*\d+\.\s+|---+\s*$)/.test(line);
      const cells = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
      let html = '';
      let index = 0;
      while (index < lines.length) {
        const line = lines[index];
        let match;
        if (!line.trim()) { index++; continue; }
        if ((match = line.match(/^(#{1,4})\s+(.*)$/))) {
          const tag = ['h3', 'h3', 'h4', 'h5'][match[1].length - 1];
          html += `<${tag} class="md-h${match[1].length}">${renderInlineMarkdown(match[2])}</${tag}>`;
          index++;
        } else if (/^---+\s*$/.test(line)) {
          html += '<hr class="rule">';
          index++;
        } else if (line.startsWith('|')) {
          const rows = [];
          while (index < lines.length && lines[index].startsWith('|')) rows.push(lines[index++]);
          const body = rows.slice(1).filter(row => !/^\|[\s:|-]+\|?\s*$/.test(row));
          html += `<div class="table-wrap"><table><thead><tr>${cells(rows[0]).map(cell => `<th>${renderInlineMarkdown(cell)}</th>`).join('')}</tr></thead><tbody>${body.map(row => `<tr>${cells(row).map(cell => `<td>${renderInlineMarkdown(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
        } else if (line.startsWith('>')) {
          const quote = [];
          while (index < lines.length && lines[index].startsWith('>')) quote.push(lines[index++].replace(/^>\s?/, ''));
          html += `<blockquote>${quote.map(item => item.trim() ? renderInlineMarkdown(item) : '').join('<br>').replace(/(<br>){2,}/g, '<br><br>')}</blockquote>`;
        } else if ((match = line.match(/^\s*([-*]|\d+\.)\s+/))) {
          const ordered = /\d/.test(match[1]);
          const pattern = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/;
          const items = [];
          while (index < lines.length && pattern.test(lines[index])) items.push(lines[index++].replace(pattern, ''));
          const tag = ordered ? 'ol' : 'ul';
          html += `<${tag}>${items.map(item => `<li>${renderInlineMarkdown(item.replace(/^\[ \]\s*/, '☐ ').replace(/^\[x\]\s*/i, '☑ '))}</li>`).join('')}</${tag}>`;
        } else {
          const paragraph = [];
          while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) paragraph.push(lines[index++].trim());
          const joined = paragraph.join(' ');
          html += IMAGE_ALONE.test(joined) ? `<figure class="md-retrato">${renderInlineMarkdown(joined)}</figure>` : `<p>${renderInlineMarkdown(joined)}</p>`;
        }
      }
      return html;
    }

    function loadMarkdownDoc(id) {
      if (markdownCache[id]) return Promise.resolve(markdownCache[id]);
      return fetch(encodeURI(markdownDocs[id].file), { cache: 'no-store' })
        .then(response => { if (!response.ok) throw new Error(response.status); return response.text(); })
        .then(text => (markdownCache[id] = text));
    }

    // O primeiro título do arquivo repete o título da página.
    const stripDocTitle = text => text.replace(/^﻿?#\s+.*\r?\n/, '');

    // transform pode devolver o texto ou uma Promise (uma página que junta trechos de outros documentos).
    function showMarkdownDoc(id, target) {
      loadMarkdownDoc(id).then(raw => (markdownDocs[id].transform ? markdownDocs[id].transform(raw) : raw)).then(text => {
        const container = document.getElementById('md-doc');
        if (currentPage !== id || !container) return;
        container.innerHTML = renderMarkdown(stripDocTitle(text));
        linkGlossary(container);
        cardTables(container);
        buildToc();
        // Quem quiser acrescentar algo ao documento (os botões dos handouts, na wiki do mestre) faz isto agora, antes da
        // rolagem até a seção pedida.
        document.dispatchEvent(new CustomEvent('wiki:documento', { detail: { id, container, text } }));
        const unit = resolveTarget(target);
        if (unit) focusUnit(unit, target.term);
      }).catch(() => {
        const container = document.getElementById('md-doc');
        // erro: o aviso próprio do documento (o roteiro que ainda não foi para o servidor).
        if (container && markdownDocs[id].erro) container.innerHTML = `<div class="callout">${markdownDocs[id].erro}</div>`;
        else if (container) container.innerHTML = `<div class="callout"><b>Não foi possível ler ${escapeHtml(markdownDocs[id].file)}.</b> Os documentos completos são lidos direto dos arquivos .md, e o navegador bloqueia isso quando a wiki é aberta com dois cliques. Abra pelo servidor local: rode <code>node server.js</code> nesta pasta e acesse <code>http://localhost:8000</code>.</div>`;
      });
    }

    function setupClock(name) {
      const element = document.getElementById(`clock-${name}`);
      const steps = (config.clocks || {})[name] || [];
      const render = () => {
        const value = clockValue(name);
        element.innerHTML = steps.map((step, index) => `<button type="button" class="clock-segment" data-clock-index="${index}" aria-pressed="${index < value}"><span>${index + 1}</span>${escapeHtml(step)}</button>`).join('');
      };
      element.onclick = event => {
        const segment = event.target.closest('[data-clock-index]');
        if (!segment) return;
        const index = Number(segment.dataset.clockIndex);
        saveTable({ relogios: { [name]: clockValue(name) === index + 1 ? index : index + 1 } });
        render();
      };
      render();
      // Com o servidor: o relógio pode aparecer para os jogadores (no Resumo deles), com o nome do título do quadro.
      element.parentElement.querySelector(`[data-clock-public="${name}"]`)?.closest('label').remove();
      if (!tableHere()) return;
      const title = (element.closest('.section')?.querySelector('h3')?.textContent || name).trim();
      element.insertAdjacentHTML('afterend', `<label class="clock-public"><input type="checkbox" data-clock-public="${name}"${tableHere().publicos[name] ? ' checked' : ''}> Mostrar aos jogadores (no Resumo deles)</label>`);
      element.parentElement.querySelector(`[data-clock-public="${name}"]`).onchange = event => saveTable({ publicos: { [name]: event.target.checked ? { nome: title, passos: steps } : null } });
    }

    function setupNotes() {
      const input = document.getElementById('session-note');
      // Com o servidor e a mesa ainda não lida: lê e monta de novo.
      if (tableUrl() && !tableHere()) {
        tableState = 'carregando';
        input.disabled = true;
        showTableStatus();
        const page = currentPage;
        loadTable().then(loaded => { if (currentPage === page && document.getElementById('session-note')) { if (!loaded) tableState = 'erro'; input.disabled = false; setupNotes(); } });
        return;
      }
      if (!tableUrl()) tableState = 'local';
      // Um relógio para cada entrada de config.clocks que tenha um elemento #clock-nome na página.
      Object.keys(config.clocks || {}).forEach(name => { if (document.getElementById(`clock-${name}`)) setupClock(name); });
      input.disabled = false;
      input.value = notesValue();
      showTableStatus();
      input.oninput = () => saveTable({ notas: input.value });
      document.getElementById('clear-notes').onclick = async () => {
        if (input.value.trim() && !(await wikiPopup.confirm({ title: 'Limpar o Bloco de mesa', message: 'Apaga tudo o que está escrito no Bloco de mesa. Não dá para desfazer.', ok: 'Limpar', danger: true }))) return;
        input.value = '';
        saveTable({ notas: '' });
        if (!tableUrl()) document.getElementById('note-status').textContent = 'Notas removidas deste navegador.';
      };
    }

    function stopCampaignMap() {
      if (document.body.classList.contains('sidebar-open') && document.body.classList.contains('map-immersive')) setDrawer(false);
      if (campaignMapCleanup) { campaignMapCleanup(); campaignMapCleanup = null; }
      campaignMapUI = null;
      document.body.classList.remove('map-immersive');
    }

    function campaignMapLimits() {
      const svg = document.getElementById('nightcity-map');
      const aspect = svg?.clientWidth && svg?.clientHeight ? svg.clientWidth / svg.clientHeight : 1;
      const maxWidth = Math.min(campaignMapBounds.width, campaignMapBounds.height * aspect);
      const minWidth = Math.min(maxWidth, svg?.dataset.source === 'improved' ? maxWidth / 64 : 750);
      return { aspect, maxWidth, minWidth };
    }

    function setCampaignMapView(view) {
      const svg = document.getElementById('nightcity-map');
      if (!svg) return;
      const bounds = campaignMapBounds;
      const { aspect, maxWidth, minWidth } = campaignMapLimits();
      const width = Math.max(minWidth, Math.min(maxWidth, view.width));
      const height = width / aspect;
      const centerX = view.x + view.width / 2;
      const centerY = view.y + (view.height || height) / 2;
      campaignMapView = {
        x: Math.max(bounds.x, Math.min(bounds.x + bounds.width - width, centerX - width / 2)),
        y: Math.max(bounds.y, Math.min(bounds.y + bounds.height - height, centerY - height / 2)), width, height
      };
      svg.setAttribute('viewBox', `${campaignMapView.x} ${campaignMapView.y} ${width} ${height}`);
      const screenScale = svg.clientWidth / width;
      if (screenScale > 0) svg.querySelectorAll('.map-pin-symbol').forEach(symbol => symbol.setAttribute('transform', `scale(${1 / screenScale})`));
      campaignMapTiles?.update(campaignMapView);
    }

    function resetCampaignMap() {
      const { maxWidth, aspect } = campaignMapLimits();
      setCampaignMapView({ x: campaignMapBounds.x + (campaignMapBounds.width - maxWidth) / 2,
        y: campaignMapBounds.y + (campaignMapBounds.height - maxWidth / aspect) / 2, width: maxWidth, height: maxWidth / aspect });
    }

    function focusCampaignMapMarker(marker) {
      const svg = document.getElementById('nightcity-map');
      if (!svg?.clientWidth || !campaignMapUI) return;
      const rect = svg.getBoundingClientRect();
      const free = campaignMapUI.freeArea();
      const scale = rect.width / campaignMapView.width;
      const x = rect.left + (marker.x - campaignMapView.x) * scale;
      const y = rect.top + (marker.y - campaignMapView.y) * scale;
      const targetX = Math.max(free.left, Math.min(free.right, x));
      const targetY = Math.max(free.top, Math.min(free.bottom, y));
      if (Math.abs(x - targetX) > 0.5 || Math.abs(y - targetY) > 0.5) {
        setCampaignMapView({ ...campaignMapView, x: campaignMapView.x + (x - targetX) / scale,
          y: campaignMapView.y + (y - targetY) / scale });
      }
      // No limite da cartografia, o pan pode não conseguir tirar um ponto de trás
      // da lista. Recolher Locais preserva o zoom e mantém a ficha selecionada.
      campaignMapUI.revealFromList(marker);
    }

    function showCampaignMapMarker(markerId, focus = true, trigger) {
      const marker = mapData()?.markers.find(item => item.id === markerId);
      if (!marker || document.querySelector(`.map-pin[data-map-marker="${CSS.escape(markerId)}"]`)?.classList.contains('filtered-out')) return;
      campaignMapSelected = markerId;
      document.querySelectorAll('.map-pin, .map-marker-card').forEach(item => item.classList.toggle('selected', item.dataset.mapMarker === markerId));
      const category = mapData().categories[marker.category];
      const header = `<p class="eyebrow">${escapeHtml(category?.label || '')}</p><h3 id="map-place-title">${escapeHtml(marker.title)}</h3>${marker.district ? `<p class="map-district">${escapeHtml(marker.district)}</p>` : ''}${marker.act ? `<p><span class="map-act">${escapeHtml(marker.act)}</span></p>` : ''}`;
      // O jogador só recebe o texto publicado; campos privados nunca são copiados para essa visão.
      const sections = marker.detail !== undefined ? renderMarkdown(marker.detail || '')
        : `${marker.summary ? `<div class="map-place-summary">${renderMarkdown(marker.summary)}</div>` : ''}<div class="map-place-sections">${[
          ['Gancho', marker.hook], ['Encontro', marker.encounter], ['Pistas', marker.clue], ['Notas', marker.note]
        ].filter(([, value]) => value).map(([label, value]) => `<details><summary>${label}</summary><div>${renderMarkdown(value)}</div></details>`).join('')}</div>`;
      document.getElementById('map-marker-detail').innerHTML = header + sections;
      // Na wiki do mestre, o pino de um lugar da base ganha o resto do cartão (campanha-base.js).
      document.dispatchEvent(new CustomEvent('wiki:ponto', { detail: { id: markerId, container: document.getElementById('map-marker-detail') } }));
      campaignMapUI?.open('detail', trigger || document.querySelector(`.map-pin[data-map-marker="${CSS.escape(markerId)}"]`));
      if (focus) focusCampaignMapMarker(marker);
    }

    function applyCampaignMapFilters() {
      const query = foldForSearch(campaignMapQuery.trim());
      let count = 0;
      mapData().markers.forEach(marker => {
        const actMatches = campaignMapAct === 'all' || (marker.act || '') === campaignMapAct;
        const visible = (campaignMapCategory === 'all' || marker.category === campaignMapCategory) && actMatches
          && (!query || foldForSearch(`${marker.title} ${marker.district || ''}`).includes(query));
        const id = CSS.escape(marker.id);
        document.querySelector(`.map-pin[data-map-marker="${id}"]`)?.classList.toggle('filtered-out', !visible);
        document.querySelector(`.map-marker-card[data-map-marker="${id}"]`)?.classList.toggle('hidden', !visible);
        if (visible) count++;
        else if (campaignMapSelected === marker.id) campaignMapUI?.close('detail', false);
      });
      document.getElementById('map-empty').hidden = count > 0;
    }

    function setupCampaignMap(content, { target } = {}) {
      const data = mapData();
      const svg = document.getElementById('nightcity-map');
      if (!data || !svg) return;
      stopCampaignMap();
      document.body.classList.add('map-immersive');
      const stage = svg.closest('.map-stage');
      const pinLayer = document.getElementById('nightcity-map-pins');
      const image = document.getElementById('nightcity-map-image');
      const abort = new AbortController();
      const mobile = window.matchMedia('(max-width: 1024px)');
      const panels = Object.fromEntries(['locals', 'layers', 'detail'].map(name => [name, document.getElementById(`map-${name}-panel`)]));
      const state = { locals: false, layers: false, detail: false };
      const triggers = {};
      const stack = [];
      let expanded = false;
      let cancelGesture = () => {};
      let destroyed = false;
      campaignMapCategory = 'all'; campaignMapAct = 'all'; campaignMapQuery = ''; campaignMapSelected = null;
      const clearSelection = () => {
        campaignMapSelected = null;
        stage.querySelectorAll('.selected').forEach(item => item.classList.remove('selected'));
      };
      function syncPanels() {
        panels.locals.hidden = !state.locals;
        panels.layers.hidden = !state.layers;
        panels.detail.hidden = !state.detail || state.layers;
        panels.detail.classList.toggle('is-expanded', expanded);
        stage.querySelectorAll('[data-map-toggle]').forEach(button => button.setAttribute('aria-expanded', String(state[button.dataset.mapToggle])));
        const expand = panels.detail.querySelector('[data-map-expand]');
        expand.textContent = expanded ? 'Recolher' : 'Expandir';
        expand.setAttribute('aria-expanded', String(expanded));
        const sheet = mobile.matches ? Object.values(panels).find(panel => !panel.hidden) : null;
        stage.classList.toggle('has-sheet', Boolean(sheet));
        stage.style.setProperty('--map-sheet-height', `${sheet ? sheet.getBoundingClientRect().height : 0}px`);
      }
      function close(name, restore = true) {
        const fallback = triggers[name];
        state[name] = false;
        const index = stack.indexOf(name); if (index >= 0) stack.splice(index, 1);
        if (name === 'detail') { clearSelection(); expanded = false; }
        syncPanels();
        if (restore) {
          const trigger = fallback?.isConnected && fallback.getClientRects().length ? fallback : stage.querySelector(`[data-map-toggle="${name}"]`) || svg;
          trigger.focus({ preventScroll: true });
        }
      }
      function open(name, trigger) {
        if (mobile.matches) Object.keys(state).forEach(key => { if (key !== name) state[key] = false; });
        if (name === 'detail') { state.layers = false; expanded = false; }
        state[name] = true;
        triggers[name] = trigger || document.activeElement;
        const index = stack.indexOf(name); if (index >= 0) stack.splice(index, 1);
        stack.push(name);
        syncPanels();
        const first = name === 'locals' ? document.getElementById('map-place-search') : name === 'layers' ? document.getElementById('map-source') : panels.detail.querySelector('[data-map-close]');
        first?.focus({ preventScroll: true });
      }
      campaignMapUI = {
        open, close,
        revealFromList(marker) {
          if (panels.locals.hidden) return;
          const point = svg.createSVGPoint(); point.x = marker.x; point.y = marker.y;
          const p = point.matrixTransform(svg.getScreenCTM()), r = panels.locals.getBoundingClientRect();
          if (p.x >= r.left - 16 && p.x <= r.right + 16 && p.y >= r.top - 16 && p.y <= r.bottom + 16) close('locals', false);
        },
        freeArea() {
          const r = svg.getBoundingClientRect();
          const free = { left: r.left + 30, right: r.right - 30, top: r.top + 84, bottom: r.bottom - 42 };
          for (const [name, panel] of Object.entries(panels)) {
            if (panel.hidden) continue;
            const p = panel.getBoundingClientRect();
            if (mobile.matches) free.bottom = Math.min(free.bottom, p.top - 28);
            else if (name === 'locals') free.left = Math.max(free.left, p.right + 28);
            else free.right = Math.min(free.right, p.left - 28);
          }
          free.right = Math.max(free.left, free.right); free.bottom = Math.max(free.top, free.bottom);
          return free;
        }
      };
      stage.addEventListener('click', event => {
        const toggle = event.target.closest('[data-map-toggle]');
        const shut = event.target.closest('[data-map-close]');
        if (toggle) { const name = toggle.dataset.mapToggle; if (state[name]) close(name); else open(name, toggle); }
        if (shut) close(shut.dataset.mapClose);
        if (event.target.closest('[data-map-expand]')) { expanded = !expanded; syncPanels(); }
      }, { signal: abort.signal });
      document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || document.body.classList.contains('sidebar-open') || !document.body.classList.contains('map-immersive')) return;
        const name = [...stack].reverse().find(key => !panels[key].hidden);
        if (name) { event.preventDefault(); event.stopImmediatePropagation(); close(name); }
      }, { capture: true, signal: abort.signal });
      const onMobile = () => {
        cancelGesture();
        if (mobile.matches) {
          const latest = [...stack].reverse().find(name => state[name]);
          Object.keys(state).forEach(name => { state[name] = name === latest; });
        }
        syncPanels();
      };
      mobile.addEventListener('change', onMobile);
      campaignMapTiles = window.nightCityMap?.createLayer(svg, { onError: () => {
        if (destroyed) return;
        const status = document.getElementById('map-status');
        status.classList.add('is-error');
        status.textContent = 'Esta região não carregou. Em Camadas, escolha o Mapa base ou tente novamente com conexão.';
      } }) || null;
      const mapSource = document.getElementById('map-source');
      const chooseSource = (source, initial = false) => {
        cancelGesture();
        if (source === 'improved' && !campaignMapTiles) source = 'base';
        if (source !== 'improved' && !data.images[source]) source = campaignMapTiles ? 'improved' : 'base';
        const previous = campaignMapView;
        const wasFull = initial || Math.abs(previous.width - campaignMapLimits().maxWidth) < 1;
        campaignMapBounds = source === 'improved' ? { ...window.nightCityMap.bounds } : { x: 0, y: 0, width: data.width, height: data.height };
        svg.dataset.source = source; mapSource.value = source;
        campaignMapTiles?.setEnabled(source === 'improved');
        image.style.display = source === 'improved' ? 'none' : '';
        if (source !== 'improved') image.setAttribute('href', data.images[source]);
        document.getElementById('map-status').classList.remove('is-error');
        document.getElementById('map-status').textContent = 'Arraste para explorar. Use + e −, a roda do mouse ou dois dedos para ampliar.';
        if (wasFull) resetCampaignMap();
        else setCampaignMapView(previous);
      };
      campaignMapBounds = { x: 0, y: 0, width: data.width, height: data.height };
      chooseSource(localGet('night-city-map-source') || 'improved', true);
      pinLayer.innerHTML = data.markers.map(marker => {
        const category = data.categories[marker.category];
        return `<g class="map-pin" data-map-marker="${escapeHtml(marker.id)}" tabindex="0" role="button" aria-label="${escapeHtml(marker.title)}, ${escapeHtml(marker.district || '')}" transform="translate(${marker.x} ${marker.y})"><title>${escapeHtml(marker.title)}</title><g class="map-pin-symbol"><circle class="pin-core" cx="0" cy="0" r="13" fill="${category.color}"></circle><text class="pin-code" x="0" y="1">${escapeHtml(marker.code)}</text><text class="pin-label" x="19" y="4">${escapeHtml(marker.title)}</text></g></g>`;
      }).join('');
      document.getElementById('map-marker-list').innerHTML = data.markers.map(marker => `<button type="button" class="map-marker-card" data-map-marker="${escapeHtml(marker.id)}"><span class="map-marker-dot" style="background:${data.categories[marker.category].color}"></span><span><strong>${escapeHtml(marker.title)}</strong><small>${escapeHtml(marker.district || '')}${marker.act ? ` / ${escapeHtml(marker.act)}` : ''}</small></span></button>`).join('');
      document.getElementById('map-legend').innerHTML = Object.values(data.categories).map(category => `<span class="map-legend-item"><i class="map-legend-swatch" style="background:${category.color}"></i>${escapeHtml(category.label)}</span>`).join('');
      document.getElementById('map-filters').innerHTML = `<button type="button" class="map-filter" data-map-category="all" aria-pressed="true">Todos</button>${Object.entries(data.categories).map(([id, category]) => `<button type="button" class="map-filter" data-map-category="${escapeHtml(id)}" aria-pressed="false">${escapeHtml(category.label)}</button>`).join('')}`;
      mapSource.onchange = event => { chooseSource(event.target.value); localSet('night-city-map-source', svg.dataset.source); };
      const actFilter = document.getElementById('map-act-filter');
      if (actFilter) actFilter.onchange = event => { campaignMapAct = event.target.value; applyCampaignMapFilters(); };
      document.getElementById('map-place-search').oninput = event => { campaignMapQuery = event.target.value; applyCampaignMapFilters(); };
      document.getElementById('map-filters').onclick = event => {
        const button = event.target.closest('[data-map-category]');
        if (!button) return;
        campaignMapCategory = button.dataset.mapCategory;
        stage.querySelectorAll('.map-filter').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        applyCampaignMapFilters();
      };
      document.getElementById('map-marker-list').onclick = event => {
        const button = event.target.closest('[data-map-marker]');
        if (button) showCampaignMapMarker(button.dataset.mapMarker, true, button);
      };
      pinLayer.onclick = event => { const pin = event.target.closest('[data-map-marker]'); if (pin) showCampaignMapMarker(pin.dataset.mapMarker, true, pin); };
      pinLayer.onkeydown = event => {
        const pin = event.target.closest('[data-map-marker]');
        if (pin && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); showCampaignMapMarker(pin.dataset.mapMarker, true, pin); }
      };
      const zoom = (factor, point) => {
        cancelGesture();
        const view = campaignMapView, limits = campaignMapLimits();
        const width = Math.max(limits.minWidth, Math.min(limits.maxWidth, view.width * factor));
        const height = width / limits.aspect;
        const anchor = point || { x: view.x + view.width / 2, y: view.y + view.height / 2 };
        setCampaignMapView({ x: anchor.x - (anchor.x - view.x) * width / view.width,
          y: anchor.y - (anchor.y - view.y) * height / view.height, width, height });
      };
      stage.querySelectorAll('[data-map-action]').forEach(button => button.onclick = () => {
        if (button.dataset.mapAction === 'menu') return toggleSidebar();
        if (button.dataset.mapAction === 'reset') { cancelGesture(); resetCampaignMap(); return; }
        zoom(button.dataset.mapAction === 'zoom-in' ? 0.72 : 1 / 0.72);
      });
      const mapPoint = (x, y) => { const point = svg.createSVGPoint(); point.x = x; point.y = y; return point.matrixTransform(svg.getScreenCTM().inverse()); };
      const pointers = new Map();
      let gesture = null;
      cancelGesture = () => {
        const ids = [...pointers.keys()]; pointers.clear(); gesture = null; svg.classList.remove('is-dragging');
        ids.forEach(id => { if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id); });
      };
      const beginGesture = () => {
        const points = [...pointers.values()];
        if (!points.length) { gesture = null; svg.classList.remove('is-dragging'); return; }
        const center = points.length > 1 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } : points[0];
        gesture = { center, anchor: mapPoint(center.x, center.y), view: { ...campaignMapView }, scale: svg.clientWidth / campaignMapView.width,
          distance: points.length > 1 ? Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) : 0 };
        svg.classList.add('is-dragging');
      };
      svg.onpointerdown = event => {
        if ((event.pointerType === 'mouse' && event.button !== 0) || event.target.closest('.map-pin')) return;
        event.preventDefault(); pointers.set(event.pointerId, { x: event.clientX, y: event.clientY }); svg.setPointerCapture(event.pointerId); beginGesture();
      };
      svg.onpointermove = event => {
        if (!pointers.has(event.pointerId) || !gesture) return;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const points = [...pointers.values()];
        const center = points.length > 1 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } : points[0];
        const factor = points.length > 1 && gesture.distance > 0 ? gesture.distance / Math.max(1, Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)) : 1;
        const limits = campaignMapLimits();
        const width = Math.max(limits.minWidth, Math.min(limits.maxWidth, gesture.view.width * factor));
        const height = width / limits.aspect, scale = width / gesture.view.width;
        setCampaignMapView({ x: gesture.anchor.x - (gesture.anchor.x - gesture.view.x) * scale - (center.x - gesture.center.x) / gesture.scale * scale,
          y: gesture.anchor.y - (gesture.anchor.y - gesture.view.y) * scale - (center.y - gesture.center.y) / gesture.scale * scale, width, height });
      };
      const endDrag = event => { pointers.delete(event.pointerId); beginGesture(); };
      svg.onpointerup = endDrag; svg.onpointercancel = endDrag; svg.onlostpointercapture = endDrag;
      svg.onwheel = event => { event.preventDefault(); zoom(event.deltaY < 0 ? 0.84 : 1 / 0.84, mapPoint(event.clientX, event.clientY)); };
      svg.onkeydown = event => {
        if (event.target !== svg) return;
        if (['+', '=', '-', 'Home', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) event.preventDefault();
        if (event.key === '+' || event.key === '=') zoom(0.72);
        else if (event.key === '-') zoom(1 / 0.72);
        else if (event.key === 'Home') { cancelGesture(); resetCampaignMap(); }
        else if (event.key.startsWith('Arrow')) { cancelGesture(); setCampaignMapView({ ...campaignMapView,
          x: campaignMapView.x + ({ ArrowLeft: -1, ArrowRight: 1 }[event.key] || 0) * campaignMapView.width * 0.15,
          y: campaignMapView.y + ({ ArrowUp: -1, ArrowDown: 1 }[event.key] || 0) * campaignMapView.height * 0.15 }); }
      };
      let lastWidth = svg.clientWidth, lastHeight = svg.clientHeight;
      const resize = window.ResizeObserver ? new ResizeObserver(() => {
        if (destroyed || !svg.isConnected || !svg.clientWidth || !svg.clientHeight) return;
        if (svg.clientWidth !== lastWidth || svg.clientHeight !== lastHeight) {
          cancelGesture();
          const cx = campaignMapView.x + campaignMapView.width / 2, cy = campaignMapView.y + campaignMapView.height / 2;
          const width = campaignMapView.width / Math.max(1, lastWidth) * svg.clientWidth, height = width * svg.clientHeight / svg.clientWidth;
          lastWidth = svg.clientWidth; lastHeight = svg.clientHeight;
          setCampaignMapView({ x: cx - width / 2, y: cy - height / 2, width, height });
        } else setCampaignMapView(campaignMapView);
        syncPanels();
        const marker = data.markers.find(item => item.id === campaignMapSelected);
        if (marker && !panels.detail.hidden) focusCampaignMapMarker(marker);
      }) : null;
      resize?.observe(svg); Object.values(panels).forEach(panel => resize?.observe(panel));
      campaignMapCleanup = () => {
        destroyed = true; cancelGesture(); abort.abort(); mobile.removeEventListener('change', onMobile); resize?.disconnect();
        campaignMapTiles?.destroy(); campaignMapTiles = null;
      };
      syncPanels(); setCampaignMapView(campaignMapView); applyCampaignMapFilters();
      if (target?.section && data.markers.some(marker => marker.id === target.section)) showCampaignMapMarker(target.section);
    }

    // Normaliza caractere por caractere para manter as posições do texto original no trecho exibido.
    function foldForSearch(text) {
      return Array.from(text, character => character.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').charAt(0) || character).join('');
    }

    // Índice de busca por seção: cada unidade de cada página vira uma entrada.
    let searchIndex = null;

    // A página fora da tela, como a busca a lê: o índice e a resposta da busca (searchAnswer) contam as unidades nela.
    function searchHolder(id) {
      const page = pageContent[id];
      if (!page || (markdownDocs[id] && !markdownCache[id])) return null;
      const holder = document.createElement('div');
      // O texto como a página mostra (com as citações da base, nas páginas que têm transform na hora).
      const docText = () => { const raw = markdownCache[id]; const shown = markdownDocs[id].transform ? markdownDocs[id].transform(raw) : raw; return typeof shown === 'string' ? shown : raw; };
      // Espaço entre as tags para o texto de blocos vizinhos não grudar no trecho exibido.
      holder.innerHTML = (markdownDocs[id] ? `<div id="md-doc">${renderMarkdown(stripDocTitle(docText()))}</div>` : page.html).replace(/></g, '> <');
      return holder;
    }

    function buildSearchIndex() {
      const entries = [];
      const strip = html => String(html).replace(/<[^>]*>/g, ' ');
      answerHolders.clear();
      Object.entries(pageContent).forEach(([id, page]) => {
        if (page.semBusca || (markdownDocs[id] && markdownDocs[id].semBusca)) return;
        const holder = searchHolder(id);
        if (!holder) return;
        const pageTitle = strip(page.title).replace(/\s+/g, ' ').trim();
        const units = searchUnits(holder);
        // O texto de uma seção não inclui os cartões dela: cada cartão é uma entrada própria.
        const ownText = unit => {
          if (!unit.querySelector('.entry')) return unitBlock(unit, true).map(element => element.textContent).join(' ');
          const copy = unit.cloneNode(true);
          copy.querySelectorAll('.entry').forEach(card => card.remove());
          return copy.textContent;
        };
        units.forEach((unit, index) => {
          const parent = unit.matches('.entry') ? unit.parentElement.closest(unitSelector) : null;
          const kind = unit.matches('.entry') ? 'entry' : unit.matches('.person') ? 'person' : 'section';
          const tag = (unit.querySelector('.entry-tag, .role')?.textContent || '').replace(/\s+/g, ' ').trim();
          entries.push({ id, unit: index, kind, tag, pageTitle: parent ? `${pageTitle} › ${unitTitle(parent)}` : pageTitle, title: unitTitle(unit), text: ownText(unit) });
        });
        pageUnits(holder).forEach(unit => unitBlock(unit).forEach(element => element.remove()));
        const mapTerms = mapPages.includes(id) && mapData() ? mapData().markers.map(marker => [marker.title, marker.district, marker.act, marker.summary, marker.hook, marker.encounter, marker.clue, marker.detail].filter(Boolean).join(' ')).join(' ') : '';
        entries.push({ id, unit: null, pageTitle, title: '', text: `${strip(page.eyebrow)} ${pageTitle} ${strip(page.lede)} ${holder.textContent} ${mapTerms}` });
      });
      return entries.map(entry => {
        const text = entry.text.replace(/\s+/g, ' ').trim();
        return { ...entry, characters: Array.from(text), folded: foldForSearch(text), foldedTitle: foldForSearch(`${entry.pageTitle} ${entry.title}`) };
      });
    }

    // ---------------- Busca por palavras ----------------
    // Sinônimos e abreviações (já sem acento): buscar qualquer um acha os outros.
    const synonymGroups = [
      ['cdt', 'rof'], ['pv', 'hp'], ['dv', 'dificuldade'], ['eb', 'eddies', 'eurodolar', 'eurodolares'], ['move', 'movimento'],
      ['lesao', 'lesoes', 'injury'], ['ferido', 'wounded'], ['gravemente', 'seriously'], ['mortalmente', 'mortally'],
      ['municao', 'ammo'], ['granada', 'grenade'], ['escudo', 'shield'], ['cobertura', 'cover'], ['iniciativa', 'initiative'],
      ['furtividade', 'stealth'], ['percepcao', 'perception'], ['evasao', 'evasion', 'esquiva', 'esquivar'], ['briga', 'brawling'],
      ['autofogo', 'autofire'], ['supressivo', 'suppressive'], ['mirado', 'aimed'], ['dano', 'damage'], ['cura', 'healing'],
      ['ciberpsicose', 'cyberpsychosis', 'cyberpsicose', 'cyberpsycho'], ['implante', 'implantes', 'cyberware', 'cromo'],
      ['veiculo', 'veiculos', 'vehicle', 'carro', 'carros'], ['preco', 'custo', 'price', 'cost'], ['arma', 'armas', 'weapon']
    ];
    const synonyms = new Map();
    synonymGroups.forEach(group => group.forEach(word => synonyms.set(word, group)));
    const stopWords = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'as', 'os', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'com', 'por', 'para', 'the', 'of']);

    // Cada palavra da busca vira as formas aceitas: ela, os sinônimos e o singular ("lesoes" → "lesao", "pistolas" → "pistola").
    function queryTerms(query) {
      const words = foldForSearch(query.trim()).split(/[^a-z0-9]+/).filter(Boolean);
      const useful = words.filter(word => !stopWords.has(word));
      return (useful.length ? useful : words).map(word => {
        const forms = new Set([word, ...(synonyms.get(word) || [])]);
        if (word.length > 4 && word.endsWith('oes')) forms.add(`${word.slice(0, -3)}ao`);
        else if (word.length > 4 && word.endsWith('s')) forms.add(word.slice(0, -1));
        forms.forEach(form => (synonyms.get(form) || []).forEach(other => forms.add(other)));
        return [...forms];
      });
    }

    // Trechos [início, fim] onde as formas aparecem. Formas curtas (até 3 letras) só valem no começo de uma palavra,
    // para "sp" não casar com "espingarda".
    function matchRanges(folded, needles) {
      const ranges = [];
      needles.forEach(needle => {
        for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + 1)) {
          if (needle.length <= 3 && at > 0 && /[a-z0-9]/.test(folded[at - 1])) continue;
          ranges.push([at, at + needle.length]);
        }
      });
      ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
      return ranges.reduce((merged, range) => {
        const last = merged[merged.length - 1];
        if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
        else merged.push([...range]);
        return merged;
      }, []);
    }

    // Respostas dentro da busca (as ideias do relatório de UX de 2026-12-04): o resultado escolhido (o primeiro, ou o das
    // setas) aparece já aberto numa caixa, com a fórmula e a tabela da seção, sem sair da busca. A caixa mostra o texto
    // da própria unidade, como a busca o leu: os cartões de dentro de uma seção são resultados à parte. Na tela larga,
    // ela fica à direita da lista e acompanha a rolagem; na estreita, em cima da lista.
    const answerHolders = new Map();
    const ANSWER_CARDS = 3;
    function searchAnswer() {
      const box = content.querySelector('[data-search-answer]');
      if (!box) return;
      const chosen = content.querySelector('.result.selected');
      const id = chosen && chosen.dataset.page;
      let unit = null;
      if (chosen && chosen.dataset.unit !== undefined) {
        if (!answerHolders.has(id)) answerHolders.set(id, searchHolder(id));
        const holder = answerHolders.get(id);
        unit = holder ? searchUnits(holder)[Number(chosen.dataset.unit)] : null;
      }
      box.hidden = !unit;
      if (!unit) { box.querySelector('.search-answer-corpo').replaceChildren(); return; }
      const block = unitBlock(unit, true).map(element => element.cloneNode(true));
      // Os cartões de dentro de uma seção são resultados à parte, e saem dela. Mas a seção que é só o título dos cartões
      // (o Neuroport e as variantes dele) mostra os primeiros, e diz quantos ficaram de fora.
      let more = 0;
      const cards = unit.matches('.entry') ? [] : [...block[0].querySelectorAll('.entry')];
      if (cards.length) {
        const rest = block[0].cloneNode(true);
        rest.querySelectorAll('.entry, h3, summary').forEach(element => element.remove());
        const keep = rest.textContent.trim() ? 0 : ANSWER_CARDS;
        cards.slice(keep).forEach(card => card.remove());
        if (keep) more = Math.max(0, cards.length - keep);
      }
      block.forEach(element => element.querySelectorAll('.entry-grid').forEach(grid => { if (!grid.children.length) grid.remove(); }));
      const body = box.querySelector('.search-answer-corpo');
      body.className = `search-answer-corpo${unit.matches('#md-doc > *') ? ' md-doc' : ''}`;
      body.replaceChildren(...block);
      if (more) body.insertAdjacentHTML('beforeend', `<p class="search-answer-mais">Mais ${more} ${more === 1 ? 'cartão' : 'cartões'} nesta seção: veja em "Abrir na página".</p>`);
      let terms;
      try { terms = JSON.parse(chosen.dataset.terms); } catch { terms = undefined; }
      if (terms) highlightTerm([body], terms);
      body.querySelectorAll('details').forEach(details => { if (details === body.firstElementChild || details.querySelector('mark')) details.open = true; });
      cardTables(body);
      box.querySelector('.search-answer-onde').textContent = `${chosen.querySelector('small').textContent} › ${chosen.querySelector('strong').textContent}`;
      const open = box.querySelector('[data-search-answer-abrir]');
      Object.assign(open.dataset, { page: id, unit: chosen.dataset.unit, terms: chosen.dataset.terms || '' });
      box.scrollTop = 0;
    }

    let searchFilter = 'all';
    let searchLimit = 60;
    let lastQuery = '';

    // Uma busca só (a fase 4 da reestruturação de UX): a busca do topo também acha as páginas pelo nome, como a paleta
    // do Ctrl+K, que no celular não existe. Elas vêm antes dos trechos, numa linha de chips.
    function pageHits(query) {
      const folded = foldForSearch(query.trim());
      if (folded.length < 2) return '';
      const hits = paletteCommands().filter(item => item.kind === 'pagina' && foldForSearch(item.label).includes(folded)).slice(0, 6);
      return hits.length ? `<div class="search-pages" data-search-pages><span class="shop-label">Páginas</span>${hits.map(item => `<button type="button" class="map-filter shop-chip" data-page="${item.id}">${escapeHtml(item.label)}${item.hint ? ` <small>${escapeHtml(item.hint)}</small>` : ''}</button>`).join('')}</div>` : '';
    }
    function searchPages(query) {
      const terms = queryTerms(query);
      if (!terms.length) { reopenCurrent(); return; }
      stopCampaignMap();
      if (query !== lastQuery) { searchLimit = 60; lastQuery = query; }
      searchIndex = searchIndex || buildSearchIndex();
      const phrase = foldForSearch(query.trim()).replace(/\s+/g, ' ');
      const matches = searchIndex.flatMap(entry => {
        // Cada palavra precisa aparecer (em qualquer forma aceita) no texto ou no título.
        const perTerm = terms.map(forms => ({ text: matchRanges(entry.folded, forms), title: matchRanges(entry.foldedTitle, forms) }));
        if (perTerm.some(found => !found.text.length && !found.title.length)) return [];
        const title = foldForSearch(entry.title || '');
        let score = perTerm.reduce((sum, found) => sum + (found.title.length ? 10 : 2), 0);
        if (title === phrase) score += 100;
        else if (title.startsWith(phrase)) score += 40;
        if (entry.folded.includes(phrase) || entry.foldedTitle.includes(phrase)) score += 20;
        if (entry.unit === null) score -= 5; // texto solto da página por último
        // O glossário define o termo; quem busca o nome de um item quer o cartão do item primeiro.
        if (entry.id === 'glossary') score -= 60;
        // As páginas da base da campanha (Pessoas e facções, Lugares e peças) vêm antes da ficha de combate do mesmo nome.
        // Uma página de regras com prioridade negativa (o que saiu do suplemento de fã) fica depois da regra que vale.
        score += (markdownDocs[entry.id] && markdownDocs[entry.id].prioridade) || (pageContent[entry.id] && pageContent[entry.id].prioridade) || 0;
        const firstText = perTerm.map(found => found.text[0]).filter(Boolean).sort((a, b) => a[0] - b[0])[0];
        return [{ entry, score, at: firstText ? firstText[0] : 0 }];
      }).sort((first, second) => second.score - first.score);

      const workspaceOf = match => pageWorkspace[match.entry.id] === 'system' ? 'system' : 'campaigns';
      const counts = { all: matches.length, system: matches.filter(match => workspaceOf(match) === 'system').length, campaigns: matches.filter(match => workspaceOf(match) === 'campaigns').length };
      if (searchFilter !== 'all' && !counts[searchFilter]) searchFilter = 'all';
      const filtered = searchFilter === 'all' ? matches : matches.filter(match => workspaceOf(match) === searchFilter);
      const shown = filtered.slice(0, searchLimit);
      const allForms = terms.flat();
      const excerpt = ({ entry, at }) => {
        const start = Math.max(0, at - 70);
        const end = Math.min(entry.characters.length, at + 180);
        const ranges = matchRanges(entry.folded.slice(start, end), allForms);
        let html = '';
        let from = 0;
        const piece = (a, b) => escapeHtml(entry.characters.slice(start + a, start + b).join(''));
        ranges.forEach(([a, b]) => { html += `${piece(from, a)}<mark>${piece(a, b)}</mark>`; from = b; });
        html += piece(from, end - start);
        return `${start ? '…' : ''}${html}${end < entry.characters.length ? '…' : ''}`;
      };
      const filterChip = (key, label) => counts[key] ? `<button type="button" class="search-filter${searchFilter === key ? ' active' : ''}" data-search-filter="${key}">${label} <span>${counts[key]}</span></button>` : '';
      content.dataset.largura = 'leitura';
      content.innerHTML = `<p class="eyebrow">Busca local /${matches.length} trecho(s)</p><h2>Resultados</h2><p class="lede"><b>↑ ↓</b> escolhem e mostram a seção aberta, <b>Enter</b> abre a página já nela, <b>Esc</b> volta para a página.</p>
        ${pageHits(query)}${matches.length ? `<div class="search-filters">${filterChip('all', 'Tudo')}${filterChip('system', 'Regras')}${filterChip('campaigns', 'Campanha')}</div>` : ''}
        <div class="search-corpo"><div class="search-grade"><section class="search-answer" data-search-answer aria-label="Resposta" hidden><header class="search-answer-cabeca"><span class="search-answer-onde"></span><button type="button" class="action cc-ghost" data-search-answer-abrir>Abrir na página</button></header><div class="search-answer-corpo"></div></section>
        <div class="search-lista"><div class="search-results">${shown.map((match, index) => `<button class="result${index === 0 ? ' selected' : ''}" data-page="${match.entry.id}"${match.entry.unit === null ? '' : ` data-unit="${match.entry.unit}"`} data-terms="${escapeHtml(JSON.stringify(allForms))}" type="button"><small>${escapeHtml(match.entry.pageTitle)}</small><strong>${escapeHtml(match.entry.title || match.entry.pageTitle)}</strong><p>${excerpt(match)}</p></button>`).join('') || '<div class="empty">Nenhuma entrada encontrada. Tente outro nome, em português ou inglês, ou menos palavras.</div>'}</div>
        ${filtered.length > shown.length ? `<button type="button" class="action search-more" data-search-more>Mostrar mais (${filtered.length - shown.length} restantes)</button>` : ''}</div></div></div>`;
      document.querySelectorAll('.nav-item').forEach(button => button.classList.remove('active'));
      // A coluna da direita era da página de antes (o índice, o cartão do catálogo): sai, e a busca fica com o espaço.
      sideDetail = null;
      side.replaceChildren();
      searchAnswer();
    }

    // Seleção com as setas na lista de resultados.
    function moveSelection(step) {
      const results = [...content.querySelectorAll('.result')];
      if (!results.length) return;
      const current = results.findIndex(result => result.classList.contains('selected'));
      const next = Math.max(0, Math.min(results.length - 1, current + step));
      results.forEach((result, index) => result.classList.toggle('selected', index === next));
      results[next].scrollIntoView({ block: 'nearest' });
      searchAnswer();
    }

    document.addEventListener('click', event => {
      const workspaceTab = event.target.closest('[data-workspace]');
      if (workspaceTab) {
        setWorkspace(workspaceTab.dataset.workspace);
        const defaultPage = workspaceTab.dataset.workspace === 'campaigns' ? homePage() : 'screen';
        if (pageWorkspace[currentPage] !== currentWorkspace) openPage(defaultPage);
        return;
      }
      if (event.target.closest('.page-toc-current')) { toggleTocList(); return; }
      if (event.target.closest('[data-toc-top]')) { tocClicked = -1; scrollWindow(() => 0, true); return; }
      if (!event.target.closest('.page-toc-list')) toggleTocList(false);
      const tocChip = event.target.closest('[data-toc-index]');
      if (tocChip) {
        toggleTocList(false);
        tocChip.parentElement.querySelectorAll('[data-toc-index]').forEach(chip => chip.classList.toggle('active', chip === tocChip));
        tocClicked = Number(tocChip.dataset.tocIndex);
        focusUnit(pageUnits(content)[tocClicked], undefined, true);
        return;
      }
      const filterButton = event.target.closest('[data-search-filter]');
      if (filterButton) { searchFilter = filterButton.dataset.searchFilter; searchPages(search.value); search.focus(); return; }
      if (event.target.closest('[data-search-more]')) { searchLimit += 60; searchPages(search.value); return; }
      const rollButton = event.target.closest('[data-roll]');
      if (rollButton) {
        const result = rollTable(rollButton.dataset.roll);
        if (result) showRoll(rollButton, `<span class="roll-value">${result.dado}: ${result.value}</span> ${result.html}`);
        return;
      }
      // Copiar link: o endereço da página (com a seção, quando há); o botão confirma por um instante.
      const copy = event.target.closest('[data-copy-link]');
      if (copy) {
        const done = text => { copy.textContent = text; setTimeout(() => { if (copy.isConnected) copy.textContent = '⧉ Copiar link'; }, 1600); };
        (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject(new Error('sem área de transferência'))).then(() => done('✓ Link copiado'), () => done('Não deu para copiar'));
        return;
      }
      const pin = event.target.closest('[data-pin]');
      if (pin) { togglePin(pin.dataset.pin); return; }
      const critButton = event.target.closest('[data-crit]');
      if (critButton) { rollCritical(critButton.dataset.crit); return; }
      const button = event.target.closest('[data-page]');
      if (button) {
        let terms;
        try { terms = button.dataset.terms ? JSON.parse(button.dataset.terms) : undefined; } catch { terms = undefined; }
        const target = button.dataset.section ? { section: button.dataset.section } : button.dataset.unit === undefined ? undefined : { unit: Number(button.dataset.unit), term: terms };
        openPage(button.dataset.page, target);
      }
    });
    document.addEventListener('keydown', event => {
      const typing = event.target.closest && event.target.closest('input, textarea, select, [contenteditable]');
      // Ctrl+K: a paleta de comandos (que também busca). No mapa em tela cheia, como antes: suspende o mapa e vai para a
      // busca (Esc volta ao mapa). 1–7, fora de um campo: as abas do topo.
      const ctrlK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.altKey;
      if (ctrlK && !document.body.classList.contains('map-immersive')) { event.preventDefault(); openPalette(); return; }
      if (/^[1-9]$/.test(event.key) && !typing && !event.ctrlKey && !event.metaKey && !event.altKey && !palette.open) {
        // O número é o lugar da aba na lista inteira, e não entre as que aparecem: numa campanha sem sessões, o 4 continua
        // sendo Mensagens (a fase 4 da reestruturação de UX).
        const wanted = topTabs[Number(event.key) - 1];
        const tab = topNav && wanted && topNav.querySelector('[data-top-tab="' + wanted.id + '"]');
        if (tab) { event.preventDefault(); tab.click(); }
        return;
      }
      if ((event.key === '/' && !typing) || ctrlK) {
        event.preventDefault();
        if (document.body.classList.contains('map-immersive')) {
          stopCampaignMap();
          content.innerHTML = '<p class="eyebrow">Busca na wiki</p><h2>Buscar</h2><p class="lede">Digite um nome ou assunto. Esc retorna ao mapa.</p>';
        }
        search.focus();
        search.select();
      }
      // M: o modo sessão (na wiki do mestre) e, de novo, a página de antes.
      if (event.key.toLowerCase() === 'm' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey && pageContent.sessao && !EMBED) {
        event.preventDefault();
        if (currentPage === 'sessao') openPage(pageBeforeSession && pageContent[pageBeforeSession] ? pageBeforeSession : homePage());
        else { pageBeforeSession = currentPage; openPage('sessao'); }
        return;
      }
      // [ : barra lateral compacta (ou a gaveta, no celular). Esc fecha a gaveta.
      if (event.key === '[' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); toggleSidebar(); }
      if (event.key === 'Escape' && document.body.classList.contains('sidebar-open')) { setDrawer(false); if (!document.body.classList.contains('map-immersive')) menuButton.focus(); }
    });
    // ---------------- Paleta de comandos (Ctrl+K) ----------------
    // Ir a qualquer página da campanha ou das regras, a uma seção (pelo título), trocar de aba, de tema ou de menu, em
    // grupos (Abas, Páginas, Seções, Ações), como no desenho de 2026-10-29. O que não achar vira busca na wiki (a última
    // linha). Enter abre, as setas escolhem, Esc fecha.
    const palette = document.createElement('dialog');
    palette.className = 'nw-palette';
    palette.setAttribute('aria-label', 'Comandos e páginas');
    palette.innerHTML = `<div class="nw-palette-bar"><svg class="nw-palette-glass" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input type="search" class="nw-palette-input" placeholder="Páginas, seções e comandos…" aria-label="Comando ou página" autocomplete="off" aria-controls="nw-palette-list"><button type="button" class="nw-palette-close" aria-label="Fechar">×</button></div><ul class="nw-palette-list" id="nw-palette-list" role="listbox" aria-label="Resultados"></ul><p class="nw-palette-hint"><span><kbd>↑↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span><span><kbd>1–${Math.max(1, topTabs.length)}</kbd> abas do topo</span><span><kbd>/</kbd> busca</span></p>`;
    document.body.append(palette);
    const paletteInput = palette.querySelector('input');
    const paletteList = palette.querySelector('ul');
    let paletteItems = [];
    let paletteIndex = 0;
    const plain = text => String(text).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const PALETTE_GROUPS = { aba: 'Abas', pagina: 'Páginas', secao: 'Seções', acao: 'Ações' };
    const PALETTE_ICONS = {
      pagina: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
      secao: '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>',
      acao: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
      busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'
    };
    const paletteIcon = item => (item.kind === 'aba' && TAB_ICONS[item.icon] ? tabIcon(item.icon).replace('top-tab-icon', 'nw-palette-icon')
      : `<svg class="nw-palette-icon" viewBox="0 0 24 24" aria-hidden="true">${PALETTE_ICONS[item.icon || item.kind] || PALETTE_ICONS.pagina}</svg>`);
    const paletteWhere = {};
    function paletteCommands() {
      const list = topTabs.filter(tab => tabPages(tab).length).map(tab => ({ kind: 'aba', icon: tab.icone || tab.id, label: `Aba ${tab.label}`, key: String(topTabs.indexOf(tab) + 1), run: () => topNav.querySelector(`[data-top-tab="${tab.id}"]`)?.click() }));
      const seen = new Set();
      const add = (id, where) => {
        if (seen.has(id) || !pageContent[id] || id === 'criador') return;
        seen.add(id);
        paletteWhere[id] = plain(where);
        list.push({ kind: 'pagina', id, label: plain(navEntry(id).label), hint: plain(where), run: () => openPage(id) });
      };
      (activeCampaign() ? activeCampaign().groups : []).forEach(group => group.pages.forEach(page => { add(page.id, group.group); (page.tabs || []).forEach(tab => add(tab.id, page.label)); }));
      systemSections.forEach(group => group.pages.forEach(page => add(page.id, group.group)));
      // O tamanho da leitura (o tema e a casca clássica se aposentaram na fase 2 da reestruturação de UX).
      reading.list().forEach(item => list.push({ kind: 'acao', label: `Leitura ${item.nome}`, hint: reading.get() === item.id ? 'em uso' : 'tamanho da letra', run: () => reading.set(item.id) }));
      return list;
    }
    // As seções cujo título tem o que foi digitado (do índice da busca), com 2 letras ou mais.
    function paletteSections(query) {
      if (query.length < 2) return [];
      searchIndex = searchIndex || buildSearchIndex();
      return searchIndex.filter(entry => entry.unit !== null && entry.kind === 'section' && foldForSearch(entry.title).includes(query)).slice(0, 5)
        .map(entry => ({ kind: 'secao', label: `${entry.pageTitle} › ${entry.title}`, hint: paletteWhere[entry.id] || '', run: () => openPage(entry.id, { unit: entry.unit }) }));
    }
    function drawPalette() {
      const query = foldForSearch(paletteInput.value.trim());
      const all = paletteCommands();
      const found = query ? all.filter(item => foldForSearch(`${item.label} ${item.hint || ''}`).includes(query)) : all;
      const of = kind => found.filter(item => item.kind === kind);
      paletteItems = [...of('aba'), ...of('pagina').slice(0, query ? 8 : 6), ...paletteSections(query), ...of('acao')];
      if (query) paletteItems.push({ kind: 'acao', icon: 'busca', label: `Buscar na wiki: “${paletteInput.value.trim()}”`, hint: 'todas as páginas', run: () => { search.value = paletteInput.value.trim(); searchPages(search.value); search.focus(); } });
      paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));
      let group = '';
      paletteList.innerHTML = paletteItems.map((item, index) => {
        const head = item.kind !== group ? `<li class="nw-palette-group" role="presentation">${PALETTE_GROUPS[item.kind]}</li>` : '';
        group = item.kind;
        return `${head}<li role="option"${item.hint ? '' : ' class="nw-palette-solo"'} id="nw-palette-${index}" data-palette-index="${index}" aria-selected="${index === paletteIndex}">${paletteIcon(item)}<span>${escapeHtml(item.label)}</span>${item.hint ? `<small>${escapeHtml(item.hint)}</small>` : ''}<kbd>${escapeHtml(item.key || '↵')}</kbd></li>`;
      }).join('') || '<li class="nw-palette-empty">Nada com esse nome.</li>';
      paletteInput.setAttribute('aria-activedescendant', paletteItems.length ? `nw-palette-${paletteIndex}` : '');
      const selected = paletteList.querySelector('[aria-selected="true"]');
      // O título do grupo da primeira linha também aparece quando ela está escolhida.
      (paletteIndex === 0 ? paletteList.firstElementChild : selected)?.scrollIntoView({ block: 'nearest' });
    }
    function runPalette(index) {
      const item = paletteItems[index];
      if (!item) return;
      palette.close();
      item.run();
    }
    function openPalette() {
      if (palette.open) return;
      paletteInput.value = '';
      paletteIndex = 0;
      drawPalette();
      palette.showModal();
      paletteInput.focus();
    }
    paletteInput.addEventListener('input', () => { paletteIndex = 0; drawPalette(); });
    paletteInput.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        paletteIndex = (paletteIndex + (event.key === 'ArrowDown' ? 1 : -1) + paletteItems.length) % Math.max(1, paletteItems.length);
        drawPalette();
      }
      if (event.key === 'Enter') { event.preventDefault(); runPalette(paletteIndex); }
    });
    paletteList.addEventListener('click', event => { const row = event.target.closest('[data-palette-index]'); if (row) runPalette(Number(row.dataset.paletteIndex)); });
    // Clicar fora da caixa (ou no ×) fecha.
    palette.addEventListener('click', event => { if (event.target === palette || event.target.closest('.nw-palette-close')) palette.close(); });

    search.addEventListener('keydown', event => {
      if (event.key === 'Escape') { reopenCurrent(); search.blur(); }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (!content.querySelector('.result')) return;
        event.preventDefault();
        moveSelection(event.key === 'ArrowDown' ? 1 : -1);
      }
      if (event.key === 'Enter') {
        const chosen = content.querySelector('.result.selected') || content.querySelector('.result');
        if (chosen) { event.preventDefault(); chosen.click(); search.blur(); }
      }
    });
    // Troca de campanha (o seletor da barra lateral e o menu da conta). A página pode segurar a troca (o Publicar com
    // alterações não publicadas): config.confirmCampaignChange. Na mesma página, se a campanha nova também tem
    // (Personagens, Loja, Publicar): ela se monta de novo para a campanha nova. Senão, a página inicial da campanha.
    async function switchCampaign(wanted) {
      if (wanted === activeCampaignId || !campaigns.some(item => item.id === wanted)) return false;
      if (config.confirmCampaignChange && !(await config.confirmCampaignChange(campaigns.find(item => item.id === wanted)))) return false;
      setCampaign(wanted);
      openPage(pagesOf(activeCampaign()).includes(currentPage) ? currentPage : homePage(), undefined, 'replace');
      return true;
    }
    navigation.addEventListener('change', event => {
      if (event.target.id !== 'campaign-picker') return;
      const wanted = event.target.value;
      event.target.value = activeCampaignId;
      switchCampaign(wanted);
    });
    search.addEventListener('input', () => searchPages(search.value));
    if (!['campaigns', 'system'].includes(currentWorkspace)) currentWorkspace = 'campaigns';
    updateStickyOffset();
    showCampaign();
    buildNavigation();
    labelMenuButton();
    // Abre a página do endereço (link direto, recarregar) ou a inicial. Quem entra na wiki sem uma página no endereço (logo
    // depois de entrar com o código ou a senha, ou abrindo o endereço da wiki) cai no hub das campanhas (config.hubPage,
    // hub.js), e de lá abre a campanha. O painel do modo sessão abre direto na página dele.
    if (pageContent[readHash().id] || aliases[readHash().id]) routeFromHash();
    else openPage(hubPage() || homePage(), undefined, 'replace');
    // A mesa do mestre e as preferências da conta chegam do servidor depois da primeira página.
    document.addEventListener('wiki:mesa', () => { if (currentPage === 'home' && !search.value.trim()) openPage('home', undefined, 'none'); });
    document.addEventListener('wiki:preferencias', () => {
      document.body.classList.toggle('sidebar-compact', storage.get('barra-compacta') === '1');
      buildNavigation();
      labelMenuButton();
      const pin = content.querySelector('[data-pin]');
      if (pin) pin.outerHTML = pinButton(pin.dataset.pin);
    });
    loadTable();
    prefs.load();
    // Pré-carrega os documentos para a busca encontrar o texto completo deles.
    if (Object.keys(markdownDocs).length) Promise.allSettled(Object.keys(markdownDocs).filter(id => !markdownDocs[id].semBusca).map(loadMarkdownDoc)).then(() => {
      searchIndex = null;
      if (search.value.trim()) searchPages(search.value);
    });

    // Alerta de arquivo revertido (só a wiki do mestre configura healthUrl): o servidor compara os arquivos com o git.
    function checkHealth() {
      if (!config.healthUrl || location.protocol === 'file:') return;
      fetch(config.healthUrl, { cache: 'no-store' })
        .then(response => response.ok ? response.json() : null)
        .then(data => {
          document.getElementById('health-banner')?.remove();
          const reverted = (data && data.revertidos) || [];
          if (!reverted.length) return;
          const banner = document.createElement('div');
          banner.id = 'health-banner';
          banner.className = 'health-banner';
          banner.setAttribute('role', 'alert');
          banner.innerHTML = `<b>Arquivo da campanha voltou para uma versão antiga</b> (provavelmente pelo OneDrive). Não edite ${reverted.length > 1 ? 'esses arquivos' : 'esse arquivo'}; a wiki está mostrando o conteúdo antigo.<ul>${reverted.map(item => `<li><code>${escapeHtml(item.arquivo)}</code> está igual à versão ${escapeHtml(item.commit)}. Para restaurar: <code>git checkout HEAD -- "${escapeHtml(item.arquivo)}"</code></li>`).join('')}</ul>`;
          document.querySelector('main').prepend(banner);
        })
        .catch(() => { /* servidor antigo ou sem rede: sem alerta */ });
    }
    checkHealth();
    setInterval(checkHealth, 5 * 60 * 1000);

    // Barra lateral: a mesa da campanha do menu (a do Foundry ou a da wiki, pela chave no painel Campanhas), entrar ou
    // sair como mestre e, para o mestre, a versão no ar. Tudo vem de config.statusUrl (api/estado).
    let installPrompt = null;
    let lastState = null;
    // A troca de mesa pedida pelo mestre ({ foundry, at }), até a mesa nova responder (ou 3 minutos).
    let tableSwitch = null;
    // A mesa da wiki da campanha do menu: { id, ligada, pessoas, url }. ligada: os jogadores entram por ela (a chave);
    // desligada, só o mestre, para preparar. null para quem não joga na campanha ou se a mesa não ligou no servidor.
    const WIKI_TABLE_TAB = 'mesa-da-wiki'; // a mesma aba, se já estiver aberta
    const tableTitle = count => `Mesa da wiki // ${count ? `${count} ${count > 1 ? 'conectados' : 'conectado'}` : 'ninguém ainda'}`;
    function wikiTable(state = lastState) {
      const item = ((state && state.mesaDaWiki) || []).find(entry => entry.id === (activeCampaign() || {}).id);
      return item ? { ...item, url: `/mesa?campanha=${encodeURIComponent(item.id)}` } : null;
    }
    document.addEventListener('wiki:campanha', () => { if (lastState) drawStatus(lastState); });
    // O quadro da barra lateral é a mesa (e, para o mestre, a saúde do servidor). Quem está usando a wiki, a versão no
    // ar, o backup, "Instalar no celular" e entrar ou sair ficam no menu da conta (conta.js), que ouve "wiki:estado".
    function drawStatus(state) {
      lastState = state;
      document.dispatchEvent(new CustomEvent('wiki:estado', { detail: { ...(state || {}), instalar: Boolean(installPrompt) } }));
      let box = document.getElementById('side-status');
      if (!state) { box?.remove(); return; }
      if (!box) {
        box = document.createElement('div');
        box.id = 'side-status';
        box.className = 'side-status';
        // No pé da barra lateral, como no exemplo ("Mesa aberta // 3 conectados"), sempre à vista (CSS: sticky).
        document.querySelector('aside')?.append(box);
      }
      const mesa = state.mesa;
      const ofWiki = wikiTable(state);
      let table = '';
      if (ofWiki && ofWiki.ligada) {
        const text = tableTitle(ofWiki.pessoas);
        table = `<div class="table-status table-on" title="${escapeHtml(text)}"><span class="table-dot" aria-hidden="true"></span><span class="table-text">${escapeHtml(text)}</span></div>
          <a class="action table-link" href="${escapeHtml(ofWiki.url)}" target="${WIKI_TABLE_TAB}">Entrar na mesa</a>`;
      } else if (mesa && mesa.url) {
        // Com mais de uma campanha, a mesa aberta diz de qual é (o servidor só conta a quem joga nela).
        const [kind, text] = !mesa.online ? ['off', 'Mesa fora do ar']
          : mesa.aberta ? ['on', `Mesa aberta${mesa.campanha && campaigns.length > 1 ? `: ${mesa.campanha.nome}` : ''}${mesa.usuarios ? ` // ${mesa.usuarios} ${mesa.usuarios > 1 ? 'conectados' : 'conectado'}` : ''}`]
          : ['idle', 'Foundry ligado, sem mundo aberto'];
        // O mestre, no servidor com o Foundry 12 e o 14: qual é a mesa, e o botão para trocar.
        const mesas = state.servidor?.mesas || [];
        if (tableSwitch && ((mesa.online && mesa.foundry === tableSwitch.foundry) || Date.now() - tableSwitch.at > 3 * 60 * 1000)) tableSwitch = null;
        const switcher = mesas.length > 1 ? `<div class="table-switch" role="group" aria-label="Versão do Foundry na mesa"><span>Foundry</span>${mesas.map(foundry => `<button type="button" data-table-switch="${foundry}" aria-pressed="${mesa.online && mesa.foundry === foundry}"${tableSwitch ? ' disabled' : ''} title="${mesa.online && mesa.foundry === foundry ? `A mesa está no Foundry ${foundry}` : `Trocar a mesa para o Foundry ${foundry}`}">${foundry}</button>`).join('')}${tableSwitch ? `<span class="table-switching">ligando o ${tableSwitch.foundry}…</span>` : ''}</div>` : '';
        table = `<div class="table-status table-${kind}" title="${escapeHtml(text)}"><span class="table-dot" aria-hidden="true"></span><span class="table-text">${escapeHtml(text)}</span></div>
          ${switcher}${mesa.online ? `<a class="action table-link" href="${escapeHtml(mesa.url)}" target="_blank" rel="noopener">Entrar na mesa</a>` : ''}`;
      }
      // A campanha no Foundry: o mestre abre a mesa da wiki para preparar as cenas, antes de virar a chave.
      if (ofWiki && !ofWiki.ligada && state.mestre) table += `<a class="table-prepare" href="${escapeHtml(ofWiki.url)}" target="${WIKI_TABLE_TAB}" title="Só você entra: os jogadores desta campanha ainda jogam no Foundry">Preparar a mesa da wiki</a>`;
      // Saúde do servidor (só para o mestre, no servidor online): em vermelho com backup de mais de 2 dias, disco quase cheio
      // ou a última cópia fora do servidor (o baixar-backup.bat do PC ou o Baixar backup) de mais de 8 dias.
      const health = state.servidor;
      let server = '';
      if (health) {
        const days = health.backup ? (Date.now() - new Date(health.backup.data)) / 86400000 : Infinity;
        const free = health.disco && health.disco.total ? health.disco.livre / health.disco.total : 1;
        const fora = health.copiaFora ? (Date.now() - new Date(health.copiaFora)) / 86400000 : Infinity;
        const when = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const summary = [health.backup ? `backup ${when(health.backup.data)}` : 'sem backup ainda', health.disco ? `${Math.round(free * 100)}% do disco livre` : '', health.copiaFora ? `cópia fora há ${Math.floor(fora)} dia${Math.floor(fora) === 1 ? '' : 's'}` : 'sem cópia fora do servidor', health.moduloPendente ? 'módulo esperando a mesa vazia' : '', health.sistemaPendente ? 'sistema do Foundry 14 esperando a mesa vazia' : '', health.wikiPendente ? 'wiki nova esperando os jogadores saírem da mesa' : '', health.csp ? `${health.csp} aviso${health.csp === 1 ? '' : 's'} da CSP (csp-avisos.log)` : ''].filter(Boolean).join(' · ');
        server = `<details class="side-server${days > 2 || free < 0.1 || fora > 8 ? ' side-server-bad' : ''}"><summary>Servidor: ${escapeHtml(summary)}</summary>${health.backup ? `<p>${escapeHtml(health.backup.nome)}, ${(health.backup.tamanho / 1048576).toFixed(1)} MB</p>` : ''}${health.registro.length ? `<ul>${health.registro.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : '<p>Nenhuma publicação ainda.</p>'}</details>`;
      }
      box.innerHTML = `${table}${server}`;
      box.hidden = !box.innerHTML.trim();
    }
    function checkStatus() {
      if (!config.statusUrl || location.protocol === 'file:') return;
      fetch(config.statusUrl, { cache: 'no-store' })
        .then(response => response.ok ? response.json() : null)
        .then(drawStatus)
        .catch(() => { /* servidor antigo ou sem rede: sem barra */ });
    }
    document.addEventListener('click', event => {
      if (event.target.closest('[data-gm-logout-all]')) {
        // Tira o mestre de todos os aparelhos, este inclusive (o tablet perdido, o PC de outra pessoa).
        if (!window.confirm('Sair do modo mestre em todos os aparelhos? Cada um vai pedir a senha de novo.')) return;
        fetch('api/mestre/sair-de-todos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(() => { location.href = './'; });
        return;
      }
      if (!event.target.closest('[data-gm-logout]')) return;
      fetch('api/mestre/sair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(() => { location.href = './'; });
    });
    checkStatus();
    setInterval(checkStatus, 60 * 1000);

    // Trocar a mesa entre o Foundry 12 e o 14 (o mestre, no servidor): confirma, e com gente conectada confirma de novo; a
    // barra confere a cada 5 s até a mesa nova responder.
    async function switchTable(foundry) {
      const mesa = (lastState && lastState.mesa) || {};
      if (tableSwitch || (mesa.online && mesa.foundry === foundry)) return;
      const atual = mesa.online && mesa.foundry ? `o Foundry ${mesa.foundry}` : 'o Foundry de agora';
      const sure = await window.wikiPopup.confirm({ title: `Mesa no Foundry ${foundry}`, html: `<p>${atual[0].toUpperCase()}${atual.slice(1)} desliga e o Foundry ${foundry} liga: a mesa fica fora do ar por alguns segundos. Ele continua sendo a mesa mesmo quando o servidor reinicia.</p>`, ok: `Trocar para o ${foundry}` });
      if (!sure) return;
      const send = forcar => fetch('api/mestre/mesa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ foundry, forcar }) })
        .then(async response => ({ status: response.status, data: await response.json().catch(() => ({})) }))
        .catch(() => ({ status: 0, data: { erro: 'Sem resposta da wiki.' } }));
      let result = await send(false);
      if (result.status === 409 && result.data.confirmar) {
        const force = await window.wikiPopup.confirm({ title: 'Tem gente na mesa', message: `${result.data.erro} Trocar mesmo assim?`, ok: 'Trocar mesmo assim', danger: true });
        if (!force) return;
        result = await send(true);
      }
      if (result.status !== 200) { window.wikiPopup.toast(result.data.erro || 'Não consegui trocar a mesa.', { tone: 'bad', ms: 8000 }); return; }
      if (!result.data.jaEstava) {
        tableSwitch = { foundry, at: Date.now() };
        window.wikiPopup.toast(`Ligando o Foundry ${foundry}: a mesa volta em alguns segundos.`, { tone: 'ok' });
        drawStatus(lastState);
        const poll = setInterval(() => { if (tableSwitch) checkStatus(); else clearInterval(poll); }, 5000);
      }
      checkStatus();
    }
    document.addEventListener('click', event => {
      const button = event.target.closest('[data-table-switch]');
      if (button && !button.disabled) switchTable(Number(button.dataset.tableSwitch));
    });

    // A wiki instalada (celular ou computador): o service worker guarda as regras e o que o mestre publicou para
    // abrir sem internet (sw.js). Quando o navegador deixa instalar, o menu da conta mostra "Instalar no celular".
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => { /* sem service worker: a wiki funciona igual, só não abre sem rede */ });
    window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; drawStatus(lastState); });
    function install() {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt.userChoice.finally(() => { installPrompt = null; drawStatus(lastState); });
    }
    document.addEventListener('click', event => { if (event.target.closest('[data-install]')) install(); });

    // Atualiza páginas já carregadas (a visão dos jogadores recebe as novidades do mestre sem recarregar).
    function updatePages(pages) {
      Object.assign(pageContent, pages);
      searchIndex = null;
      if (pages[currentPage] && !search.value.trim()) {
        const scroll = window.scrollY;
        const { id, section } = readHash();
        // Sem rolagem ainda (primeira carga de um link direto): vai à seção do endereço; senão, mantém onde estava.
        if (!scroll && id === currentPage && section) { openPage(currentPage, { section }, 'none'); return; }
        openPage(currentPage, undefined, 'none');
        window.scrollTo({ top: scroll });
      }
    }

    // activeCampaign: { id, name, color, ... } da campanha escolhida no menu (o que cada página da campanha usa).
    // Voltar ao topo: aparece nas páginas longas (regras, documentos), depois de rolar uma tela e meia.
    const toTop = document.createElement('button');
    toTop.type = 'button';
    toTop.className = 'to-top';
    toTop.hidden = true;
    toTop.title = 'Voltar ao topo';
    toTop.setAttribute('aria-label', 'Voltar ao topo');
    toTop.innerHTML = '<span aria-hidden="true"></span>';
    document.body.append(toTop);
    // "Pular para o conteúdo": o primeiro foco da página (aparece só com o Tab) leva ao título da página aberta.
    const skip = document.createElement('a');
    skip.className = 'skip-link';
    skip.href = '#content';
    skip.textContent = 'Pular para o conteúdo';
    document.body.prepend(skip);
    skip.addEventListener('click', event => {
      event.preventDefault();
      const title = content.querySelector('h2.cyber-h');
      if (title) title.focus();
      else { content.setAttribute('tabindex', '-1'); content.focus(); }
    });
    toTop.addEventListener('click', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); search.focus({ preventScroll: true }); });
    window.addEventListener('scroll', () => { toTop.hidden = window.scrollY < window.innerHeight * 1.5; }, { passive: true });

    // Agenda: quando é uma sessão marcada, para ler ("sábado, 10 de outubro", "19:00–23:00", "em 2 dias"), e o .ics para
    // o calendário do celular (com lembrete 1 hora antes). item: { id, inicio (ISO), duracao (minutos), titulo, nota }.
    function sessionTime(item, now = new Date()) {
      const start = new Date(item.inicio);
      const end = new Date(start.getTime() + item.duracao * 60000);
      const day = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
      const days = Math.round((day(start) - day(now)) / 86400000);
      const hour = date => date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const relative = now >= start && now < end ? 'agora' : end <= now ? 'já passou' : days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`;
      return { data: start.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }), horario: `${hour(start)}–${hour(end)}`, relativo: relative, curto: `${start.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })} ${hour(start)}` };
    }
    function downloadSession(item, campaignName) {
      const stamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const text = value => String(value || '').replace(/\\/g, '\\\\').replace(/[;,]/g, match => `\\${match}`).replace(/\r?\n/g, '\\n');
      // Linhas do .ics: no máximo 75 caracteres; a continuação começa com um espaço.
      const fold = line => (line.match(/.{1,72}/gu) || ['']).join('\r\n ');
      const start = new Date(item.inicio);
      const end = new Date(start.getTime() + item.duracao * 60000);
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cyberpunk Fieldbook//Agenda//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
        `UID:${item.id}@cyberpunk-fieldbook`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
        `SUMMARY:${text(`${campaignName}: ${item.titulo || 'sessão'}`)}`, ...(item.nota ? [`DESCRIPTION:${text(item.nota)}`] : []), `URL:${location.origin}${location.pathname}`,
        'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${text(`${campaignName} em 1 hora`)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([`${lines.map(fold).join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' }));
      link.download = `sessao-${String(item.inicio).slice(0, 10)}.ics`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    // switchCampaign: troca a campanha ativa (pergunta antes, se a página pedir). setBadges: selos de novidade no menu.
    // status: o último /api/estado. hasPage: a página existe nesta wiki (a do mestre tem páginas que a dos jogadores não tem).
    // loadMarkdownDoc(id): o texto do .md de uma página, com o mesmo cache da busca (o "Citado em" da base da campanha).
    window.wikiApp = { openPage, homePage, hubPage, updatePages, escapeHtml, renderMarkdown, loadMarkdownDoc, setupMap: setupCampaignMap, setupNotes, currentPage: () => currentPage, activeCampaign, campaigns: () => campaigns, switchCampaign, setBadges, prefs, theme, shell, reading, hasPage: id => Boolean(pageContent[id]), status: () => lastState, wikiTable, install, toggleSidebar, recentPages, clockState, rollTable, rollDice, showRoll, linkGlossary, sessionTime, downloadSession };
    // Quem depende da wiki montada (o menu da conta) começa aqui.
    document.dispatchEvent(new Event('wiki:pronta'));
})();
