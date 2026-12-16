// Campanhas: várias mesas no mesmo universo. Carregado pelo api-personagens.js (e o server.js usa a lista para a
// barra da mesa).
//
// Cada campanha tem os seus personagens, os seus jogadores (um código pode estar em mais de uma campanha), o seu
// Publicar e as suas regras da loja. As regras do jogo, o catálogo e as Notícias de Night City são de todas.
// Quem não joga numa campanha não fica sabendo que ela existe: o servidor filtra tudo por campanha.
//
// Na pasta de dados:
//   campanhas.json                    → a lista (nome, cor e o mundo do Foundry de cada uma);
//   campanhas/<id>/publicar.json      → o Publicar: o que o mestre guarda e o que os jogadores veem;
//   campanhas/<id>/regras-loja.json   → o que a loja de criação esconde nesta campanha;
//   campanhas/<id>/segredos.json      → o nome real dos itens com segredo (o C157 do sistema do Foundry 14): só o mestre;
//   campanhas/<id>/defeitos.json      → os defeitos escondidos das armas (o C71 do sistema do Foundry 14): só o mestre;
//   noticias-night-city.json          → as notícias que todas as campanhas veem;
//   agenda.json                       → as sessões marcadas de todas as campanhas.
// O que existia antes das campanhas (jogadores.json, jogadores-mestre.json, regras-loja.json, e os personagens e
// códigos sem campanha) é do Protocolo Morana: lido como está e gravado no lugar novo na primeira mudança.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const campaignBase = require('./campanha-base');
const narrar = require('./narrar');

// nomeJogadores: o nome que os jogadores veem (o do mestre pode ser segredo: Morana é o vírus da campanha). Os
// jogadores do Protocolo Morana viam "Night City, 2077" antes das campanhas e continuam vendo.
const FIRST = { id: 'morana', nome: 'Protocolo Morana', nomeJogadores: 'Night City, 2077', cor: '#00ffd2', mundo: '' };
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const RESERVED = new Set(['apagadas', 'night-city', 'todas', 'nova']);
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const PALETTE = ['#00ffd2', '#ff3864', '#f7d038', '#8f7bff', '#4dd0ff', '#ff8a3d'];
const MESAS_DA_CAMPANHA = ['foundry', 'wiki'];
const WORLD_RE = /^[a-z0-9_-]{0,80}$/i;
// O que cada lista do Publicar marca para ir aos jogadores. As sessões (o resumo de cada sessão, em ordem) vieram
// depois: um Publicar antigo sem elas vale como lista vazia.
const FLAGS = { npcs: 'revelado', lugares: 'revelado', noticias: 'publicada', sessoes: 'publicada' };
const REQUIRED = ['npcs', 'lugares', 'noticias'];
const emptyView = () => ({ resumo: '', npcs: [], lugares: [], noticias: [], sessoes: [] });
const slug = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

// O que vai para os jogadores: só o revelado, sem a marcação e sem a nota do mestre. As notícias mais novas primeiro;
// as sessões na ordem do painel (da primeira para a última).
// O servidor calcula (não confia no que o navegador mandar como "publicado").
const pick = (items, flag) => (Array.isArray(items) ? items : []).filter(item => item && typeof item === 'object' && item[flag]).map(({ [flag]: _flag, nota: _nota, ...rest }) => rest);
const publishedOf = mestre => ({ resumo: String(mestre.resumo || ''), npcs: pick(mestre.npcs, FLAGS.npcs), lugares: pick(mestre.lugares, FLAGS.lugares), noticias: pick(mestre.noticias, FLAGS.noticias).reverse(), sessoes: pick(mestre.sessoes, FLAGS.sessoes) });

// dataDir: a pasta dos personagens e códigos. legacyDir: onde o Publicar gravava antes das campanhas (no servidor e
// no PC é a mesma; nos testes, os personagens ficam numa pasta temporária). docsDir: a pasta documentos/ do projeto,
// com a base de cada campanha.
function createCampaigns({ dataDir, legacyDir = dataDir, writeJsonAtomic, docsDir = '' }) {
  const listFile = path.join(dataDir, 'campanhas.json');
  const newsFile = path.join(dataDir, 'noticias-night-city.json');
  const folder = id => path.join(dataDir, 'campanhas', id);
  const readFile = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

  // ---------------- Lista ----------------
  const clean = item => ({ id: item.id, nome: String(item.nome || item.id).slice(0, 60), nomeJogadores: String(item.nomeJogadores ?? (item.id === FIRST.id ? FIRST.nomeJogadores : '')).trim().slice(0, 60), cor: COLOR_RE.test(item.cor || '') ? item.cor : FIRST.cor, mundo: WORLD_RE.test(item.mundo || '') ? String(item.mundo || '') : '', mesa: item.mesa === 'wiki' ? 'wiki' : 'foundry', criada: item.criada || null });
  // A lista é pedida várias vezes em cada pedido (quem é, de qual campanha, a chave da mesa), e na mesa a cada passo de um
  // token: o arquivo só é lido de novo quando muda. O clean devolve objetos novos: quem recebe pode mexer neles.
  let lida = { marca: null, data: null };
  function readList() {
    let marca = null;
    try { const { mtimeMs, ctimeMs, size, ino } = fs.statSync(listFile); marca = [mtimeMs, ctimeMs, size, ino].join('-'); } catch { return null; }
    if (marca !== lida.marca) lida = { marca, data: readFile(listFile) };
    return lida.data && structuredClone(lida.data);
  }
  function list() {
    const data = readList();
    const items = data && Array.isArray(data.campanhas) ? data.campanhas.filter(item => item && ID_RE.test(item.id)).map(clean) : [];
    return items.length ? items : [clean(FIRST)];
  }
  const get = id => list().find(item => item.id === id) || null;
  const save = items => writeJsonAtomic(listFile, { campanhas: items });

  async function create({ nome, nomeJogadores, cor, mundo }) {
    const name = String(nome || '').trim().slice(0, 60);
    if (!name) throw Object.assign(new Error('Dê um nome à campanha.'), { status: 400 });
    if (cor && !COLOR_RE.test(cor)) throw Object.assign(new Error('Cor inválida (use #rrggbb).'), { status: 400 });
    if (mundo && !WORLD_RE.test(mundo)) throw Object.assign(new Error('O mundo do Foundry é o id da pasta do mundo (letras, números e hífen).'), { status: 400 });
    const items = list();
    const base = slug(name) || 'campanha';
    let id = RESERVED.has(base) ? `${base}-2` : base;
    for (let n = 2; items.some(item => item.id === id); n += 1) id = `${base.slice(0, 36)}-${n}`;
    // Sem cor escolhida: a primeira da paleta que nenhuma outra campanha usa.
    const color = cor || PALETTE.find(option => !items.some(item => item.cor.toLowerCase() === option)) || PALETTE[items.length % PALETTE.length];
    const campaign = clean({ id, nome: name, nomeJogadores: nomeJogadores || '', cor: color, mundo, criada: new Date().toISOString() });
    await save([...items, campaign]);
    return campaign;
  }
  async function update(id, fields) {
    const items = list();
    const campaign = items.find(item => item.id === id);
    if (!campaign) return null;
    if (fields.nome !== undefined) { const name = String(fields.nome).trim().slice(0, 60); if (!name) throw Object.assign(new Error('Dê um nome à campanha.'), { status: 400 }); campaign.nome = name; }
    if (fields.nomeJogadores !== undefined) campaign.nomeJogadores = String(fields.nomeJogadores).trim().slice(0, 60);
    if (fields.cor !== undefined) { if (!COLOR_RE.test(fields.cor)) throw Object.assign(new Error('Cor inválida (use #rrggbb).'), { status: 400 }); campaign.cor = fields.cor; }
    if (fields.mundo !== undefined) { if (!WORLD_RE.test(fields.mundo)) throw Object.assign(new Error('O mundo do Foundry é o id da pasta do mundo (letras, números e hífen).'), { status: 400 }); campaign.mundo = String(fields.mundo); }
    if (fields.mesa !== undefined) { if (!MESAS_DA_CAMPANHA.includes(fields.mesa)) throw Object.assign(new Error('A mesa da campanha é foundry ou wiki.'), { status: 400 }); campaign.mesa = fields.mesa; }
    await save(items);
    return campaign;
  }
  // Apaga a campanha da lista e guarda a pasta dela em campanhas/apagadas/ (quem chama confere que está vazia).
  async function remove(id) {
    const items = list();
    if (!items.some(item => item.id === id)) return false;
    await save(items.filter(item => item.id !== id));
    if (fs.existsSync(folder(id))) {
      const trash = path.join(dataDir, 'campanhas', 'apagadas');
      fs.mkdirSync(trash, { recursive: true });
      fs.renameSync(folder(id), path.join(trash, `${id}-${Date.now()}`));
    }
    return true;
  }
  // A mesa da campanha (a fase 1 da mesa nova, 2026-12): 'foundry' (o padrão) ou 'wiki'. Na wiki, ela é a dona da ficha:
  // a compra aprovada, o inventário e as trocas valem na hora, e o Foundry não grava mais nos personagens dela.
  const mesaNaWiki = id => { const campaign = get(id); return Boolean(campaign && campaign.mesa === 'wiki'); };
  // A campanha do mundo do Foundry aberto (pelo id do mundo que o Foundry informa).
  const byWorld = world => (world ? list().find(item => item.mundo && item.mundo === world) || null : null);

  // ---------------- Publicar ----------------
  const withoutDate = data => { if (!data || typeof data !== 'object') return null; const { atualizado: _date, ...rest } = data; return rest; };
  // O que vai para os jogadores, com os itens de Pessoas e de Lugares no mapa que vêm da base montados na hora (a base
  // de agora: o que o publicar.bat mandou de novo vale sem publicar outra vez; campanha-base.js, visaoDosJogadores).
  // daBase: quando a base mudou, se algum item revelado vem dela (a página dos jogadores se atualiza pelo "atualizado").
  function readPublish(id) {
    const read = readStoredPublish(id);
    if (!['npcs', 'lugares'].some(kind => (read.publicado[kind] || []).some(item => item && item.base))) return read;
    const base = baseOf(id);
    return { ...read, publicado: campaignBase.visaoDosJogadores(base && base.value, read.publicado, pointsOf(id)), daBase: base ? new Date(base.time).toISOString() : null };
  }
  // A base e os pontos do mapa, lidos de novo só quando o arquivo muda: { value, time }, ou null sem o arquivo.
  const cache = new Map();
  function readChanged(file, parse) {
    let time;
    try { time = fs.statSync(file).mtimeMs; } catch { return null; }
    const known = cache.get(file);
    if (known && known.time === time) return known;
    let value = null;
    try { value = parse(fs.readFileSync(file, 'utf8')); } catch { /* um arquivo que não lê vale como vazio */ }
    cache.set(file, { value, time });
    return cache.get(file);
  }
  const baseOf = id => (docsDir ? readChanged(path.join(docsDir, id, 'base-da-campanha.md'), campaignBase.ler) : null);
  // Os pontos do mapa do mestre (campaign-map.js, que define window.campaignMapData) são do Protocolo Morana.
  const MAP_FILE = path.join(__dirname, 'campaign-map.js');
  function pointsOf(id) {
    if (id !== FIRST.id) return new Map();
    const read = readChanged(MAP_FILE, text => { const sandbox = { window: {} }; vm.runInNewContext(text, sandbox, { timeout: 1000 }); return sandbox.window.campaignMapData.markers; });
    return new Map(((read && read.value) || []).map(marker => [marker.id, { x: Number(marker.x) || 0, y: Number(marker.y) || 0 }]));
  }
  function readStoredPublish(id) {
    const data = readFile(path.join(folder(id), 'publicar.json'));
    if (data && data.mestre) return { mestre: { ...emptyView(), ...data.mestre }, publicado: { ...emptyView(), ...(data.publicado || publishedOf(data.mestre)) }, atualizado: data.atualizado || null };
    if (id === FIRST.id) {
      // Antes das campanhas: o Publicar gravava jogadores-mestre.json (tudo) e jogadores.json (o revelado).
      const mestre = readFile(path.join(legacyDir, 'jogadores-mestre.json'));
      const publicado = readFile(path.join(legacyDir, 'jogadores.json'));
      if (mestre || publicado) return { mestre: { ...emptyView(), ...withoutDate(mestre || publicado) }, publicado: { ...emptyView(), ...withoutDate(publicado || publishedOf(mestre)) }, atualizado: (publicado || mestre).atualizado || null };
    }
    return { mestre: emptyView(), publicado: emptyView(), atualizado: null };
  }
  async function writePublish(id, mestre) {
    if (!mestre || typeof mestre !== 'object' || !REQUIRED.every(key => Array.isArray(mestre[key]))) {
      throw Object.assign(new Error('Formato inesperado: faltam as listas npcs, lugares e noticias.'), { status: 400 });
    }
    const state = { resumo: String(mestre.resumo || ''), npcs: mestre.npcs, lugares: mestre.lugares, noticias: mestre.noticias, sessoes: Array.isArray(mestre.sessoes) ? mestre.sessoes : [] };
    const atualizado = new Date().toISOString();
    fs.mkdirSync(folder(id), { recursive: true });
    await writeJsonAtomic(path.join(folder(id), 'publicar.json'), { atualizado, mestre: state, publicado: publishedOf(state) });
    return atualizado;
  }

  // ---------------- Notícias de Night City (todas as campanhas) ----------------
  function readNews() {
    const data = readFile(newsFile);
    const mestre = data && Array.isArray(data.mestre) ? data.mestre : [];
    return { mestre, publicado: pick(mestre, 'publicada').reverse(), atualizado: (data && data.atualizado) || null };
  }
  async function writeNews(items) {
    if (!Array.isArray(items)) throw Object.assign(new Error('Formato inesperado: falta a lista de notícias.'), { status: 400 });
    const atualizado = new Date().toISOString();
    await writeJsonAtomic(newsFile, { atualizado, mestre: items });
    return atualizado;
  }

  // ---------------- Regras da loja ----------------
  // Sem arquivo: o Protocolo Morana usa o regras-loja.json de antes das campanhas (que ficava junto dos personagens);
  // as outras, o padrão de quem chama.
  const readShopRules = id => readFile(path.join(folder(id), 'regras-loja.json')) || (id === FIRST.id ? readFile(path.join(dataDir, 'regras-loja.json')) : null);
  async function writeShopRules(id, rules) {
    fs.mkdirSync(folder(id), { recursive: true });
    await writeJsonAtomic(path.join(folder(id), 'regras-loja.json'), rules);
  }

  // ---------------- Mesa do mestre ----------------
  // Os relógios (o valor de cada um), o bloco de notas e quais relógios os jogadores veem (com o nome e os passos,
  // que o servidor não conhece de outro jeito). Antes ficavam só no navegador do mestre; aqui entram no backup.
  //   campanhas/<id>/mesa.json → { relogios: { nome: valor }, notas, publicos: { nome: { nome, passos } },
  //                               paginas: { chave: { npcs: [nomes das fichas], notas } },
  //                               estado: { registro: { situacao, onde, atitude, nota } }, segredos: { registro: true }, atualizado }
  // paginas: o que o mestre guarda em cada página da campanha (as abas NPCs e Notas de cada sessão, as fichas do elenco).
  // estado e segredos: o que mudou na mesa para cada registro da base da campanha (campanha-base.js); campo vazio apaga.
  const emptyTable = () => ({ relogios: {}, notas: '', publicos: {}, paginas: {}, estado: {}, segredos: {}, atualizado: null });
  const STATE_FIELDS = { situacao: 120, onde: 200, atitude: 40, nota: 300 };
  const readTable = id => ({ ...emptyTable(), ...(readFile(path.join(folder(id), 'mesa.json')) || {}) });
  async function writeTable(id, patch) {
    if (!patch || typeof patch !== 'object') throw Object.assign(new Error('Mande { relogios, notas, publicos }.'), { status: 400 });
    const table = readTable(id);
    for (const [name, value] of Object.entries(patch.relogios || {})) {
      if (!/^[\w-]{1,40}$/.test(name)) continue;
      table.relogios[name] = Math.max(0, Math.min(99, Math.round(Number(value)) || 0));
    }
    if (patch.notas !== undefined) table.notas = String(patch.notas).slice(0, 50000);
    for (const [name, value] of Object.entries(patch.publicos || {})) {
      if (!/^[\w-]{1,40}$/.test(name)) continue;
      if (!value) { delete table.publicos[name]; continue; }
      table.publicos[name] = { nome: String(value.nome || name).slice(0, 80), passos: (Array.isArray(value.passos) ? value.passos : []).slice(0, 20).map(step => String(step).slice(0, 80)) };
    }
    for (const [key, value] of Object.entries(patch.paginas || {})) {
      if (!/^[\w-]{1,40}$/.test(key)) continue;
      if (!value) { delete table.paginas[key]; continue; }
      const page = { ...(table.paginas[key] || {}) };
      if (value.npcs !== undefined) page.npcs = (Array.isArray(value.npcs) ? value.npcs : []).map(name => String(name).trim().slice(0, 80)).filter(Boolean).slice(0, 40);
      if (value.notas !== undefined) page.notas = String(value.notas).slice(0, 50000);
      table.paginas[key] = page;
    }
    for (const [key, value] of Object.entries(patch.estado || {})) {
      if (!/^[a-z0-9-]{1,80}$/.test(key)) continue;
      if (!value || typeof value !== 'object') { delete table.estado[key]; continue; }
      const entry = { ...(table.estado[key] || {}) };
      for (const [field, max] of Object.entries(STATE_FIELDS)) {
        if (value[field] === undefined) continue;
        const text = String(value[field] || '').trim().slice(0, max);
        if (text) entry[field] = text; else delete entry[field];
      }
      if (Object.keys(entry).length) table.estado[key] = entry; else delete table.estado[key];
    }
    for (const [key, value] of Object.entries(patch.segredos || {})) {
      if (!/^[a-z0-9-]{1,80}$/.test(key)) continue;
      if (value) table.segredos[key] = true; else delete table.segredos[key];
    }
    table.atualizado = new Date().toISOString();
    fs.mkdirSync(folder(id), { recursive: true });
    await writeJsonAtomic(path.join(folder(id), 'mesa.json'), table);
    return table;
  }
  // ---------------- Os defeitos escondidos das armas ----------------
  // O C71 do sistema do Foundry 14 (a oficina do mestre): o defeito sorteado para uma arma, que só vale depois de revelado
  // (na primeira falha crítica com ela). Fica aqui, e não no mesa.json, porque o NetWire manda o mesa.json para a IA; e
  // não no Foundry, porque o jogador dono da arma lê as flags dela pelo console. A chave é o uuid da arma no Foundry.
  //   campanhas/<id>/defeitos.json → { defeitos: { chave: { mod, nome, arma, ator, quando } }, atualizado }
  const DEFECT_KEY_RE = /^[A-Za-z0-9._-]{1,160}$/;
  const DEFECT_ID_RE = /^[a-z0-9:-]{1,80}$/;
  const MAX_DEFECTS = 500;
  const readDefects = id => { const data = readFile(path.join(folder(id), 'defeitos.json')) || {}; return { defeitos: data.defeitos && typeof data.defeitos === 'object' ? data.defeitos : {}, atualizado: data.atualizado || null }; };
  async function writeDefect(id, input) {
    const { chave, defeito } = input && typeof input === 'object' ? input : {};
    if (!DEFECT_KEY_RE.test(String(chave || ''))) throw Object.assign(new Error('A chave do defeito é o uuid da arma.'), { status: 400 });
    const data = readDefects(id);
    if (defeito === null || defeito === undefined) delete data.defeitos[chave];
    else {
      if (typeof defeito !== 'object' || !DEFECT_ID_RE.test(String(defeito.mod || ''))) throw Object.assign(new Error('Mande { chave, defeito: { mod, nome, arma, ator } } (defeito null apaga).'), { status: 400 });
      if (!data.defeitos[chave] && Object.keys(data.defeitos).length >= MAX_DEFECTS) throw Object.assign(new Error(`No máximo ${MAX_DEFECTS} defeitos escondidos por campanha.`), { status: 400 });
      data.defeitos[chave] = { mod: defeito.mod, nome: String(defeito.nome || defeito.mod).slice(0, 60), arma: String(defeito.arma || '').slice(0, 120), ator: String(defeito.ator || '').slice(0, 80), quando: new Date().toISOString() };
    }
    data.atualizado = new Date().toISOString();
    fs.mkdirSync(folder(id), { recursive: true });
    await writeJsonAtomic(path.join(folder(id), 'defeitos.json'), data);
    return data;
  }

  // ---------------- O item com segredo ----------------
  // O C157 do sistema do Foundry 14: o nome real e o que o item é, que só o mestre sabe até revelar. Fora do Foundry e do
  // mesa.json pelos mesmos motivos do defeito escondido. A chave é a marca do item (um código sem sentido, que o item leva).
  //   campanhas/<id>/segredos.json → { segredos: { marca: { nome, descricao, item, ator, sabem, quando } }, atualizado }
  const SECRET_KEY_RE = /^[A-Za-z0-9]{16}$/;
  const MAX_SECRETS = 500;
  const readItemSecrets = id => { const data = readFile(path.join(folder(id), 'segredos.json')) || {}; return { segredos: data.segredos && typeof data.segredos === 'object' ? data.segredos : {}, atualizado: data.atualizado || null }; };
  async function writeItemSecret(id, input) {
    const { chave, segredo } = input && typeof input === 'object' ? input : {};
    if (!SECRET_KEY_RE.test(String(chave || ''))) throw Object.assign(new Error('A chave do segredo é a marca do item.'), { status: 400 });
    const data = readItemSecrets(id);
    if (segredo === null || segredo === undefined) delete data.segredos[chave];
    else {
      const nome = typeof segredo === 'object' ? String(segredo.nome || '').trim().slice(0, 120) : '';
      if (!nome) throw Object.assign(new Error('Mande { chave, segredo: { nome, descricao, item, ator, sabem } } (segredo null apaga).'), { status: 400 });
      if (!data.segredos[chave] && Object.keys(data.segredos).length >= MAX_SECRETS) throw Object.assign(new Error(`No máximo ${MAX_SECRETS} itens com segredo por campanha.`), { status: 400 });
      data.segredos[chave] = {
        nome, descricao: String(segredo.descricao || '').slice(0, 1000), item: String(segredo.item || '').slice(0, 120), ator: String(segredo.ator || '').slice(0, 80),
        sabem: (Array.isArray(segredo.sabem) ? segredo.sabem : []).slice(0, 30).map(name => String(name).slice(0, 80)), quando: new Date().toISOString()
      };
    }
    data.atualizado = new Date().toISOString();
    fs.mkdirSync(folder(id), { recursive: true });
    await writeJsonAtomic(path.join(folder(id), 'segredos.json'), data);
    return data;
  }

  // O que os jogadores veem: os relógios marcados, com o valor de agora.
  const publicClocks = id => { const table = readTable(id); return Object.entries(table.publicos).map(([name, clock]) => ({ id: name, nome: clock.nome, passos: clock.passos, valor: table.relogios[name] || 0 })); };

  // ---------------- Roteiros ----------------
  // O roteiro de cada sessão (a trama futura) não vai para o git: o repositório é público. Fica só na pasta de dados,
  // com o backup, e só o mestre lê (a aba Roteiro de cada sessão).
  //   campanhas/<id>/roteiros/<nome>.md → o texto, em markdown, como os documentos da wiki.
  // Sem o arquivo, null. O mestre manda o arquivo pela própria aba (writeScript), de qualquer aparelho.
  const SCRIPT_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
  const SCRIPT_MAX = 256 * 1024;
  const scriptFile = (id, name) => path.join(folder(id), 'roteiros', `${name}.md`);
  const readScript = (id, name) => {
    if (!SCRIPT_RE.test(String(name || ''))) return null;
    try { return fs.readFileSync(scriptFile(id, name), 'utf8'); } catch { return null; }
  };
  // As imagens dos roteiros (os retratos da aba NPCs): campanhas/<id>/roteiros/imagens/<nome>.webp (ou .png, .jpg), fora
  // do git como o roteiro. O texto as cita por ![nome](api/campanhas/<id>/imagens/<nome>). Sem o arquivo, null.
  const IMAGE_TYPES = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' };
  function readScriptImage(id, name) {
    if (!SCRIPT_RE.test(String(name || ''))) return null;
    for (const [ext, type] of Object.entries(IMAGE_TYPES)) {
      try { return { buffer: fs.readFileSync(path.join(folder(id), 'roteiros', 'imagens', `${name}.${ext}`)), type }; } catch { /* a próxima extensão */ }
    }
    return null;
  }
  // Os roteiros de uma campanha, para o menu do mestre: o nome do arquivo, o título (o primeiro "# ") e os handouts
  // (os "### H-xx · Título" do texto), na ordem dos nomes. Sem a pasta, nenhum.
  function listScripts(id) {
    let files = [];
    try { files = fs.readdirSync(path.join(folder(id), 'roteiros')).filter(file => file.endsWith('.md') && SCRIPT_RE.test(file.slice(0, -3))).sort(); } catch { return []; }
    // "<nome>--npcs.md" é a página dos NPCs do roteiro <nome> (a aba NPCs da sessão), não um roteiro à parte. Sem o
    // roteiro dela, aparece como roteiro, para não sumir.
    const names = files.map(file => file.slice(0, -3));
    const attached = name => name.endsWith('--npcs') && names.includes(name.slice(0, -'--npcs'.length));
    return names.filter(name => !attached(name)).map(name => {
      const text = readScript(id, name) || '';
      const title = ((text.match(/^﻿?#\s+(.+)$/m) || [])[1] || name).trim().slice(0, 120);
      const handouts = [...new Set([...text.matchAll(/^###\s+(H-\d+)\s+·/gm)].map(match => match[1]))];
      // narrar: o roteiro tem momentos marcados ("- **Momento:** id"), e a sessão ganha a aba Narrar (narrar.js).
      // npcs: a sessão tem a página dos NPCs ("<nome>--npcs.md"), a aba NPCs.
      return { nome: name, titulo: title, handouts, ...(narrar.temNarrar(text) ? { narrar: true } : {}), ...(names.includes(`${name}--npcs`) ? { npcs: true } : {}) };
    });
  }
  function writeScript(id, name, text) {
    if (!SCRIPT_RE.test(String(name || ''))) throw Object.assign(new Error('Nome de roteiro inválido.'), { status: 400 });
    const content = String(text ?? '');
    if (!content.trim()) throw Object.assign(new Error('O roteiro está vazio.'), { status: 400 });
    if (content.length > SCRIPT_MAX) throw Object.assign(new Error('O roteiro passa de 256 KB.'), { status: 413 });
    fs.mkdirSync(path.dirname(scriptFile(id, name)), { recursive: true });
    fs.writeFileSync(scriptFile(id, name), content);
  }

  // ---------------- Agenda das mesas ----------------
  // As sessões marcadas de todas as campanhas num arquivo só: uma licença do Foundry abre um mundo por vez, então o
  // mestre precisa ver os horários juntos. Os jogadores de cada campanha veem as próximas sessões dela.
  //   agenda.json → { sessoes: [{ id, campanha, inicio (ISO), duracao (minutos), titulo, nota, criada }], atualizado,
  //                   porCampanha: { id: quando mudou a agenda dela } } (a visão dos jogadores de cada uma se atualiza)
  const agendaFile = path.join(dataDir, 'agenda.json');
  const AGENDA_KEEP = 180 * 24 * 60 * 60 * 1000; // sessões que acabaram há mais de 6 meses saem na próxima gravação
  const endOf = item => Date.parse(item.inicio) + item.duracao * 60000;
  function readAgenda() {
    const data = readFile(agendaFile) || {};
    const items = (Array.isArray(data.sessoes) ? data.sessoes : []).filter(item => item && item.id && !Number.isNaN(Date.parse(item.inicio)) && Number(item.duracao) > 0);
    return { sessoes: items.sort((a, b) => a.inicio.localeCompare(b.inicio)), atualizado: data.atualizado || null, porCampanha: data.porCampanha && typeof data.porCampanha === 'object' ? data.porCampanha : {} };
  }
  const saveAgenda = (items, touched) => {
    const atualizado = new Date().toISOString();
    const changed = { ...readAgenda().porCampanha, ...Object.fromEntries(touched.map(id => [id, atualizado])) };
    return writeJsonAtomic(agendaFile, { sessoes: items.filter(item => Date.now() - endOf(item) < AGENDA_KEEP), atualizado, porCampanha: changed }).then(() => atualizado);
  };
  const fail = text => Object.assign(new Error(text), { status: 400 });
  function cleanSession(input, base = {}) {
    if (!input || typeof input !== 'object') throw fail('Mande { campanha, inicio, duracao, titulo, nota }.');
    const start = new Date(input.inicio ?? base.inicio ?? '');
    if (Number.isNaN(start.getTime())) throw fail('Diga a data e a hora da sessão.');
    const campaign = String(input.campanha ?? base.campanha ?? '');
    if (!get(campaign)) throw fail('Campanha não encontrada.');
    const minutes = Math.round(Number(input.duracao ?? base.duracao ?? 240));
    if (!(minutes >= 30 && minutes <= 24 * 60)) throw fail('A duração vai de 30 minutos a 24 horas.');
    return { id: base.id || crypto.randomBytes(5).toString('hex'), campanha: campaign, inicio: start.toISOString(), duracao: minutes, titulo: String(input.titulo ?? base.titulo ?? '').trim().slice(0, 80), nota: String(input.nota ?? base.nota ?? '').trim().slice(0, 300), criada: base.criada || new Date().toISOString() };
  }
  // Sessões que se cruzam no horário: de outra campanha (o Foundry só abre um mundo por vez) ou da mesma (marcada duas vezes).
  const clashes = (item, items) => items.filter(other => other.id !== item.id && Date.parse(other.inicio) < endOf(item) && Date.parse(item.inicio) < endOf(other)).map(other => other.id);
  // Para o mestre: todas (das campanhas que existem), com os choques de horário.
  function agendaView() {
    const { sessoes, atualizado } = readAgenda();
    const items = sessoes.filter(item => get(item.campanha));
    return { sessoes: items.map(item => ({ ...item, conflitos: clashes(item, items) })), atualizado };
  }
  async function addSession(input) {
    const item = cleanSession(input);
    await saveAgenda([...readAgenda().sessoes, item], [item.campanha]);
    return item;
  }
  async function updateSession(id, input) {
    const items = readAgenda().sessoes;
    const index = items.findIndex(item => item.id === id);
    if (index < 0) return null;
    const before = items[index].campanha;
    items[index] = cleanSession(input, items[index]);
    await saveAgenda(items, [before, items[index].campanha]);
    return items[index];
  }
  async function removeSession(id) {
    const items = readAgenda().sessoes;
    const gone = items.find(item => item.id === id);
    if (!gone) return false;
    await saveAgenda(items.filter(item => item.id !== id), [gone.campanha]);
    return true;
  }
  // Para os jogadores de uma campanha: as próximas (até 5), sem o id da campanha.
  const agendaUpdated = id => readAgenda().porCampanha[id] || null;
  const upcoming = id => readAgenda().sessoes.filter(item => item.campanha === id && endOf(item) > Date.now()).slice(0, 5).map(({ id: sid, inicio, duracao, titulo, nota }) => ({ id: sid, inicio, duracao, titulo, nota }));
  // A sessão da campanha que está acontecendo agora pela Agenda (do início ao fim marcado), ou null. A Loja segura os
  // pedidos dos jogadores só nesse horário, quando o mestre liga a chave (a chave não fica ligada por esquecimento).
  function sessionNow(id) {
    const now = Date.now();
    const item = readAgenda().sessoes.find(other => other.campanha === id && Date.parse(other.inicio) <= now && endOf(other) > now);
    return item ? { id: item.id, inicio: item.inicio, ate: new Date(endOf(item)).toISOString(), titulo: item.titulo || '' } : null;
  }

  return { first: FIRST.id, list, get, create, update, remove, byWorld, mesaNaWiki, readPublish, writePublish, readNews, writeNews, readShopRules, writeShopRules, readTable, writeTable, readDefects, writeDefect, readItemSecrets, writeItemSecret, publicClocks, readScript, readScriptImage, writeScript, listScripts, readAgenda, agendaView, addSession, updateSession, removeSession, upcoming, sessionNow, agendaUpdated, validId: id => ID_RE.test(String(id || '')) };
}

module.exports = { createCampaigns, publishedOf };
