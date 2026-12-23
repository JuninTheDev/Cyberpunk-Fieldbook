// A mesa da wiki: um tabuleiro ao vivo por campanha. Cenas com mapa e grade, tokens dos personagens e das fichas de
// NPC, névoa, rolagens do RED e iniciativa. Carregada pelo server.js (na versão de teste, pelo Tabletop/testar.js).
//
// O desenho segue o que o Foundry 14 faz (o README desta pasta mostra os arquivos e as linhas):
//   · o servidor é a autoridade: cada mudança chega como uma operação (POST /api/mesa/op); o servidor confere quem
//     pode, aplica, grava e só então manda o resultado a todos (GET /api/mesa/eventos, Server-Sent Events). Operação
//     recusada não chega a ninguém;
//   · o passageiro (cursor, ping, régua) só passa adiante e nunca é gravado (POST /api/mesa/atividade).
// A diferença: o Foundry manda o mesmo pacote a todos e esconde no navegador. Aqui o servidor monta o que cada um vê.
// Token escondido, token debaixo da névoa, HP de NPC, notas do mestre e rolagem secreta nem saem do servidor para quem
// não pode ver, como no Publicar.
//
// O HP dos personagens é o da ficha (personagem-jogo.js): a mesa lê de lá e grava lá (doc.jogo), pela fila do
// api-personagens.js. Assim a ficha, a lista de Personagens e a mesa mostram o mesmo número.
//
// Na pasta de dados: mesa/<campanha>/mesa.json (combate, registro, NPCs…), mesa/<campanha>/cenas/ (uma cena por arquivo, com
// os tokens, as paredes e a névoa; mesa-guarda.js) e mesa/<campanha>/midia/
// (mapas, vídeos, tiles, imagens de token e músicas, pelo hash do conteúdo).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');
const vm = require('vm');
const characterGame = require('../personagem-jogo');
const characterRoles = require('../personagem-roles');
const R = require('./mesa-regras');
const criarGuarda = require('./mesa-guarda');
const K = require('./mesa-2077');
const N = require('./mesa-net');
const createCombat = require('./mesa-combate');
const createLuta = require('./mesa-luta');
const createNet = require('./mesa-netrun');
const createAudio = require('./mesa-audio');
const createItens = require('./mesa-itens');
const V = require('./mesa-visao');
const RG = require('./mesa-regioes');
const SM = require('./mesa-som');
const AN = require('./mesa-andares');
const P = require('./mesa-painel');
const AR = require('./mesa-arte');
// As partes novas do servidor (a fase 1 da mesa nova, 2026-12): cada uma é uma função que recebe o contexto da mesa (as
// ajudas abaixo) e devolve { operations, estado, depois }. Veja "Os módulos" no FASE-1.md.
const createGestos = require('./mesa-gestos-servidor');
const createDiario = require('./mesa-diario');
const MC = require('./mesa-condicoes');
const createEfeitos = require('./mesa-efeitos-servidor');
const MODULOS = [createItens, createGestos, createDiario, createEfeitos];

const ROUTES = /^\/api\/mesa(\/|$)/;
// Uma cena importada do Foundry (paredes, tiles, tokens) passa de 64 KB; o resto é bem menor.
const MAX_BODY = 1024 * 1024;
const MAX_LOG = 200;
const MAX_FOG = 4000;
const MAX_TOKENS = 200;
const MAX_SCENES = 80;
const MAX_NPCS = 300;
const TIPOS_DE_NPC = ['pessoa', 'ice', 'veiculo'];
const MAX_TILES = 300;
const MAX_WALLS = 4000;
const MAX_LIGHTS = 300;
const MAX_NOTES = 200;
// As áreas e os desenhos no mapa (M19): por cena, e os pontos de um traço livre.
const MAX_DESENHOS = 300;
const MAX_PONTOS = 1000;
const TIPOS_DE_DESENHO = ['circulo', 'cone', 'linha', 'retangulo', 'livre'];
// As regiões do mapa (M27): por cena, as formas de cada uma e os pontos de um polígono.
const MAX_REGIOES = 100;
const MAX_SONS = 100;
const MAX_FORMAS = 16;
const MAX_PONTOS_DA_REGIAO = 200;
// A imagem de uma nota (o handout) e o link dela: uma página da wiki. Do endereço colado (https://wiki…/#sessao-01 ou
// #sessao-01) só fica o que vem do # em diante: a nota abre a página na wiki de quem clica.
const IMAGE_FILE = /\.(png|jpg|webp|svg)$/;
const WIKI_LINK = /^(?:https?:\/\/[^/\s#]+)?\/?(#[A-Za-z0-9\-_/.%~]{1,200})$/;
const PULSE = 20_000;
const SYNC = 4_000;
// O servidor tem 1 GB de memória e divide com o Foundry. Cada pessoa tem até MAX_ABAS conexões ao vivo: a mais antiga cai
// (a aba dela avisa), porque o celular que perdeu a rede deixa conexões mortas que ainda contam. A conexão que não lê o
// que chega acumula na memória: passou de MAX_FILA, cai e volta com o estado de agora. O cursor e a régua são
// passageiros: com mais de FILA_DO_CURSOR esperando, nem vão.
const MAX_ABAS = 8;
const MAX_FILA = 8 * 1024 * 1024;
const FILA_DO_CURSOR = 64 * 1024;
// O jogador envia até 40 imagens por hora (cada uma fica no disco).
const ENVIOS_DO_JOGADOR = 40;
const SEM_CHAVE = 'A mesa desta campanha ainda é no Foundry.';
// Mapas e tiles: imagem ou vídeo (as cenas animadas do Foundry). SVG só para imagem de token, entregue em caixa de areia.
// Música (mesa-audio.js): MP3, OGG (e Opus), M4A, WAV e FLAC; o WebM só de áudio fica como .webm.
const MEDIA_TYPES = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'video/webm': 'webm', 'video/mp4': 'mp4',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'audio/opus': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'm4a',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/vnd.wave': 'wav', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/webm': 'webm'
};
const MEDIA_CONTENT = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', webm: 'video/webm', mp4: 'video/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac' };
// O jogador envia só a imagem do retrato do painel (M14): PNG, JPEG ou WebP, até 8 MB.
const MEDIA_DO_JOGADOR = { png: 8, jpg: 8, webp: 8 };
const MEDIA_LIMIT_MB = { png: 80, jpg: 80, webp: 80, svg: 2, webm: 150, mp4: 150, mp3: 60, ogg: 60, m4a: 60, wav: 150, flac: 150 };
const MEDIA_FILE = /^[a-f0-9]{40}\.(png|jpg|webp|svg|webm|mp4|mp3|ogg|m4a|wav|flac)$/;
const VIDEO_FILE = /\.(webm|mp4)$/;
const CHARACTER_ID = /^[a-z0-9]{6,16}$/;
const DICE_RE = /^\s*(\d{1,2})\s*d\s*(\d{1,3})\s*(?:([+-])\s*(\d{1,3}))?\s*$/i;
// A ordem dos STATs nas fichas de NPC (mestre-npcs.js e o build do Foundry).
const STAT_ORDER = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'MOVE', 'BODY', 'EMP'];
const STATS = new Set([...STAT_ORDER, 'LUCK']);
// As cores das contas (o cursor, a régua, a presença e o anel do token do personagem). Ficam fora as cores que querem
// dizer alguma coisa na mesa: o vermelho (inimigo e dano), o amarelo (a vez), o laranja (alerta), o verde (acerto e cura),
// o ciano (o token escolhido) e o violeta (o sussurro, o que só o mestre vê).
const COLORS = ['#4dd0ff', '#f06bd5', '#7aa7ff', '#d0f4ff', '#9fb3c8'];
// As cores que as contas tinham antes: o token de personagem que ficou com uma delas mostra a cor nova da conta.
const CORES_ANTIGAS = new Set(['#ff3158', '#ff8a3d', '#57e389', '#00ffd2', '#8f7bff']);
// O mestre em osso (o amarelo é a cor da vez).
const GM_COLOR = '#d8d2b8';
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const NPC_GROUPS = [['campaignCast', 'Elenco do Protocolo Morana'], ['mooks', 'Capangas'], ['lieutenants', 'Tenentes'], ['bosses', 'Mini-chefes'], ['boss', 'Chefe'], ['kit', 'Mission Kit'], ['blackChrome', 'Black Chrome']];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const int = (value, min, max, fallback = min) => { const n = Math.round(Number(value)); return Number.isFinite(n) ? clamp(n, min, max) : fallback; };
const real = (value, min, max, fallback = min) => { const n = Number(value); return Number.isFinite(n) ? clamp(n, min, max) : fallback; };
const plain = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s*\(.*\)\s*$/, '').trim();
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const block = (value, max) => String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').slice(0, max);
const leadingNumber = value => Number.parseInt(String(value), 10) || 0;
const stripTags = value => String(value || '').replace(/<[^>]+>/g, '');
const newId = () => crypto.randomBytes(6).toString('hex');
const fail = (status, message) => Object.assign(new Error(message), { status });

// Os estados de ferimento do RED: abaixo do total, abaixo da metade (arredondada para cima) e abaixo de 1.
function woundState(hp) {
  if (!hp || !hp.max) return null;
  if (hp.atual < 1) return 'Mortalmente Ferido';
  if (hp.atual < Math.ceil(hp.max / 2)) return 'Gravemente Ferido';
  if (hp.atual < hp.max) return 'Levemente Ferido';
  return 'Sem ferimentos';
}
const woundPenalty = state => (state === 'Mortalmente Ferido' ? -4 : state === 'Gravemente Ferido' ? -2 : 0);

// A visão pelas paredes (quem vê qual token, quem abre a porta, por onde o token passa): mesa-visao.js, a mesma conta
// que o navegador usa para a sombra.
const { bloqueiaVista, bloqueiaLuz, algumVe, pontoVisto, atravessa } = V;
const LZ = require('./mesa-luz');
const C = require('./mesa-caminho');
const createExplorado = require('./mesa-nevoa');
const { escrever } = require('./mesa-guarda');
// A lanterna do token (no Foundry, a tocha: 20 e 40 pés): o jogador acende e apaga a do próprio token.
const LANTERNA = { claro: 6, penumbra: 12 };
// O alcance da visão que o token tem sem o mestre mudar (o dos tokens do Foundry deste mundo).
const ALCANCE_PADRAO = 30;

// A névoa é uma lista de traços (revelar ou cobrir) aplicados em ordem: vale o último traço que cobre o ponto.
function fogShows(scene, x, y) {
  if (!scene.nevoa || !scene.nevoa.ativa) return true;
  let shown = false;
  for (const stroke of scene.nevoa.tracos) {
    if (stroke.tudo || (x - stroke.x) ** 2 + (y - stroke.y) ** 2 <= stroke.r ** 2) shown = stroke.modo === 'revelar';
  }
  return shown;
}

// O começo do arquivo confere com o tipo declarado (um .png que não é PNG não entra).
function looksLike(head, extension) {
  if (extension === 'png') return head.length > 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (extension === 'jpg') return head.length > 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (extension === 'webp') return head.length > 12 && head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP';
  if (extension === 'webm') return head.length > 4 && head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (extension === 'mp4' || extension === 'm4a') return head.length > 12 && head.toString('latin1', 4, 8) === 'ftyp';
  // MP3: a etiqueta ID3 ou o primeiro quadro (11 bits ligados).
  if (extension === 'mp3') return head.length > 3 && (head.toString('latin1', 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0));
  if (extension === 'ogg') return head.length > 4 && head.toString('latin1', 0, 4) === 'OggS';
  if (extension === 'wav') return head.length > 12 && head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WAVE';
  if (extension === 'flac') return head.length > 4 && head.toString('latin1', 0, 4) === 'fLaC';
  return /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(head.toString('utf8'));
}

// versao: a da página e do servidor juntos (quem carrega a mesa calcula). A página aberta compara a cada conexão e, se
// mudou (o servidor reiniciou com código novo), pede para recarregar.
module.exports = function createTableApi({ dataDir, charactersDir, wikiDir, who, campaigns, updateCharacter = null, fichas = null, send, random = faces => crypto.randomInt(faces), prazoDefesa = 60_000, versao = '', tituloDoYoutube = null, discoMinimoLivre = 300 * 1024 * 1024 }) {
  const json = (response, status, data) => send(response, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' });
  const tableDir = id => path.join(dataDir, 'mesa', id);
  const die = faces => random(faces) + 1;
  const pool = (count, faces) => Array.from({ length: count }, () => die(faces));

  // ---------------- Campanha e quem é quem ----------------
  // Os jogadores conhecem cada campanha pelo id público (o mesmo pedaço de hash do api-personagens.js).
  const publicId = id => crypto.createHash('sha1').update(`fieldbook-campanha:${id}`).digest('hex').slice(0, 12);
  const idFor = (viewer, id) => (viewer.papel === 'mestre' ? id : publicId(id));
  function campaignFor(identity, wanted) {
    const list = campaigns.list();
    const text = String(wanted || '');
    const id = text ? (list.find(item => item.id === text) || list.find(item => publicId(item.id) === text) || { id: '' }).id
      : identity.papel === 'mestre' ? campaigns.first : identity.campanhas.find(item => campaigns.mesaNaWiki(item)) || identity.campanhas[0];
    return id && identity.campanhas.includes(id) ? id : null;
  }
  // O jogador só entra na mesa da campanha com a chave na wiki (campanha.mesa, no painel Campanhas). O mestre entra sempre:
  // prepara as cenas antes de virar a chave.
  const podeEntrar = (identity, campaignId) => identity.papel === 'mestre' || campaigns.mesaNaWiki(campaignId);
  // As campanhas de quem pede (e só elas), com a chave e quantos estão na mesa: a barra da wiki (/api/estado) e a página da
  // mesa, para escolher em qual entrar.
  const campanhasPara = identity => identity.campanhas.map(id => campaigns.get(id)).filter(Boolean).map(item => ({
    id: idFor(identity, item.id), nome: identity.papel === 'mestre' ? item.nome : item.nomeJogadores || item.nome, cor: item.cor,
    ligada: campaigns.mesaNaWiki(item.id), pessoas: presenceOf(item.id).length
  }));
  const viewerOf = identity => ({ papel: identity.papel, conta: identity.conta ? identity.conta.id : null, nome: identity.papel === 'mestre' ? 'Mestre' : line(identity.conta && identity.conta.nome, 40) || 'Jogador' });
  const isGm = viewer => viewer.papel === 'mestre';
  // A cor de cada conta na campanha: a primeira da paleta que ninguém dela tem ainda, gravada na mesa (não muda de uma
  // sessão para a outra). Pelo nome da conta, dois jogadores do mesmo grupo quase sempre ficavam iguais. Com mais contas
  // que cores, repete a menos usada. Sem conta (o personagem sem dono, que o mestre move), o osso do mestre: o azul de
  // antes era o da primeira jogadora.
  const colorOfAccount = (account, campaignId) => {
    if (!account) return GM_COLOR;
    const table = tableOf(campaignId);
    if (!table.state.cores || typeof table.state.cores !== 'object' || Array.isArray(table.state.cores)) table.state.cores = {};
    const cores = table.state.cores;
    if (COLORS.includes(cores[account])) return cores[account];
    const uso = new Map(COLORS.map(cor => [cor, 0]));
    for (const cor of Object.values(cores)) if (uso.has(cor)) uso.set(cor, uso.get(cor) + 1);
    const menor = Math.min(...uso.values());
    cores[account] = COLORS.find(cor => uso.get(cor) === menor);
    save(table);
    return cores[account];
  };
  const colorOf = (viewer, campaignId) => (isGm(viewer) ? GM_COLOR : colorOfAccount(viewer.conta, campaignId));
  // O anel do token do personagem: a cor da conta, se o token guardou uma cor da paleta (ou uma antiga); a que o mestre
  // escolheu fica.
  const corDoToken = (token, campaignId) => (token.tipo === 'pj' && (CORES_ANTIGAS.has(token.cor) || COLORS.includes(token.cor)) ? colorOfAccount(token.dono, campaignId) : token.cor);

  // ---------------- Dados da wiki ----------------
  // As perícias e as tabelas de lesão crítica (system-rules.js), as fichas de NPC (mestre-npcs.js) e as armas de 2077
  // (system-2077.js), lidas dos mesmos arquivos que a wiki carrega, como faz o build do módulo do Foundry. Só o servidor
  // lê as fichas de NPC.
  const emptyWiki = { skills: new Map(), critBody: [], critHead: [], npcs: [], armas2077: new Map(), regras: { rangeDV: [], rangeBandLimits: [] } };
  // Estes arquivos só mudam com uma publicação, e são pedidos para cada token de cada pessoa: confere se mudaram no máximo
  // uma vez por segundo.
  const CONFERIR_A_CADA = 1000;
  let wikiCache = { key: '', data: emptyWiki, conferida: -Infinity };
  function wikiData() {
    const agora = performance.now();
    if (agora - wikiCache.conferida < CONFERIR_A_CADA) return wikiCache.data;
    wikiCache.conferida = agora;
    const files = ['system-rules.js', 'mestre-npcs.js', 'system-2077.js'].map(file => path.join(wikiDir, file));
    let key;
    try { key = files.map(file => fs.statSync(file).mtimeMs).join(':'); } catch { return wikiCache.data; }
    if (key === wikiCache.key) return wikiCache.data;
    const sandbox = {};
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    try {
      for (const file of files) vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file, timeout: 5000 });
    } catch (error) {
      console.error(`Mesa: não leu os dados da wiki (${error.message}).`);
      return wikiCache.data;
    }
    // Pelo JSON: os objetos saem do contexto do vm e viram objetos comuns (as funções ficam para trás).
    const rules = JSON.parse(JSON.stringify((sandbox.systemRules && sandbox.systemRules.data) || {}));
    const npcData = JSON.parse(JSON.stringify((sandbox.npcStatBlocks && sandbox.npcStatBlocks.data) || {}));
    const armas2077 = K.tabela(JSON.parse(JSON.stringify((sandbox.system2077 && sandbox.system2077.data && sandbox.system2077.data.weapons) || {})));
    const names = npcData.skillNames || {};
    const skills = new Map((rules.skills || []).map(([pt, en, stat]) => [en, { pt, stat }]));
    skills.set('Language (Streetslang)', { pt: 'Linguagem (Streetslang)', stat: 'INT' });
    skills.set('Local Expert (Your Home)', { pt: 'Especialista Local (sua casa)', stat: 'INT' });
    // As perícias com o tipo entre parênteses (a criação grava o nome do Foundry, "Martial Arts (Karate)"): o nome da
    // perícia em português e o tipo (a forma das Artes Marciais, com o nome dela).
    const ptOf = en => {
      const direto = (skills.get(en) || {}).pt || names[en];
      if (direto) return direto;
      const partes = String(en || '').match(/^(.*) ((.*))$/);
      const geral = partes && ((skills.get(partes[1]) || {}).pt || names[partes[1]]);
      if (!geral) return en;
      const forma = partes[1] === 'Martial Arts' && R.formaDaPericia(en);
      return `${geral} (${forma ? R.FORMAS[forma] : partes[2]})`;
    };
    // A perícia pelo nome em inglês ou em português (a ficha do mestre aceita os dois; grava o inglês, como as do livro).
    const chave = texto => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const porNome = new Map();
    for (const [en, pt] of [...[...skills].map(([en, info]) => [en, info.pt]), ...Object.entries(names)]) {
      if (!porNome.has(chave(en))) porNome.set(chave(en), en);
      if (pt && !porNome.has(chave(pt))) porNome.set(chave(pt), en);
    }
    const enOf = nome => porNome.get(chave(nome)) || '';
    const npcs = [];
    for (const [group, label] of NPC_GROUPS) {
      (Array.isArray(npcData[group]) ? npcData[group] : []).forEach((card, index) => {
        if (!card || !card.name) return;
        npcs.push({
          id: `${group}:${index}`, nome: card.name, grupo: label, livro: card.book || '', pagina: card.page || null, hp: Number(card.hp) || 0,
          stats: Object.fromEntries(STAT_ORDER.map((stat, i) => [stat, leadingNumber((card.stats || [])[i])])),
          // As fichas do livro já trazem a base (STAT + perícia).
          pericias: String(card.skills || '').split(', ').map(item => item.match(/^(.*?)\s+(\d+)/)).filter(Boolean)
            .map(([, en, base]) => ({ nome: en, pt: ptOf(en), base: Number(base) })).sort((a, b) => b.base - a.base || a.pt.localeCompare(b.pt, 'pt')),
          armas: (Array.isArray(card.weapons) ? card.weapons : []).map(([nome, dano, cdt, pericia, nota]) => ({ nome: line(nome, 80), dano: line(dano, 20), cdt: Number(cdt) || 1, pericia: line(pericia, 60), nota: line(nota, 120) })),
          armadura: stripTags(card.armor)
        });
      });
    }
    const table = rows => (Array.isArray(rows) ? rows : []).map(row => row.map((cell, i) => (i ? stripTags(cell) : Number(cell))));
    wikiCache = { key, conferida: agora, data: { skills, ptOf, enOf, critBody: table(rules.critBody), critHead: table(rules.critHead), npcs, armas2077, regras: { rangeDV: rules.rangeDV || [], rangeBandLimits: rules.rangeBandLimits || [] } } };
    return wikiCache.data;
  }

  // ---------------- Personagens ----------------
  // Lidos do mesmo lugar que o api-personagens.js grava (um arquivo por personagem); gravados só pela fila dele
  // (updateCharacter). Guardados pela data do arquivo: a mesa confere as fichas a cada poucos segundos.
  const characterCache = new Map();
  function readCharacter(campaignId, id) {
    if (!CHARACTER_ID.test(String(id))) return null;
    const file = path.join(charactersDir, `${id}.json`);
    let doc;
    try {
      const { mtimeMs } = fs.statSync(file);
      const cached = characterCache.get(id);
      if (cached && cached.mtimeMs === mtimeMs) doc = cached.doc;
      else { doc = JSON.parse(fs.readFileSync(file, 'utf8')); characterCache.set(id, { mtimeMs, doc }); }
    } catch { return null; }
    return doc && doc.id === id && (doc.campanha || campaigns.first) === campaignId ? doc : null;
  }
  function readCharacters(campaignId) {
    let files = [];
    try { files = fs.readdirSync(charactersDir).filter(file => /^[a-z0-9]{6,16}\.json$/.test(file)); } catch { return []; }
    return files.map(file => readCharacter(campaignId, file.slice(0, -5))).filter(Boolean)
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt'));
  }
  const portraitOf = doc => {
    if (doc.retrato) return `/${String(doc.retrato).replace(/^\/+/, '')}`;
    return /^https:\/\/[^\s"'<>]+$/.test(doc.retratoLink || '') ? doc.retratoLink : '';
  };
  // A ficha que a mesa usa: a que o Foundry mandou (doc.mesa), se já mandou; senão, a da criação (doc.resultado). Os
  // STATs são os de agora (personagem-jogo.js): o EMP pela Humanidade e a penalidade da armadura vestida.
  function sheetOf(doc, ficha = characterGame.ficha(doc, catalog())) {
    const wiki = wikiData();
    const fromTable = doc.mesa && typeof doc.mesa === 'object' ? doc.mesa : null;
    const created = doc.resultado && typeof doc.resultado === 'object' ? doc.resultado : {};
    const stats = {};
    for (const [key, value] of Object.entries(ficha.stats)) if (STATS.has(key)) stats[key] = value;
    const hp = ficha.hp;
    const list = Array.isArray(fromTable && fromTable.pericias) ? fromTable.pericias : Array.isArray(created.pericias) ? created.pericias : [];
    const pericias = list.filter(item => item && item.nome && Number(item.nivel) > 0).map(item => {
      const stat = String(item.stat || (wiki.skills.get(item.nome) || {}).stat || '').toUpperCase();
      return { nome: String(item.nome), pt: wiki.ptOf ? wiki.ptOf(item.nome) : item.nome, stat, nivel: Number(item.nivel), base: Number(item.nivel) + (stats[stat] || 0) };
    }).sort((a, b) => b.base - a.base || a.pt.localeCompare(b.pt, 'pt'));
    return { stats, hp, pericias, fonte: fromTable ? 'mesa' : 'criacao' };
  }
  // O catálogo da loja (loja-catalogo.js, o mesmo da wiki): as armas e armaduras da criação e a classe das armas.
  let catalogCache = { mtime: 0, porId: new Map(), porNome: new Map() };
  let catalogoConferido = -Infinity;
  function catalog() {
    const file = path.join(wikiDir, 'loja-catalogo.js');
    try {
      const agora = performance.now();
      const mtimeMs = agora - catalogoConferido < CONFERIR_A_CADA ? catalogCache.mtime : fs.statSync(file).mtimeMs;
      if (agora - catalogoConferido >= CONFERIR_A_CADA) catalogoConferido = agora;
      if (mtimeMs !== catalogCache.mtime) {
        const text = fs.readFileSync(file, 'utf8');
        const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
        const porNome = new Map();
        for (const item of data.itens || []) for (const nome of [item.nome, item.en]) if (nome && !porNome.has(plain(nome))) porNome.set(plain(nome), item);
        catalogCache = { mtime: mtimeMs, porId: new Map((data.itens || []).map(item => [item.id, item])), porNome };
      }
    } catch { /* sem catálogo: as armas vêm sem classe e sem pente */ }
    return { item: id => catalogCache.porId.get(id) || null, porNome: nome => catalogCache.porNome.get(plain(nome)) || null };
  }
  // O que a mesa guarda no token do personagem (cópia da ficha de jogo, conferida a cada poucos segundos). As armas levam
  // o perfil de 2077 e a munição carregada; o cromo diz se a arma Smart dispara (mesa-2077.js).
  function combatFields(doc) {
    const catalogo = catalog();
    const ficha = characterGame.ficha(doc, catalogo);
    const fatos = K.daFicha(doc, catalogo);
    const armas2077 = wikiData().armas2077;
    // A munição carregada é a de agora (a recarga pode ter trocado o cartucho pelo balote, ou posto a Smart melhorada).
    const caixas = new Map(ficha.itens.filter(item => item.tipo === 'municao').map(item => [item.id, item]));
    const fatoDe = arma => {
      const fato = fatos.armas[arma.id] || null;
      if (!fato || !arma.pente) return fato;
      const caixa = caixas.get(arma.municaoId);
      return { ...fato, municao: caixa ? K.municaoDe(catalogo.item(caixa.catalogo), caixa.nome) : arma.municao ? K.municaoDe(catalogo.porNome(arma.municao), arma.municao) : null };
    };
    // A NET (M13): as Roles da ficha da wiki, ou as do Foundry quando ele mandou a ficha.
    const roles = doc.mesa && (Array.isArray(doc.mesa.roles) ? doc.mesa.roles.length : doc.mesa.role) ? characterRoles.listaMesa(doc) : characterRoles.lista(doc);
    return {
      hp: ficha.hp, sp: ficha.sp, sorte: ficha.sorte, humanidade: ficha.humanidade, lesoes: ficha.lesoes, deathSave: ficha.deathSave, morto: ficha.morto, cromo: fatos.cromo,
      armas: ficha.armas.map(arma => K.comPerfil({ ...arma, classe: R.classeDaArma(arma) }, armas2077, fatoDe(arma))),
      netrunner: netFlow.netrunnerDaFicha(roles, ficha, catalogo)
    };
  }
  // O cartão do personagem (vai só para o dono e para o mestre): a ficha de rolar e a ficha de jogo, com o que o mestre
  // muda à mão, o inventário com o uso de cada item e as últimas mudanças.
  const characterCard = (doc, retratos = {}) => {
    const ficha = characterGame.ficha(doc, catalog());
    const sheet = sheetOf(doc, ficha);
    // painel: o retrato do Painel Tático (uma imagem por estado de ferimento), que fica na mesa da campanha.
    return { id: doc.id, nome: line(doc.nome, 80) || 'Sem nome', apelido: line(doc.apelido, 80), retrato: portraitOf(doc), painel: retratos[doc.id] || null, hp: sheet.hp, stats: sheet.stats, pericias: sheet.pericias, fonte: sheet.fonte,
      // As Roles (a principal primeiro) com o Rank, para o topo da ficha (ATOR:// SOLO // RANK 4, como a do Foundry).
      roles: (doc.mesa && (Array.isArray(doc.mesa.roles) ? doc.mesa.roles.length : doc.mesa.role) ? characterRoles.listaMesa(doc) : characterRoles.lista(doc)).map(role => ({ nome: role.nome || characterRoles.nome(role.id) || role.id, rank: role.rank })),
      jogo: { humanidade: ficha.humanidade, dinheiro: ficha.dinheiro, ip: ficha.ip, reputacao: ficha.reputacao, sorte: ficha.sorte, sp: ficha.sp, penalidade: ficha.penalidade,
        itens: ficha.itens.map(({ variedade, ...item }) => item), extrato: ficha.extrato.slice(-10), mesa: characterGame.viva(doc) || Boolean(characterGame.jogoValido(doc)),
        // O cyberware da loja, com os lugares em que pode ser instalado (do mínimo da peça ao hospital; nenhum: chipware).
        cyber: ficha.cyber.map(peca => ({ ...peca, lugares: !peca.instalacao ? [] : characterGame.LUGARES.slice(characterGame.LUGARES.indexOf(peca.instalacao)).map(id => ({ id, ...characterGame.LUGAR[id] })) })) } };
  };

  // ---------------- Estado de cada mesa ----------------
  const tables = new Map();
  const emptyState = () => ({ formato: 1, cenaAtiva: null, cenas: [], combate: null, registro: [] });
  function tableOf(id) {
    let table = tables.get(id);
    if (table) return table;
    const guarda = criarGuarda(tableDir(id));
    const state = { ...emptyState(), ...guarda.ler() };
    if (!Array.isArray(state.cenas)) state.cenas = [];
    if (!Array.isArray(state.registro)) state.registro = [];
    if (!Array.isArray(state.npcs)) state.npcs = [];
    if (!state.retratos || typeof state.retratos !== 'object' || Array.isArray(state.retratos)) state.retratos = {};
    if (!state.artes || typeof state.artes !== 'object' || Array.isArray(state.artes)) state.artes = {};
    // Paredes de antes da visão vêm sem id: ganham um (a porta é aberta pelo id).
    for (const scene of state.cenas) for (const item of [...(scene.paredes || []), ...(scene.luzes || [])]) if (!item.id) item.id = newId();
    combatFlow.cancelarPendentes(state);
    // pendentes: os ataques esperando a defesa (só na memória: o servidor que reinicia cancela).
    // mudancas: sobe a cada mudança, para a gravação saber se algo mudou no meio dela.
    table = { id, guarda, state, seq: 0, mudancas: 0, timer: null, writing: Promise.resolve(), pendentes: new Map() };
    tables.set(id, table);
    limparEnvios(path.join(tableDir(id), 'midia'));
    return table;
  }
  // O envio que caiu junto com o servidor deixa o temporário (um vídeo tem 150 MB): o de mais de uma hora sai quando a mesa
  // abre de novo.
  function limparEnvios(folder) {
    try {
      for (const nome of fs.readdirSync(folder).filter(nome => /^\.envio-.*\.tmp$/.test(nome))) {
        const file = path.join(folder, nome);
        if (Date.now() - fs.statSync(file).mtimeMs > 3600_000) fs.rmSync(file, { force: true });
      }
    } catch { /* ainda sem a pasta, ou o arquivo em uso */ }
  }
  // Grava um pouco depois da última mudança (arrastar um token não vira dez gravações), sempre uma de cada vez. Com a mesa
  // cheia, as mudanças não param: passados 5 segundos da primeira que espera, grava do mesmo jeito. Só o que
  // mudou vai para o disco, cada cena no arquivo dela, sem parar o servidor (mesa-guarda.js).
  // Não gravou (o disco cheio): tenta de novo em 30 segundos.
  let fechada = false;
  function flushTable(table) {
    clearTimeout(table.timer);
    table.timer = null;
    table.desde = 0;
    table.writing = table.writing.then(() => table.guarda.gravar(table.state, () => table.mudancas)).catch(error => {
      console.error(`Mesa: não gravou a da campanha ${table.id} (${error.message}).`);
      if (!table.timer && !fechada) { table.timer = setTimeout(() => flushTable(table), 30_000); table.timer.unref?.(); }
    });
    return table.writing;
  }
  const save = table => {
    table.mudancas += 1;
    const agora = Date.now();
    table.desde = table.desde || agora;
    clearTimeout(table.timer);
    table.timer = setTimeout(() => flushTable(table), agora - table.desde > 5000 ? 0 : 400);
  };
  const sceneById = (state, id) => state.cenas.find(scene => scene.id === id) || null;
  function findToken(state, id) {
    for (const scene of state.cenas) {
      const token = scene.tokens.find(item => item.id === id);
      if (token) return { scene, token };
    }
    return { scene: null, token: null };
  }

  // ---------------- O que cada um vê ----------------
  const mediaUrl = (viewer, campaignId, name) => (name ? `/api/mesa/midia/${name}?campanha=${encodeURIComponent(idFor(viewer, campaignId))}` : '');
  // Metros para pixels da cena (a grade diz quanto vale um quadrado).
  const emPx = (scene, metros) => (Number(metros) || 0) / (scene.grade.metros || 2) * scene.grade.tamanho;
  // Os olhos de quem olha na cena: os tokens dele, mesmo caído (sem token, com a visão ligada, não vê ninguém), com o
  // alcance da visão em px.
  // A visão no escuro: o mestre liga no token, ou o personagem tem o Low Light / IR / UV nos cyberolhos (o cromo da ficha).
  // Só ela enxerga dentro da treva.
  const visaoDoCyberware = token => Boolean(token.cromo && token.cromo.visaoNoEscuro);
  const enxergaNoEscuro = token => token.modoVisao === 'escuro' || visaoDoCyberware(token);
  const olhoDe = (scene, item) => ({ x: item.x, y: item.y, alcance: emPx(scene, item.alcance ?? ALCANCE_PADRAO), ...(enxergaNoEscuro(item) ? { escuro: true } : {}) });
  // A visão do token: o alcance sem luz, em metros, e o modo (no 'escuro', o que está no alcance aparece claro, em tom
  // frio; cyber: vem do cyberware, e o mestre não desliga). token.alcance é o nome antigo do alcance, e continua valendo.
  const modoDaVisao = modo => (modo === 'escuro' ? 'escuro' : 'normal');
  const visaoDoToken = token => ({ modo: enxergaNoEscuro(token) ? 'escuro' : 'normal', alcance: token.alcance ?? ALCANCE_PADRAO, ...(visaoDoCyberware(token) ? { cyber: true } : {}) });
  function mudarVisao(token, visao) {
    if (!visao || typeof visao !== 'object') return;
    if (visao.alcance !== undefined) token.alcance = Math.round(real(visao.alcance, 0, 1000, token.alcance ?? ALCANCE_PADRAO));
    if (visao.modo !== undefined) { if (modoDaVisao(visao.modo) === 'escuro') token.modoVisao = 'escuro'; else delete token.modoVisao; }
  }
  const olhosDe = (viewer, scene) => scene.tokens.filter(item => item.dono && item.dono === viewer.conta).map(item => olhoDe(scene, item));
  const luzDaCena = scene => ({ global: !scene.luz || scene.luz.global !== false, escuridao: (scene.luz && scene.luz.escuridao) || 0 });
  // O jeito da luz que vai para a tela: a intensidade (alpha é o nome antigo) e, só quando há, o cone e a animação.
  function jeitoDaLuz(luz) {
    const { intensidade, angulo, direcao, animacao, velocidade } = LZ.guardada(luz);
    return { alpha: intensidade, intensidade, ...(angulo < 360 ? { angulo, direcao } : {}), ...(animacao ? { animacao, velocidade } : {}) };
  }
  // As luzes que cada um recebe, em px: as do cenário (a escondida, só o mestre) e as dos tokens que ele pode saber que
  // estão ali (não escondidos e fora da névoa; os dele, sempre). Uma luz no escuro se vê de longe, como no Foundry.
  function lightsFor(viewer, scene) {
    const gm = isGm(viewer);
    const doCenario = (scene.luzes || []).filter(luz => gm || !luz.escondido)
      .map(luz => ({ x: luz.x, y: luz.y, claro: emPx(scene, luz.claro), penumbra: emPx(scene, luz.penumbra), cor: luz.cor, ...jeitoDaLuz(luz), ...(luz.trevas ? { trevas: true } : {}), ...noAndar(scene, luz), ...(gm ? { id: luz.id, metros: { claro: luz.claro, penumbra: luz.penumbra }, ...(luz.escondido ? { escondido: true } : {}) } : {}) }));
    const dosTokens = scene.tokens.filter(token => token.luz && (token.luz.claro || token.luz.penumbra)
      && (gm || (token.dono && token.dono === viewer.conta) || (!token.escondido && fogShows(AN.doAndar(scene, AN.andarDe(scene, token)), token.x, token.y))))
      .map(token => ({ x: token.x, y: token.y, claro: emPx(scene, token.luz.claro), penumbra: emPx(scene, token.luz.penumbra), token: true, ...noAndar(scene, token) }));
    return [...doCenario, ...dosTokens];
  }
  // O que a visão precisa saber da luz para quem olha: a luz global, as luzes (com o raio maior e o cone de cada uma) e,
  // quando há, as trevas (as fontes de escuridão).
  function ambienteDe(viewer, scene) {
    const todas = lightsFor(viewer, scene);
    const trevas = todas.filter(luz => luz.trevas).map(luz => ({ x: luz.x, y: luz.y, raio: Math.max(luz.claro, luz.penumbra) }));
    const luzes = todas.filter(luz => !luz.trevas).map(luz => ({ x: luz.x, y: luz.y, raio: Math.max(luz.claro, luz.penumbra), ...(luz.angulo ? { angulo: luz.angulo, direcao: luz.direcao } : {}) }));
    return { global: luzDaCena(scene).global, luzes, ...(trevas.length ? { trevas } : {}) };
  }
  // O que cada jogador já viu de cada cena, calculado e guardado aqui (mesa-nevoa.js).
  const explorado = createExplorado({ dirDaMesa: tableDir, escrever, olhoDe, ambienteDaConta: (conta, scene) => ambienteDe({ papel: 'jogador', conta }, scene), sceneById, tableOf });
  // A arma como o dono e o mestre veem: com os modos que ela faz e se a carga Tech ainda vale (mesa-regras.js).
  const armaParaVer = (arma, campaignId) => ({ ...arma, modos: R.modosDaArma(arma), carregada: R.cargaValida(arma.carga, tableOf(campaignId).state.combate) });
  // Os olhos e as luzes de quem olha, iguais para todos os tokens da cena: conta uma vez só por envio (e só se precisar).
  // Com andares (M27, onda 5), uma conta por andar: os olhos e as luzes do andar pedido.
  function vistaDe(viewer, scene) {
    const prontas = new Map();
    return (andar = '') => {
      if (!prontas.has(andar)) { const naquele = AN.doAndar(scene, andar); prontas.set(andar, { olhos: olhosDe(viewer, naquele), ambiente: ambienteDe(viewer, naquele) }); }
      return prontas.get(andar);
    };
  }
  // O andar de cada coisa, para a tela (só na cena com andares).
  const noAndar = (scene, item) => (AN.varios(scene) ? { andar: AN.andarDe(scene, item) } : {});
  // O token (que não é de quem olha) aparece para o jogador no ponto: não está escondido, a névoa não cobre e um olho vê
  // (os do mesmo andar, com as paredes, a névoa e as luzes dele).
  function apareceEm(scene, token, ponto, vista) {
    const andar = AN.andarDe(scene, token);
    const naquele = AN.doAndar(scene, andar);
    if (token.escondido || !fogShows(naquele, ponto.x, ponto.y)) return false;
    return !scene.visao || algumVe(vista(andar).olhos, ponto, naquele.paredes || [], (token.tamanho || 1) * scene.grade.tamanho * 0.4, vista(andar).ambiente);
  }
  // O caminho que o token acabou de andar, como quem olha pode ver: o mestre e o dono, inteiro; os outros, só o pedaço que
  // aparece para eles (o fim, se ele chegou à vista; o começo, se saiu dela). O resto não sai do servidor.
  function caminhoPara(viewer, scene, token, pontos, vista, sentido) {
    if (isGm(viewer) || (token.dono && token.dono === viewer.conta)) return pontos;
    const visto = C.enxugar(C.trechoVisto(C.amostras(pontos, scene.grade.tamanho, 24), ponto => apareceEm(scene, token, ponto, vista), sentido));
    return visto.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }));
  }
  // A arte é da ficha: vale para todos os tokens do personagem, e para todos os do mesmo NPC.
  const chaveDaArte = token => (token.tipo === 'pj' ? `pj:${token.personagem}` : token.npc ? `npc:${token.npc}` : '');
  function tokenFor(viewer, scene, token, campaignId, vista = vistaDe(viewer, scene)) {
    const gm = isGm(viewer);
    const mine = Boolean(token.dono) && token.dono === viewer.conta;
    if (!gm && !mine && !apareceEm(scene, token, token, vista)) return null;
    const view = { id: token.id, nome: token.nome, x: token.x, y: token.y, tamanho: token.tamanho, cor: corDoToken(token, campaignId), imagem: token.imagem || mediaUrl(viewer, campaignId, token.midia), tipo: token.tipo, meu: mine, estado: woundState(token.hp), ...noAndar(scene, token) };
    // O grupo vê o HP dos personagens; de NPC e de token livre, só o estado de ferimento. Morto e Suprimido, todos veem.
    if (gm || mine || token.tipo === 'pj') view.hp = token.hp;
    if (token.morto) view.morto = true;
    if (token.suprimido) view.suprimido = true;
    // As condições ligadas à mão (mesa-condicoes.js): quem vê o token vê todas. A trava, só quem mexeria nele.
    if (token.condicoes && token.condicoes.length) view.condicoes = MC.limpar(token.condicoes);
    if (token.virado) view.virado = true;
    // O token dinâmico (mesa-arte.js): a folha, para onde ele olha e se está armado, que todos veem.
    const { state } = tableOf(campaignId);
    const arte = token.veiculo ? null : state.artes[chaveDaArte(token)];
    if (arte && arte.ativo) {
      const noCombate = Boolean(state.combate && state.combate.ordem.some(item => item.token === token.id));
      const { ativo, folha, ...resto } = arte;
      Object.assign(view, { arte: { ...resto, folha: mediaUrl(viewer, campaignId, folha) }, giro: token.giro || 0, ...(AR.armado(token, noCombate) ? { armado: true } : {}) });
    }
    if (token.travado && (gm || mine)) view.travado = true;
    // A luta (M9b), que todos veem: caído, inconsciente e o agarrão (o papel, o outro, o escudo humano, o Aperto de ferro).
    if (token.netConexao) view.naNet = true;
    if (token.caido) view.caido = true;
    if (token.inconsciente) view.inconsciente = true;
    // As munições (mesa-combate.js): o fogo e os efeitos que duram (a rodada em que acabam), que todos veem.
    // O fogo e quanto queima por turno (2 da munição; 2, 4 ou 6 do perigo).
    if (token.fogo) Object.assign(view, { fogo: true, queima: Number(token.fogo.dano) || R.FOGO_POR_TURNO });
    // Os perigos que ficam (mesa-combate.js perigo): todos veem.
    for (const campo of ['eletrocucao', 'semAr', 'radiacao']) if (token[campo]) view[campo] = true;
    // A cobertura e o HP do trecho (mesa-combate.js, a onda 3): todos veem.
    if (token.cobertura) view.cobertura = { nome: token.cobertura.nome, hp: token.cobertura.hp, max: token.cobertura.max };
    if (token.efeitos && token.efeitos.length) view.efeitos = token.efeitos.map(({ id, ate }) => ({ id, ate: ate ?? null }));
    if (token.agarrao) {
      const { papel, outro, escudo, apertoDeFerro, escudoHp } = token.agarrao;
      view.agarrao = { papel, outro, ...(escudo ? { escudo: true } : {}), ...(apertoDeFerro ? { apertoDeFerro: true } : {}), ...(Number.isFinite(escudoHp) ? { escudoHp } : {}) };
    }
    if (token.dentro) view.dentro = token.dentro;
    if (token.veiculo) {
      const ocupantes = token.veiculo.ocupantes.map(id => scene.tokens.find(item => item.id === id)).filter(item => item && (gm || !item.escondido));
      const motorista = scene.tokens.find(item => item.id === token.veiculo.ocupantes[0]);
      view.veiculo = { assentos: token.veiculo.assentos, ocupantes: ocupantes.map(item => item.id), dirijo: Boolean(motorista) && canControl(viewer, motorista) };
    }
    // A ficha de combate (SP, armas com o pente, Sorte, lesões, Death Save): o dono e o mestre.
    if (gm || mine) {
      Object.assign(view, {
        move: token.move ?? null, personagem: token.personagem || null, escondido: Boolean(token.escondido),
        alcance: token.alcance ?? ALCANCE_PADRAO, visao: visaoDoToken(token), luz: token.luz || { claro: 0, penumbra: 0 },
        sp: token.sp || null, armas: (token.armas || []).map(arma => armaParaVer(arma, campaignId)), lesoes: token.lesoes || [], deathSave: token.deathSave || 0,
        ...(token.corrigidas && token.corrigidas.length ? { corrigidas: [...token.corrigidas] } : {}),
        // A penalidade de 1 hora do Black ICE (o Liche, o Scorpion; mesa-netrun.js): já entra nos números (mesa-combate.js).
        ...(token.penalidadesNet && token.penalidadesNet.length ? { penalidadesNet: token.penalidadesNet.map(item => ({ ice: item.ice, nome: item.nome, valores: { ...item.valores }, ...(Number.isFinite(item.ate) ? { ate: item.ate } : {}) })) } : {}),
        // O Neuroport do NPC e do token livre (o mestre marca; o do personagem vem da ficha, no cromo).
        ...(token.neuroport ? { neuroport: { selfIce: token.neuroport.selfIce || 0 } } : {}),
        ...(token.sorte ? { sorte: token.sorte } : {}), ...(token.humanidade ? { humanidade: token.humanidade } : {}), ...(token.cromo ? { cromo: token.cromo } : {})
      });
      // A NET (M13): o rank de Interface, o deck e os programas (o personagem pela ficha; o NPC pela perícia Interface).
      const netrunner = token.tipo === 'pj' ? token.netrunner : token.tipo === 'npc' ? netFlow.netrunnerDoNpc(token) : null;
      if (netrunner) view.netrunner = netrunner;
      // As Artes Marciais: as armas de cada forma (com os golpes) e os movimentos, com o requisito de agora.
      const luta = lutaFlow.vistaDe(tableOf(campaignId).state, scene, token, campaignId, arma => armaParaVer(arma, campaignId));
      if (luta) view.luta = luta;
    }
    if (gm) {
      Object.assign(view, { notas: token.notas || '', dono: token.dono || null, ref: token.ref ?? null });
      if (token.tipo === 'npc') Object.assign(view, { ...(token.saqueado ? { saqueado: true } : {}), npc: token.npc, stats: token.stats, pericias: token.pericias });
    }
    return view;
  }
  // As notas no mapa que cada um recebe: o mestre, todas (com "quem vê" e a imagem); o jogador, as que pode ver agora.
  // mostrar: 'mestre' (só ele), 'vista' (como no Foundry: quando a névoa não cobre o ponto e, com a visão ligada, um
  // token dele vê o ponto) ou 'sempre'.
  function notasFor(viewer, scene, campaignId) {
    const gm = isGm(viewer);
    let olhos = null;
    let ambiente = null;
    const vista = nota => {
      if (nota.mostrar === 'sempre') return true;
      if (AN.varios(scene)) return vePonto(viewer, AN.doAndar(scene, AN.andarDe(scene, nota)), nota);
      if (nota.mostrar !== 'vista' || !fogShows(scene, nota.x, nota.y)) return false;
      if (!scene.visao) return true;
      if (!olhos) { olhos = olhosDe(viewer, scene); ambiente = ambienteDe(viewer, scene); }
      return pontoVisto(olhos, nota, scene.paredes || [], ambiente);
    };
    return (scene.notas || []).filter(nota => gm || vista(nota)).map(nota => ({ ...notaVista(viewer, nota, campaignId), ...noAndar(scene, nota) }));
  }
  // As áreas e os desenhos: todos na cena veem (o escondido, só o mestre). meu: quem pode mexer (o autor e o mestre).
  const desenhosFor = (viewer, scene) => (scene.desenhos || []).filter(desenho => isGm(viewer) || !desenho.escondido)
    .map(({ autor, ...desenho }) => ({ ...desenho, meu: isGm(viewer) || (Boolean(autor) && autor === viewer.conta) }));
  // As regiões (M27): o mestre recebe todas; o jogador, só as visíveis, e delas só a forma e o terreno (o teleporte e o
  // aviso ficam com o mestre).
  const regioesFor = (viewer, scene) => (scene.regioes || []).filter(regiao => isGm(viewer) || regiao.visivel)
    .map(regiao => (isGm(viewer) ? regiao : { id: regiao.id, nome: regiao.nome, formas: regiao.formas, terreno: regiao.terreno, visivel: true, ...noAndar(scene, regiao) }));
  // Os sons com lugar (M27, onda 4): o mestre recebe todos; o jogador, os que tocam (o escondido não toca), sem o nome.
  const sonsFor = (viewer, scene, campaignId) => (scene.sons || []).filter(som => isGm(viewer) || !som.escondido)
    .map(({ midia, nome, escondido, importada, ...som }) => ({ ...som, url: mediaUrl(viewer, campaignId, midia), ...(isGm(viewer) ? { nome, midia, escondido: Boolean(escondido) } : {}) }));
  const notaVista = (viewer, nota, campaignId) => ({
    id: nota.id, x: nota.x, y: nota.y, titulo: nota.titulo, texto: nota.texto, imagem: mediaUrl(viewer, campaignId, nota.midia), link: nota.link, cor: nota.cor,
    // A página do diário que a nota abre: só para quem a pode ler.
    ...diarioDaNota.para(viewer, campaignId, nota.diario),
    ...(isGm(viewer) ? { mostrar: nota.mostrar, midia: nota.midia } : {})
  });
  // Tile escondido (no Foundry, o que o mestre ainda não revelou) só vai para o mestre.
  const tilesFor = (viewer, scene, campaignId) => (scene.tiles || []).filter(tile => isGm(viewer) || !tile.escondido)
    .map(({ midia, ...tile }) => ({ ...tile, imagem: mediaUrl(viewer, campaignId, midia), video: VIDEO_FILE.test(midia || '') }));
  function sceneFor(viewer, scene, campaignId, connection) {
    const luzes = lightsFor(viewer, scene);
    if (connection) connection.luzesVistas = JSON.stringify(luzes);
    const notas = notasFor(viewer, scene, campaignId);
    if (connection) connection.notasVistas = JSON.stringify(notas);
    const tokens = [];
    const seen = new Map();
    const vista = vistaDe(viewer, scene);
    for (const token of scene.tokens) {
      const view = tokenFor(viewer, scene, token, campaignId, vista);
      if (!view) continue;
      tokens.push(view);
      seen.set(token.id, JSON.stringify(view));
    }
    if (connection) connection.vistos = seen;
    const gm = isGm(viewer);
    const paredes = wallsFor(viewer, scene);
    if (connection) connection.paredesVistas = new Map(paredes.map(parede => [parede.id, JSON.stringify(parede)]));
    return {
      id: scene.id, nome: scene.nome, largura: scene.largura, altura: scene.altura, grade: scene.grade, margem: margemDe(scene),
      imagem: mediaUrl(viewer, campaignId, scene.imagem), video: VIDEO_FILE.test(scene.imagem || ''),
      nevoa: { ativa: Boolean(scene.nevoa && scene.nevoa.ativa), tracos: (scene.nevoa && scene.nevoa.tracos) || [] },
      tiles: tilesFor(viewer, scene, campaignId),
      tokens, visao: Boolean(scene.visao), paredes,
      luz: luzDaCena(scene), luzes, notas, desenhos: desenhosFor(viewer, scene), regioes: regioesFor(viewer, scene), sons: sonsFor(viewer, scene, campaignId), ...netDaCena(viewer, scene, campaignId, connection),
      ...(gm ? { origem: scene.origem || null, musica: scene.musica || null } : scene.visao ? { explorado: explorado.para(campaignId, scene, viewer.conta), ...exploradosDosAndares(campaignId, scene, viewer.conta) } : {}),
      ...andaresDaCena(viewer, scene, campaignId)
    };
  }
  // Os andares (M27, onda 5): o nome, o mapa e os que aparecem por baixo de cada um; e onde abre quem não tem token.
  const andaresDaCena = (viewer, scene, campaignId) => (AN.varios(scene) ? {
    andares: scene.andares.map((andar, i) => {
      const midia = i === 0 ? scene.imagem : andar.imagem;
      return { id: andar.id, nome: andar.nome, imagem: mediaUrl(viewer, campaignId, midia), video: VIDEO_FILE.test(midia || ''), ve: (andar.ve || []).filter(id => AN.existe(scene, id) && id !== andar.id) };
    }),
    andarInicial: AN.inicial(scene)
  } : {});
  // O explorado de cada andar (o do primeiro é o explorado de sempre).
  const exploradosDosAndares = (campaignId, scene, conta) => (AN.varios(scene)
    ? { explorados: Object.fromEntries(scene.andares.map(andar => [andar.id, explorado.para(campaignId, scene, conta, andar.id)])) } : {});
  // A NET (M13): os pontos de acesso que cada um vê e os netruns dele. connection.netVisto: o último que foi (só manda o que mudou).
  function netDaCena(viewer, scene, campaignId, connection) {
    const state = tableOf(campaignId).state;
    const dados = { pontosNet: netFlow.pontosFor(viewer, scene, state), net: netFlow.netFor(viewer, state, scene), neuroport: netFlow.neuroportFor(viewer, state, scene) };
    if (connection) connection.netVisto = JSON.stringify(dados);
    return dados;
  }
  function enviarNet(connection, state) {
    const scene = sceneById(state, sceneIdOf(connection, state));
    if (!scene) return;
    const dados = netDaCena(connection.viewer, scene, connection.campanha);
    const texto = JSON.stringify(dados);
    if (connection.netVisto === texto) return;
    connection.netVisto = texto;
    sendEvent(connection, 'net', { cena: scene.id, pontos: dados.pontosNet, runs: dados.net, neuroport: dados.neuroport });
  }
  // As paredes: o mestre recebe todas (para ver e editar). O jogador recebe as portas (para abrir e fechar) e, com a
  // visão ligada, as paredes que bloqueiam a vista agora; a porta secreta fechada chega como parede (ele não sabe que é
  // porta) e, aberta, não chega.
  function wallsFor(viewer, scene) {
    const paredes = scene.paredes || [];
    if (isGm(viewer)) return paredes.map(({ id, c, porta, estado, visao, luz, movimento, som, andar }) => ({ id, c, porta, estado, visao, luz, movimento, som, ...noAndar(scene, { andar }) }));
    // Com um som ligado na cena, vão também as paredes que seguram o som (o navegador de cada um faz a conta de quanto ouve).
    const comSom = (scene.sons || []).some(som => !som.escondido);
    return paredes.filter(parede => parede.porta === 1 || (scene.visao && (bloqueiaVista(parede) || bloqueiaLuz(parede))) || (comSom && SM.SOM.bloqueia(parede)))
      .map(({ id, c, porta, estado, visao, luz, movimento, som, andar }) => ({ id, c, porta: porta === 1 ? 1 : 0, estado: porta === 1 ? estado : 0, visao, luz, movimento, som, ...noAndar(scene, { andar }) }));
  }
  const scenesList = (state, campaignId) => state.cenas.map(scene => ({ id: scene.id, nome: scene.nome, tokens: scene.tokens.length, ativa: scene.id === state.cenaAtiva,
    // A miniatura vale enquanto o mapa for o mesmo; sem ela, o mestre a faz no navegador (mesa-listas.js).
    ...(scene.fixada ? { fixada: true } : {}), ...(scene.pasta ? { pasta: scene.pasta } : {}), mapa: mediaUrl({ papel: 'mestre' }, campaignId, scene.imagem), ...(VIDEO_FILE.test(scene.imagem || '') ? { video: true } : {}), ...(scene.miniatura && scene.miniatura.de === scene.imagem ? { miniatura: mediaUrl({ papel: 'mestre' }, campaignId, scene.miniatura.midia) } : {}),
    ...(scene.origem ? { origem: { mundo: scene.origem.mundo, id: scene.origem.id } } : {}) }));
  function combatFor(viewer, state, campaignId) {
    const combat = state.combate;
    if (!combat) return null;
    if (!isGm(viewer) && combat.cena !== state.cenaAtiva) return null;
    const scene = sceneById(state, combat.cena);
    const ordem = [];
    for (const entry of combat.ordem) {
      const token = scene && scene.tokens.find(item => item.id === entry.token);
      const view = token && tokenFor(viewer, scene, token, campaignId);
      if (!view) continue;
      ordem.push({ token: entry.token, nome: view.nome, imagem: view.imagem, cor: view.cor, iniciativa: entry.iniciativa, meu: view.meu, morto: Boolean(view.morto), mortal: Boolean(token.hp && token.hp.atual < 1), ...(isGm(viewer) ? { escondido: Boolean(token.escondido) } : {}) });
    }
    const current = combat.ordem[combat.vez];
    const vez = current && ordem.some(entry => entry.token === current.token) ? current.token : null;
    // As Ações de quem tem a vez (mesa-combate.js turnoDaVez): o cartão mostra, a mesa não trava.
    const turno = vez ? combatFlow.turnoDaVez(state, campaignId) : null;
    return { cena: combat.cena, rodada: combat.rodada, vez, ordem, deathSave: combat.deathSave && combat.deathSave === vez ? combat.deathSave : null, ...(turno && turno.token === vez ? { turno } : {}) };
  }
  // Rolagem secreta: o mestre e quem rolou. Ataque esperando a defesa: o mestre e quem atacou (o alvo decide às cegas).
  // Sussurro (para): o mestre, quem escreveu e as contas da lista.
  const canSeeEntry = (viewer, entry) => isGm(viewer) || (Boolean(entry.autor.conta) && entry.autor.conta === viewer.conta)
    || (Array.isArray(entry.para) ? entry.para.includes(viewer.conta) : !entry.secreta && !entry.pendente);
  // O HP de NPC não vai para os jogadores, nem pelo cartão do ataque: o dano e a armadura sim, o HP antes e depois não.
  const hpVisivel = (viewer, tipo, dono) => isGm(viewer) || tipo === 'pj' || (Boolean(dono) && dono === viewer.conta);
  const semHp = dano => (dano ? { ...dano, hp: null } : dano);
  function entryFor(viewer, entry) {
    const { conta, ...autor } = entry.autor;
    const { desfazer, ...resto } = entry;
    if (resto.ataque && Array.isArray(resto.ataque.alvos)) {
      // O dano direto da munição (a biotoxina, a venenosa) também traz o HP: sai junto.
      const semHpNoEfeito = efeito => (efeito && efeito.direto ? { ...efeito, direto: { ...efeito.direto, hp: null } } : efeito);
      resto.ataque = { ...resto.ataque, alvos: resto.ataque.alvos.map(({ dono, ...alvo }) => (hpVisivel(viewer, alvo.tipo, dono) ? alvo : { ...alvo, dano: semHp(alvo.dano), ...(alvo.efeito ? { efeito: semHpNoEfeito(alvo.efeito) } : {}) })) };
    }
    if (resto.tipo === 'dano' && !hpVisivel(viewer, resto.alvoTipo, resto.alvoDono)) {
      resto.dano = semHp(resto.dano);
      // O perigo do ambiente (mesa-combate.js perigo): o HP de antes e de depois.
      if (resto.perigo) resto.perigo = { ...resto.perigo, hp: null };
    }
    // O fogo, a radiação, a eletrocução e o sem ar no passar da vez: o HP vem à parte do texto.
    if (resto.tipo === 'sistema' && resto.hp && !hpVisivel(viewer, resto.alvoTipo, resto.alvoDono)) resto.hp = null;
    if (resto.tipo === 'luta' && resto.luta && resto.luta.hp && !hpVisivel(viewer, resto.alvoTipo, resto.alvoDono)) resto.luta = { ...resto.luta, hp: null };
    delete resto.alvoDono;
    return { ...resto, ...(isGm(viewer) && desfazer && !entry.desfeito ? { podeDesfazer: true } : {}), autor: { ...autor, meu: isGm(viewer) ? autor.papel === 'mestre' : Boolean(conta) && conta === viewer.conta } };
  }
  const sceneIdOf = (connection, state) => (isGm(connection.viewer) && connection.cena && sceneById(state, connection.cena) ? connection.cena : state.cenaAtiva);

  function stateFor(connection) {
    const { viewer } = connection;
    const state = tableOf(connection.campanha).state;
    const scene = sceneById(state, sceneIdOf(connection, state));
    const campaign = campaigns.get(connection.campanha) || { nome: connection.campanha, cor: COLORS[0] };
    const gm = isGm(viewer);
    const fichas = cardsFor(viewer, readCharacters(connection.campanha), null, state.retratos);
    connection.fichasVistas = JSON.stringify(fichas);
    return {
      conexao: connection.id || null, versao,
      eu: { papel: viewer.papel, nome: viewer.nome, cor: connection.cor, conta: viewer.conta },
      campanha: { id: idFor(viewer, connection.campanha), nome: gm ? campaign.nome : campaign.nomeJogadores || campaign.nome, cor: campaign.cor, ligada: campaigns.mesaNaWiki(connection.campanha) },
      cena: scene ? sceneFor(viewer, scene, connection.campanha, connection) : null,
      combate: combatFor(viewer, state, connection.campanha),
      registro: state.registro.filter(entry => canSeeEntry(viewer, entry)).map(entry => entryFor(viewer, entry)),
      // As defesas que esperam esta pessoa (quem reconecta no meio de um ataque ainda responde).
      defesas: combatFlow.perguntasPara(viewer, connection.campanha),
      presenca: presenceOf(connection.campanha),
      audio: audioFlow.audioFor(viewer, state, connection.campanha),
      // O estilo do Painel Tático que o mestre escolheu para a mesa (quem não mudou o próprio vê este).
      estiloDaMesa: state.estiloDaMesa || null,
      ...(gm ? {
        cenas: scenesList(state, connection.campanha), cenaAtiva: state.cenaAtiva,
        personagens: fichas,
        ...npcsFor(state),
        arquiteturas: netFlow.arquiteturasFor(state)
      } : { meus: fichas }),
      ...Object.assign({}, ...modulos.map(modulo => (modulo.estado ? modulo.estado(connection, state) : {})))
    };
  }
  // As fichas que cada um recebe: o mestre, todas as da campanha; o jogador, as dele.
  const cardsFor = (viewer, docs, cards = null, retratos = {}) => docs.filter(doc => isGm(viewer) || (doc.dono && doc.dono === viewer.conta)).map(doc => (cards ? cards.get(doc.id) : characterCard(doc, retratos)));
  // Uma ficha mudou (pela mesa, pela wiki ou pelo Foundry): quem vê manda de novo só para quem recebe aquela ficha.
  function sendCards(campaignId) {
    const docs = readCharacters(campaignId);
    let cards = null;
    for (const connection of connections.values()) {
      if (connection.campanha !== campaignId) continue;
      cards = cards || new Map(docs.map(doc => [doc.id, characterCard(doc, tableOf(campaignId).state.retratos)]));
      const lista = cardsFor(connection.viewer, docs, cards);
      const texto = JSON.stringify(lista);
      if (connection.fichasVistas === texto) continue;
      connection.fichasVistas = texto;
      sendEvent(connection, 'fichas', isGm(connection.viewer) ? { personagens: lista } : { meus: lista });
    }
  }

  // ---------------- Conexões ao vivo ----------------
  const connections = new Map();
  function sendEvent(connection, event, data) {
    const { response } = connection;
    if (response.destroyed || response.writableEnded) return;
    if (response.writableLength > MAX_FILA) return void response.destroy();
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  function presenceOf(campaignId) {
    const people = new Map();
    for (const connection of connections.values()) {
      if (connection.campanha !== campaignId) continue;
      const key = isGm(connection.viewer) ? 'mestre' : connection.viewer.conta;
      if (!people.has(key)) people.set(key, { nome: connection.viewer.nome, papel: connection.viewer.papel, cor: connection.cor, conta: connection.viewer.conta });
    }
    return [...people.values()];
  }
  function broadcastPresence(campaignId) {
    const list = presenceOf(campaignId);
    for (const connection of connections.values()) if (connection.campanha === campaignId) sendEvent(connection, 'presenca', list);
  }
  function openStream(request, response, identity, campaignId) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    response.write('retry: 2000\n\n');
    const viewer = viewerOf(identity);
    const connection = { id: newId(), campanha: campaignId, viewer, cor: colorOf(viewer, campaignId), response, cena: null, vistos: new Map() };
    const dela = [...connections.values()].filter(other => other.viewer.papel === viewer.papel && other.viewer.conta === viewer.conta);
    for (const velha of dela.slice(0, Math.max(0, dela.length - MAX_ABAS + 1))) { sendEvent(velha, 'trocada', {}); velha.response.end(); }
    connections.set(connection.id, connection);
    try { sendEvent(connection, 'estado', stateFor(connection)); } catch (error) { connections.delete(connection.id); throw error; }
    // A música que acabou com a mesa vazia (ou antes de o servidor reiniciar) passa agora.
    audioFlow.agendar(campaignId);
    broadcastPresence(campaignId);
    // O pulso mantém a conexão aberta no Caddy e no túnel, e confere de novo quem é quem: o jogador desconectado pela
    // wiki (ou tirado da campanha) sai da mesa em até 20 segundos.
    // Virou a chave da campanha de volta para o Foundry: os jogadores saem do mesmo jeito.
    const pulse = setInterval(() => {
      try {
        const now = who(request);
        if (now.papel !== viewer.papel || (now.conta ? now.conta.id : null) !== viewer.conta || !now.campanhas.includes(campaignId) || !podeEntrar(now, campaignId)) return response.end();
        if (response.writableLength > MAX_FILA) return void response.destroy();
        response.write(': pulso\n\n');
      } catch (error) { console.error('Mesa: pulso', error); }
    }, PULSE);
    const close = () => {
      clearInterval(pulse);
      if (connections.delete(connection.id)) broadcastPresence(campaignId);
    };
    request.on('close', close);
    response.on('close', close);
    response.on('error', close);
  }
  // movimentos: { token: [pontos] }, o caminho de quem andou agora. Vai junto do token que mudou (caminho), para a tela
  // levar ele por ali.
  // saltos: os tokens que o teleporte levou (aparecem lá, sem andar até lá).
  function diffTokens(connection, state, movimentos = null, saltos = null) {
    const scene = sceneById(state, sceneIdOf(connection, state));
    const seen = new Map();
    const vista = scene && vistaDe(connection.viewer, scene);
    const caminhoDe = (token, sentido) => {
      const pontos = movimentos && movimentos[token.id];
      const caminho = pontos ? caminhoPara(connection.viewer, scene, token, pontos, vista, sentido) : [];
      return caminho.length > 1 ? { caminho } : {};
    };
    if (scene) {
      for (const token of scene.tokens) {
        const view = tokenFor(connection.viewer, scene, token, connection.campanha, vista);
        if (!view) continue;
        const text = JSON.stringify(view);
        seen.set(token.id, text);
        if (connection.vistos.get(token.id) !== text) sendEvent(connection, 'token', { ...view, ...(saltos && saltos.includes(token.id) ? { saltou: true } : caminhoDe(token, 'chegando')) });
      }
    }
    for (const id of connection.vistos.keys()) {
      if (seen.has(id)) continue;
      const token = movimentos && movimentos[id] && scene && scene.tokens.find(item => item.id === id);
      sendEvent(connection, 'token.sumir', { id, ...(token ? caminhoDe(token, 'saindo') : {}) });
    }
    connection.vistos = seen;
    // As luzes dos tokens andam com eles.
    const luzes = scene ? JSON.stringify(lightsFor(connection.viewer, scene)) : '[]';
    if (scene && connection.luzesVistas !== luzes) sendEvent(connection, 'luzes', { cena: scene.id, luzes: JSON.parse(luzes) });
    connection.luzesVistas = luzes;
    // As notas que um token vê aparecem quando ele chega perto (e somem atrás da parede).
    const notas = scene ? JSON.stringify(notasFor(connection.viewer, scene, connection.campanha)) : '[]';
    if (scene && connection.notasVistas !== notas) sendEvent(connection, 'notas', { cena: scene.id, notas: JSON.parse(notas) });
    connection.notasVistas = notas;
    enviarNet(connection, state);
  }
  // As paredes, só as que mudaram para quem recebe: a porta que abre não manda as mil da cena. Mudou mais da metade (o mapa
  // redesenhado): vai a lista toda.
  function diffParedes(connection, scene) {
    const agora = wallsFor(connection.viewer, scene);
    const antes = connection.paredesVistas || new Map();
    const vistas = new Map(agora.map(parede => [parede.id, JSON.stringify(parede)]));
    const por = agora.filter(parede => antes.get(parede.id) !== vistas.get(parede.id));
    const tirar = [...antes.keys()].filter(id => !vistas.has(id));
    connection.paredesVistas = vistas;
    if (!por.length && !tirar.length) return;
    if (por.length + tirar.length > agora.length / 2) return sendEvent(connection, 'paredes', { cena: scene.id, paredes: agora });
    sendEvent(connection, 'paredes.mudou', { cena: scene.id, por, tirar });
  }
  // Depois de cada operação: para cada conexão da campanha, só o que mudou para ela.
  function broadcast(campaignId, effects) {
    const state = tableOf(campaignId).state;
    if (effects.audio) audioFlow.agendar(campaignId);
    for (const connection of connections.values()) {
      if (connection.campanha !== campaignId) continue;
      const { viewer } = connection;
      const lost = connection.cena && !sceneById(state, connection.cena);
      if (lost) connection.cena = null;
      const sceneId = sceneIdOf(connection, state);
      const full = lost || (effects.ativa && !connection.cena) || (effects.cena && effects.cena === sceneId);
      if (full) {
        const scene = sceneById(state, sceneId);
        if (!scene) connection.vistos = new Map();
        sendEvent(connection, 'cena', { cena: scene ? sceneFor(viewer, scene, campaignId, connection) : null });
      } else {
        if (effects.nevoa && effects.nevoa.cena === sceneId) sendEvent(connection, 'nevoa', effects.nevoa);
        if (effects.paredes && effects.paredes === sceneId) diffParedes(connection, sceneById(state, sceneId));
        if (effects.tiles && effects.tiles === sceneId) sendEvent(connection, 'tiles', { cena: sceneId, tiles: tilesFor(viewer, sceneById(state, sceneId), campaignId) });
        if (effects.desenhos && effects.desenhos === sceneId) sendEvent(connection, 'desenhos', { cena: sceneId, desenhos: desenhosFor(viewer, sceneById(state, sceneId)) });
        if (effects.regioes && effects.regioes === sceneId) sendEvent(connection, 'regioes', { cena: sceneId, regioes: regioesFor(viewer, sceneById(state, sceneId)) });
        if (effects.sons && effects.sons === sceneId) sendEvent(connection, 'sons', { cena: sceneId, sons: sonsFor(viewer, sceneById(state, sceneId), campaignId) });
        if (effects.tokens || effects.nevoa || effects.paredes) diffTokens(connection, state, effects.movimentos, effects.saltos);
        else if (effects.net || effects.combate) enviarNet(connection, state);
      }
      if (effects.cenas && isGm(viewer)) sendEvent(connection, 'cenas', { cenas: scenesList(state, campaignId), cenaAtiva: state.cenaAtiva });
      if (effects.combate || ((effects.tokens || effects.nevoa || effects.paredes || full) && state.combate)) sendEvent(connection, 'combate', combatFor(viewer, state, campaignId));
      if (effects.registro && canSeeEntry(viewer, effects.registro)) sendEvent(connection, 'registro', entryFor(viewer, effects.registro));
      // Vários de uma vez (os avisos das regiões num passo).
      for (const entrada of effects.registros || []) if (canSeeEntry(viewer, entrada)) sendEvent(connection, 'registro', entryFor(viewer, entrada));
      // Um cartão que mudou (o ataque resolvido, o desfeito): troca no lugar; quem não tinha, recebe agora.
      if (effects.registroTroca && canSeeEntry(viewer, effects.registroTroca)) sendEvent(connection, 'registro.troca', entryFor(viewer, effects.registroTroca));
      if (effects.registroLimpo) sendEvent(connection, 'registro.limpo', {});
      if (effects.esquecer) sendEvent(connection, 'visao.esquecer', { cena: effects.esquecer });
      if (effects.audio) sendEvent(connection, 'audio', audioFlow.audioFor(viewer, state, campaignId));
      if (effects.npcs && isGm(viewer)) sendEvent(connection, 'npcs', npcsFor(state));
      if (effects.arquiteturas && isGm(viewer)) sendEvent(connection, 'arquiteturas', { arquiteturas: netFlow.arquiteturasFor(state) });
      if (effects.estiloDaMesa) sendEvent(connection, 'estiloDaMesa', { estilo: state.estiloDaMesa || null });
      for (const modulo of modulos) if (modulo.depois) modulo.depois(connection, state, effects);
    }
    if (effects.fichas) sendCards(campaignId);
    // O que os tokens dos jogadores passaram a ver entra no explorado de cada um (a conta roda depois de responder).
    if (effects.tokens || effects.paredes || effects.cena || effects.ativa || effects.esquecer) explorado.conferir(campaignId, effects.movimentos);
  }

  // ---------------- Operações ----------------
  const canControl = (viewer, token) => isGm(viewer) || (Boolean(token.dono) && token.dono === viewer.conta);
  // Veículos (M17): quem está dentro (na ordem), o motorista (o primeiro) e o lugar livre ao lado para descer.
  const ocupantesDe = (scene, veiculo) => (veiculo.veiculo ? veiculo.veiculo.ocupantes.map(id => scene.tokens.find(item => item.id === id)).filter(Boolean) : []);
  const dirige = (viewer, scene, veiculo) => { const motorista = ocupantesDe(scene, veiculo)[0]; return Boolean(motorista) && canControl(viewer, motorista); };
  function tirarDoVeiculo(scene, token) {
    const veiculo = scene.tokens.find(item => item.id === token.dentro);
    if (veiculo && veiculo.veiculo) veiculo.veiculo.ocupantes = veiculo.veiculo.ocupantes.filter(id => id !== token.id);
    delete token.dentro;
  }
  function ladoDoVeiculo(scene, veiculo) {
    const g = scene.grade.tamanho;
    const longe = (veiculo.tamanho || 1) * g * 0.5 + g * 0.5;
    const livres = [0, 90, 180, 270, 45, 135, 225, 315].map(graus => naCena(scene, veiculo.x + Math.cos((graus * Math.PI) / 180) * longe, veiculo.y + Math.sin((graus * Math.PI) / 180) * longe))
      .filter(ponto => !atravessa(scene.paredes || [], veiculo, ponto));
    const ocupado = ponto => scene.tokens.some(item => !item.dentro && item !== veiculo && Math.hypot(item.x - ponto.x, item.y - ponto.y) < g * 0.6);
    return livres.find(ponto => !ocupado(ponto)) || livres[0] || { x: veiculo.x, y: veiculo.y };
  }
  function sceneArg(state, id) {
    const scene = sceneById(state, id ? String(id) : state.cenaAtiva);
    if (!scene) throw fail(404, id ? 'Cena não encontrada.' : 'Abra uma cena antes.');
    return scene;
  }
  function desenhoArg(state, viewer, id) {
    for (const scene of state.cenas) {
      const desenho = (scene.desenhos || []).find(item => item.id === String(id || ''));
      if (!desenho) continue;
      if (!isGm(viewer) && (desenho.escondido || desenho.autor !== viewer.conta)) throw fail(403, 'Esse desenho é de outra pessoa.');
      return { scene, desenho };
    }
    throw fail(404, 'Desenho não encontrado.');
  }
  // Uma forma de região: o retângulo (o canto de cima e o tamanho), o círculo (o meio e o raio) ou o polígono (os pontos,
  // de 3 a 200); buraco tira o pedaço dela da região. Em px da cena.
  function cleanFormaDaRegiao(input) {
    const forma = input && typeof input === 'object' ? input : {};
    const buraco = forma.buraco ? { buraco: true } : {};
    const coord = valor => Math.round(real(valor, -20000, 40000, 0));
    if (forma.tipo === 'retangulo') return { tipo: 'retangulo', x: coord(forma.x), y: coord(forma.y), w: Math.round(real(forma.w, 1, 40000, 100)), h: Math.round(real(forma.h, 1, 40000, 100)), ...buraco };
    if (forma.tipo === 'circulo') return { tipo: 'circulo', x: coord(forma.x), y: coord(forma.y), raio: Math.round(real(forma.raio, 1, 40000, 100)), ...buraco };
    if (forma.tipo === 'poligono') {
      const pontos = (Array.isArray(forma.pontos) ? forma.pontos : []).slice(0, MAX_PONTOS_DA_REGIAO)
        .filter(ponto => Array.isArray(ponto) && Number.isFinite(Number(ponto[0])) && Number.isFinite(Number(ponto[1]))).map(([x, y]) => [coord(x), coord(y)]);
      return pontos.length >= 3 ? { tipo: 'poligono', pontos, ...buraco } : null;
    }
    return null;
  }
  // Uma região conferida (M27): as formas, o nome, se os jogadores a veem, o terreno (× 1 a × 4), o teleporte (o id da
  // região de destino, nesta cena) e o aviso (o texto, para todos ou só o mestre, ao entrar ou ao sair). atual: o que já era.
  function cleanRegiao(input = {}, atual = {}) {
    const formas = input.formas !== undefined ? (Array.isArray(input.formas) ? input.formas : []).slice(0, MAX_FORMAS).map(cleanFormaDaRegiao).filter(Boolean) : atual.formas || [];
    if (!formas.some(forma => !forma.buraco)) throw fail(400, 'A região precisa de uma forma: o retângulo, o círculo ou o polígono.');
    const aviso = input.aviso !== undefined ? input.aviso : atual.aviso;
    const texto = aviso && typeof aviso === 'object' ? block(aviso.texto, 300).trim() : '';
    const teleporte = input.teleporte !== undefined ? input.teleporte : atual.teleporte;
    const leva = input.leva !== undefined ? input.leva : atual.leva;
    return {
      // A escada (M27, onda 5): quem entra vai ao andar dela, no mesmo lugar.
      ...(leva ? { leva: line(leva, 40) } : {}),
      nome: line(input.nome ?? atual.nome, 60), formas, visivel: Boolean(input.visivel ?? atual.visivel), terreno: RG.terrenoDe(input.terreno ?? atual.terreno ?? 1),
      teleporte: teleporte ? line(teleporte, 40) : null,
      aviso: texto ? { texto, quem: aviso.quem === 'mestre' ? 'mestre' : 'todos', quando: aviso.quando === 'sair' ? 'sair' : 'entrar' } : null
    };
  }
  // O destino do teleporte é outra região desta cena.
  function conferirTeleporte(scene, regiao) {
    if (regiao.teleporte && (regiao.teleporte === regiao.id || !(scene.regioes || []).some(outra => outra.id === regiao.teleporte))) throw fail(400, 'O destino do teleporte é outra região desta cena.');
    if (regiao.leva && !AN.existe(scene, regiao.leva)) throw fail(400, 'A escada leva a outro andar desta cena.');
  }
  function regiaoArg(state, id) {
    for (const scene of state.cenas) {
      const regiao = (scene.regioes || []).find(item => item.id === String(id || ''));
      if (regiao) return { scene, regiao };
    }
    throw fail(404, 'Região não encontrada.');
  }
  const formaMovida = (forma, dx, dy) => (forma.tipo === 'poligono' ? { ...forma, pontos: forma.pontos.map(([x, y]) => [x + dx, y + dy]) } : { ...forma, x: forma.x + dx, y: forma.y + dy });
  // Regiões com ids novos (a cena copiada, a importada): o teleporte vai para o novo id do destino. ref: o id de antes.
  function regioesNovas(lista, conferir = item => item) {
    const ids = new Map();
    const novas = [];
    for (const item of Array.isArray(lista) ? lista.slice(0, MAX_REGIOES) : []) {
      if (!item || typeof item !== 'object') continue;
      try {
        const regiao = { ...conferir(item), id: newId() };
        ids.set(String(item.ref ?? item.id ?? ''), regiao.id);
        novas.push(regiao);
      } catch (error) { if (!error.status) throw error; }
    }
    for (const regiao of novas) regiao.teleporte = (regiao.teleporte && ids.get(String(regiao.teleporte))) || null;
    return novas;
  }
  // Um desenho conferido: a forma, o lugar (dentro do mapa e da margem) e as medidas em px da cena. atual: o que já era.
  function cleanDesenho(viewer, scene, input = {}, atual = {}) {
    const tipo = TIPOS_DE_DESENHO.includes(input.tipo) ? input.tipo : atual.tipo;
    if (!tipo) throw fail(400, 'Escolha a forma: círculo, cone, linha, retângulo ou traço livre.');
    const lugar = naCena(scene, numero(input.x, atual.x ?? scene.largura / 2), numero(input.y, atual.y ?? scene.altura / 2));
    const quadrado = (scene.grade && scene.grade.tamanho) || 100;
    const desenho = { tipo, ...lugar, cor: COLOR_RE.test(input.cor || '') ? input.cor : atual.cor || '#ff3158', escondido: isGm(viewer) ? Boolean(input.escondido ?? atual.escondido) : false };
    if (tipo === 'livre') {
      const pontos = (Array.isArray(input.pontos) ? input.pontos : atual.pontos || []).slice(0, MAX_PONTOS)
        .filter(ponto => Array.isArray(ponto) && Number.isFinite(Number(ponto[0])) && Number.isFinite(Number(ponto[1])))
        .map(([x, y]) => [Math.round(real(x, -20000, 40000, 0)), Math.round(real(y, -20000, 40000, 0))]);
      if (pontos.length < 2) throw fail(400, 'O traço precisa de pelo menos dois pontos.');
      return { ...desenho, pontos, espessura: int(input.espessura ?? atual.espessura, 1, 40, 4) };
    }
    if (tipo === 'retangulo') return { ...desenho, w: Math.round(real(input.w ?? atual.w, 1, 20000, quadrado)), h: Math.round(real(input.h ?? atual.h, 1, 20000, quadrado)) };
    const medidas = { dist: Math.round(real(input.dist ?? atual.dist, 1, 20000, quadrado)), angulo: Math.round(real(input.angulo ?? atual.angulo, -720, 720, 0) * 10) / 10 };
    if (tipo === 'cone') medidas.abertura = Math.round(real(input.abertura ?? atual.abertura, 5, 180, 90));
    if (tipo === 'linha') medidas.largura = Math.round(real(input.largura ?? atual.largura, 1, 2000, quadrado));
    return { ...desenho, ...medidas };
  }
  function notaArg(state, id) {
    for (const scene of state.cenas) {
      const nota = (scene.notas || []).find(item => item.id === String(id || ''));
      if (nota) return { scene, nota };
    }
    throw fail(404, 'Nota não encontrada.');
  }
  // O som com lugar: o arquivo (um áudio enviado à mesa), o raio em metros, o volume (o nível do controle, de 0 a 1), se as
  // paredes o seguram (o padrão, como no Foundry), a curva suave, repetir, escondido (não toca) e a faixa de escuridão da
  // cena em que toca. atual: o de antes (editar troca só o que veio).
  function cleanSom(campaignId, input, atual = {}) {
    const de = campo => (input[campo] === undefined ? atual[campo] : input[campo]);
    const midia = String(de('midia') || '');
    if (!createAudio.AUDIO_FILE.test(midia) || !fs.existsSync(path.join(tableDir(campaignId), 'midia', midia))) throw fail(400, 'Escolha o arquivo do som (um áudio enviado à mesa).');
    const faixa = de('escuro') && typeof de('escuro') === 'object' ? de('escuro') : null;
    const ponta = (valor, padrao) => Math.round(real(valor, 0, 1, padrao) * 100) / 100;
    const [min, max] = faixa ? [ponta(faixa.min, 0), ponta(faixa.max, 1)].sort((a, b) => a - b) : [0, 1];
    return {
      id: atual.id || newId(), nome: line(de('nome'), 60), x: Math.round(real(de('x'), -50000, 50000, 0)), y: Math.round(real(de('y'), -50000, 50000, 0)),
      raio: Math.round(real(de('raio'), 0.5, 200, 10) * 10) / 10, midia, volume: Math.round(real(de('volume'), 0, 1, 0.5) * 100) / 100,
      paredes: de('paredes') !== false, suave: de('suave') !== false, repetir: de('repetir') !== false, escondido: Boolean(de('escondido')),
      ...(min > 0 || max < 1 ? { escuro: { min, max } } : {}), ...(atual.importada ? { importada: true } : {})
    };
  }
  function somArg(state, id) {
    for (const scene of state.cenas) {
      const som = (scene.sons || []).find(item => item.id === String(id || ''));
      if (som) return { scene, som };
    }
    throw fail(404, 'Som não encontrado.');
  }
  function lightArg(state, id) {
    for (const scene of state.cenas) {
      const luz = (scene.luzes || []).find(item => item.id === String(id || ''));
      if (luz) return { scene, luz };
    }
    throw fail(404, 'Luz não encontrada.');
  }
  function tileArg(state, id) {
    for (const scene of state.cenas) {
      const tile = (scene.tiles || []).find(item => item.id === String(id || ''));
      if (tile) return { scene, tile };
    }
    throw fail(404, 'Tile não encontrado.');
  }
  function wallArg(state, id) {
    for (const scene of state.cenas) {
      const parede = (scene.paredes || []).find(item => item.id === String(id || ''));
      if (parede) return { scene, parede };
    }
    throw fail(404, 'Parede não encontrada.');
  }
  function tokenArg(state, viewer, id) {
    const found = findToken(state, String(id || ''));
    if (!found.token) throw fail(404, 'Token não encontrado.');
    if (!isGm(viewer) && found.scene.id !== state.cenaAtiva) throw fail(404, 'Token não encontrado.');
    return found;
  }
  // tipo: quadrada ou nenhuma (no Foundry, a cena sem grade: mede em linha reta e não encaixa).
  // metros e unidade: quanto vale um quadrado (2 m nas cenas da mesa; nas arquiteturas da NET, 8 "bit").
  function cleanGrid(input = {}, current = {}) {
    const size = int(input.tamanho ?? current.tamanho, 30, 400, 100);
    const tipo = input.tipo ?? current.tipo;
    return {
      tamanho: size,
      tipo: tipo === 'nenhuma' ? 'nenhuma' : 'quadrada',
      metros: Math.round(real(input.metros ?? current.metros, 0.1, 1000, 2) * 10) / 10,
      unidade: line(input.unidade ?? current.unidade, 8) || 'm',
      visivel: tipo === 'nenhuma' ? false : input.visivel === undefined ? current.visivel !== false : Boolean(input.visivel),
      x: int(input.x ?? current.x, 0, size - 1, 0),
      y: int(input.y ?? current.y, 0, size - 1, 0)
    };
  }
  function mediaArg(campaignId, value, { optional = true } = {}) {
    const name = String(value || '');
    if (!name) { if (optional) return ''; throw fail(400, 'Falta a imagem.'); }
    if (!MEDIA_FILE.test(name) || !fs.existsSync(path.join(tableDir(campaignId), 'midia', name))) throw fail(400, 'Mapa ou imagem não encontrado: envie de novo.');
    return name;
  }
  // A margem em volta do mapa (o padding do Foundry): o token pode ficar ali, fora do mapa, como numa sala de espera.
  const margemDe = scene => scene.margem || { x: 0, y: 0 };
  const cleanMargem = (input = {}) => ({ x: int(input.x, 0, 4000, 0), y: int(input.y, 0, 4000, 0) });
  // Um ponto dentro do mapa ou da margem.
  function naCena(scene, x, y) {
    const margem = margemDe(scene);
    return { x: Math.round(clamp(x, -margem.x, scene.largura + margem.x)), y: Math.round(clamp(y, -margem.y, scene.altura + margem.y)) };
  }
  const numero = (value, fallback) => (value === undefined || value === null || value === '' || !Number.isFinite(Number(value)) ? fallback : Number(value));
  const cleanTile = (campaignId, scene, input) => ({
    id: newId(), midia: mediaArg(campaignId, input.midia, { optional: false }),
    x: Math.round(real(input.x, -scene.largura, scene.largura * 2, 0)), y: Math.round(real(input.y, -scene.altura, scene.altura * 2, 0)),
    largura: Math.round(real(input.largura, 1, 16000, 100)), altura: Math.round(real(input.altura, 1, 16000, 100)),
    rotacao: Math.round(real(input.rotacao, -360, 360, 0)), alpha: Math.round(real(input.alpha, 0, 1, 1) * 100) / 100, escondido: Boolean(input.escondido),
    // Desenhado por cima dos tokens (o telhado, a copa da árvore).
    ...(input.acima ? { acima: true } : {})
  });
  // Paredes e luzes com os números do Foundry, nas coordenadas do mapa. porta: 0 nenhuma, 1 porta, 2 secreta; estado:
  // 0 fechada, 1 aberta, 2 trancada; visao e movimento: 0 não bloqueia, 10 limitada, 20 bloqueia. As luzes ficam
  // guardadas (a visão da mesa ainda não usa alcance nem escuridão).
  const cleanWall = input => ({
    id: newId(), c: (Array.isArray(input.c) ? input.c : []).slice(0, 4).map(value => Math.round(real(value, -50000, 50000, 0))),
    porta: int(input.porta, 0, 2, 0), estado: int(input.estado, 0, 2, 0),
    movimento: int(input.movimento, 0, 30, 20), visao: int(input.visao, 0, 30, 20), luz: int(input.luz, 0, 30, 20),
    ...(input.som !== undefined && input.som !== null ? { som: int(input.som, 0, 30, 20) } : {})
  });
  // A luz da cena: global (a cena toda clara) e a escuridão (de 0, dia, a 1, noite fechada).
  const cleanLuzDaCena = (input = {}, atual = {}) => ({ global: input.global === undefined ? atual.global !== false : Boolean(input.global), escuridao: Math.round(real(input.escuridao ?? atual.escuridao, 0, 1, 0) * 100) / 100 });
  // A luz que o token leva, em metros.
  const cleanLuzDoToken = (input = {}) => ({ claro: Math.round(real(input.claro, 0, 60, 0) * 10) / 10, penumbra: Math.round(real(input.penumbra, 0, 60, 0) * 10) / 10 });
  // A luz do cenário. atual: a de antes (editar troca só o que veio); intensidade, cone e animação, em mesa-luz.js. A treva
  // (a fonte de escuridão, a luz ao contrário do Foundry) é sempre um círculo, sem cor.
  const cleanLight = (input, atual = {}) => {
    const trevas = Boolean(input.trevas);
    return {
      id: newId(), x: Math.round(real(input.x, -50000, 50000, 0)), y: Math.round(real(input.y, -50000, 50000, 0)),
      claro: real(input.claro, 0, 1000, 0), penumbra: real(input.penumbra, 0, 1000, 0), ...LZ.camposDaLuz(input, atual), ...(trevas ? { angulo: 360 } : {}),
      cor: !trevas && COLOR_RE.test(input.cor || '') ? input.cor : null, escondido: Boolean(input.escondido ?? input.escondida), ...(trevas ? { trevas: true } : {})
    };
  };
  // Uma nota no mapa (no Foundry, a nota do diário na cena): o ponto, o título, o texto, a imagem (o handout), o link
  // para uma página da wiki, quem vê e a cor do alfinete. atual: a nota de antes (editar troca só o que veio).
  const MOSTRAR_NOTA = ['mestre', 'vista', 'sempre'];
  function cleanNota(campaignId, input, atual = {}) {
    const midia = input.midia === undefined ? atual.midia || '' : mediaArg(campaignId, input.midia);
    if (midia && !IMAGE_FILE.test(midia)) throw fail(400, 'A imagem da nota é PNG, JPEG, WebP ou SVG.');
    let link = input.link === undefined ? atual.link || '' : line(input.link, 300);
    if (link) {
      const achado = link.match(WIKI_LINK);
      if (!achado) throw fail(400, 'O link é de uma página da wiki: copie o endereço dela (com o #).');
      link = achado[1];
    }
    return {
      id: atual.id || newId(),
      x: Math.round(real(input.x ?? atual.x, -50000, 50000, 0)), y: Math.round(real(input.y ?? atual.y, -50000, 50000, 0)),
      titulo: line(input.titulo ?? atual.titulo, 80) || 'Nota',
      texto: block(input.texto ?? atual.texto ?? '', 4000).trim(),
      midia, link,
      mostrar: MOSTRAR_NOTA.includes(input.mostrar) ? input.mostrar : MOSTRAR_NOTA.includes(atual.mostrar) ? atual.mostrar : 'mestre',
      cor: COLOR_RE.test(input.cor || '') ? input.cor : atual.cor || '#f8ef02',
      diario: input.diario === undefined ? atual.diario || null : diarioDaNota.arg(campaignId, input.diario)
    };
  }
  // Ficha de NPC da wiki pelo nome (o "base" que o cpr-2077 grava no ator do Foundry, ou o nome do token).
  const presetByName = name => { const wanted = plain(name); return wanted ? wikiData().npcs.find(npc => plain(npc.nome) === wanted) || null : null; };

  // ---------------- NPCs do mestre ----------------
  // Além das fichas da wiki (mestre-npcs.js), o mestre faz as dele, ou copia uma da wiki para mudar; a importação traz
  // os atores do Foundry que não são a ficha da wiki sem mudança. Ficam na mesa da campanha (mesa.json), e só o mestre
  // recebe. O token copia a ficha quando entra na cena: mudar a ficha depois não muda o token (como no Foundry).
  // tipo: pessoa, ice (o Black ICE: REZ no HP, SPD no REF, ATK, DEF e PER como perícias) ou veiculo (SDP no HP).
  const npcsOf = state => (Array.isArray(state.npcs) ? state.npcs : (state.npcs = []));
  // A ficha do mestre no formato das da wiki (as perícias com o nome em português e a base).
  function presetDoMestre(npc) {
    const wiki = wikiData();
    return { ...npc, livro: '', pagina: null, proprio: true,
      pericias: npc.pericias.map(item => ({ nome: item.nome, pt: wiki.ptOf ? wiki.ptOf(item.nome) : item.nome, base: item.base })).sort((a, b) => b.base - a.base || a.pt.localeCompare(b.pt, 'pt')) };
  }
  const npcPorId = (state, id) => { const meu = npcsOf(state).find(npc => npc.id === id); return meu ? presetDoMestre(meu) : wikiData().npcs.find(npc => npc.id === id) || null; };
  const npcPorOrigem = (state, origem) => {
    const meu = origem && origem.id ? npcsOf(state).find(npc => npc.origem && npc.origem.id === String(origem.id) && npc.origem.mundo === String(origem.mundo || '')) : null;
    return meu ? presetDoMestre(meu) : null;
  };
  // O que o mestre recebe: a lista (as dele primeiro) e as fichas dele inteiras, para editar.
  const npcsFor = state => ({
    npcs: [...npcsOf(state).map(presetDoMestre), ...wikiData().npcs].map(({ id, nome, grupo, livro, pagina, hp, stats, proprio, tipo }) => ({ id, nome, grupo, livro, pagina, hp, ref: stats.REF, move: stats.MOVE, ...(proprio ? { proprio: true, tipo } : {}) })),
    meusNpcs: npcsOf(state).map(presetDoMestre)
  });
  const cleanOrigem = input => (input && typeof input === 'object' && input.id ? { sistema: 'foundry', mundo: line(input.mundo, 80), id: line(input.id, 40) } : null);
  function cleanNpc(campaignId, input = {}, atual = {}) {
    const wiki = wikiData();
    const nome = line(input.nome ?? atual.nome, 40);
    if (!nome) throw fail(400, 'Dê um nome ao NPC.');
    const lista = (valor, antes) => (Array.isArray(valor) ? valor : Array.isArray(antes) ? antes : []);
    const emIngles = nome => (wiki.enOf && wiki.enOf(nome)) || nome;
    const statsIn = input.stats && typeof input.stats === 'object' ? input.stats : atual.stats || {};
    const pericias = new Map();
    for (const item of lista(input.pericias, atual.pericias).slice(0, 80)) {
      const nomeDela = emIngles(line(item && item.nome, 60));
      const base = int(item && item.base, 0, 99, 0);
      if (nomeDela && base) pericias.set(nomeDela, base);
    }
    const armas = lista(input.armas, atual.armas).filter(arma => arma && line(arma.nome, 80)).slice(0, 12).map(arma => {
      const dano = line(arma.dano, 20);
      if (dano && !DICE_RE.test(dano)) throw fail(400, `O dano de ${line(arma.nome, 80)}: use NdM, como 3d6.`);
      const pericia = emIngles(line(arma.pericia, 60));
      return { nome: line(arma.nome, 80), dano, cdt: int(arma.cdt, 1, 10, 1), pericia, nota: line(arma.nota, 120),
        distancia: arma.distancia === undefined || arma.distancia === null ? !/Melee|Brawling|Martial/i.test(pericia) : Boolean(arma.distancia),
        ...(/^[A-Za-z]{2,30}$/.test(String(arma.classe || '')) ? { classe: String(arma.classe) } : {}) };
    });
    const spIn = input.sp && typeof input.sp === 'object' ? input.sp : atual.sp || {};
    return {
      nome, grupo: line(input.grupo ?? atual.grupo, 40) || 'Meus NPCs', tipo: TIPOS_DE_NPC.includes(input.tipo) ? input.tipo : atual.tipo || 'pessoa',
      hp: int(input.hp ?? atual.hp, 0, 999, 0), stats: Object.fromEntries(STAT_ORDER.map(stat => [stat, int(statsIn[stat], 0, 99, 0)])),
      pericias: [...pericias].map(([nomeDela, base]) => ({ nome: nomeDela, base })), armas, sp: { cabeca: int(spIn.cabeca, 0, 99, 0), corpo: int(spIn.corpo, 0, 99, 0) },
      notas: block(input.notas ?? atual.notas ?? '', 4000).trim(),
      midia: input.midia !== undefined ? mediaArg(campaignId, input.midia) : atual.midia || '',
      // O veículo (M17): quantos cabem dentro.
      ...((TIPOS_DE_NPC.includes(input.tipo) ? input.tipo : atual.tipo) === 'veiculo' ? { assentos: int(input.assentos ?? atual.assentos, 1, 30, 2) } : {})
    };
  }
  // Um token novo: de um personagem da campanha, de uma ficha de NPC da wiki ou livre (com imagem e HP, se vierem).
  // fallback: na importação, personagem ou ficha que não existe vira token livre em vez de erro.
  function buildToken(scene, campaignId, input, { fallback = false } = {}) {
    const base = {
      id: newId(), ...naCena(scene, numero(input.x, scene.largura / 2), numero(input.y, scene.altura / 2)),
      tamanho: int(input.tamanho, 1, 4, 1), escondido: Boolean(input.escondido), notas: '', midia: input.midia ? mediaArg(campaignId, input.midia) : '',
      alcance: Math.round(real(numero(input.alcance, ALCANCE_PADRAO), 0, 1000, ALCANCE_PADRAO)), luz: cleanLuzDoToken(input.luz)
    };
    mudarVisao(base, input.visao);
    if (input.personagem) {
      const doc = readCharacter(campaignId, String(input.personagem));
      if (doc) {
        if (scene.tokens.some(item => item.personagem === doc.id)) throw fail(409, `${line(doc.nome, 80) || 'Esse personagem'} já está nesta cena.`);
        const sheet = sheetOf(doc);
        return { ...base, midia: '', tipo: 'pj', nome: line(doc.nome, 40) || 'Personagem', personagem: doc.id, dono: doc.dono || null, imagem: portraitOf(doc), cor: colorOfAccount(doc.dono, campaignId), ref: sheet.stats.REF ?? null, move: sheet.stats.MOVE ?? null, ...combatFields(doc) };
      }
      if (!fallback) throw fail(404, 'Personagem não encontrado nesta campanha.');
    }
    // A ficha: do mestre ou da wiki pelo id; na importação, a do ator que veio do Foundry, ou a da wiki pelo nome.
    const { state } = tableOf(campaignId);
    const preset = input.npc ? npcPorId(state, String(input.npc)) : (input.npcOrigem && npcPorOrigem(state, input.npcOrigem)) || (input.npcNome ? presetByName(input.npcNome) : null);
    if (input.npc && !preset && !fallback) throw fail(404, 'Ficha de NPC não encontrada.');
    if (preset) {
      const nome = input.nome ? line(input.nome, 40) : createGestos.nomeNumerado(scene.tokens, preset.nome);
      // A armadura da ficha do livro ("SP 7 na cabeça e no corpo"; a do mestre já vem em números) e as armas com a
      // classe (a linha da DV por alcance). NPC não conta bala.
      const armas = preset.armas.map((arma, index) => {
        const distancia = typeof arma.distancia === 'boolean' ? arma.distancia : !/Melee|Brawling|Martial/i.test(arma.pericia);
        return K.comPerfil({ id: `npc:${index}`, nome: arma.nome, dano: arma.dano, cdt: arma.cdt, pericia: arma.pericia, nota: arma.nota,
          distancia, classe: R.classeDaArma({ classe: arma.classe, nome: arma.nome, pericia: arma.pericia, distancia }), pente: null }, wikiData().armas2077);
      });
      const sp = preset.proprio ? { cabeca: { atual: preset.sp.cabeca, max: preset.sp.cabeca }, corpo: { atual: preset.sp.corpo, max: preset.sp.corpo } } : R.spDaFicha(preset.armadura);
      const midia = base.midia || (preset.midia && fs.existsSync(path.join(tableDir(campaignId), 'midia', preset.midia)) ? preset.midia : '');
      const veiculo = preset.tipo === 'veiculo' ? { veiculo: { assentos: preset.assentos || 2, ocupantes: [] }, tamanho: input.tamanho ? base.tamanho : 2 } : {};
      return { ...base, ...veiculo, midia, notas: preset.proprio ? preset.notas : '', tipo: 'npc', nome, npc: preset.id, dono: null, imagem: '', cor: '#ff3158', hp: { atual: preset.hp, max: preset.hp }, ref: preset.stats.REF, move: preset.stats.MOVE, stats: preset.stats, pericias: preset.pericias,
        armas, sp, lesoes: [], deathSave: 0, morto: false };
    }
    const livre = input.livre && typeof input.livre === 'object' ? input.livre : input;
    const hp = int(livre.hp, 0, 999, 0);
    return { ...base, tipo: 'livre', nome: line(livre.nome, 40) || 'Token', dono: null, imagem: '', cor: COLOR_RE.test(livre.cor || '') ? livre.cor : '#a9aeaa', hp: hp ? { atual: hp, max: hp } : null, ref: int(livre.ref, 0, 20, 0), move: livre.move ? int(livre.move, 0, 20, 0) : null,
      armas: [], sp: { cabeca: { atual: 0, max: 0 }, corpo: { atual: 0, max: 0 } }, lesoes: [], deathSave: 0, morto: false };
  }
  // Na importação, como o token estava no Foundry: o HP que faltava, o morto e a nota do token livre. O personagem não:
  // vale a ficha dele.
  function comoEstava(token, input) {
    if (token.tipo === 'pj') return token;
    if (token.hp && input.hpAtual !== undefined) token.hp = { ...token.hp, atual: int(input.hpAtual, 0, token.hp.max, token.hp.max) };
    if (input.morto) token.morto = true;
    if (token.tipo === 'livre' && input.notas) token.notas = block(input.notas, 4000).trim();
    return token;
  }
  // A dona da ficha (a mesa nova, parte 2). Com a mesa da campanha na wiki, é a ficha viva (ficha-viva.js), e tudo o que
  // muda aqui grava nela. Com a mesa no Foundry (a campanha ligada a um mundo, ou o personagem já importado), aqui só se
  // prepara: pôr o personagem numa cena não o põe em jogo, e nada volta para a ficha.
  const mesaNaWiki = campaignId => Boolean(campaigns.mesaNaWiki && campaigns.mesaNaWiki(campaignId));
  const doFoundry = (campaignId, doc) => !mesaNaWiki(campaignId)
    && Boolean((campaigns.get && (campaigns.get(campaignId) || {}).mundo) || [doc.foundry, doc.foundry14].some(link => link && link.importado));
  // O personagem de um token entra em jogo: a ficha da criação vira a ficha viva, e os tokens dele pegam a ficha nova. Sem
  // a ficha pronta, ele fica na cena como está e continua no criador.
  async function entrarEmJogo(campaignId, personagem) {
    if (!updateCharacter) return;
    await gravando(personagem, () => updateCharacter(personagem, () => ({ status: 200 }), { jogar: true }));
    const doc = readCharacter(campaignId, personagem);
    if (doc && characterGame.viva(doc)) refreshTokensOf(campaignId, doc);
  }
  // O que mudou num personagem vai para a ficha dele, pela fila do api-personagens.js (a ficha viva, ou o doc.jogo). Os
  // NPCs e os tokens livres guardam no próprio token (quem chama já mudou o token).
  // writing: a conferência das fichas pula quem está sendo gravado (senão leria a ficha de antes e voltaria o token).
  const writing = new Map();
  async function gravando(personagem, fn) {
    writing.set(personagem, (writing.get(personagem) || 0) + 1);
    try { return await fn(); } finally {
      const left = writing.get(personagem) - 1;
      if (left > 0) writing.set(personagem, left); else writing.delete(personagem);
    }
  }
  async function writeSheet(campaignId, token, mudancas) {
    if (token.tipo !== 'pj' || !updateCharacter) return;
    await gravando(token.personagem, async () => {
      const done = await updateCharacter(token.personagem, doc => {
        if ((doc.campanha || campaigns.first) !== campaignId) return { status: 404, data: { erro: 'Personagem de outra campanha.' } };
        if (doFoundry(campaignId, doc) || (mesaNaWiki(campaignId) && !characterGame.viva(doc))) return { status: 409, quieto: true };
        characterGame.gravar(doc, mudancas);
        return null;
      }, { jogar: true });
      if (done && done.status && !done.quieto) console.error(`Mesa: a ficha de ${token.nome} não foi gravada (${done.data && done.data.erro}).`);
    });
  }
  // Uma mudança que parte da ficha gravada (não da cópia no token): o ajuste do mestre, o uso de um item, a recarga.
  // conta(doc) devolve { mudancas, ... } ou { erro }; o erro volta para quem pediu. Depois, os tokens do personagem
  // pegam a ficha nova.
  async function writeCharacter(campaignId, personagem, conta) {
    if (!updateCharacter) throw fail(409, 'A ficha dos personagens não está ligada a esta mesa.');
    const feito = await gravando(personagem, async () => {
      let resultado = null;
      const done = await updateCharacter(personagem, doc => {
        if ((doc.campanha || campaigns.first) !== campaignId) return { status: 404, data: { erro: 'Personagem não encontrado nesta campanha.' } };
        if (doFoundry(campaignId, doc)) return { status: 409, data: { erro: 'A mesa desta campanha é no Foundry: aqui a cena só se prepara, e a ficha se muda lá. Para jogar por aqui, o mestre passa a mesa da campanha para a wiki no painel Campanhas.' } };
        if (mesaNaWiki(campaignId) && !characterGame.viva(doc)) return { status: 409, data: { erro: `${line(doc.nome, 80) || 'Este personagem'} ainda não tem a ficha pronta: abra no criador e deixe salvar.` } };
        resultado = conta(doc);
        if (resultado.erro) return { status: resultado.status || 400, data: { erro: resultado.erro } };
        characterGame.gravar(doc, resultado.mudancas);
        return null;
      }, { jogar: true });
      if (done && done.status) throw fail(done.status, (done.data && done.data.erro) || 'A ficha não foi gravada.');
      return { ...resultado, doc: done.doc };
    });
    refreshTokensOf(campaignId, feito.doc);
    return feito;
  }
  function refreshTokensOf(campaignId, doc) {
    let changed = false;
    for (const scene of tableOf(campaignId).state.cenas) {
      for (const token of scene.tokens) {
        if (token.tipo !== 'pj' || token.personagem !== doc.id) continue;
        Object.assign(token, combatFields(doc), { imagem: portraitOf(doc), dono: doc.dono || null });
        changed = true;
      }
    }
    return changed;
  }
  // O personagem pelo id, só se for da campanha (e, para o jogador, só se for dele).
  function characterArg(campaignId, viewer, id) {
    const doc = readCharacter(campaignId, String(id || ''));
    if (!doc) throw fail(404, 'Personagem não encontrado nesta campanha.');
    if (!isGm(viewer) && !(doc.dono && doc.dono === viewer.conta)) throw fail(403, 'Esse personagem é de outro jogador.');
    return doc;
  }
  // De quem é a arte do pedido: a chave dela (chaveDaArte).
  function arteArg(state, viewer, body, campaignId) {
    if (body.personagem) return `pj:${characterArg(campaignId, viewer, body.personagem).id}`;
    if (!isGm(viewer)) throw fail(403, 'Só o mestre.');
    const npc = npcPorId(state, String(body.npc || ''));
    if (!npc) throw fail(404, 'Ficha de NPC não encontrada.');
    return `npc:${npc.id}`;
  }
  function addEntry(state, entry) {
    const full = { id: newId(), quando: new Date().toISOString(), secreta: false, ...entry };
    state.registro.push(full);
    if (state.registro.length > MAX_LOG) state.registro.splice(0, state.registro.length - MAX_LOG);
    return full;
  }
  const authorOf = (viewer, color) => ({ nome: viewer.nome, papel: viewer.papel, conta: viewer.conta, cor: color });
  const systemEntry = (state, texto) => addEntry(state, { tipo: 'sistema', autor: { nome: 'Mesa', papel: 'sistema', conta: null, cor: '#a9aeaa' }, texto });

  // REF de quem rola a iniciativa: a ficha de agora (personagem), a ficha do livro (NPC) ou o que o mestre pôs.
  // O REF da iniciativa, com a penalidade de 1 hora do Black ICE (o Liche; mesa-netrun.js).
  const refOf = (campaignId, token) => N.comPenalidades({ REF: refDaFicha(campaignId, token) }, token.penalidadesNet).REF;
  function refDaFicha(campaignId, token) {
    if (token.tipo === 'pj') {
      const doc = readCharacter(campaignId, token.personagem);
      const ref = doc ? sheetOf(doc).stats.REF : undefined;
      return Number.isFinite(ref) ? ref : Number(token.ref) || 0;
    }
    if (token.tipo === 'npc') return Number(token.stats && token.stats.REF) || 0;
    return Number(token.ref) || 0;
  }
  // Iniciativa = REF + 1d10, em ordem decrescente; empates rolam de novo (RED p. 168).
  function sortInitiative(list) {
    const groups = new Map();
    for (const entry of list) groups.set(entry.iniciativa, [...(groups.get(entry.iniciativa) || []), entry]);
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      for (let tries = 0; tries < 20 && new Set(group.map(entry => entry.desempate)).size < group.length; tries += 1) {
        for (const entry of group) entry.desempate = die(10);
      }
    }
    list.sort((a, b) => b.iniciativa - a.iniciativa || (b.desempate || 0) - (a.desempate || 0));
  }
  function rollInitiative(campaignId, token) {
    const ref = refOf(campaignId, token);
    const dado = die(10);
    return { token: token.id, iniciativa: ref + dado, ref, dado, desempate: 0 };
  }
  // Mexer na ordem sem trocar de quem é a vez.
  function keepTurn(combat, change) {
    const current = combat.ordem[combat.vez] && combat.ordem[combat.vez].token;
    change();
    const index = combat.ordem.findIndex(entry => entry.token === current);
    combat.vez = index >= 0 ? index : clamp(combat.vez, 0, Math.max(0, combat.ordem.length - 1));
  }
  function dropFromCombat(state, tokenId) {
    const combat = state.combate;
    if (!combat || !combat.ordem.some(entry => entry.token === tokenId)) return false;
    const index = combat.ordem.findIndex(entry => entry.token === tokenId);
    combat.ordem.splice(index, 1);
    if (index < combat.vez) combat.vez -= 1;
    if (combat.vez >= combat.ordem.length) combat.vez = 0;
    if (!combat.ordem.length) state.combate = null;
    return true;
  }

  // Quem rola: o token (o mestre, qualquer um; o jogador, o dele) ou um personagem dele sem token na cena.
  function rollSource(state, viewer, campaignId, body) {
    if (body.token) {
      const { token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Você só rola pelo seu token.');
      // O agarrão tira 2 de tudo (o teste pelo token).
      const agarrao = token.agarrao ? token.agarrao.papel : null;
      if (token.tipo === 'npc') return { nome: token.nome, tipo: 'npc', stats: token.stats || {}, pericias: token.pericias || [], hp: token.hp, agarrao };
      const doc = token.tipo === 'pj' ? readCharacter(campaignId, token.personagem) : null;
      return { nome: token.nome, tipo: token.tipo, sheet: doc ? sheetOf(doc) : null, hp: token.hp, agarrao };
    }
    if (body.personagem) {
      const doc = readCharacter(campaignId, String(body.personagem));
      if (!doc || (!isGm(viewer) && doc.dono !== viewer.conta)) throw fail(404, 'Personagem não encontrado.');
      const sheet = sheetOf(doc);
      return { nome: line(doc.nome, 80) || 'Personagem', tipo: 'pj', sheet, hp: sheet.hp };
    }
    return null;
  }
  // Teste do RED: STAT + perícia + 1d10. 10 natural rola mais 1d10 e soma; 1 natural rola mais 1d10 e subtrai, uma
  // vez só (p. 130). Gravemente Ferido tira 2 de tudo; Mortalmente Ferido, 4.
  function skillCheck(viewer, source, body) {
    const wiki = wikiData();
    const parts = [];
    let label;
    const statName = String(body.stat || '').toUpperCase();
    if (source && body.pericia) {
      const en = String(body.pericia);
      if (source.tipo === 'npc') {
        const skill = source.pericias.find(item => item.nome === en);
        if (!skill) throw fail(400, 'Essa ficha não tem essa perícia.');
        parts.push({ rotulo: `${skill.pt} (base)`, valor: skill.base });
        label = skill.pt;
      } else {
        const sheet = source.sheet || { stats: {}, pericias: [] };
        const skill = sheet.pericias.find(item => item.nome === en);
        const stat = (skill && skill.stat) || (wiki.skills.get(en) || {}).stat || '';
        if (!stat) throw fail(400, 'Perícia desconhecida.');
        label = skill ? skill.pt : wiki.ptOf ? wiki.ptOf(en) : en;
        parts.push({ rotulo: stat, valor: sheet.stats[stat] || 0 }, { rotulo: label, valor: skill ? skill.nivel : 0 });
      }
    } else if (source && STATS.has(statName)) {
      const value = source.tipo === 'npc' ? source.stats[statName] : source.sheet ? source.sheet.stats[statName] : 0;
      parts.push({ rotulo: statName, valor: Number(value) || 0 });
      label = statName;
    } else {
      label = line(body.rotulo, 60) || 'Teste';
      if (isGm(viewer) && body.base !== undefined) parts.push({ rotulo: 'Base', valor: int(body.base, -20, 50, 0) });
    }
    const wound = source && woundState(source.hp);
    if (woundPenalty(wound)) parts.push({ rotulo: wound, valor: woundPenalty(wound) });
    if (source && source.agarrao) parts.push({ rotulo: source.agarrao === 'agarrando' ? 'Agarrando' : 'Agarrado', valor: R.AGARRAO.penalidade });
    const mod = int(body.mod, -30, 30, 0);
    if (mod) parts.push({ rotulo: 'Modificador', valor: mod });
    const first = die(10);
    const extra = first === 10 ? die(10) : first === 1 ? -die(10) : 0;
    return { tipo: 'teste', rotulo: label, partes: parts, dado: first, extra, critico: first === 10 ? 'sucesso' : first === 1 ? 'falha' : null, total: parts.reduce((sum, part) => sum + part.valor, 0) + first + extra };
  }
  // Dados livres (o dano, quase sempre). Dois ou mais 6 nos dados de dano de um ataque: lesão crítica (p. 187).
  function freeRoll(body) {
    const match = String(body.expressao || '').match(DICE_RE);
    if (!match) throw fail(400, 'Use o formato NdM, como 3d6 ou 1d10+2.');
    const count = Number(match[1]);
    const faces = Number(match[2]);
    if (count < 1 || count > 20 || faces < 2 || faces > 100) throw fail(400, 'De 1 a 20 dados, de 2 a 100 faces.');
    const bonus = (match[3] === '-' ? -1 : 1) * Number(match[4] || 0) + int(body.mod, -30, 30, 0);
    const dados = pool(count, faces);
    const sixes = faces === 6 ? dados.filter(value => value === 6).length : 0;
    return { tipo: 'dados', rotulo: `${count}d${faces}${bonus ? `${bonus > 0 ? '+' : ''}${bonus}` : ''}`, dados, bonus, total: dados.reduce((sum, value) => sum + value, 0) + bonus, ...(faces === 6 && count >= 2 ? { lesao: sixes >= 2 } : {}) };
  }
  // Reconhecimento (a wiki, Reputação, p. 193): ao conhecer alguém, 1d10 abaixo do nível de Reputação (a má fama pelo
  // tamanho; o empate falha). A Reputação vem da ficha de jogo (o personagem) ou do token (o NPC, que o mestre anota).
  function recognition(state, viewer, campaignId, body) {
    if (!body.token) throw fail(400, 'Role o Reconhecimento pelo token.');
    const { token } = tokenArg(state, viewer, body.token);
    if (!canControl(viewer, token)) throw fail(403, 'Você só rola pelo seu token.');
    const doc = token.tipo === 'pj' ? readCharacter(campaignId, token.personagem) : null;
    const reputacao = doc ? Number(characterGame.ficha(doc, catalog()).reputacao) || 0 : Number(token.reputacao) || 0;
    const dado = die(10);
    return { tipo: 'reconhecimento', rotulo: 'Reconhecimento', dados: [dado], total: dado, reputacao, reconhecido: R.reconhecido(dado, reputacao) };
  }
  function criticalInjury(body) {
    const head = body.local === 'cabeca';
    const rows = head ? wikiData().critHead : wikiData().critBody;
    const dados = pool(2, 6);
    const total = dados[0] + dados[1];
    const row = rows.find(item => item[0] === total);
    return { tipo: 'lesao', rotulo: `Lesão crítica (${head ? 'cabeça' : 'corpo'})`, dados, total, lesao: row ? { nome: row[1], efeito: row[2], correcao: row[3], tratamento: row[4] } : null };
  }

  // A recarga do personagem: a munição sai da caixa da ficha (personagem-jogo.js).
  async function recarregar(campaignId, personagem, arma, municao) {
    const feito = await writeCharacter(campaignId, personagem, doc => characterGame.recarga(doc, catalog(), arma, municao));
    return { arma: feito.arma, municao: feito.municao, entrou: feito.entrou, sobra: feito.sobra };
  }
  // O texto do registro quando o mestre muda um número da ficha.
  const NOME_DO_CAMPO = { dinheiro: 'Dinheiro', ip: 'Pontos de Melhoria', reputacao: 'Reputação', humanidade: 'Humanidade' };
  const comSinal = n => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
  function textoDoAjuste(nome, campo, feito) {
    const motivo = (feito.mudancas.extrato[feito.mudancas.extrato.length - 1] || {}).motivo;
    const diferenca = feito.depois - feito.antes;
    const humanidade = campo === 'humanidade' ? characterGame.ficha(feito.doc).humanidade : null;
    const agora = campo === 'dinheiro' ? `${feito.depois.toLocaleString('pt-BR')}eb` : humanidade ? `${humanidade.atual}/${humanidade.max} (EMP ${Math.max(0, Math.floor(humanidade.atual / 10))})` : String(feito.depois);
    return `${nome}: ${NOME_DO_CAMPO[campo]} ${comSinal(diferenca)}${campo === 'dinheiro' ? 'eb' : ''}${motivo ? ` (${motivo})` : ''}. Agora: ${agora}.`;
  }

  const combatFlow = createCombat({
    prazo: prazoDefesa, die, pool, newId, fail, int, line, isGm, canControl, tokenArg, sceneById, tokenFor, readCharacter, sheetOf, writeSheet, recarregar,
    addEntry, systemEntry, authorOf, entryFor, canSeeEntry, connections, sendEvent, broadcast, save, tableOf,
    regras: () => wikiData().regras, ptOf: en => (wikiData().ptOf ? wikiData().ptOf(en) : en),
    critTables: () => ({ corpo: wikiData().critBody, cabeca: wikiData().critHead })
  });
  // O ponto de acesso que o jogador vê: a névoa não cobre e, com a visão ligada, um token dele vê o ponto (como as notas).
  const vePonto = (viewer, cena, ponto) => {
    const scene = AN.doAndar(cena, AN.andarDe(cena, ponto));
    return fogShows(scene, ponto.x, ponto.y) && (!scene.visao || pontoVisto(olhosDe(viewer, scene), ponto, scene.paredes || [], ambienteDe(viewer, scene)));
  };
  const netFlow = createNet({
    fail, int, line, block, newId, pool, isGm, canControl, tokenArg, sceneArg, naCena, writeSheet, addEntry, authorOf, atravessa, vePonto, enxerga: V.enxerga,
    prazo: prazoDefesa, tableOf, save, broadcast: (campaignId, effects) => broadcast(campaignId, effects), ajuda: combatFlow.ajuda, distanciaAoPonto: (scene, token, ponto) => combatFlow.ajuda.distancia(scene, token, ponto),
    // O arquivo do Eye-Dee no diário (o módulo do diário vem depois: a chamada é na hora da operação).
    arquivoNoDiario: (...args) => { const daNet = modulos.map(modulo => modulo.daNet).find(Boolean); return daNet ? daNet.arquivo(...args) : null; }
  });
  const lutaFlow = createLuta({
    fail, int, isGm, canControl, tokenArg, tokenFor, writeSheet, addEntry, authorOf, ajuda: combatFlow.ajuda,
    critTables: () => ({ corpo: wikiData().critBody, cabeca: wikiData().critHead })
  });
  const audioFlow = createAudio({
    newId, fail, int, line, real, isGm, random, tableOf, save, broadcast, buscarTitulo: tituloDoYoutube,
    conectados: campaignId => [...connections.values()].filter(connection => connection.campanha === campaignId).map(connection => connection.viewer), mediaUrl, mediaExists: (campaignId, name) => fs.existsSync(path.join(tableDir(campaignId), 'midia', name))
  });

  // Os módulos: o contexto é o mesmo para todos.
  //   operations: { 'itens.pegar': { mestre, local, run({ state, viewer, body, campaignId, connection, table, color }) } };
  //   estado(connection, state): o que entra no evento "estado" de quem conecta (já filtrado para ele);
  //   depois(connection, state, effects): depois de cada operação, o que mandar a esta conexão (com o sendEvent);
  //   antes({ state, viewer, body, campaignId }): antes de cada operação: pode recusar (com o fail) e pode devolver uma
  //   função, que recebe os efeitos quando a operação termina.
  const modulos = MODULOS.map(criar => criar({
    dataDir, charactersDir, wikiDir, campaigns, updateCharacter, random, die, pool, newId, fail, int, real, line, block,
    isGm, canControl, tokenArg, sceneArg, naCena, sceneById, sceneIdOf, tokenFor, buildToken, fogShows, vePonto, olhosDe, ambienteDe,
    readCharacter, readCharacters, sheetOf, combatFields, catalog, writeSheet, writeCharacter, refreshTokensOf, characterArg, gravando, fichas,
    addEntry, systemEntry, authorOf, canSeeEntry, connections, sendEvent, sendCards, broadcast, save, tableOf, mediaArg, mediaUrl, idFor, wikiData, cleanNpc,
    ajuda: combatFlow.ajuda, combate: { keepTurn, sortInitiative }, operacoes: () => OPERATIONS, V, R, gravarJa: campaignId => flushTable(tableOf(campaignId)), ajusteDoDinheiro: (doc, delta, motivo) => characterGame.ajuste(doc, 'dinheiro', { delta, motivo })
  }));
  // A conexão que mudou de cena sozinha (o mestre olhando outra) recebe o que os módulos mostram nela.
  const enviarModulos = (connection, state) => { for (const modulo of modulos) if (modulo.enviar) modulo.enviar(connection, state); };
  const diarioDaNota = modulos.map(modulo => modulo.daNota).find(Boolean);

  // ---------------- Copiar para outra campanha (a onda 4 da rodada 2) ----------------
  // Uma cópia independente: ids novos, nenhuma ligação com a original (copiadaDe só informa) e o estado de jogo zerado.
  // Ficam na campanha de origem: os personagens dos jogadores, o explorado, os desenhos dos jogadores e o que os
  // personagens largaram no chão. As imagens vão em bytes: o nome é o hash do conteúdo, e a da campanha de origem não abre
  // na outra (a mídia é servida pela campanha). Só o mestre, e só para uma campanha dele.
  function destinoDaCopia(identity, campaignId, para) {
    const destino = campaignFor(identity, para);
    if (!destino || destino === campaignId) throw fail(404, 'Escolha outra campanha sua para a cópia.');
    return destino;
  }
  // Os arquivos que a outra campanha ainda não tem: primeiro num temporário (o .envio-*.tmp que a mesa limpa), depois o
  // nome certo, para a cópia que cai no meio não deixar um arquivo pela metade.
  async function copiarMidias(de, para, nomes) {
    const origem = path.join(tableDir(de), 'midia');
    const pasta = path.join(tableDir(para), 'midia');
    const faltam = [...new Set(nomes.filter(nome => nome && MEDIA_FILE.test(nome)))]
      .filter(nome => !fs.existsSync(path.join(pasta, nome)) && fs.existsSync(path.join(origem, nome)));
    const bytes = faltam.reduce((soma, nome) => soma + fs.statSync(path.join(origem, nome)).size, 0);
    if (bytes && !espacoPara(bytes)) throw fail(507, 'O servidor está sem espaço em disco para as imagens da cópia.');
    await fs.promises.mkdir(pasta, { recursive: true });
    for (const nome of faltam) {
      const temporario = path.join(pasta, `.envio-${newId()}.tmp`);
      await fs.promises.copyFile(path.join(origem, nome), temporario);
      await fs.promises.rename(temporario, path.join(pasta, nome));
    }
  }
  // A ficha de NPC do mestre na outra campanha: a cópia que já foi antes (pela mesma ficha) serve; senão, uma nova.
  function npcNoDestino(npc, de, destino) {
    const lista = npcsOf(tableOf(destino).state);
    const antes = lista.find(item => item.copiadoDe && item.copiadoDe.campanha === de && item.copiadoDe.npc === npc.id);
    if (antes) return antes;
    if (lista.length >= MAX_NPCS) throw fail(400, `A outra campanha já tem ${MAX_NPCS} NPCs: apague um lá antes.`);
    const { origem, copiadoDe, ...resto } = JSON.parse(JSON.stringify(npc));
    const copia = { ...resto, id: `meu:${newId()}`, copiadoDe: { campanha: de, npc: npc.id } };
    lista.push(copia);
    return copia;
  }
  const folhasDosNpcs = (state, ids) => ids.map(id => (state.artes[`npc:${id}`] || {}).folha);
  function copiarArtes(state, destino, ids, npcs) {
    for (const id of ids) {
      const arte = state.artes[`npc:${id}`];
      const chave = `npc:${npcs.get(id) || id}`;
      if (arte && !destino.artes[chave]) destino.artes[chave] = JSON.parse(JSON.stringify(arte));
    }
  }
  // O token como no começo: o HP e a armadura cheios, vivo, de pé, sem lesão, condição, agarrão, supressão nem conexão.
  function tokenZerado(token, npcs) {
    const copia = JSON.parse(JSON.stringify(token));
    copia.id = newId();
    if (copia.hp) copia.hp.atual = copia.hp.max;
    if (copia.sp) for (const local of Object.keys(copia.sp)) if (copia.sp[local]) copia.sp[local].atual = copia.sp[local].max;
    Object.assign(copia, { lesoes: [], deathSave: 0, morto: false });
    for (const campo of ['agarrao', 'suprimido', 'condicoes', 'caido', 'saqueado', 'netConexao', 'anda', 'vx', 'vy']) delete copia[campo];
    if (copia.veiculo) copia.veiculo.ocupantes = [];
    if (copia.banca) copia.banca.propostas = [];
    if (copia.npc && npcs.has(copia.npc)) copia.npc = npcs.get(copia.npc);
    return copia;
  }
  // A cena copiada e o que ficou de fora (para o aviso do mestre).
  function copiaDaCena(scene, de, npcs) {
    const fora = { personagens: 0, musica: 0, net: 0, diario: 0 };
    const original = JSON.parse(JSON.stringify(scene));
    const novos = lista => (Array.isArray(lista) ? lista : []).map(item => ({ ...item, id: newId() }));
    const { origem, fixada, netrun, copiadaDe, ...resto } = original;
    const copia = { ...resto, id: newId(), copiadaDe: { campanha: de, cena: scene.id } };
    copia.nevoa = { ativa: Boolean(original.nevoa && original.nevoa.ativa), tracos: [] };
    fora.personagens = (original.tokens || []).filter(token => token.tipo === 'pj').length;
    copia.tokens = (original.tokens || []).filter(token => token.tipo !== 'pj').map(token => tokenZerado(token, npcs));
    copia.tiles = novos(original.tiles);
    copia.paredes = novos(original.paredes);
    copia.luzes = novos(original.luzes);
    copia.sons = novos(original.sons);
    fora.diario = (original.notas || []).filter(nota => nota.diario).length;
    copia.notas = novos(original.notas).map(nota => ({ ...nota, diario: null }));
    copia.desenhos = novos((original.desenhos || []).filter(desenho => !desenho.autor && !desenho.nuvem));
    copia.regioes = regioesNovas(original.regioes);
    copia.itens = (Array.isArray(original.itens) ? original.itens : [])
      .map(monte => ({ ...monte, id: newId(), itens: (monte.itens || []).filter(item => !item.de).map(item => ({ ...item, id: newId() })) }))
      .filter(monte => monte.tipo === 'recipiente' || monte.itens.length || monte.eb);
    fora.net = (original.pontosNet || []).length;
    copia.pontosNet = [];
    fora.musica = original.musica ? 1 : 0;
    copia.musica = null;
    return { copia, fora };
  }
  const midiasDaCena = scene => [scene.imagem, scene.miniatura && scene.miniatura.midia, ...(scene.andares || []).map(andar => andar.imagem), ...(scene.tiles || []).map(tile => tile.midia),
    ...(scene.tokens || []).map(token => token.midia), ...(scene.notas || []).map(nota => nota.midia), ...(scene.sons || []).map(som => som.midia)];

  // Os traços da névoa dos outros andares (na cena de um andar só, nenhum).
  const tracosDosOutros = (scene, andar) => (AN.varios(scene) ? ((scene.nevoa && scene.nevoa.tracos) || []).filter(traco => AN.andarDe(scene, traco) !== AN.conferir(scene, andar)) : []);
  // Um andar conferido (M27, onda 5): o nome, o mapa (o do primeiro é o da cena) e os que aparecem por baixo dele.
  function cleanAndar(campaignId, input = {}, atual = {}) {
    const ve = input.ve !== undefined ? input.ve : atual.ve;
    return {
      id: atual.id || newId(), nome: line(input.nome ?? atual.nome, 40) || 'Andar',
      imagem: input.imagem !== undefined ? mediaArg(campaignId, input.imagem) : atual.imagem || null,
      ve: (Array.isArray(ve) ? ve : []).map(id => line(id, 40)).filter(Boolean).slice(0, AN.MAX_ANDARES)
    };
  }
  // Os andares que vêm na cena importada e o andar de cada coisa dela (o que veio sem andar, ou com um que não veio, fica
  // no primeiro).
  function andaresImportados(campaignId, input) {
    const lista = (Array.isArray(input.andares) ? input.andares : []).filter(andar => andar && typeof andar === 'object' && andar.id).slice(0, AN.MAX_ANDARES);
    if (lista.length < 2) return {};
    const andares = lista.map((andar, i) => ({ ...cleanAndar(campaignId, { ...andar, imagem: i === 0 ? null : andar.imagem ?? null }), id: line(andar.id, 40) }));
    const ids = new Set(andares.map(andar => andar.id));
    for (const andar of andares) andar.ve = andar.ve.filter(id => ids.has(id) && id !== andar.id);
    return { andares, ...(ids.has(input.andarInicial) ? { andarInicial: input.andarInicial } : {}) };
  }
  // O andar que veio na entrada, no item já conferido.
  const comAndar = (de, feito) => { if (feito && de && de.andar !== undefined && de.andar !== null) feito.andar = line(de.andar, 40); return feito; };
  function andarDoImportado(scene, input) {
    if (!AN.varios(scene)) return;
    // Os pontos de acesso vêm um por um, na ordem da entrada.
    const pontos = Array.isArray(input.pontosNet) ? input.pontosNet : [];
    (scene.pontosNet || []).forEach((ponto, i) => comAndar(pontos[i], ponto));
    for (const lista of AN.LISTAS) for (const item of scene[lista] || []) item.andar = AN.andarDe(scene, item);
    for (const regiao of scene.regioes || []) if (regiao.leva && !AN.existe(scene, regiao.leva)) delete regiao.leva;
  }
  function andarArg(scene, id) {
    const andar = AN.varios(scene) && scene.andares.find(item => item.id === String(id || ''));
    if (!andar) throw fail(404, 'Andar não encontrado.');
    return andar;
  }
  // O que se pôs na cena sem dizer o andar (o que se criou agora) fica no andar pedido; sem ele, no do token do pedido;
  // senão, no inicial. Roda depois de cada operação.
  function carimbarAndares(state, body) {
    for (const scene of state.cenas) {
      if (!AN.varios(scene)) continue;
      const doToken = body.token && scene.tokens.find(token => token.id === String(body.token));
      const andar = AN.existe(scene, body.andar) ? body.andar : doToken ? AN.andarDe(scene, doToken) : AN.inicial(scene);
      for (const lista of AN.LISTAS) for (const item of Array.isArray(scene[lista]) ? scene[lista] : []) if (item && item.andar === undefined) item.andar = andar;
    }
  }
  // mestre: só o mestre. local: só mexe na conexão de quem pediu (não grava nem avisa ninguém).
  const OPERATIONS = {
    'cena.criar': { mestre: true, run({ state, body, campaignId }) {
      if (state.cenas.length >= MAX_SCENES) throw fail(400, `Até ${MAX_SCENES} cenas: apague uma antes.`);
      const scene = { id: newId(), nome: line(body.nome, 60) || 'Cena sem nome', ...(line(body.pasta, 60) ? { pasta: line(body.pasta, 60) } : {}), imagem: mediaArg(campaignId, body.imagem), largura: int(body.largura, 200, 16000, 3000), altura: int(body.altura, 200, 16000, 2000), grade: cleanGrid(body.grade), margem: cleanMargem(body.margem), luz: cleanLuzDaCena(body.luz), nevoa: { ativa: Boolean(body.nevoa), tracos: [] }, tokens: [], tiles: [], paredes: [], luzes: [] };
      state.cenas.push(scene);
      const first = !state.cenaAtiva;
      if (first) state.cenaAtiva = scene.id;
      return { cenas: true, ativa: first, resultado: { cena: scene.id } };
    } },
    // Uma cena inteira de uma vez (o importador do Foundry): mapa, grade, tiles, tokens, paredes e luzes. A mesma cena
    // do mesmo mundo duas vezes só com substituir (troca a anterior).
    'cena.importar': { mestre: true, run({ state, body, campaignId }) {
      const input = body.cena && typeof body.cena === 'object' ? body.cena : {};
      const origem = input.origem && typeof input.origem === 'object' && input.origem.id ? { sistema: 'foundry', mundo: line(input.origem.mundo, 80), id: line(input.origem.id, 40) } : null;
      const anterior = origem ? state.cenas.find(item => item.origem && item.origem.id === origem.id && item.origem.mundo === origem.mundo) : null;
      if (anterior && !body.substituir) throw fail(409, `A cena "${anterior.nome}" já foi importada deste mundo.`);
      if (!anterior && state.cenas.length >= MAX_SCENES) throw fail(400, `Até ${MAX_SCENES} cenas: apague uma antes.`);
      const scene = {
        id: anterior ? anterior.id : newId(), nome: line(input.nome, 60) || 'Cena importada', imagem: mediaArg(campaignId, input.imagem),
        largura: int(input.largura, 200, 16000, 3000), altura: int(input.altura, 200, 16000, 2000), grade: cleanGrid(input.grade), margem: cleanMargem(input.margem),
        nevoa: { ativa: Boolean(input.nevoa), tracos: [] }, visao: Boolean(input.visao), luz: cleanLuzDaCena(input.luz), tokens: [], tiles: [], paredes: [], luzes: [], origem,
        // Os andares (os níveis do Foundry 14): os ids vêm do Foundry; o mapa do primeiro é o da cena.
        ...andaresImportados(campaignId, input),
        // A música da cena (a playlist do Foundry, importada antes): a que não existe fica de fora.
        musica: (() => { try { return audioFlow.musicaArg(state, input.musica); } catch (error) { if (error.status) return null; throw error; } })()
      };
      scene.tiles = (Array.isArray(input.tiles) ? input.tiles : []).slice(0, MAX_TILES).map(tile => comAndar(tile, cleanTile(campaignId, scene, tile)));
      scene.paredes = (Array.isArray(input.paredes) ? input.paredes : []).slice(0, MAX_WALLS).map(parede => comAndar(parede, cleanWall(parede))).filter(wall => wall.c.length === 4);
      scene.luzes = (Array.isArray(input.luzes) ? input.luzes : []).slice(0, MAX_LIGHTS).map(luz => comAndar(luz, cleanLight({ ...luz, ...LZ.guardada(luz) })));
      for (const item of (Array.isArray(input.tokens) ? input.tokens : []).slice(0, MAX_TOKENS)) {
        try { scene.tokens.push(comAndar(item, comoEstava(buildToken(scene, campaignId, item, { fallback: true }), item))); } catch (error) { if (!error.status) throw error; }
      }
      // Os pontos de acesso da NET (os tiles do NET Architect), com a arquitetura importada do mesmo mundo.
      scene.pontosNet = netFlow.importarPontos(state, scene, input.pontosNet, origem && origem.mundo);
      // As notas do mapa. Trocar a cena troca as que vieram do Foundry: as que o mestre fez aqui ficam, e os desenhos também.
      scene.notas = [...((anterior && anterior.notas) || []).filter(nota => !nota.importada), ...(Array.isArray(input.notas) ? input.notas : []).filter(nota => nota && typeof nota === 'object').map(nota => comAndar(nota, { ...cleanNota(campaignId, nota), importada: true }))].slice(0, MAX_NOTES);
      if (anterior && anterior.desenhos) scene.desenhos = anterior.desenhos;
      // As regiões (M27): as do Foundry trocam; as que o mestre fez aqui ficam.
      scene.regioes = [...((anterior && anterior.regioes) || []).filter(regiao => !regiao.importada), ...regioesNovas(input.regioes, item => comAndar(item, { ...cleanRegiao(item), importada: true }))];
      // Os sons com lugar (M27, onda 4): os do Foundry trocam; os que o mestre pôs aqui ficam. O que não tem o arquivo fica de fora.
      const sonsDoFoundry = [];
      for (const som of (Array.isArray(input.sons) ? input.sons : []).filter(item => item && typeof item === 'object')) {
        try { sonsDoFoundry.push(comAndar(som, cleanSom(campaignId, som, { importada: true }))); } catch (error) { if (!error.status) throw error; }
      }
      scene.sons = [...((anterior && anterior.sons) || []).filter(som => !som.importada), ...sonsDoFoundry].slice(0, MAX_SONS);
      if (anterior && anterior.itens) scene.itens = anterior.itens;
      andarDoImportado(scene, input);
      // A cena trocada fica na pasta em que o mestre a pôs.
      if (anterior && anterior.pasta) scene.pasta = anterior.pasta;
      if (anterior) {
        state.cenas[state.cenas.indexOf(anterior)] = scene;
        explorado.apagar(campaignId, scene.id);
        if (state.combate && state.combate.cena === scene.id) state.combate = null;
      } else {
        state.cenas.push(scene);
      }
      return { cenas: true, cena: scene.id, combate: Boolean(anterior), resultado: { cena: scene.id, tokens: scene.tokens.length, tiles: scene.tiles.length, paredes: scene.paredes.length, luzes: scene.luzes.length, ...(sonsDoFoundry.length ? { sons: sonsDoFoundry.length } : {}), pontos: scene.pontosNet.length, ...(Array.isArray(input.notas) ? { notas: scene.notas.filter(nota => nota.importada).length } : {}) } };
    } },
    'cena.editar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      if (body.nome !== undefined) scene.nome = line(body.nome, 60) || scene.nome;
      if (body.imagem !== undefined) {
        const imagem = mediaArg(campaignId, body.imagem);
        // Outro mapa: o que se viu do antigo não vale (outro tamanho, o mesa-nevoa.js já sabe).
        if (imagem !== scene.imagem) explorado.esquecer(campaignId, scene.id);
        scene.imagem = imagem;
      }
      if (body.largura !== undefined) scene.largura = int(body.largura, 200, 16000, scene.largura);
      if (body.altura !== undefined) scene.altura = int(body.altura, 200, 16000, scene.altura);
      if (body.grade) scene.grade = cleanGrid(body.grade, scene.grade);
      if (body.visao !== undefined) scene.visao = Boolean(body.visao);
      if (body.luz && typeof body.luz === 'object') scene.luz = cleanLuzDaCena(body.luz, luzDaCena(scene));
      if (body.margem !== undefined) scene.margem = cleanMargem(body.margem);
      // A música que toca quando a cena abre: { playlist, faixa } (sem faixa, a playlist inteira); null tira.
      if (body.musica !== undefined) scene.musica = audioFlow.musicaArg(state, body.musica);
      for (const token of scene.tokens) Object.assign(token, naCena(scene, token.x, token.y));
      return { cena: scene.id, cenas: true };
    } },
    'cena.apagar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      // O que os personagens largaram no chão é deles: apagar a cena sumiria com isso sem ninguém ver.
      const deixados = (scene.itens || []).flatMap(monte => monte.itens.filter(item => item.de));
      if (deixados.length) throw fail(409, `Há ${deixados.length === 1 ? 'um item de personagem' : `${deixados.length} itens de personagens`} no chão desta cena: recolha ou apague antes.`);
      explorado.apagar(campaignId, scene.id);
      state.cenas = state.cenas.filter(item => item !== scene);
      const wasActive = state.cenaAtiva === scene.id;
      if (wasActive) state.cenaAtiva = state.cenas.length ? state.cenas[0].id : null;
      const hadCombat = Boolean(state.combate && state.combate.cena === scene.id);
      if (hadCombat) state.combate = null;
      return { cenas: true, ativa: wasActive, combate: hadCombat };
    } },
    // Copiar para ▸ outra campanha: { cena, para }. A cópia entra no fim da lista de lá, sem virar a ativa.
    'cena.copiarPara': { mestre: true, async run({ state, body, campaignId, identity }) {
      const destino = destinoDaCopia(identity, campaignId, body.para);
      const scene = sceneArg(state, body.cena);
      const alvo = tableOf(destino);
      if (alvo.state.cenas.length >= MAX_SCENES) throw fail(400, `A outra campanha já tem ${MAX_SCENES} cenas: apague uma lá antes.`);
      const fichas = [...new Set(scene.tokens.filter(token => token.tipo !== 'pj' && token.npc).map(token => token.npc))]
        .map(id => npcsOf(state).find(npc => npc.id === id)).filter(Boolean);
      const deNpc = [...new Set(scene.tokens.filter(token => token.tipo !== 'pj' && token.npc).map(token => token.npc))];
      await copiarMidias(campaignId, destino, [...midiasDaCena(scene), ...fichas.map(npc => npc.midia), ...folhasDosNpcs(state, deNpc)]);
      // Depois de copiar os arquivos (o await), a cena pode ter mudado ou sumido: vale a de agora.
      const agora = sceneArg(state, body.cena);
      const npcs = new Map(fichas.map(npc => [npc.id, npcNoDestino(npc, campaignId, destino).id]));
      const { copia, fora } = copiaDaCena(agora, campaignId, npcs);
      if (alvo.state.cenas.length >= MAX_SCENES) throw fail(400, `A outra campanha já tem ${MAX_SCENES} cenas: apague uma lá antes.`);
      alvo.state.cenas.push(copia);
      copiarArtes(state, alvo.state, deNpc, npcs);
      if (!alvo.state.cenaAtiva) alvo.state.cenaAtiva = copia.id;
      alvo.seq += 1;
      save(alvo);
      broadcast(destino, { cenas: true, npcs: npcs.size > 0 });
      return { resultado: { cena: copia.id, campanha: destino, fora } };
    } },
    // Os andares (M27, onda 5), do mestre. Criar o segundo faz do mapa da cena o primeiro andar, com tudo o que já está nela
    // (o que não diz o andar é do primeiro, e o carimbo do fim do pedido, carimbarAndares, grava).
    'andar.criar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      if (!AN.varios(scene)) scene.andares = [{ id: newId(), nome: line(body.primeiro, 40) || 'Térreo', imagem: null, ve: [] }];
      if (scene.andares.length >= AN.MAX_ANDARES) throw fail(400, `Até ${AN.MAX_ANDARES} andares por cena.`);
      const andar = cleanAndar(campaignId, { nome: body.nome, imagem: body.imagem ?? null, ve: body.ve });
      scene.andares.push(andar);
      return { cena: scene.id, resultado: { andar: andar.id } };
    } },
    'andar.editar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      const andar = andarArg(scene, body.andar);
      const mudancas = body.mudancas && typeof body.mudancas === 'object' ? body.mudancas : {};
      // O mapa do primeiro andar é o da cena (a aba Cena muda).
      if (mudancas.imagem !== undefined && andar === scene.andares[0]) throw fail(400, 'O mapa do primeiro andar é o da cena: mude na configuração da cena.');
      Object.assign(andar, cleanAndar(campaignId, mudancas, andar));
      if (mudancas.inicial) scene.andarInicial = andar.id;
      // A ordem: subir (−1) ou descer (+1) na lista; o primeiro é o de baixo e o mapa dele é o da cena.
      if (mudancas.mover === -1 || mudancas.mover === 1) {
        const i = scene.andares.indexOf(andar);
        const j = i + mudancas.mover;
        if (i === 0 || j === 0) throw fail(400, 'O primeiro andar é o do mapa da cena: ele fica embaixo.');
        if (j > 0 && j < scene.andares.length) [scene.andares[i], scene.andares[j]] = [scene.andares[j], andar];
      }
      return { cena: scene.id };
    } },
    // Apagar um andar: os tokens vão para o primeiro; o resto do que está nele sai junto. O último que sobra volta a ser a
    // cena de um andar só.
    'andar.apagar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      const andar = andarArg(scene, body.andar);
      if (andar === scene.andares[0]) throw fail(400, 'O primeiro andar é o mapa da cena: apague os outros.');
      const primeiro = scene.andares[0].id;
      const deixados = (scene.itens || []).filter(monte => AN.andarDe(scene, monte) === andar.id).flatMap(monte => monte.itens.filter(item => item.de));
      if (deixados.length) throw fail(409, `Há ${deixados.length === 1 ? 'um item de personagem' : `${deixados.length} itens de personagens`} no chão deste andar: recolha ou apague antes.`);
      for (const token of scene.tokens) if (AN.andarDe(scene, token) === andar.id) token.andar = primeiro;
      for (const lista of AN.LISTAS.filter(item => item !== 'tokens')) if (Array.isArray(scene[lista])) scene[lista] = scene[lista].filter(item => AN.andarDe(scene, item) !== andar.id);
      if (scene.nevoa) scene.nevoa.tracos = (scene.nevoa.tracos || []).filter(traco => AN.andarDe(scene, traco) !== andar.id);
      for (const regiao of scene.regioes || []) if (regiao.leva === andar.id) delete regiao.leva;
      for (const outro of scene.andares) outro.ve = (outro.ve || []).filter(id => id !== andar.id);
      scene.andares = scene.andares.filter(item => item !== andar);
      if (scene.andarInicial === andar.id) delete scene.andarInicial;
      if (scene.andares.length < 2) {
        delete scene.andares;
        delete scene.andarInicial;
        for (const lista of AN.LISTAS) for (const item of Array.isArray(scene[lista]) ? scene[lista] : []) delete item.andar;
        for (const traco of (scene.nevoa && scene.nevoa.tracos) || []) delete traco.andar;
      }
      explorado.esquecer(campaignId, scene.id);
      return { cena: scene.id, tokens: true, combate: Boolean(state.combate && state.combate.cena === scene.id) };
    } },
    // Levar o token (e quem está dentro dele) a outro andar, no mesmo lugar.
    'token.andar': { mestre: true, run({ state, viewer, body }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!AN.existe(scene, body.andar)) throw fail(404, 'Andar não encontrado.');
      if (token.dentro) throw fail(409, 'Desça do veículo antes.');
      token.andar = body.andar;
      for (const ocupante of ocupantesDe(scene, token)) ocupante.andar = body.andar;
      return { tokens: true };
    } },
    'cena.ativar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      state.cenaAtiva = scene.id;
      return { cenas: true, ativa: true, combate: true, audio: audioFlow.aoAbrirCena(state, scene) };
    } },
    // O mestre olha uma cena sem levar os jogadores (no Foundry, ver a cena sem ativar).
    'cena.ver': { mestre: true, local: true, run({ state, body, connection, campaignId }) {
      if (!connection) throw fail(409, 'Conexão da mesa não encontrada: recarregue a página.');
      connection.cena = body.cena ? sceneArg(state, body.cena).id : null;
      const scene = sceneById(state, sceneIdOf(connection, state));
      if (!scene) connection.vistos = new Map();
      sendEvent(connection, 'cena', { cena: scene ? sceneFor(connection.viewer, scene, campaignId, connection) : null });
      enviarModulos(connection, state);
      return {};
    } },

    // O mestre pede o que quem joga com este token já viu da cena, para ver o mapa como ele (a tecla O). Só responde a ele.
    'visao.como': { mestre: true, local: true, run({ state, viewer, body, connection, campaignId }) {
      if (!connection) throw fail(409, 'Conexão da mesa não encontrada: recarregue a página.');
      const { token, scene } = tokenArg(state, viewer, body.token);
      sendEvent(connection, 'visao.como', { token: token.id, cena: scene.id, explorado: scene.visao && token.dono ? explorado.para(campaignId, scene, token.dono, AN.andarDe(scene, token)) : null });
      return {};
    } },

    'token.criar': { mestre: true, async run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      if (scene.tokens.length >= MAX_TOKENS) throw fail(400, `Até ${MAX_TOKENS} tokens por cena.`);
      const token = buildToken(scene, campaignId, { ...body, livre: body.livre && typeof body.livre === 'object' ? body.livre : {} });
      scene.tokens.push(token);
      // O personagem entrou na mesa da wiki: está em jogo (a criação trava para o jogador, e as compras viram pedidos
      // que a wiki entrega). A marca é um doc.jogo sem nada dentro: nenhum número muda.
      const doc = token.tipo === 'pj' ? readCharacter(campaignId, token.personagem) : null;
      // Com a mesa da campanha na wiki, ele ganha a ficha viva; com a mesa no Foundry, nada muda nele.
      if (doc && mesaNaWiki(campaignId)) { if (!characterGame.viva(doc)) await entrarEmJogo(campaignId, doc.id); }
      else if (doc && !doc.jogo) await writeSheet(campaignId, token, {});
      return { tokens: true, cenas: true, fichas: Boolean(doc), resultado: { token: token.id } };
    } },
    'token.mover': { run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token) && !dirige(viewer, scene, token)) throw fail(403, 'Esse token não é seu.');
      if (token.dentro) throw fail(409, 'Desça do veículo antes.');
      // A luta (M9b): o agarrado não usa a Ação de Movimento (é arrastado), e o caído precisa se levantar antes. O mestre
      // move assim mesmo.
      if (!isGm(viewer) && token.agarrao && token.agarrao.papel === 'agarrado') throw fail(409, `${token.nome} está agarrado: não usa a Ação de Movimento (escape antes).`);
      if (!isGm(viewer) && token.caido) throw fail(409, `${token.nome} está caído: levante-se antes (uma Ação).`);
      if (!isGm(viewer) && token.inconsciente) throw fail(409, `${token.nome} está inconsciente.`);
      const x = Number(body.x);
      const y = Number(body.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw fail(400, 'Posição inválida.');
      const destino = naCena(scene, x, y);
      const origem = { x: token.x, y: token.y };
      // caminho: as paradas entre a origem e o destino. O jogador não atravessa parede nem porta fechada em nenhum trecho (o
      // mestre passa por tudo, como no Foundry).
      const pontos = C.montar(origem, C.limparParadas(body.caminho).map(parada => naCena(scene, parada.x, parada.y)), destino);
      // Com andares (M27, onda 5), as paredes e as regiões que contam são as do andar do token.
      const doAndar = AN.doAndar(scene, AN.andarDe(scene, token));
      if (!isGm(viewer) && V.trechoBloqueado(doAndar.paredes || [], pontos) >= 0) throw fail(409, 'Uma parede bloqueia o caminho.');
      // As regiões (M27): quem entra numa de teleporte aparece na de destino (o resto do caminho fica), como no Foundry 14;
      // a de destino pode estar em outro andar. A escada (a região que leva a outro andar) põe o token no meio dela, no
      // andar de lá. O terreno difícil pesa nos metros andados; o aviso vai ao chat.
      const regioes = doAndar.regioes || [];
      const eventos = RG.eventos(regioes, pontos, scene.grade.tamanho);
      const destinoDe = id => {
        const regiao = regioes.find(item => item.id === id);
        const alvo = regiao && regiao.teleporte && (scene.regioes || []).find(item => item.id === regiao.teleporte && item !== regiao);
        if (alvo) return { ...RG.lugarNaRegiao(alvo, scene.grade), ...noAndar(scene, alvo) };
        const leva = AN.destinoDaEscada(scene, regiao);
        return leva ? { ...RG.lugarNaRegiao(regiao, scene.grade), andar: leva } : null;
      };
      const salto = eventos.find(evento => evento.tipo === 'entrar' && destinoDe(evento.regiao));
      const andados = salto ? [...pontos.slice(0, salto.trecho + 1), salto.ponto] : pontos;
      const levou = salto && destinoDe(salto.regiao);
      const chegou = salto ? { ...naCena(scene, levou.x, levou.y), ...(levou.andar ? { andar: levou.andar } : {}) } : destino;
      const movimentos = { [token.id]: andados };
      const saltos = salto ? [token.id] : null;
      token.x = chegou.x;
      token.y = chegou.y;
      if (chegou.andar) token.andar = chegou.andar;
      for (const ocupante of ocupantesDe(scene, token)) { Object.assign(ocupante, chegou); movimentos[ocupante.id] = andados; if (saltos) saltos.push(ocupante.id); }
      // Quem agarra arrasta o agarrado no mesmo passo; se a parede fecha o caminho dele, ele vem atrás, até onde quem agarra
      // estava antes do último trecho.
      const arrastado = token.agarrao && token.agarrao.papel === 'agarrando' && scene.tokens.find(item => item.id === token.agarrao.outro);
      if (arrastado && salto) {
        Object.assign(arrastado, chegou);
        saltos.push(arrastado.id);
      } else if (arrastado) {
        const dele = { x: arrastado.x, y: arrastado.y };
        const aoLado = pontos.map(ponto => naCena(scene, dele.x + ponto.x - origem.x, dele.y + ponto.y - origem.y));
        const caminho = V.trechoBloqueado(doAndar.paredes || [], aoLado) < 0 ? aoLado : C.montar(dele, pontos.slice(0, -1), pontos[Math.max(0, pontos.length - 2)]);
        Object.assign(arrastado, caminho[caminho.length - 1]);
        movimentos[arrastado.id] = caminho;
      }
      // Os metros andados no combate (a Voadora pede 4 m neste turno); no terreno difícil, cada metro vale o fator dele.
      combatFlow.registrarPasso(state, scene.id, token, andados.slice(1).reduce((soma, ponto, i) => soma + RG.custoDoTrecho(regioes, andados[i], ponto, combatFlow.ajuda.distancia(scene, andados[i], ponto), RG.pedacosDe(andados[i], ponto, scene.grade.tamanho)), 0));
      // Os avisos das regiões, até o teleporte. O do token escondido vai só ao mestre.
      const registros = [];
      for (const evento of salto ? eventos.slice(0, eventos.indexOf(salto) + 1) : eventos) {
        const regiao = regioes.find(item => item.id === evento.regiao);
        if (!regiao || !regiao.aviso || regiao.aviso.quando !== evento.tipo) continue;
        const soMestre = regiao.aviso.quem === 'mestre' || Boolean(token.escondido);
        registros.push(addEntry(state, { tipo: 'sistema', autor: { nome: 'Mesa', papel: 'sistema', conta: null, cor: '#a9aeaa' }, texto: `${token.nome}${regiao.nome ? ` · ${regiao.nome}` : ''}: ${regiao.aviso.texto}`, ...(soMestre ? { para: [], paraNome: 'Mestre' } : {}) }));
      }
      // Na NET: fora do alcance do ponto de acesso, ou com uma parede no meio, cai (desconexão insegura).
      netFlow.conferirAlcance(state, scene, token, campaignId);
      return { tokens: true, movimentos, ...(saltos ? { saltos } : {}), ...(registros.length ? { registros } : {}) };
    } },
    // Veículos (M17). Embarcar: { token, veiculo }. O jogador, com o token dele perto (até 2 quadrados da borda); o mestre,
    // de qualquer lugar. Quem está dentro fica no lugar do veículo (o alcance e a visão contam dali) e anda com ele.
    'veiculo.embarcar': { run({ state, viewer, body }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      const veiculo = scene.tokens.find(item => item.id === String(body.veiculo || '') && item.veiculo);
      if (!veiculo || veiculo === token) throw fail(404, 'Veículo não encontrado nesta cena.');
      if (!AN.mesmo(scene, token, veiculo)) throw fail(409, `${veiculo.nome} está em outro andar.`);
      if (token.veiculo) throw fail(400, 'Um veículo não entra em outro.');
      if (token.dentro) throw fail(409, 'Desça do outro veículo antes.');
      if (veiculo.veiculo.ocupantes.length >= veiculo.veiculo.assentos) throw fail(409, `${veiculo.nome} está cheio (${veiculo.veiculo.assentos} assentos).`);
      const g = scene.grade.tamanho;
      if (!isGm(viewer) && Math.hypot(token.x - veiculo.x, token.y - veiculo.y) > (veiculo.tamanho || 1) * g * 0.5 + 2 * g) throw fail(409, 'Chegue mais perto do veículo.');
      veiculo.veiculo.ocupantes.push(token.id);
      Object.assign(token, { dentro: veiculo.id, x: veiculo.x, y: veiculo.y });
      return { tokens: true };
    } },
    // Descer: { token, x, y } (sem x e y, ao lado do veículo, num lugar livre). O jogador desce perto; ninguém sai pela parede.
    'veiculo.descer': { run({ state, viewer, body }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      const veiculo = token.dentro && scene.tokens.find(item => item.id === token.dentro);
      if (!canControl(viewer, token) && !(veiculo && dirige(viewer, scene, veiculo))) throw fail(403, 'Esse token não é seu.');
      if (!veiculo) throw fail(400, 'Esse token não está num veículo.');
      const g = scene.grade.tamanho;
      const perto = (veiculo.tamanho || 1) * g * 0.5 + 2 * g;
      let destino = null;
      if (body.x !== undefined && body.y !== undefined) {
        destino = naCena(scene, numero(body.x, veiculo.x), numero(body.y, veiculo.y));
        if (!isGm(viewer) && Math.hypot(destino.x - veiculo.x, destino.y - veiculo.y) > perto) throw fail(409, 'Desça perto do veículo.');
        if (!isGm(viewer) && atravessa(scene.paredes || [], veiculo, destino)) throw fail(409, 'Uma parede bloqueia o caminho.');
      } else destino = ladoDoVeiculo(scene, veiculo);
      tirarDoVeiculo(scene, token);
      Object.assign(token, destino);
      return { tokens: true };
    } },
    // Assumir a direção: quem está dentro passa a ser o primeiro (o motorista move o veículo).
    'veiculo.motorista': { run({ state, viewer, body }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      const veiculo = token.dentro && scene.tokens.find(item => item.id === token.dentro);
      if (!veiculo) throw fail(400, 'Esse token não está num veículo.');
      veiculo.veiculo.ocupantes = [token.id, ...veiculo.veiculo.ocupantes.filter(id => id !== token.id)];
      return { tokens: true };
    } },
    'token.editar': { async run({ state, viewer, body, campaignId }) {
      const { token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      // O jogador muda só o HP atual do próprio token, como na ficha, e acende ou apaga a lanterna. O resto é do mestre.
      if (!isGm(viewer) && Object.keys(body).some(key => !['tipo', 'token', 'hp', 'luz', 'conexao'].includes(key))) throw fail(403, 'No seu token, você muda só o HP e a lanterna.');
      if (body.luz !== undefined) {
        const luz = cleanLuzDoToken(body.luz);
        const apagada = !luz.claro && !luz.penumbra;
        if (!isGm(viewer) && !apagada && (luz.claro !== LANTERNA.claro || luz.penumbra !== LANTERNA.penumbra)) throw fail(403, 'No seu token, só a lanterna.');
        token.luz = luz;
      }
      if (body.hp && typeof body.hp === 'object') {
        const current = token.hp || { atual: 0, max: 0 };
        // O máximo do personagem é o da ficha; o de NPC e de token livre, o mestre muda aqui.
        const max = isGm(viewer) && token.tipo !== 'pj' ? int(body.hp.max, 0, 999, current.max) : current.max;
        if (max || isGm(viewer)) token.hp = { atual: Math.min(int(body.hp.atual, -99, 999, current.atual), max || 999), max };
        // O HP do personagem volta para a ficha, pela fila do api-personagens.js.
        if (token.tipo === 'pj' && token.hp) await writeSheet(campaignId, token, { hp: token.hp.atual });
      }
      if (isGm(viewer)) {
        if (body.nome !== undefined) token.nome = line(body.nome, 40) || token.nome;
        if (body.escondido !== undefined) token.escondido = Boolean(body.escondido);
        if (body.cor !== undefined && COLOR_RE.test(body.cor)) token.cor = body.cor;
        if (body.tamanho !== undefined) token.tamanho = int(body.tamanho, 1, 4, token.tamanho);
        // A imagem: o personagem usa o retrato da ficha; o NPC e o token livre, a que o mestre mandar ('' tira).
        if (body.midia !== undefined && token.tipo !== 'pj') token.midia = mediaArg(campaignId, body.midia);
        if (body.notas !== undefined) token.notas = block(body.notas, 2000);
        if (body.alcance !== undefined) token.alcance = Math.round(real(body.alcance, 0, 1000, token.alcance ?? ALCANCE_PADRAO));
        // O Neuroport do NPC e do token livre (o do personagem vem da ficha): { selfIce } ou null (sem).
        if (body.neuroport !== undefined && token.tipo !== 'pj') {
          if (body.neuroport && typeof body.neuroport === 'object') token.neuroport = { selfIce: int(body.neuroport.selfIce, 0, 3, 0) };
          else delete token.neuroport;
        }
        mudarVisao(token, body.visao);
      }
      return { tokens: true };
    } },
    // Traz da ficha de agora o nome, o retrato, o HP máximo, o REF e o MOVE (o Foundry pode ter mudado a ficha).
    'token.ficha': { mestre: true, run({ state, viewer, body, campaignId }) {
      const { token } = tokenArg(state, viewer, body.token);
      const doc = token.tipo === 'pj' ? readCharacter(campaignId, token.personagem) : null;
      if (!doc) throw fail(404, 'Este token não vem de um personagem da campanha.');
      const sheet = sheetOf(doc);
      Object.assign(token, { nome: line(doc.nome, 40) || token.nome, imagem: portraitOf(doc), dono: doc.dono || null, ref: sheet.stats.REF ?? token.ref, move: sheet.stats.MOVE ?? token.move, ...combatFields(doc) });
      return { tokens: true };
    } },
    'token.apagar': { mestre: true, run({ state, viewer, body, campaignId }) {
      const { scene, token } = tokenArg(state, viewer, body.token);
      for (const ocupante of ocupantesDe(scene, token)) { tirarDoVeiculo(scene, ocupante); Object.assign(ocupante, ladoDoVeiculo(scene, token)); }
      if (token.dentro) tirarDoVeiculo(scene, token);
      netFlow.tirarToken(state, scene, token.id, campaignId);
      scene.tokens = scene.tokens.filter(item => item !== token);
      return { tokens: true, cenas: true, combate: dropFromCombat(state, token.id) };
    } },

    // Tiles (no Foundry, os objetos do cenário): o mestre põe, mexe, gira, esconde e tira. Só os tiles vão de
    // novo a todos (o escondido, só ao mestre).
    // Luzes do cenário (no Foundry, as luzes ambiente): o mestre põe, muda e tira. Em metros, como as do Foundry.
    'luz.criar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      if ((scene.luzes || []).length >= MAX_LIGHTS) throw fail(400, `Até ${MAX_LIGHTS} luzes por cena.`);
      const luz = cleanLight(body);
      scene.luzes = [...(scene.luzes || []), luz];
      return { tokens: true, resultado: { luz: luz.id } };
    } },
    'luz.editar': { mestre: true, run({ state, body }) {
      const { scene, luz } = lightArg(state, body.luz);
      const antes = { ...luz, ...LZ.guardada(luz) };
      const { x, y, claro, penumbra, cor } = { ...antes, ...body };
      const { id: _, ...nova } = cleanLight({ ...LZ.camposDaLuz(body, antes), x, y, claro, penumbra, cor, escondido: body.escondido ?? body.escondida ?? luz.escondido, trevas: body.trevas ?? luz.trevas });
      delete luz.alpha;
      delete luz.trevas;
      Object.assign(luz, nova);
      return { tokens: true };
    } },
    'luz.apagar': { mestre: true, run({ state, body }) {
      const { scene, luz } = lightArg(state, body.luz);
      scene.luzes = scene.luzes.filter(item => item !== luz);
      return { tokens: true };
    } },
    // Os sons com lugar (M27, onda 4): o mestre põe, muda e tira. Em metros, como os do Foundry. As paredes vão junto: com
    // um som ligado na cena, o jogador recebe também as que seguram o som (wallsFor).
    'som.criar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      if ((scene.sons || []).length >= MAX_SONS) throw fail(400, `Até ${MAX_SONS} sons por cena.`);
      const som = cleanSom(campaignId, body.som && typeof body.som === 'object' ? body.som : {});
      scene.sons = [...(scene.sons || []), som];
      return { sons: scene.id, paredes: scene.id, resultado: { som: som.id } };
    } },
    'som.editar': { mestre: true, run({ state, body, campaignId }) {
      const { scene, som } = somArg(state, body.som);
      const nova = cleanSom(campaignId, body.mudancas && typeof body.mudancas === 'object' ? body.mudancas : {}, som);
      delete som.escuro;
      Object.assign(som, nova);
      return { sons: scene.id, paredes: scene.id };
    } },
    'som.apagar': { mestre: true, run({ state, body }) {
      const { scene, som } = somArg(state, body.som);
      scene.sons = scene.sons.filter(item => item !== som);
      return { sons: scene.id, paredes: scene.id };
    } },
    // Áreas e desenhos (M19): quem está na cena põe; o autor (e o mestre) muda, move e tira. O mestre esconde os dele.
    // O jogador desenha só na cena aberta (a que ele vê).
    'desenho.criar': { run({ state, viewer, body }) {
      const scene = sceneArg(state, body.cena);
      if (!isGm(viewer) && scene.id !== state.cenaAtiva) throw fail(403, 'Só na cena aberta.');
      if ((scene.desenhos || []).length >= MAX_DESENHOS) throw fail(400, `Até ${MAX_DESENHOS} áreas e desenhos por cena: apague alguns.`);
      const desenho = { id: newId(), ...cleanDesenho(viewer, scene, body.desenho && typeof body.desenho === 'object' ? body.desenho : {}), autor: isGm(viewer) ? null : viewer.conta };
      scene.desenhos = [...(scene.desenhos || []), desenho];
      return { desenhos: scene.id, resultado: { desenho: desenho.id } };
    } },
    'desenho.editar': { run({ state, viewer, body }) {
      const { scene, desenho } = desenhoArg(state, viewer, body.desenho);
      const mudancas = body.mudancas && typeof body.mudancas === 'object' ? body.mudancas : {};
      // O traço livre anda inteiro: dx e dy levam os pontos junto.
      const passo = desenho.tipo === 'livre' && (mudancas.dx || mudancas.dy) ? { pontos: desenho.pontos.map(([x, y]) => [x + (Number(mudancas.dx) || 0), y + (Number(mudancas.dy) || 0)]), x: desenho.x + (Number(mudancas.dx) || 0), y: desenho.y + (Number(mudancas.dy) || 0) } : {};
      Object.assign(desenho, cleanDesenho(viewer, scene, { ...mudancas, ...passo, tipo: desenho.tipo }, desenho));
      return { desenhos: scene.id };
    } },
    'desenho.apagar': { run({ state, viewer, body }) {
      const { scene, desenho } = desenhoArg(state, viewer, body.desenho);
      scene.desenhos = scene.desenhos.filter(item => item !== desenho);
      return { desenhos: scene.id };
    } },
    // Apagar de uma vez: o jogador, os dele; o mestre, os dele ou (todos: true) todos da cena.
    'desenho.limpar': { run({ state, viewer, body }) {
      const scene = sceneArg(state, body.cena);
      const meu = desenho => (isGm(viewer) ? !desenho.autor : desenho.autor === viewer.conta);
      scene.desenhos = (scene.desenhos || []).filter(desenho => !(isGm(viewer) && body.todos ? true : meu(desenho)));
      return { desenhos: scene.id };
    } },
    // As regiões (M27), só do mestre: põe, muda (mudancas; dx e dy levam as formas junto) e tira. Tirar a de destino
    // desliga o teleporte que ia para ela.
    'regiao.criar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      if ((scene.regioes || []).length >= MAX_REGIOES) throw fail(400, `Até ${MAX_REGIOES} regiões por cena: apague algumas.`);
      const regiao = { id: newId(), ...cleanRegiao(body.regiao && typeof body.regiao === 'object' ? body.regiao : {}) };
      conferirTeleporte(scene, regiao);
      scene.regioes = [...(scene.regioes || []), regiao];
      return { regioes: scene.id, resultado: { regiao: regiao.id } };
    } },
    'regiao.editar': { mestre: true, run({ state, body }) {
      const { scene, regiao } = regiaoArg(state, body.regiao);
      const mudancas = body.mudancas && typeof body.mudancas === 'object' ? body.mudancas : {};
      const dx = Math.round(real(mudancas.dx, -40000, 40000, 0));
      const dy = Math.round(real(mudancas.dy, -40000, 40000, 0));
      const nova = cleanRegiao({ ...mudancas, ...(dx || dy ? { formas: regiao.formas.map(forma => formaMovida(forma, dx, dy)) } : {}) }, regiao);
      conferirTeleporte(scene, { ...nova, id: regiao.id });
      if (!nova.leva) delete regiao.leva;
      Object.assign(regiao, nova);
      return { regioes: scene.id };
    } },
    'regiao.apagar': { mestre: true, run({ state, body }) {
      const { scene, regiao } = regiaoArg(state, body.regiao);
      scene.regioes = scene.regioes.filter(item => item !== regiao);
      for (const outra of scene.regioes) if (outra.teleporte === regiao.id) outra.teleporte = null;
      return { regioes: scene.id };
    } },
    // Notas no mapa: o mestre põe, muda, move e tira. Cada um recebe só as que vê.
    'nota.criar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      if ((scene.notas || []).length >= MAX_NOTES) throw fail(400, `Até ${MAX_NOTES} notas por cena.`);
      const nota = cleanNota(campaignId, { ...body, ...naCena(scene, numero(body.x, scene.largura / 2), numero(body.y, scene.altura / 2)) });
      scene.notas = [...(scene.notas || []), nota];
      return { tokens: true, resultado: { nota: nota.id } };
    } },
    'nota.editar': { mestre: true, run({ state, body, campaignId }) {
      const { scene, nota } = notaArg(state, body.nota);
      const lugar = body.x !== undefined || body.y !== undefined ? naCena(scene, numero(body.x, nota.x), numero(body.y, nota.y)) : {};
      Object.assign(nota, cleanNota(campaignId, { ...body, ...lugar }, nota));
      return { tokens: true };
    } },
    'nota.apagar': { mestre: true, run({ state, body }) {
      const { scene, nota } = notaArg(state, body.nota);
      scene.notas = scene.notas.filter(item => item !== nota);
      return { tokens: true };
    } },
    // Mostrar a todos (no Foundry, "Show Players"): a nota abre na tela de quem está na mesa, mesmo a que só o mestre vê
    // no mapa. Não muda nada guardado.
    'nota.mostrar': { mestre: true, run({ state, body, campaignId }) {
      const { nota } = notaArg(state, body.nota);
      for (const connection of connections.values()) {
        if (connection.campanha === campaignId && !isGm(connection.viewer)) sendEvent(connection, 'nota.aberta', notaVista(connection.viewer, nota, campaignId));
      }
      return {};
    } },
    'tile.criar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      if ((scene.tiles || []).length >= MAX_TILES) throw fail(400, `Até ${MAX_TILES} tiles por cena.`);
      const tile = cleanTile(campaignId, scene, body);
      scene.tiles = [...(scene.tiles || []), tile];
      return { tiles: scene.id, resultado: { tile: tile.id } };
    } },
    'tile.editar': { mestre: true, run({ state, body }) {
      const { scene, tile } = tileArg(state, body.tile);
      if (body.x !== undefined) tile.x = Math.round(real(body.x, -scene.largura, scene.largura * 2, tile.x));
      if (body.y !== undefined) tile.y = Math.round(real(body.y, -scene.altura, scene.altura * 2, tile.y));
      if (body.largura !== undefined) tile.largura = Math.round(real(body.largura, 1, 16000, tile.largura));
      if (body.altura !== undefined) tile.altura = Math.round(real(body.altura, 1, 16000, tile.altura));
      if (body.rotacao !== undefined) tile.rotacao = Math.round(real(body.rotacao, -360, 360, tile.rotacao));
      if (body.alpha !== undefined) tile.alpha = Math.round(real(body.alpha, 0, 1, tile.alpha) * 100) / 100;
      if (body.escondido !== undefined) tile.escondido = Boolean(body.escondido);
      // Para a frente (desenhado por último) ou para trás (primeiro).
      if (body.ordem === 'frente' || body.ordem === 'tras') {
        scene.tiles = scene.tiles.filter(item => item !== tile);
        if (body.ordem === 'frente') scene.tiles.push(tile); else scene.tiles.unshift(tile);
      }
      return { tiles: scene.id };
    } },
    'tile.apagar': { mestre: true, run({ state, body }) {
      const { scene, tile } = tileArg(state, body.tile);
      scene.tiles = scene.tiles.filter(item => item !== tile);
      return { tiles: scene.id };
    } },

    'nevoa.ligar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      scene.nevoa = { ...(scene.nevoa || { tracos: [] }), ativa: Boolean(body.ativa) };
      return { cena: scene.id };
    } },
    'nevoa.traco': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      if (!scene.nevoa || !scene.nevoa.ativa) throw fail(400, 'Ligue a névoa desta cena antes.');
      const modo = body.modo === 'cobrir' ? 'cobrir' : 'revelar';
      const r = int(body.r, 10, 3000, 100);
      const points = (Array.isArray(body.pontos) ? body.pontos : []).slice(0, 60).filter(point => point && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y)));
      if (!points.length) throw fail(400, 'Nenhum ponto.');
      if (scene.nevoa.tracos.length + points.length > MAX_FOG) throw fail(400, 'A névoa desta cena ficou detalhada demais: use Revelar tudo ou Cobrir tudo e pinte de novo.');
      const strokes = points.map(point => ({ modo, x: Math.round(clamp(Number(point.x), 0, scene.largura)), y: Math.round(clamp(Number(point.y), 0, scene.altura)), r, ...noAndar(scene, { andar: AN.conferir(scene, body.andar) }) }));
      scene.nevoa.tracos.push(...strokes);
      return { nevoa: { cena: scene.id, tracos: strokes } };
    } },
    // Cobrir tudo e revelar tudo: com andares, só no andar pedido (os outros ficam como estão).
    'nevoa.limpar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      scene.nevoa = { ativa: true, tracos: tracosDosOutros(scene, body.andar) };
      return { cena: scene.id };
    } },
    'nevoa.tudo': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      scene.nevoa = { ativa: true, tracos: [...tracosDosOutros(scene, body.andar), { modo: 'revelar', tudo: true, ...noAndar(scene, { andar: AN.conferir(scene, body.andar) }) }] };
      return { cena: scene.id };
    } },

    // Paredes: o mestre desenha, muda e apaga. A porta (porta 1) o jogador abre e fecha se um token dele a vê e ela
    // não está trancada (estado 2); a secreta (porta 2) e o trinco são do mestre, como no Foundry.
    'parede.criar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      const novas = (Array.isArray(body.paredes) ? body.paredes : []).slice(0, 200).map(cleanWall).filter(wall => wall.c.length === 4 && (wall.c[0] !== wall.c[2] || wall.c[1] !== wall.c[3]));
      if (!novas.length) throw fail(400, 'Nenhuma parede.');
      if ((scene.paredes || []).length + novas.length > MAX_WALLS) throw fail(400, `Até ${MAX_WALLS} paredes por cena.`);
      scene.paredes = [...(scene.paredes || []), ...novas];
      return { paredes: scene.id, resultado: { paredes: novas.map(wall => wall.id) } };
    } },
    'parede.editar': { mestre: true, run({ state, body }) {
      const { scene, parede } = wallArg(state, body.parede);
      if (body.porta !== undefined) parede.porta = int(body.porta, 0, 2, parede.porta);
      if (body.estado !== undefined) parede.estado = int(body.estado, 0, 2, parede.estado);
      if (body.visao !== undefined) parede.visao = int(body.visao, 0, 30, parede.visao);
      if (body.movimento !== undefined) parede.movimento = int(body.movimento, 0, 30, parede.movimento);
      if (body.som !== undefined) parede.som = int(body.som, 0, 30, SM.somDa(parede));
      if (!parede.porta) parede.estado = 0;
      return { paredes: scene.id };
    } },
    'parede.apagar': { mestre: true, run({ state, body }) {
      const scene = sceneArg(state, body.cena);
      const ids = new Set((Array.isArray(body.paredes) ? body.paredes : [body.parede]).map(String));
      const antes = (scene.paredes || []).length;
      scene.paredes = (scene.paredes || []).filter(wall => !ids.has(wall.id));
      if (scene.paredes.length === antes) throw fail(404, 'Parede não encontrada.');
      return { paredes: scene.id };
    } },
    // O que cada jogador já explorou fica no navegador dele (como a exploração da névoa do Foundry): o mestre manda
    // todos esquecerem (o resetFog).
    'visao.esquecer': { mestre: true, run({ state, body, campaignId }) {
      const cena = sceneArg(state, body.cena).id;
      explorado.esquecer(campaignId, cena);
      return { esquecer: cena };
    } },
    'porta': { run({ state, viewer, body }) {
      const { scene, parede } = wallArg(state, body.parede);
      if (!parede.porta) throw fail(400, 'Isso não é uma porta.');
      if (isGm(viewer)) {
        parede.estado = body.estado === undefined ? (parede.estado === 1 ? 0 : 1) : int(body.estado, 0, 2, parede.estado);
        return { paredes: scene.id };
      }
      if (scene.id !== state.cenaAtiva || parede.porta !== 1) throw fail(404, 'Porta não encontrada.');
      if (parede.estado === 2) throw fail(409, 'A porta está trancada.');
      // O meio da porta fica na própria porta: ela não tapa a si mesma (encostar não conta).
      const meio = { x: (parede.c[0] + parede.c[2]) / 2, y: (parede.c[1] + parede.c[3]) / 2 };
      if (!vePonto(viewer, scene, { ...meio, andar: parede.andar })) throw fail(403, 'Nenhum token seu vê essa porta.');
      parede.estado = parede.estado === 1 ? 0 : 1;
      return { paredes: scene.id };
    } },

    'combate.iniciar': { mestre: true, run({ state, body, campaignId }) {
      const scene = sceneArg(state, body.cena);
      const wanted = Array.isArray(body.tokens) && body.tokens.length ? new Set(body.tokens.map(String)) : null;
      // O veículo não age (quem age é o motorista): fica de fora, a não ser que o mestre peça.
      const chosen = scene.tokens.filter(token => (wanted ? wanted.has(token.id) : (body.escondidos || !token.escondido) && !token.veiculo));
      if (!chosen.length) throw fail(400, 'Não há tokens para o combate nesta cena.');
      const ordem = chosen.map(token => rollInitiative(campaignId, token));
      sortInitiative(ordem);
      // turnos: conta as vezes que passaram (o Suprimido sai no fim da vez seguinte de quem foi suprimido).
      state.combate = { id: newId(), cena: scene.id, rodada: 1, vez: 0, ordem, turnos: 0, inicioDaVez: 0, deathSave: null };
      combatFlow.aoPassarAVez(state, null);
      netFlow.aoPassarAVez(state, campaignId);
      return { combate: true, registro: systemEntry(state, 'Começou o combate. Rodada 1.') };
    } },
    // Passar a vez: o mestre, sempre; o jogador, só na vez do token dele (o Fim do turno do Painel Tático). Quem passa
    // diz de quem é a vez (o clique que chega depois da vez já passada não pula ninguém).
    'combate.proximo': { async run({ state, viewer, body, campaignId }) {
      const combat = state.combate;
      if (!combat) throw fail(400, 'Não há combate.');
      const anterior = combat.ordem[combat.vez] && combat.ordem[combat.vez].token;
      if (!isGm(viewer)) {
        const { token } = anterior ? findToken(state, anterior) : { token: null };
        if (!token || !canControl(viewer, token)) throw fail(403, 'Só na sua vez.');
        if (body.vez !== undefined && String(body.vez) !== anterior) throw fail(409, 'A vez já passou.');
      }
      const scene = sceneById(state, combat.cena);
      const morto = entry => { const token = scene && scene.tokens.find(item => item.id === entry.token); return Boolean(token && token.morto); };
      let entry = null;
      // Quem morreu perde a vez.
      for (let passos = 0; passos < combat.ordem.length; passos += 1) {
        combat.vez += 1;
        if (combat.vez >= combat.ordem.length) {
          combat.vez = 0;
          combat.rodada += 1;
          entry = systemEntry(state, `Rodada ${combat.rodada}.`);
        }
        if (!morto(combat.ordem[combat.vez])) break;
      }
      // O fogo de quem acabou a vez e os efeitos das munições que acabaram (mesa-combate.js).
      await combatFlow.depoisDaVez(state, campaignId, combatFlow.aoPassarAVez(state, anterior));
      netFlow.aoPassarAVez(state, campaignId);
      const atual = combat.deathSave && scene && scene.tokens.find(item => item.id === combat.deathSave);
      const aviso = atual ? systemEntry(state, `${atual.nome} está Mortalmente Ferido: Death Save no começo da vez.`) : null;
      return { combate: true, tokens: true, ...(aviso || entry ? { registro: aviso || entry } : {}) };
    } },
    'combate.anterior': { mestre: true, run({ state }) {
      const combat = state.combate;
      if (!combat) throw fail(400, 'Não há combate.');
      if (combat.vez > 0) combat.vez -= 1;
      else if (combat.rodada > 1) { combat.rodada -= 1; combat.vez = combat.ordem.length - 1; }
      return { combate: true };
    } },
    'combate.iniciativa': { mestre: true, run({ state, body }) {
      const combat = state.combate;
      const entry = combat && combat.ordem.find(item => item.token === String(body.token));
      if (!entry) throw fail(404, 'Esse token não está no combate.');
      keepTurn(combat, () => { entry.iniciativa = int(body.valor, -20, 99, entry.iniciativa); entry.desempate = 0; sortInitiative(combat.ordem); });
      return { combate: true };
    } },
    'combate.adicionar': { mestre: true, run({ state, viewer, body, campaignId }) {
      const combat = state.combate;
      if (!combat) throw fail(400, 'Não há combate.');
      const { scene, token } = tokenArg(state, viewer, body.token);
      if (scene.id !== combat.cena) throw fail(400, 'O token está em outra cena.');
      if (combat.ordem.some(item => item.token === token.id)) throw fail(409, `${token.nome} já está no combate.`);
      keepTurn(combat, () => { combat.ordem.push(rollInitiative(campaignId, token)); sortInitiative(combat.ordem); });
      return { combate: true };
    } },
    'combate.remover': { mestre: true, run({ state, body }) {
      if (!dropFromCombat(state, String(body.token))) throw fail(404, 'Esse token não está no combate.');
      return { combate: true };
    } },
    'combate.encerrar': { mestre: true, run({ state }) {
      if (!state.combate) throw fail(400, 'Não há combate.');
      state.combate = null;
      return { combate: true, registro: systemEntry(state, 'O combate acabou.') };
    } },

    // O servidor rola: ninguém escolhe o próprio resultado, e a conta usa a ficha que está no servidor.
    rolar: { async run({ state, viewer, body, campaignId, color }) {
      const source = rollSource(state, viewer, campaignId, body);
      let rolagem;
      if (body.modo === 'teste') rolagem = skillCheck(viewer, source, body);
      else if (body.modo === 'dados') rolagem = freeRoll(body);
      else if (body.modo === 'lesao') rolagem = criticalInjury(body);
      else if (body.modo === 'reconhecimento') rolagem = recognition(state, viewer, campaignId, body);
      else throw fail(400, 'Rolagem desconhecida.');
      // Sorte (RED p. 99): soma ao teste o que o personagem gastar, até o que tem. Só pelo token dele.
      const sorte = int(body.sorte, 0, 20, 0);
      if (sorte && body.modo === 'teste') {
        const { token } = body.token ? findToken(state, String(body.token)) : { token: null };
        if (!token || token.tipo !== 'pj' || !token.sorte) throw fail(400, 'Para gastar Sorte, role pelo token do personagem.');
        if (sorte > token.sorte.atual) throw fail(400, `Sorte insuficiente (tem ${token.sorte.atual}).`);
        token.sorte = { ...token.sorte, atual: token.sorte.atual - sorte };
        rolagem.partes.push({ rotulo: 'Sorte', valor: sorte });
        rolagem.total += sorte;
        await writeSheet(campaignId, token, { sorte: token.sorte.atual });
      }
      const entry = addEntry(state, { tipo: 'rolagem', autor: authorOf(viewer, color), secreta: Boolean(body.secreta), quem: source ? source.nome : null, rolagem });
      return { registro: entry, tokens: Boolean(sorte), resultado: entryFor(viewer, entry) };
    } },
    // Chat: { texto, para: 'todos' | 'mestre' | id da conta de um jogador (sussurro) }.
    chat: { run({ state, viewer, body, campaignId, color }) {
      const texto = block(body.texto, 1000).trim();
      if (!texto) throw fail(400, 'Escreva a mensagem.');
      const destino = String(body.para || 'todos');
      let para = null;
      let paraNome = '';
      if (destino === 'mestre') { para = []; paraNome = 'Mestre'; }
      else if (destino !== 'todos') {
        const account = presenceOf(campaignId).find(pessoa => pessoa.conta && pessoa.conta === destino) || readCharacters(campaignId).some(doc => doc.dono === destino) && { conta: destino, nome: '' };
        if (!account) throw fail(404, 'Essa pessoa não está nesta campanha.');
        para = [destino];
        paraNome = account.nome || 'Jogador';
      }
      const entry = addEntry(state, { tipo: 'chat', autor: authorOf(viewer, color), texto, ...(para ? { para, paraNome } : {}) });
      return { registro: entry };
    } },
    'registro.limpar': { mestre: true, run({ state }) {
      state.registro = [];
      return { registroLimpo: true };
    } },

    // A ficha de jogo. O mestre muda o dinheiro, os Pontos de Melhoria, a reputação ou a Humanidade: { personagem,
    // campo, delta (soma) ou valor (troca), motivo }. Vai para o extrato da ficha e para o registro, que só o mestre e
    // o dono veem.
    'personagem.ajustar': { mestre: true, async run({ state, viewer, body, campaignId }) {
      const doc = characterArg(campaignId, viewer, body.personagem);
      const campo = String(body.campo || '');
      const feito = await writeCharacter(campaignId, doc.id, atual => characterGame.ajuste(atual, campo, { delta: body.delta, valor: body.valor, motivo: line(body.motivo, 200) }));
      const entry = addEntry(state, { tipo: 'sistema', autor: { nome: 'Mesa', papel: 'sistema', conta: null, cor: '#a9aeaa' }, texto: textoDoAjuste(line(doc.apelido, 40) || line(doc.nome, 40) || 'Personagem', campo, feito), para: doc.dono ? [doc.dono] : [] });
      return { tokens: true, fichas: true, registro: entry, resultado: { antes: feito.antes, depois: feito.depois } };
    } },
    // Equipar, carregar ou guardar um item: { personagem, item, uso }. O jogador, no personagem dele; o mestre, em
    // todos. A armadura muda o SP e a penalidade; a arma guardada sai da mesa.
    'item.uso': { async run({ viewer, body, campaignId }) {
      const doc = characterArg(campaignId, viewer, body.personagem);
      await writeCharacter(campaignId, doc.id, atual => characterGame.comUso(atual, catalog(), String(body.item || ''), String(body.uso || '')));
      return { tokens: true, fichas: true };
    } },
    // O mestre acerta a quantidade de um item (a granada que foi, a munição que o grupo achou): { personagem, item, qtd }.
    'item.qtd': { mestre: true, async run({ viewer, body, campaignId }) {
      const doc = characterArg(campaignId, viewer, body.personagem);
      const id = String(body.item || '');
      const qtd = Number(body.qtd);
      if (!Number.isInteger(qtd) || qtd < 0 || qtd > 99999) throw fail(400, 'Quantidade de 0 a 99999.');
      await writeCharacter(campaignId, doc.id, atual => (characterGame.ficha(atual, catalog()).itens.some(item => item.id === id) ? { mudancas: { itens: { [id]: { qtd } } } } : { erro: 'Esse item não está na ficha.' }));
      return { tokens: true, fichas: true };
    } },
    // O mestre instala o cyberware que a loja entregou: { personagem, item, lugar (mall, clinic, hospital), cobrar,
    // perda (rolar, fixa, nenhuma) }. O servidor rola a perda de Humanidade; o registro mostra os dados ao mestre e ao dono.
    'cyber.instalar': { mestre: true, async run({ state, viewer, body, campaignId, color }) {
      const doc = characterArg(campaignId, viewer, body.personagem);
      const feito = await writeCharacter(campaignId, doc.id, atual => characterGame.instalacao(atual, catalog(), String(body.item || ''), {
        lugar: String(body.lugar || ''), cobrar: body.cobrar !== false, perda: String(body.perda || 'rolar'), rolar: pool
      }));
      const nome = line(doc.apelido, 40) || line(doc.nome, 40) || 'Personagem';
      const conta = [
        feito.modo === 'nenhuma' ? 'sem perda' : `Humanidade −${feito.perda}${feito.dados.length ? ` (${feito.formula}: ${feito.dados.join(' + ')})` : feito.modo === 'fixa' ? ' (fixa)' : ''}`,
        feito.custo ? `−${feito.custo.toLocaleString('pt-BR')}eb` : feito.dv ? 'sem cobrar' : '',
        `agora ${feito.depois.atual}/${feito.depois.max} (EMP ${Math.max(0, Math.floor(feito.depois.atual / 10))})`
      ].filter(Boolean).join(' · ');
      const rolagem = { tipo: 'instalacao', rotulo: `Instalou ${feito.nome} ${feito.onde}${feito.dv ? ` (DV${feito.dv})` : ''}`, dados: feito.dados, total: feito.perda, conta, avisos: feito.avisos };
      const entry = addEntry(state, { tipo: 'rolagem', autor: authorOf(viewer, color), quem: nome, rolagem, para: doc.dono ? [doc.dono] : [] });
      return { tokens: true, fichas: true, registro: entry, resultado: { perda: feito.perda, humanidade: feito.depois, custo: feito.custo } };
    } },
    // O retrato do Painel Tático (M14): { personagem, retrato: { imagens: { notWounded, lightlyWounded, seriouslyWounded,
    // mortallyWounded, dead }, escala, x, y, espelhar, modo } }. As imagens são arquivos da mesa. O dono ou o mestre.
    'retrato.salvar': { run({ state, viewer, body, campaignId }) {
      const doc = characterArg(campaignId, viewer, body.personagem);
      const pedido = body.retrato && typeof body.retrato === 'object' ? body.retrato : {};
      for (const nome of Object.values(pedido.imagens && typeof pedido.imagens === 'object' ? pedido.imagens : {})) {
        if (nome && !IMAGE_FILE.test(String(nome))) throw fail(400, 'O retrato é uma imagem: PNG, JPEG, WebP ou SVG.');
        if (nome) mediaArg(campaignId, nome);
      }
      state.retratos[doc.id] = P.normalizarRetrato(pedido);
      return { fichas: true };
    } },
    // O token dinâmico (M28, onda 3) do personagem ({ personagem }, o dono e o mestre) ou do NPC ({ npc }, só o mestre): a folha
    // guardada, para a janela, e a gravação ({ arte }; null tira).
    'arte.ver': { local: true, run({ state, viewer, body, campaignId }) {
      const arte = state.artes[arteArg(state, viewer, body, campaignId)] || null;
      return { resultado: { arte, url: arte ? mediaUrl(viewer, campaignId, arte.folha) : '' } };
    } },
    'arte.salvar': { run({ state, viewer, body, campaignId }) {
      const chave = arteArg(state, viewer, body, campaignId);
      if (!body.arte) { delete state.artes[chave]; return { tokens: true }; }
      const arte = AR.limpar(body.arte);
      if (!arte) throw fail(400, 'Escolha a folha do token e corte os quadros.');
      if (!/\.(png|webp)$/.test(arte.folha)) throw fail(400, 'A folha do token é PNG ou WebP, com o fundo transparente.');
      mediaArg(campaignId, arte.folha);
      state.artes[chave] = arte;
      return { tokens: true };
    } },
    // Virar sem andar: { token, giro } (em graus, como o do Foundry: 0 para baixo, 90 para a esquerda).
    'token.virar': { run({ state, viewer, body }) {
      const { token } = tokenArg(state, viewer, body.token);
      if (!canControl(viewer, token)) throw fail(403, 'Esse token não é seu.');
      token.giro = AR.limparGiro(body.giro);
      return { tokens: true };
    } },
    // O estilo do Painel Tático padrão da mesa: { estilo } (null volta ao da wiki). Sem a posição: cada tela é uma.
    'painel.estiloDaMesa': { mestre: true, run({ state, body }) {
      if (body.estilo && typeof body.estilo === 'object') {
        const { x, y, ...visual } = P.normalizarEstilo(body.estilo);
        state.estiloDaMesa = { ...visual, posicao: 'base', x: null, y: null };
      } else delete state.estiloDaMesa;
      return { estiloDaMesa: true };
    } },
    // As fichas de NPC do mestre. { npc } cria; { id, npc } muda. A importação manda { npc, origem } (o ator do Foundry):
    // o que já veio não entra de novo (409), a não ser com substituir.
    'npc.salvar': { mestre: true, run({ state, body, campaignId }) {
      const lista = npcsOf(state);
      const input = body.npc && typeof body.npc === 'object' ? body.npc : {};
      const origem = cleanOrigem(body.origem);
      const atual = body.id ? lista.find(npc => npc.id === String(body.id))
        : origem ? lista.find(npc => npc.origem && npc.origem.id === origem.id && npc.origem.mundo === origem.mundo) : null;
      if (body.id && !atual) throw fail(404, 'NPC não encontrado.');
      if (atual && !body.id && !body.substituir) throw fail(409, `${atual.nome} já foi importado.`);
      if (atual) {
        Object.assign(atual, body.id ? cleanNpc(campaignId, input, atual) : cleanNpc(campaignId, input));
        return { npcs: true, resultado: { id: atual.id } };
      }
      if (lista.length >= MAX_NPCS) throw fail(400, `Até ${MAX_NPCS} NPCs: apague um antes.`);
      const npc = { id: `meu:${newId()}`, ...cleanNpc(campaignId, input), ...(origem ? { origem } : {}) };
      lista.push(npc);
      return { npcs: true, resultado: { id: npc.id } };
    } },
    // Copiar uma ficha (da wiki ou do mestre) para uma do mestre, para mudar: { de, nome? } (sem o nome, "X (cópia)").
    // A ficha inteira de um NPC (a do livro ou a do mestre), para a janela da ficha na mesa. Não muda nada.
    'npc.ver': { mestre: true, local: true, run({ state, body }) {
      const npc = npcPorId(state, String(body.id || ''));
      if (!npc) throw fail(404, 'Ficha de NPC não encontrada.');
      return { resultado: npc };
    } },
    'npc.copiar': { mestre: true, run({ state, body, campaignId }) {
      const de = npcPorId(state, String(body.de || ''));
      if (!de) throw fail(404, 'Ficha de NPC não encontrada.');
      const lista = npcsOf(state);
      if (lista.length >= MAX_NPCS) throw fail(400, `Até ${MAX_NPCS} NPCs: apague um antes.`);
      const doLivro = R.spDaFicha(de.armadura);
      const sp = de.proprio ? de.sp : { cabeca: doLivro.cabeca.max, corpo: doLivro.corpo.max };
      const notas = de.proprio ? de.notas : [de.livro ? `Do livro: ${de.livro}${de.pagina ? `, p. ${de.pagina}` : ''}.` : '', de.armadura ? `Armadura: ${de.armadura}.` : ''].filter(Boolean).join('\n');
      const npc = { id: `meu:${newId()}`, ...cleanNpc(campaignId, {
        nome: (line(body.nome, 40) || `${de.nome} (cópia)`).slice(0, 40), grupo: de.proprio ? de.grupo : 'Meus NPCs', tipo: de.tipo || 'pessoa', hp: de.hp, stats: de.stats,
        pericias: de.pericias.map(({ nome, base }) => ({ nome, base })), armas: de.armas, sp, notas, midia: de.midia || ''
      }) };
      lista.push(npc);
      return { npcs: true, resultado: { id: npc.id } };
    } },
    // Copiar para ▸ outra campanha uma ficha do mestre (com a imagem): { id, para }. A que já foi antes não duplica.
    'npc.copiarPara': { mestre: true, async run({ state, body, campaignId, identity }) {
      const destino = destinoDaCopia(identity, campaignId, body.para);
      const npc = npcsOf(state).find(item => item.id === String(body.id || ''));
      if (!npc) throw fail(404, 'NPC não encontrado.');
      await copiarMidias(campaignId, destino, [npc.midia, ...folhasDosNpcs(state, [npc.id])]);
      const copia = npcNoDestino(npc, campaignId, destino);
      const alvo = tableOf(destino);
      copiarArtes(state, alvo.state, [npc.id], new Map([[npc.id, copia.id]]));
      alvo.seq += 1;
      save(alvo);
      broadcast(destino, { npcs: true });
      return { resultado: { id: copia.id, campanha: destino } };
    } },
    // Apagar uma ficha do mestre: { id }. Os tokens que já estão nas cenas ficam (têm a cópia deles).
    'npc.apagar': { mestre: true, run({ state, body }) {
      const lista = npcsOf(state);
      const index = lista.findIndex(npc => npc.id === String(body.id || ''));
      if (index < 0) throw fail(404, 'NPC não encontrado.');
      lista.splice(index, 1);
      return { npcs: true };
    } },
    // Ataque, defesa, dano, Death Save, estabilizar, recarregar: mesa-combate.js.
    ...combatFlow.operations,
    // Agarrar, escapar, soltar, estrangular, derrubar, o escudo humano, levantar-se e os movimentos das Artes Marciais:
    // mesa-luta.js.
    ...lutaFlow.operations,
    // A NET: as arquiteturas (mesa-netrun.js).
    ...netFlow.operations,
    // Playlists, o que toca e a importação das playlists do Foundry: mesa-audio.js.
    ...audioFlow.operations,
    ...Object.assign({}, ...modulos.map(modulo => modulo.operations || {}))
  };

  // ---------------- Rotas ----------------
  function readJson(request, limit = MAX_BODY) {
    return new Promise((resolve, reject) => {
      if (!/^application\/json\b/i.test(request.headers['content-type'] || '')) return reject(fail(415, 'Envie JSON (Content-Type: application/json).'));
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => {
        body += chunk;
        if (body.length > limit) { reject(fail(413, 'Conteúdo grande demais.')); request.destroy(); }
      });
      request.on('end', () => {
        try { const data = JSON.parse(body || '{}'); resolve(data && typeof data === 'object' && !Array.isArray(data) ? data : {}); } catch { reject(fail(400, 'JSON inválido.')); }
      });
      request.on('error', reject);
    });
  }
  // A conexão ao vivo de quem pede (para o cursor e o "ver cena"), só se for da mesma pessoa e da mesma campanha.
  function connectionOf(id, viewer, campaignId) {
    const connection = connections.get(String(id || ''));
    return connection && connection.campanha === campaignId && connection.viewer.papel === viewer.papel && connection.viewer.conta === viewer.conta ? connection : null;
  }

  async function runOperation(request, response, identity, campaignId) {
    const body = await readJson(request);
    const viewer = viewerOf(identity);
    const operation = Object.hasOwn(OPERATIONS, body.tipo) ? OPERATIONS[body.tipo] : null;
    if (!operation) return json(response, 400, { erro: 'Operação desconhecida.' });
    if (operation.mestre && !isGm(viewer)) return json(response, 403, { erro: 'Só o mestre.' });
    const table = tableOf(campaignId);
    const connection = connectionOf(body.conexao, viewer, campaignId);
    const olhares = modulos.map(modulo => modulo.antes && modulo.antes({ state: table.state, viewer, body, campaignId })).filter(Boolean);
    const effects = await operation.run({ table, state: table.state, viewer, identity, body, campaignId, connection, color: connection ? connection.cor : colorOf(viewer, campaignId) });
    if (!operation.local) carimbarAndares(table.state, body);
    // Quem andou fica virado para onde foi.
    if (effects && effects.movimentos) for (const scene of table.state.cenas) for (const token of scene.tokens) {
      const giro = AR.giroDoCaminho(effects.movimentos[token.id]);
      if (giro !== null) token.giro = giro;
    }
    if (operation.local) return json(response, 200, { ok: true, ...(effects && effects.resultado !== undefined ? { resultado: effects.resultado } : {}) });
    for (const olhar of olhares) olhar(effects);
    // O agarrão que não vale mais (quem agarra morreu ou desmaiou, o outro saiu da cena) acaba aqui, depois de cada mudança.
    if (effects.tokens || effects.cena) lutaFlow.conferir(table.state, campaignId);
    table.seq += 1;
    save(table);
    broadcast(campaignId, effects);
    return json(response, 200, { ok: true, seq: table.seq, ...(effects.resultado !== undefined ? { resultado: effects.resultado } : {}) });
  }

  // Cursor, ping e régua: passam para quem está na mesma cena e não ficam gravados.
  async function relayActivity(request, response, identity, campaignId) {
    const body = await readJson(request, 8 * 1024);
    const viewer = viewerOf(identity);
    const connection = connectionOf(body.conexao, viewer, campaignId);
    if (!connection) return json(response, 409, { erro: 'Conexão da mesa não encontrada: recarregue a página.' });
    const state = tableOf(campaignId).state;
    const sceneId = sceneIdOf(connection, state);
    const point = value => (value && Number.isFinite(Number(value.x)) && Number.isFinite(Number(value.y)) ? { x: Math.round(Number(value.x)), y: Math.round(Number(value.y)) } : null);
    const message = { de: connection.id, nome: viewer.nome, cor: connection.cor, cena: sceneId };
    if (body.cursor !== undefined) message.cursor = point(body.cursor);
    if (body.ping) {
      message.ping = point(body.ping);
      // Puxar todos para o ping (no Foundry, Shift no ping do mestre).
      if (message.ping && body.ping.puxar && isGm(viewer)) message.ping.puxar = true;
    }
    if (body.regua !== undefined) message.regua = Array.isArray(body.regua) ? body.regua.slice(0, 2).map(point).filter(Boolean) : null;
    for (const other of connections.values()) {
      if (other !== connection && other.campanha === campaignId && sceneIdOf(other, state) === sceneId && !(other.response.writableLength > FILA_DO_CURSOR)) sendEvent(other, 'atividade', message);
    }
    return json(response, 200, { ok: true });
  }

  // Mapas, vídeos, tiles e imagens de token, guardados pelo hash do conteúdo (o mesmo arquivo duas vezes ocupa um só).
  // Vai direto para o disco enquanto chega: o servidor tem 1 GB de memória e um mapa do Foundry passa de 60 MB.
  // limites: o tamanho de cada tipo (o mestre, todos; o jogador, só a imagem do retrato).
  // Sem espaço no disco (o DISCO_MIN_LIVRE_MB do server.js, contando o que vai chegar), nada entra: a wiki grava no mesmo.
  const espacoPara = bytes => { try { const s = fs.statfsSync(dataDir); return s.bavail * s.bsize - bytes >= discoMinimoLivre; } catch { return true; } };
  const envios = new Map();
  function passouDosEnvios(conta) {
    const agora = Date.now();
    const recentes = (envios.get(conta) || []).filter(quando => agora - quando < 3600_000);
    if (recentes.length >= ENVIOS_DO_JOGADOR) return true;
    envios.set(conta, [...recentes, agora]);
    return false;
  }
  function receiveMedia(request, response, campaignId, limites = MEDIA_LIMIT_MB) {
    return new Promise(resolve => {
      const type = String(request.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const extension = MEDIA_TYPES[type];
      if (extension && !limites[extension]) { json(response, 415, { erro: 'Você envia só a imagem do retrato: PNG, JPEG ou WebP.' }); return resolve(); }
      if (!extension) { json(response, 415, { erro: 'Envie PNG, JPEG, WebP, SVG, WebM ou MP4 (imagem e vídeo), ou MP3, OGG, M4A, WAV ou FLAC (música).' }); return resolve(); }
      const limit = limites[extension] * 1024 * 1024;
      const declarado = Number(request.headers['content-length']) || 0;
      if (declarado <= limit && !espacoPara(declarado)) { json(response, 507, { erro: 'O servidor está sem espaço em disco: apague um mapa antigo ou avise quem cuida dele.' }); return resolve(); }
      const folder = path.join(tableDir(campaignId), 'midia');
      fs.mkdirSync(folder, { recursive: true });
      const temporary = path.join(folder, `.envio-${newId()}.tmp`);
      const out = fs.createWriteStream(temporary);
      const hash = crypto.createHash('sha1');
      let size = 0;
      let head = Buffer.alloc(0);
      let done = false;
      // Recusado: fecha e apaga o temporário antes de responder (no Windows, arquivo aberto não se apaga).
      const finish = (status, data) => {
        if (done) return;
        done = true;
        const reply = () => { json(response, status, data); resolve(); };
        if (status === 200) return reply();
        const apagar = () => fs.rm(temporary, { force: true }, reply);
        if (out.closed) return apagar();
        out.once('close', apagar);
        out.destroy();
      };
      request.on('data', chunk => {
        if (done) return;
        size += chunk.length;
        if (size > limit) { finish(413, { erro: `Arquivo grande demais (até ${limites[extension]} MB).` }); request.resume(); return; }
        if (head.length < 2048) head = Buffer.concat([head, chunk]).subarray(0, 2048);
        hash.update(chunk);
        if (!out.write(chunk)) { request.pause(); out.once('drain', () => request.resume()); }
      });
      request.on('error', () => finish(400, { erro: 'O envio caiu no meio.' }));
      out.on('error', error => finish(500, { erro: `Não gravou o arquivo (${error.message}).` }));
      request.on('end', () => {
        if (done) return;
        out.end(() => {
          if (done) return;
          if (!looksLike(head, extension)) return finish(415, { erro: 'O arquivo não parece ser o que diz ser.' });
          const name = `${hash.digest('hex')}.${extension}`;
          const file = path.join(folder, name);
          try {
            if (fs.existsSync(file)) fs.rmSync(temporary, { force: true });
            else fs.renameSync(temporary, file);
          } catch (error) {
            return finish(500, { erro: `Não gravou o arquivo (${error.message}).` });
          }
          finish(200, { midia: name });
        });
      });
    });
  }
  // Com Range: o navegador pede o vídeo aos pedaços (o Safari só toca vídeo assim).
  function serveMedia(request, response, campaignId, name) {
    if (!MEDIA_FILE.test(name)) return json(response, 404, { erro: 'Arquivo não encontrado.' });
    const file = path.join(tableDir(campaignId), 'midia', name);
    fs.stat(file, (error, stats) => {
      if (error || !stats.isFile()) return json(response, 404, { erro: 'Arquivo não encontrado.' });
      const extension = name.split('.').pop();
      const headers = {
        'Content-Type': MEDIA_CONTENT[extension], 'Cache-Control': 'private, max-age=31536000, immutable', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff',
        // SVG aberto direto no navegador não roda script nenhum.
        ...(extension === 'svg' ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {})
      };
      let start = 0;
      let end = stats.size - 1;
      let status = 200;
      const range = /^bytes=(\d*)-(\d*)$/.exec(String(request.headers.range || ''));
      if (range && (range[1] || range[2])) {
        if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), end); } else start = Math.max(0, stats.size - Number(range[2]));
        if (start > end) { response.writeHead(416, { 'Content-Range': `bytes */${stats.size}` }); return response.end(); }
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${stats.size}`;
      }
      headers['Content-Length'] = end - start + 1;
      response.writeHead(status, headers);
      if (request.method === 'HEAD' || response.destroyed) return response.end();
      // O pipeline fecha o arquivo quando o navegador desiste no meio (pular um pedaço do vídeo). Com o .pipe, ele ficava
      // aberto, e a wiki chegava ao limite de arquivos abertos.
      pipeline(fs.createReadStream(file, { start, end }), response, () => {});
    });
  }

  // ---------------- O hub das mesas (hub.js, na wiki) ----------------
  // O resumo da mesa de uma campanha, sem entrar nela: a chave, quem está, a cena aberta e o combate. O jogador só vê a mesa
  // com a chave na wiki (a do Foundry, com o mestre preparando as cenas, fica vazia para ele) e, da cena, só o nome da
  // aberta, que ele vê ao entrar. O mestre vê também as cenas (para abrir outra pelo hub).
  function resumoPara(identity, campaignId) {
    const viewer = viewerOf(identity);
    const ligada = campaigns.mesaNaWiki(campaignId);
    if (!isGm(viewer) && !ligada) return { ligada, pessoas: [], cena: null, combate: null };
    const state = tableOf(campaignId).state;
    const ativa = sceneById(state, state.cenaAtiva);
    const combate = state.combate && (isGm(viewer) || state.combate.cena === state.cenaAtiva) ? { rodada: state.combate.rodada || 1, naCenaAberta: state.combate.cena === state.cenaAtiva } : null;
    const pessoas = presenceOf(campaignId).map(pessoa => ({ nome: pessoa.nome, papel: pessoa.papel, cor: pessoa.cor, eu: pessoa.papel === viewer.papel && pessoa.conta === viewer.conta, ...(isGm(viewer) ? { conta: pessoa.conta } : {}) }));
    return { ligada, pessoas, cena: ativa ? { nome: ativa.nome } : null, combate, ...(isGm(viewer) ? { cenas: state.cenas.map(scene => ({ id: scene.id, nome: scene.nome, ativa: scene.id === state.cenaAtiva, ...(scene.pasta ? { pasta: scene.pasta } : {}) })) } : {}) };
  }
  // Sair da mesa pelo hub: as abas desta pessoa nesta campanha recebem "saida" e fecham (a página não reconecta sozinha). O
  // mestre também tira alguém (conta: o id da conta do jogador), que pode entrar de novo quando quiser: não é um banimento.
  async function sair(request, response, identity, campaignId) {
    const body = await readJson(request, 2048);
    const viewer = viewerOf(identity);
    const outro = body.conta !== undefined && body.conta !== null && body.conta !== viewer.conta;
    if (outro && !isGm(viewer)) return json(response, 403, { erro: 'Só o mestre tira alguém da mesa.' });
    const alvo = outro ? { papel: 'jogador', conta: String(body.conta) } : { papel: viewer.papel, conta: viewer.conta };
    const delas = [...connections.values()].filter(connection => connection.campanha === campaignId && connection.viewer.papel === alvo.papel && connection.viewer.conta === alvo.conta);
    for (const connection of delas) { sendEvent(connection, 'saida', { porMestre: outro }); connection.response.end(); }
    return json(response, 200, { ok: true, abas: delas.length });
  }

  async function route(request, response, pathname) {
    const identity = who(request);
    if (identity.papel === 'visitante') return json(response, 401, { erro: 'Entre com o seu código para usar a mesa.' });
    if (pathname === '/api/mesa/campanhas' && request.method === 'GET') return json(response, 200, { papel: identity.papel, campanhas: campanhasPara(identity) });
    const query = new URL(request.url, 'http://localhost').searchParams;
    const campaignId = campaignFor(identity, query.get('campanha'));
    if (!campaignId) return json(response, 404, { erro: 'Campanha não encontrada.' });
    if (pathname === '/api/mesa/resumo' && request.method === 'GET') return json(response, 200, resumoPara(identity, campaignId));
    if (pathname === '/api/mesa/sair' && request.method === 'POST') return sair(request, response, identity, campaignId);
    if (!podeEntrar(identity, campaignId)) return json(response, 403, { erro: SEM_CHAVE, foundry: true });
    const method = request.method;
    if (pathname === '/api/mesa/estado' && method === 'GET') {
      const viewer = viewerOf(identity);
      return json(response, 200, stateFor({ id: null, campanha: campaignId, viewer, cor: colorOf(viewer, campaignId), cena: null, vistos: new Map() }));
    }
    if (pathname === '/api/mesa/eventos' && method === 'GET') return openStream(request, response, identity, campaignId);
    if (pathname === '/api/mesa/op' && method === 'POST') return runOperation(request, response, identity, campaignId);
    if (pathname === '/api/mesa/atividade' && method === 'POST') return relayActivity(request, response, identity, campaignId);
    if (pathname === '/api/mesa/midia' && method === 'POST' && identity.papel !== 'mestre' && passouDosEnvios(identity.conta.id)) return json(response, 429, { erro: 'Muitas imagens enviadas seguidas: espere uma hora.' });
    if (pathname === '/api/mesa/midia' && method === 'POST') return receiveMedia(request, response, campaignId, identity.papel === 'mestre' ? MEDIA_LIMIT_MB : MEDIA_DO_JOGADOR);
    const media = pathname.match(/^\/api\/mesa\/midia\/([^/]+)$/);
    if (media && (method === 'GET' || method === 'HEAD')) return serveMedia(request, response, campaignId, media[1]);
    return json(response, 404, { erro: 'Rota da mesa não encontrada.' });
  }

  // A ficha mudou fora da mesa (o Foundry mandou o HP, o mestre mexeu na wiki): a cada poucos segundos, os tokens dos
  // personagens das cenas que alguém está vendo pegam o HP, o nome do dono e o retrato de agora.
  function syncCharacters() {
    const campaignsOnline = new Set([...connections.values()].map(connection => connection.campanha));
    for (const campaignId of campaignsOnline) {
      const table = tableOf(campaignId);
      let changed = false;
      for (const scene of table.state.cenas) {
        for (const token of scene.tokens) {
          if (token.tipo !== 'pj' || writing.has(token.personagem)) continue;
          const doc = readCharacter(campaignId, token.personagem);
          if (!doc) continue;
          // O token posto na preparação, com a mesa no Foundry: ele entra em jogo quando a mesa da campanha passa para a wiki.
          if (mesaNaWiki(campaignId) && doc.resultado && !characterGame.viva(doc)) void entrarEmJogo(campaignId, doc.id).catch(error => console.error('Mesa:', error.message));
          const fresh = { ...combatFields(doc), imagem: portraitOf(doc), dono: doc.dono || null };
          if (Object.keys(fresh).some(key => JSON.stringify(fresh[key]) !== JSON.stringify(token[key]))) {
            Object.assign(token, fresh);
            changed = true;
          }
        }
      }
      if (changed) { save(table); broadcast(campaignId, { tokens: true }); }
      // As fichas de jogo (o dinheiro, a Humanidade, o inventário) também mudam fora da mesa.
      sendCards(campaignId);
    }
  }
  // Um erro aqui (uma ficha estranha) não pode derrubar a wiki: fica no registro, e a próxima conferência tenta de novo.
  const conferirPersonagens = () => { try { syncCharacters(); } catch (error) { console.error('Mesa: as fichas', error); } };
  const syncTimer = setInterval(conferirPersonagens, SYNC);
  syncTimer.unref();

  async function handle(request, response, pathname) {
    try {
      await route(request, response, pathname);
    } catch (error) {
      if (response.headersSent) return void response.destroy();
      if (error.status) return void json(response, error.status, { erro: error.message });
      console.error('Mesa:', error);
      json(response, 500, { erro: 'Erro na mesa.' });
    }
  }
  // Grava já o que estiver esperando (ao desligar o servidor e nos testes).
  handle.flush = () => Promise.all([explorado.flush(), ...[...tables.values()].map(flushTable)]);
  // Quantos estão na mesa da wiki de cada campanha, e as campanhas de quem pede com a chave e a conta (a barra da wiki).
  handle.connected = campaignId => presenceOf(campaignId).length;
  handle.campanhasPara = campanhasPara;
  // Todos os que estão em alguma mesa: a atualização do servidor espera os jogadores saírem (servidor/atualizar.sh).
  handle.pessoas = () => {
    const todas = new Map([...connections.values()].map(({ viewer }) => [isGm(viewer) ? 'mestre' : viewer.conta, viewer.papel]));
    return { pessoas: todas.size, jogadores: [...todas.values()].filter(papel => papel !== 'mestre').length };
  };
  handle.close = () => { fechada = true; clearInterval(syncTimer); audioFlow.pararRelogios(); for (const connection of connections.values()) connection.response.end(); };
  // Confere as fichas na hora (o characterApi.aoMudar do server.js), sem esperar os 4 segundos.
  handle.syncCharacters = conferirPersonagens;
  return handle;
};
module.exports.ROUTES = ROUTES;
// As cores das contas (o teste confere que nenhuma é das que querem dizer algo na mesa).
module.exports.CORES_DAS_CONTAS = COLORS;
