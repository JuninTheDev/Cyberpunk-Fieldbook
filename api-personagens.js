// API dos personagens dos jogadores, dos códigos de acesso e das campanhas. Carregada pelo server.js.
//
// Quem é quem:
//   mestre    → este computador (ou o cookie do GM_KEY), como no resto da wiki: vê todas as campanhas;
//   jogador   → entrou com o código que o mestre criou (cookie "jogador"): vê só as campanhas em que joga;
//   visitante → qualquer outro: não vê personagem nem campanha nenhuma (só as regras, que são arquivos).
// Dentro de uma campanha, cada jogador vê os próprios personagens inteiros e os dos outros resumidos (nome, apelido,
// Role e retrato). De outra campanha, nada: o servidor responde como se não existisse.
//
// Arquivos: contas-jogadores.json (códigos; nunca vai para os jogadores nem para o git), personagens/<id>.json, um
// por personagem (apagar move para personagens/apagados/), e o que api-campanhas.js guarda de cada campanha.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createCampaigns } = require('./api-campanhas');
const { createAccountStores } = require('./api-contas');
const { createNetwire } = require('./api-netwire');
const { createInventory, cleanRequest } = require('./api-inventario');
const { createTrades } = require('./api-trocas');
const characterRoles = require('./personagem-roles');
const characterCyberware = require('./personagem-cyberware');
const characterGame = require('./personagem-jogo');
const livingSheet = require('./ficha-viva');
// O loja-vitrine.js fica na memória: mudar ele reinicia a wiki no servidor (o servidor/atualizar.sh, desde a fase 6b da
// reestruturação de UX; antes, a vitrine nova só valia no reinício seguinte).
const shopShowcase = require('./loja-vitrine');
const creationRules = require('./system-criacao');

const MAX_BODY = 300 * 1024;
const MAX_PUBLISH = 2_000_000;
const MAX_PER_PLAYER = 20;

// Quem chegou, para o limite de tentativas (aqui e na senha do mestre, no server.js). Só um intermediário nesta
// máquina (a conexão vem do próprio servidor) diz quem está do outro lado:
//   · no servidor (MODO=hospedado), o Caddy, que põe o endereço de quem chegou no fim do X-Forwarded-For. O que vem
//     antes, e o CF-Connecting-IP, que ninguém confere lá, quem manda é o visitante;
//   · em casa, o túnel do Cloudflare (abrir-online.ps1), pelo CF-Connecting-IP.
// Quem chega direto (pela rede de casa) é o endereço da própria conexão: um cabeçalho, ali, viria dele.
function ipDoCliente(request, { hospedado = false } = {}) {
  const conexao = String((request.socket && request.socket.remoteAddress) || '');
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(conexao)) return conexao;
  const ultimoDoCaddy = String(request.headers['x-forwarded-for'] || '').split(',').map(ip => ip.trim()).filter(Boolean).pop();
  if (hospedado) return ultimoDoCaddy || conexao;
  return String(request.headers['cf-connecting-ip'] || '').trim() || ultimoDoCaddy || conexao;
}

// Tentativas erradas por endereço: no máximo "maximo" a cada "janela". Cada endereço novo que erra vira uma entrada:
// quando o mapa chega ao "teto", as vencidas saem.
function limiteDeTentativas({ maximo = 10, janela = 10 * 60 * 1000, teto = 5000, agora = () => Date.now() } = {}) {
  const tentativas = new Map();
  return {
    // Conta uma tentativa; true quando ela passa do limite.
    excedeu(ip) {
      const instante = agora();
      if (tentativas.size >= teto) for (const [chave, entrada] of tentativas) if (instante > entrada.ate) tentativas.delete(chave);
      const entrada = tentativas.get(ip);
      if (!entrada || instante > entrada.ate) { tentativas.set(ip, { contagem: 1, ate: instante + janela }); return false; }
      entrada.contagem += 1;
      return entrada.contagem > maximo;
    },
    restantes: ip => Math.max(0, maximo - ((tentativas.get(ip) || {}).contagem || 0)),
    esquecer: ip => tentativas.delete(ip),
    get tamanho() { return tentativas.size; }
  };
}

module.exports = function createCharacterApi({ dataDir, legacyDir = dataDir, docsDir = '', isGameMaster, send, writeJsonAtomic, sameSecret, foundryUrl = '', catalogFile = '', secureCookies = false, hospedado = false, ia = {}, discoMinimoLivre = 300 * 1024 * 1024, tableStatus = async () => null }) {
  const campaigns = createCampaigns({ dataDir, legacyDir, writeJsonAtomic, docsDir });
  const { sessions, preferences } = createAccountStores({ dataDir, writeJsonAtomic });
  // O disco e o ritmo de quem escreve (a fase 2 da auditoria de 2026-11-16): criar, subir o retrato e apagar num laço
  // enchia o disco do servidor (o apagado e o retrato ficam), sem limite. Agora, por conta de jogador, 30 por hora dessas
  // escritas pesadas; e, com menos de 300 MB livres (o DISCO_MIN_LIVRE_MB do server.js), nenhuma escrita de personagem.
  const pesadas = limiteDeTentativas({ maximo: 30, janela: 60 * 60 * 1000 });
  const semEspaco = () => { try { const s = fs.statfsSync(dataDir); return s.bavail * s.bsize < discoMinimoLivre; } catch { return false; } };
  function barrarEscrita(identity, { pesada = false } = {}) {
    if (semEspaco()) return { status: 507, erro: 'O servidor está sem espaço em disco: nada foi gravado. Avise o mestre.' };
    if (pesada && identity.papel === 'jogador' && pesadas.excedeu(identity.conta.id)) return { status: 429, erro: 'Muitos personagens criados, apagados ou retratos enviados seguidos: espere uma hora.' };
    return null;
  }
  // Documentos do mestre: os .md de documentos/<id da campanha>/ no projeto (vêm pelo git, como o resto da wiki).
  // documentos/night-city/ é de todas as campanhas. O título é o primeiro "# " do arquivo.
  function documentsOf(folder) {
    let files = [];
    try { files = fs.readdirSync(path.join(docsDir, folder)).filter(file => /^[\w.-]+\.md$/i.test(file)).sort((a, b) => a.localeCompare(b, 'pt')); } catch { return []; }
    return files.map(file => {
      let head = '';
      try { head = fs.readFileSync(path.join(docsDir, folder, file), 'utf8').slice(0, 600); } catch { /* sem leitura: o nome do arquivo serve */ }
      const title = (head.match(/^﻿?#\s+(.+)$/m) || [])[1];
      return { arquivo: `documentos/${folder}/${file}`, titulo: (title || file.replace(/\.md$/i, '').replace(/[-_]+/g, ' ')).trim().slice(0, 120) };
    });
  }
  // Catálogo da loja (loja-catalogo.js, o mesmo que a wiki carrega): o servidor confere os pedidos e calcula o total.
  let catalogCache = { mtime: 0, items: new Map() };
  function catalog() {
    try {
      const mtime = fs.statSync(catalogFile).mtimeMs;
      if (mtime !== catalogCache.mtime) {
        const text = fs.readFileSync(catalogFile, 'utf8');
        const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
        catalogCache = { mtime, items: new Map(data.itens.map(item => [item.id, item])) };
      }
    } catch { /* sem catálogo: nenhum pedido passa */ }
    return catalogCache.items;
  }
  // O importador do Foundry roda no navegador do mestre, em outra origem: só essas origens recebem CORS.
  // Com credenciais: no servidor, o Foundry (mesa.dominio) manda o cookie do mestre da wiki (wiki.dominio).
  const originOf = url => { try { return new URL(url).origin; } catch { return ''; } };
  const foundryOrigins = new Set(['http://localhost:30000', 'http://127.0.0.1:30000', originOf(foundryUrl), ...String(process.env.FOUNDRY_ORIGIN || '').split(',').map(origin => origin.trim())].filter(Boolean));
  const accountsFile = path.join(dataDir, 'contas-jogadores.json');
  const charactersDir = path.join(dataDir, 'personagens');
  const json = (response, status, data, headers = {}) => send(response, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', ...headers });

  // ---------------- Contas ----------------
  // Cada código joga numa ou mais campanhas. Os de antes das campanhas são do Protocolo Morana.
  const withCampaigns = account => ({ ...account, campanhas: Array.isArray(account.campanhas) ? [...new Set(account.campanhas.map(String))] : [campaigns.first] });
  const readAccounts = () => {
    try { return (JSON.parse(fs.readFileSync(accountsFile, 'utf8')).contas || []).map(withCampaigns); } catch { return []; }
  };
  const saveAccounts = accounts => writeJsonAtomic(accountsFile, { contas: accounts });
  // Fila por arquivo: quem muda um arquivo espera a vez, relê e grava sem esperar nada no meio. Sem isso, dois
  // pedidos ao mesmo tempo (a ficha do Foundry chegando enquanto o jogador salva) liam o mesmo arquivo e o segundo a
  // gravar apagava o que o primeiro tinha mudado.
  const queues = new Map();
  function lockOn(key, task) {
    const run = (queues.get(key) || Promise.resolve()).then(task, task);
    const tail = run.catch(() => null);
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  }
  // As contas, do mesmo jeito: change(lista) muda a lista; false = nada a gravar; { status, data } = desiste.
  const updateAccounts = change => lockOn(accountsFile, async () => {
    const accounts = readAccounts();
    const result = change(accounts);
    if (result === false || (result && result.status)) return result || {};
    await saveAccounts(result && result.accounts ? result.accounts : accounts);
    return result || {};
  });
  // Código fácil de ditar: sem 0/O, 1/I/L.
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const randomFrom = (chars, length) => Array.from(crypto.randomBytes(length), byte => chars[byte % chars.length]).join('');
  const newCode = () => `NC-${randomFrom(CODE_CHARS, 4)}-${randomFrom(CODE_CHARS, 4)}`;
  const newId = () => randomFrom('abcdefghijkmnpqrstuvwxyz23456789', 10);
  const playerCookie = request => {
    try { return decodeURIComponent(((request.headers.cookie || '').match(/(?:^|;\s*)jogador=([^;]+)/) || [])[1] || ''); }
    catch { return ''; } // Um cookie malformado vale como ausente, sem interromper a wiki.
  };
  const findAccount = code => code ? readAccounts().find(account => sameSecret(account.codigo, code)) : null;
  // O cookie do jogador: a sessão (só um identificador aleatório). Max-Age 0 apaga. No servidor (https), só vai por https.
  const sessionCookie = (token, maxAge = 31536000) => `jogador=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`;
  // Tira a conta de todos os aparelhos: as sessões acabam, e o cookie antigo (com o código) deixa de valer.
  async function disconnect(accountId) {
    await updateAccounts(list => {
      const account = list.find(item => item.id === accountId);
      if (!account || account.cookieAntigo === false) return false;
      account.cookieAntigo = false;
      return {};
    });
    await sessions.removeAccount(accountId);
  }

  // campanhas: as que esta pessoa vê (o mestre, todas; o jogador, as do código dele que ainda existem).
  function who(request) {
    const existing = campaigns.list().map(item => item.id);
    if (isGameMaster(request)) return { papel: 'mestre', campanhas: existing };
    const value = playerCookie(request);
    let account = null;
    let session = null;
    if (sessions.isToken(value)) {
      session = sessions.find(value);
      account = session ? readAccounts().find(item => item.id === session.conta) || null : null;
    } else {
      // Cookie de antes das sessões (o próprio código): vale até a conta sair de todos os aparelhos ou trocar de
      // código. O /api/eu troca por uma sessão na primeira visita.
      const legacy = findAccount(value);
      account = legacy && legacy.cookieAntigo !== false ? legacy : null;
    }
    if (!account) return { papel: 'visitante', campanhas: [] };
    if (session) sessions.touch(session).catch(() => null);
    return { papel: 'jogador', conta: account, sessao: session, token: session ? value : '', cookieAntigo: !session, campanhas: account.campanhas.filter(id => existing.includes(id)) };
  }
  const inCampaign = (identity, id) => identity.campanhas.includes(id);
  // Para os jogadores, cada campanha tem um id público (um pedaço de hash do id) e o "nome para os jogadores": o id e
  // o nome do mestre podem ser segredo (Morana é o vírus da campanha). O mestre usa e recebe os de verdade.
  const publicId = id => crypto.createHash('sha1').update(`fieldbook-campanha:${id}`).digest('hex').slice(0, 12);
  const idFor = (identity, id) => (identity.papel === 'mestre' || !id ? id : publicId(id));
  // O id que veio do navegador (?campanha= ou no corpo) → o de verdade. '' sem pedido; '-' se não existe.
  function realId(value) {
    const text = String(value || '');
    if (!text) return '';
    const list = campaigns.list();
    return (list.find(item => item.id === text) || list.find(item => publicId(item.id) === text) || { id: '-' }).id;
  }
  // Id, nome e cor: o que um jogador sabe de uma campanha dele. O mestre vê também o mundo do Foundry e as contagens.
  const campaignCard = (item, identity) => ({ id: idFor(identity, item.id), nome: identity.papel === 'mestre' ? item.nome : item.nomeJogadores || item.nome, cor: item.cor });
  // Campanha pedida no endereço (?campanha=): a do jogador, se ele joga nela; sem pedido, a primeira dele.
  // undefined = pediu uma que não é dele (ou não existe): a resposta é "não encontrada", nos dois casos.
  function chosenCampaign(identity, wanted) {
    const id = realId(wanted);
    if (!id) return identity.papel === 'mestre' ? campaigns.first : identity.campanhas[0] || null;
    return inCampaign(identity, id) ? id : undefined;
  }

  // Limite de tentativas de código por endereço: 10 a cada 10 minutos.
  const attempts = limiteDeTentativas();
  const clientIp = request => ipDoCliente(request, { hospedado });

  // ---------------- Leitura do corpo ----------------
  // Gravações exigem JSON: um formulário de outro site não consegue mandar esse tipo sem permissão (CORS).
  function readJson(request, limit = MAX_BODY) {
    return new Promise((resolve, reject) => {
      if (!/^application\/json\b/i.test(request.headers['content-type'] || '')) return reject(Object.assign(new Error('Envie JSON (Content-Type: application/json).'), { status: 415 }));
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => {
        body += chunk;
        if (body.length > limit) { reject(Object.assign(new Error('Conteúdo grande demais.'), { status: 413 })); request.destroy(); }
      });
      request.on('end', () => {
        try { resolve(JSON.parse(body || '{}')); } catch { reject(Object.assign(new Error('JSON inválido.'), { status: 400 })); }
      });
      request.on('error', reject);
    });
  }

  // ---------------- Personagens ----------------
  const fileOf = id => path.join(charactersDir, `${id}.json`);
  // Crossover no Foundry: o mundo da campanha antiga manda a ficha do ator (personagens/transferencias/<id>.json) e o
  // mundo da campanha nova cria o ator igualzinho. Fica fora do arquivo do personagem (é grande e só o Foundry usa).
  const transferFile = id => path.join(charactersDir, 'transferencias', `${id}.json`);
  const transferInfo = id => { try { const { de, quando, nomeAtor } = JSON.parse(fs.readFileSync(transferFile(id), 'utf8')); return { de, quando, nomeAtor }; } catch { return null; } };
  const validId = id => /^[a-z0-9]{6,16}$/.test(id);
  // O retrato por link (o retratoLink) não vale mais (a fase 3 da auditoria de 2026-11-16, decisão do usuário: só o
  // upload): quem abria a ficha carregava a imagem do site do jogador, que via o IP e a hora de cada um e podia trocar a
  // imagem depois. O que ficou gravado sai na leitura, e o jogador manda a imagem de novo.
  const readCharacter = id => {
    try {
      const doc = JSON.parse(fs.readFileSync(fileOf(id), 'utf8'));
      if (doc && doc.retratoLink) doc.retratoLink = '';
      return doc;
    } catch { return null; }
  };
  const allCharacters = () => {
    try { return fs.readdirSync(charactersDir).filter(file => file.endsWith('.json')).map(file => readCharacter(file.slice(0, -5))).filter(Boolean); } catch { return []; }
  };
  const ownerName = (accounts, id) => (accounts.find(account => account.id === id) || {}).nome || '';
  // Personagem de antes das campanhas: do Protocolo Morana.
  const campaignOf = doc => doc.campanha || campaigns.first;
  // NetWire (api-netwire.js): as mensagens dentro do jogo, pela mesma fila por arquivo.
  // A IA que rascunha (ia: a chave, o modelo e o limite, do server.js) lê os documentos do mestre como contexto.
  const netwire = createNetwire({ dataDir, campaigns, writeJsonAtomic, lockOn, ia, docsDir });
  // O inventário mexido na wiki, na fila para o Foundry 14 (o C111, api-inventario.js).
  // A mesa aberta para o personagem (o C114, a trava do esconderijo): o Foundry com o mundo aberto, e o mundo é da campanha
  // dele (ou de nenhuma: na dúvida, trava).
  // Com a mesa da campanha na wiki, o Foundry não conta.
  const mesaAberta = async doc => {
    if (campaigns.mesaNaWiki(campaignOf(doc))) return false;
    const mesa = await tableStatus().catch(() => null);
    if (!mesa || !mesa.aberta) return false;
    const campanha = campaigns.byWorld(mesa.mundo);
    return !campanha || campanha.id === campaignOf(doc);
  };
  // As trocas pela wiki entre as sessões (o C126, api-trocas.js): o item oferecido fica reservado, e a fila do inventário o
  // recusa.
  const trades = createTrades({ charactersDir, writeJsonAtomic, lockOn, newId });
  const inventory = createInventory({ charactersDir, writeJsonAtomic, lockOn, newId, isGameMaster: request => who(request).papel === 'mestre', mesaAberta, reservados: id => trades.reserved(id) });
  // O nome com que o jogador assina a resposta: o do personagem dele nesta campanha (o apelido, se tiver).
  const characterName = (identity, id, campaign) => {
    const doc = validId(id) ? readCharacter(id) : null;
    return doc && identity.conta && doc.dono === identity.conta.id && campaignOf(doc) === campaign ? String(doc.apelido || doc.nome || '').slice(0, 60) || null : null;
  };
  // Retrato: o arquivo enviado (servido por esta API). O link de outro site não vale mais (veja o readCharacter).
  const portraitOf = doc => doc.retrato || '';
  // O que os outros jogadores da campanha veem: nome, apelido, Role e retrato. O resto só o dono e o mestre.
  const roleSummary = doc => {
    const mesa = characterRoles.listaMesa(doc);
    return (mesa.length ? mesa : characterRoles.lista(doc)).map(({ id, rank }) => ({ id, rank }));
  };
  const publicView = (doc, accounts) => ({ id: doc.id, nome: doc.nome || '', apelido: doc.apelido || '', role: doc.role || '', roles: roleSummary(doc), retrato: portraitOf(doc), donoNome: ownerName(accounts, doc.dono), campanha: campaignOf(doc), publico: true });
  const summary = (doc, accounts) => ({ ...publicView(doc, accounts), publico: false, dono: doc.dono, metodo: doc.metodo || '', versao: doc.versao, atualizado: doc.atualizado, foundry: linkOf(doc), foundry12: doc.foundry || null, foundry14: doc.foundry14 || null, envio: doc.envio || null, estadoFoundry: foundryState(doc), mesa: doc.mesa ? { hp: doc.mesa.hp || null, recebido: doc.mesa.recebido, geracao: Number(doc.mesa.geracao) || 12 } : null, numeros: numbersOf(doc),
    // emJogo: já no Foundry ou na mesa da wiki (a loja da campanha; o Dar do mestre, o C118, só oferece estes).
    emJogo: inPlay(doc),
    // resolvidos: o que o mestre decidiu (ou o Foundry entregou), para o botão da conta do jogador avisar.
    pedidos: { pendentes: (doc.pedidos || []).filter(item => item.status === 'pendente').length, aprovados: (doc.pedidos || []).filter(item => item.status === 'aprovado').length,
      resolvidos: (doc.pedidos || []).filter(item => ['aprovado', 'recusado', 'entregue', 'contraproposta'].includes(item.status)).slice(-10).map(item => ({ id: item.id, status: item.status, quando: item.entregue || item.decidido || item.criado, erro: Boolean(item.erro), total: item.total })) },
    // As anotações do personagem: se tem, o começo e quando mudou (o mestre vê as do grupo num quadro só).
    temAnotacoes: Boolean(doc.anotacoes && doc.anotacoes.texto), anotacoesTrecho: doc.anotacoes && doc.anotacoes.texto ? doc.anotacoes.texto.slice(0, 220) : '', anotacoesEm: (doc.anotacoes && doc.anotacoes.atualizado) || null,
    ...(foundryState(doc) === 'outra-mesa' ? { transferencia: transferInfo(doc.id) } : {}) });
  // O que cada um pode com um personagem: 'editar' (o mestre; o dono, enquanto jogar na campanha do personagem),
  // 'ver' (os outros jogadores da mesma campanha: o resumo) ou null (nem fica sabendo que ele existe).
  function access(identity, doc) {
    if (identity.papel === 'mestre') return 'editar';
    if (identity.papel !== 'jogador' || !inCampaign(identity, campaignOf(doc))) return null;
    return doc.dono === identity.conta.id ? 'editar' : 'ver';
  }
  const canEdit = (identity, doc) => access(identity, doc) === 'editar';
  // O personagem como sai para esta pessoa: para o jogador, a campanha vai pelo id público, e o histórico de mudanças
  // de campanha fica só com o mestre.
  function forViewer(identity, doc) {
    if (identity.papel === 'mestre' || !doc) return doc;
    const { transferencias: _moves, foundry12: _f12, foundry14: _f14, ...rest } = doc;
    return { ...rest, ...(rest.campanha ? { campanha: idFor(identity, rest.campanha) } : {}), ...(rest.foundry && rest.foundry.campanha ? { foundry: { ...rest.foundry, campanha: idFor(identity, rest.foundry.campanha) } } : {}) };
  }

  // Limites gerais de forma: o criador confere as regras; aqui só se evita lixo e arquivo enorme.
  function cleanValue(value, depth = 0) {
    if (depth > 8) throw new Error('Estrutura funda demais.');
    if (typeof value === 'string') return value.slice(0, 6000);
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (typeof value === 'boolean' || value === null) return value;
    if (Array.isArray(value)) return value.slice(0, 600).map(item => cleanValue(item, depth + 1));
    if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 300).map(([key, item]) => [String(key).slice(0, 80), cleanValue(item, depth + 1)]));
    return null;
  }
  // Campos que o cliente não escolhe: id, dono, versão, datas, a volta do Foundry, o envio ao mestre,
  // o retrato enviado e os Pontos de Melhoria dados pelo mestre (cada um tem a sua rota). Os três últimos
  // a API calcula na resposta e não vão para o arquivo.
  // A campanha (e o histórico de mudanças de campanha) só o mestre muda, pela rota /campanha.
  // jogo: o estado de jogo que a mesa da wiki grava (personagem-jogo.js); só ela muda, pela fila (updateCharacter).
  const SERVER_FIELDS = ['id', 'dono', 'versao', 'criado', 'atualizado', 'foundry', 'foundry12', 'foundry14', 'envio', 'retrato', 'retratoOriginal', 'retratoRecorte', 'ip', 'mesa', 'jogo', 'pedidos', 'campanha', 'transferencias', 'anotacoes', 'estadoFoundry', 'donoNome', 'publico', 'roles', 'inventarioCriacao', 'mesaNaWiki'];
  // O que o jogador não muda mais pela wiki depois que o personagem foi importado no Foundry.
  const LOCKED_AFTER_IMPORT = ['role', 'rankRole', 'roleSecundaria', 'especializacao', 'metodo', 'stats', 'sorteio', 'pericias', 'tipos', 'extras', 'lingua', 'casa', 'kitNet', 'quickhacks', 'escolhas', 'itens',
    'habilidades', 'oficina', 'montagem', 'moradia', 'estiloVida', 'traumaTeam', 'estiloModa'];
  function cleanCyberware(doc) {
    const items = catalog();
    const source = [...(Array.isArray(doc.itens) ? doc.itens : []), ...(Array.isArray(doc.resultado?.itens) ? doc.resultado.itens : [])];
    const rows = new Map(source.filter(entry => entry && typeof entry === 'object' && entry.uid).map(entry => [entry.uid, entry]));
    const mounts = doc.montagem && typeof doc.montagem === 'object' && !Array.isArray(doc.montagem) ? doc.montagem : {};
    for (const [uid, mount] of Object.entries(mounts)) {
      if (!mount || typeof mount !== 'object' || !Object.hasOwn(mount, 'local')) continue;
      const item = items.get(rows.get(uid)?.id);
      mount.local = characterCyberware.normalizar(mount.local, item ? item.cyber?.tipo || '' : undefined);
    }
    for (const entry of source) {
      if (!entry || typeof entry !== 'object') continue;
      const item = items.get(entry.id);
      if (Object.hasOwn(entry, 'local')) entry.local = characterCyberware.normalizar(entry.local, item?.cyber?.tipo || '');
      if (entry.local && !entry.uid) throw Object.assign(new Error('O cyberware precisa de um identificador por unidade para escolher seu local.'), { status: 400 });
    }
    const cyberRows = [...rows.values()].filter(entry => items.get(entry.id)?.cyber).map(entry => ({
      ...entry, cyber: items.get(entry.id).cyber,
      local: Object.hasOwn(mounts[entry.uid] || {}, 'local') ? mounts[entry.uid].local : entry.local || '',
      em: mounts[entry.uid]?.em ?? entry.em
    }));
    const byUid = new Map(cyberRows.map(entry => [entry.uid, entry]));
    for (const entry of cyberRows) {
      const parent = byUid.get(entry.em);
      if (parent && !entry.cyber.base) {
        if (!parent.cyber.base || parent.cyber.tipo !== entry.cyber.tipo) throw Object.assign(new Error('A base escolhida não é compatível com este cyberware.'), { status: 400 });
        entry.local = parent.local;
      }
      const output = rows.get(entry.uid);
      if (entry.local || Object.hasOwn(output, 'local')) output.local = entry.local;
    }
    characterCyberware.duplicados(cyberRows);
  }
  function cleanCharacter(input) {
    let doc = cleanValue(input && typeof input === 'object' && !Array.isArray(input) ? input : {});
    for (const field of SERVER_FIELDS) delete doc[field];
    doc.nome = String(doc.nome || '').trim().slice(0, 80);
    doc.apelido = String(doc.apelido || '').trim().slice(0, 80);
    doc = characterRoles.normalizar(doc);
    if (doc.role) {
      const roles = characterRoles.resultados(doc, creationRules);
      doc.resultado = { ...(doc.resultado && typeof doc.resultado === 'object' && !Array.isArray(doc.resultado) ? doc.resultado : {}), role: roles[0], roles };
    }
    // Só o retrato enviado (a fase 3 da auditoria): o link colado não se grava.
    if ('retratoLink' in doc) doc.retratoLink = '';
    cleanCyberware(doc);
    return doc;
  }
  // Impressão digital da ficha que vai para o Foundry (o `resultado`, sem as pendências). Serve para saber
  // se algo mudou depois do envio ou da importação: a versão sobe até quando o jogador só troca de passo.
  // O retrato entra só quando existe (as impressões gravadas antes dele continuam valendo).
  const resultHash = doc => crypto.createHash('sha1').update(JSON.stringify({ ...(doc.resultado || {}), pendencias: undefined, ...(portraitOf(doc) ? { retrato: portraitOf(doc) } : {}) })).digest('hex').slice(0, 16);
  // Os vínculos com o Foundry: o do 12 (doc.foundry, gravado pelo módulo cpr-2077) e o do 14 (doc.foundry14, gravado pelo
  // sistema novo, que manda geracao: 14). Cada Foundry tem o seu, e um não derruba o outro. A wiki mostra um só: o do 12,
  // ou o do 14 quando o personagem só foi para ele.
  const linksOf = doc => [doc.foundry, doc.foundry14].filter(link => link && link.importado);
  const linkOf = doc => linksOf(doc)[0] || doc.foundry || null;
  // novo · enviado · enviado-mudou (mudou depois do envio) · importado · mudou (depois da importação) · avisado (mudou e foi enviado de novo)
  // · outra-mesa (importado no Foundry de outra campanha e depois mudou de campanha: o Foundry desta ainda não tem)
  function foundryState(doc) {
    const now = resultHash(doc);
    const link = linkOf(doc);
    if (link && link.importado && link.campanha && link.campanha !== campaignOf(doc)) return 'outra-mesa';
    if (link && link.importado) {
      if (!link.resultadoHash || link.resultadoHash === now) return 'importado';
      const resent = doc.envio && new Date(doc.envio.quando) > new Date(link.sincronizado || link.importado) && doc.envio.resultadoHash === now;
      return resent ? 'avisado' : 'mudou';
    }
    if (doc.envio) return doc.envio.resultadoHash === now ? 'enviado' : 'enviado-mudou';
    return 'novo';
  }
  // A ficha da mesa (ou a entrega de um pedido) que chega de um ator que não é mais o ligado ao personagem: o mundo
  // antigo aberto depois da migração para outro mundo, ou uma cópia do ator. Só os atores ligados (o da última importação
  // em cada Foundry, o 12 e o 14) gravam. Sem o ator no pedido (módulo antigo), vale como antes.
  function staleActor(doc, ator) {
    const links = linksOf(doc).filter(link => link.ator);
    if (!ator || !links.length || links.some(link => String(ator) === link.ator)) return null;
    return { status: 409, data: { erro: `${doc.nome || 'Este personagem'} está ligado a outro ator do Foundry (${links.map(link => link.nomeAtor || link.ator).join(' e ')}): este é um ator antigo.`, ator: links[0].ator } };
  }
  const importedSomewhere = doc => linksOf(doc).length > 0;
  // Em jogo: importado no Foundry ou já na mesa da wiki (doc.jogo: o token entrou numa cena). Daí em diante a criação
  // trava para o jogador, e as compras são por pedido. Quem entrega o pedido: o Foundry, se o personagem está nele;
  // senão, a própria wiki, ao aprovar. Na campanha com a mesa na wiki, quem tem a ficha viva (ficha-viva.js) está em jogo, e
  // a wiki entrega sempre.
  const inPlay = doc => importedSomewhere(doc) || Boolean(doc.jogo) || livingSheet.viva(doc) || Boolean(doc.mesa && doc.mesa.adotada);
  const wikiOwns = doc => campaigns.mesaNaWiki(campaignOf(doc));
  const deliversInWiki = doc => !importedSomewhere(doc) && Boolean(doc.jogo) && !(doc.mesa && doc.mesa.adotada);
  // A entrega na mesa da wiki, ao aprovar (o mestre, ou o presente dele, que já nasce aprovado): sem dinheiro, fica
  // aprovado com o motivo (como quando o Foundry não consegue), e o mestre tenta de novo depois. livingRules: as regras da
  // ficha viva (ficha-viva.js), que o write carrega antes de qualquer mudança numa ficha da wiki.
  let livingRules = null;
  const loadLiving = async () => (livingRules = await livingSheet.carregar());
  function deliverInWiki(doc, pedido, now) {
    const V = livingSheet.viva(doc) ? livingRules : null;
    if (!V && wikiOwns(doc)) { pedido.erro = 'O personagem ainda não tem a ficha pronta: abra no criador e deixe salvar.'; return; }
    if (!V && !deliversInWiki(doc)) return;
    const feito = V ? V.entregar(doc, pedido, now) : characterGame.entrega(doc, pedido, now);
    if (feito.erro) pedido.erro = feito.erro;
    else {
      if (!V) doc.jogo = characterGame.comJogo(doc, feito.mudancas, now);
      Object.assign(pedido, { status: 'entregue', entregue: now, avisos: feito.avisos, erro: '' });
    }
  }
  // A ficha inteira como sai: o vínculo que a wiki mostra (foundry), os dois à parte (foundry12 e foundry14) e o estado.
  const withLinks = doc => ({ ...doc,
    // Expõe o contrato novo também para arquivos antigos, sem regravar a ficha ou mudar seu hash de importação.
    ...(doc.resultado && !Array.isArray(doc.resultado.roles) ? { resultado: { ...doc.resultado, roles: doc.resultado.role ? [doc.resultado.role] : characterRoles.resultados(doc, creationRules) } } : {}),
    foundry: linkOf(doc), foundry12: doc.foundry || null, foundry14: doc.foundry14 || null, estadoFoundry: foundryState(doc), mesaNaWiki: wikiOwns(doc) });
  // Avanço: o total gasto não pode passar do total de Pontos de Melhoria que o mestre deu.
  const ipGranted = doc => ((doc.ip && doc.ip.ganhos) || []).reduce((sum, entry) => sum + (Number(entry.qtd) || 0), 0);
  const ipSpent = doc => (Array.isArray(doc.avanco) ? doc.avanco : []).reduce((sum, entry) => sum + Math.max(0, Number(entry.custo) || 0), 0);
  // Os números do cartão da lista (HP, IP, eurodólares e o Rank): o mais recente entre a mesa da wiki e o Foundry; sem
  // os dois, os da criação (o IP é o que o mestre deu menos o que o avanço gastou). A regra é a do personagem-jogo.js.
  const numbersOf = doc => {
    const mesa = doc.mesa || null;
    const created = doc.resultado || {};
    const game = characterGame.valores(doc);
    return {
      hp: characterGame.hp(doc),
      // A Humanidade de agora e a máxima (a da mesa, quando houver; senão a da criação ou EMP × 10), para o cartão do
      // Início. null: a ficha ainda não tem EMP.
      humanidade: (() => { try { return characterGame.ficha(doc).humanidade || null; } catch { return null; } })(),
      ip: game.ip,
      eb: game.dinheiro,
      rank: (roleSummary(doc).find(role => role.id === doc.role) || {}).rank || (created.role && created.role.rank) || null,
      naMesa: Boolean((mesa && mesa.hp) || doc.jogo)
    };
  };

  // ---------------- Histórico de versões ----------------
  // Antes de uma rodada de edição, a versão de antes vai para personagens/historico/<id>/<quando>-v<versão>.json: no
  // máximo uma a cada 10 minutos (o criador salva sozinho a cada mudança) e as últimas 30. O mestre lista e restaura
  // (o jogador apagou o Lifepath sem querer, ou um bug estragou a ficha).
  const HISTORY_EVERY = 10 * 60 * 1000;
  const HISTORY_KEEP = 30;
  const historyDir = id => path.join(charactersDir, 'historico', id);
  const historyFiles = id => { try { return fs.readdirSync(historyDir(id)).filter(file => /^[\dTZ-]+-v\d+\.json$/.test(file)).sort(); } catch { return []; } };
  // O nome guarda quando (2026-10-08T14-30-05-120Z) e a versão.
  const savedAt = file => file.replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z.*$/, '$1T$2:$3:$4.$5Z');
  function snapshot(doc, force = false) {
    const files = historyFiles(doc.id);
    const last = files[files.length - 1];
    if (!force && last && Date.now() - new Date(savedAt(last)).getTime() < HISTORY_EVERY) return;
    fs.mkdirSync(historyDir(doc.id), { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-v${doc.versao}.json`;
    fs.writeFileSync(path.join(historyDir(doc.id), name), JSON.stringify(doc));
    for (const old of [...files, name].slice(0, -HISTORY_KEEP)) fs.rmSync(path.join(historyDir(doc.id), old), { force: true });
  }
  const readHistory = (id, version) => {
    if (!/^[\dTZ-]+-v\d+$/.test(String(version || ''))) return null;
    try { return JSON.parse(fs.readFileSync(path.join(historyDir(id), `${version}.json`), 'utf8')); } catch { return null; }
  };
  // ---------------- A ficha viva: a wiki dona da ficha (a mesa nova, parte 2; ficha-viva.js) ----------------
  // Numa campanha com a mesa na wiki, o personagem em jogo tem a ficha em doc.mesa com dona: 'wiki', e toda mudança grava
  // nela na hora. Quem entra na chave (ou entra em jogo) é adotado uma vez; quem sai dela é solto, e a ficha volta a ser a
  // que o Foundry manda. Antes das duas coisas, a cópia de como estava vai para personagens/antes-da-mesa/.
  const copiesDir = path.join(charactersDir, 'antes-da-mesa');
  function keepCopy(doc, now) {
    fs.mkdirSync(copiesDir, { recursive: true });
    fs.writeFileSync(path.join(copiesDir, `${doc.id}-${now.replace(/[:.]/g, '-')}.json`), JSON.stringify(doc));
    snapshot(doc, true);
  }
  const hasSheet = doc => Boolean(doc.resultado || (doc.mesa && (Array.isArray(doc.mesa.itens) || (doc.mesa.hp && Number(doc.mesa.hp.max)))));
  // jogar: o mestre põe em jogo agora (o token numa cena, ou a rota /jogar).
  const ownerChanges = (doc, jogar = false) => (wikiOwns(doc) ? !livingSheet.viva(doc) && (jogar || inPlay(doc)) && hasSheet(doc) : livingSheet.viva(doc));
  // Quem ouve as gravações (a mesa, pelo aoMudar): fn({ id, campanha }) depois de cada uma. A ficha aberta de quem tem a
  // ficha viva também recebe o aviso.
  const changeListeners = new Set();
  function changed(doc) {
    if (livingSheet.viva(doc)) notifySheet(doc.id, doc.mesa.recebido);
    const aviso = { id: doc.id, campanha: campaignOf(doc) };
    for (const fn of changeListeners) try { fn(aviso); } catch (error) { console.error('O aviso de mudança do personagem:', error.message); }
  }
  // Dentro da fila do personagem: adota ou solta, se a chave da campanha pede, e grava. Devolve as regras da ficha viva,
  // ou null quando a ficha não é da wiki.
  async function settleOwner(doc, jogar = false) {
    if (!ownerChanges(doc, jogar)) return livingSheet.viva(doc) ? loadLiving() : null;
    const V = await loadLiving();
    const now = new Date().toISOString();
    const novo = structuredClone(doc);
    try {
      if (livingSheet.viva(novo)) V.soltar(novo);
      else {
        if (!V.adotar(novo, { agora: now })) return null;
        // O que esperava o Foundry entra agora: os pedidos aprovados (o que ele já entregou, só falta marcar) e a fila da grade.
        for (const pedido of (novo.pedidos || []).filter(item => item.status === 'aprovado')) {
          if (novo.mesa.itens.some(linha => String(linha.uid || '').startsWith(`pedido:${pedido.id}:`))) Object.assign(pedido, { status: 'entregue', entregue: now, erro: '' });
          else deliverInWiki(novo, pedido, now);
        }
        const reservados = trades.reserved(novo.id);
        await inventory.resolvePending(novo.id, op => V.operar(novo, op, { autor: op.autor, agora: now, reservados }));
      }
    } catch (error) {
      // A ficha que a conta não entende fica como estava: o personagem não pode travar por causa dela.
      console.error(`A ficha viva de ${doc.id}:`, error);
      return null;
    }
    keepCopy(doc, now);
    for (const campo of Object.keys(doc)) delete doc[campo];
    Object.assign(doc, novo);
    await writeJsonAtomic(fileOf(doc.id), doc);
    changed(doc);
    return livingSheet.viva(doc) ? V : null;
  }
  // Toda mudança num personagem passa por aqui: lê o arquivo de novo logo antes de gravar, em fila por personagem. Assim, o
  // que outro pedido gravou enquanto este chegava (a ficha do Foundry, um pedido aprovado, uma anotação) não se perde.
  // change(doc, V) muda o doc (V: as regras da ficha viva, quando a ficha é da wiki); devolver { status, data } desiste, e
  // { doc } grava outro no lugar.
  const write = (id, change, { jogar = false } = {}) => lockOn(fileOf(id), async () => {
    const doc = readCharacter(id);
    if (!doc) return { status: 404, data: { erro: 'Personagem não encontrado.' } };
    const V = await settleOwner(doc, jogar);
    const result = change(doc, V);
    if (result && result.status) return result;
    const novo = result && result.doc ? result.doc : doc;
    if (V && livingSheet.viva(novo)) V.acertar(novo.mesa);
    await writeJsonAtomic(fileOf(id), novo);
    changed(novo);
    return { doc: novo };
  });
  // Dois personagens de uma vez, tudo ou nada (a troca, passar um item): as duas filas na ordem do id, sempre a mesma, para
  // dois pedidos cruzados não se prenderem. change(a, b, V) devolve { a, b } (os documentos novos) ou { status, data }.
  async function writeTwo(idA, idB, change) {
    if (idA === idB) return { status: 400, data: { erro: 'Escolha dois personagens diferentes.' } };
    const [first, second] = [idA, idB].sort();
    return lockOn(fileOf(first), () => lockOn(fileOf(second), async () => {
      const docs = [readCharacter(idA), readCharacter(idB)];
      if (docs.some(doc => !doc)) return { status: 404, data: { erro: 'Personagem não encontrado.' } };
      const rules = [await settleOwner(docs[0]), await settleOwner(docs[1])];
      const semFicha = docs.find((doc, i) => !rules[i]);
      if (semFicha) return { status: 409, data: { erro: `${semFicha.nome || 'Este personagem'} ainda não está em jogo na mesa da wiki.` } };
      const antes = JSON.stringify(docs[0]);
      const result = change(docs[0], docs[1], rules[0]);
      if (result.status) return result;
      await writeJsonAtomic(fileOf(idA), result.a);
      // O segundo arquivo que não grava desfaz o primeiro: ninguém fica com o item em dobro nem sem ele.
      try { await writeJsonAtomic(fileOf(idB), result.b); } catch (error) { await writeJsonAtomic(fileOf(idA), JSON.parse(antes)); throw error; }
      changed(result.a);
      changed(result.b);
      return result;
    }));
  }
  // Adota (ou solta) agora quem a chave pede: um personagem, ou todos os da campanha.
  const settle = id => lockOn(fileOf(id), async () => { const doc = readCharacter(id); if (doc) await settleOwner(doc); });
  async function settleCampaign(campaign) {
    for (const doc of allCharacters()) if (campaignOf(doc) === campaign && ownerChanges(doc)) await settle(doc.id);
    if (!campaigns.mesaNaWiki(campaign)) return;
    // A troca aceita pelos dois que esperava o Foundry acontece agora.
    for (const troca of await trades.pending(campaign)) await trades.finish(troca.id, executeTrade);
  }
  // A troca aceita pelos dois, com a ficha dos dois na wiki: no mesmo pedido, tudo ou nada.
  const executeTrade = async troca => {
    const done = await writeTwo(troca.lados.a.ator, troca.lados.b.ator, (a, b, V) => {
      const feita = V.trocar(a, b, { a: troca.lados.a.oferta, b: troca.lados.b.oferta });
      return feita.erro ? { status: 409, data: { erro: (feita.motivos || [feita.erro]).join(' ') } } : feita;
    });
    return done.status ? { erro: done.data.erro } : {};
  };
  // O Foundry não grava numa campanha com a mesa na wiki: a resposta de todas as rotas dele que escrevem na ficha.
  const foundryRefused = doc => (wikiOwns(doc) ? { status: 409, data: { erro: `A mesa desta campanha é na wiki: a ficha de ${doc.nome || 'este personagem'} é dela, e o Foundry não grava mais nela. Para voltar ao Foundry, o mestre muda a mesa da campanha no painel Campanhas.`, mesaNaWiki: true } } : null);

  // A lista para o mestre (a mais nova primeiro), com o que cada versão tem de diferente da de agora.
  const COMPARED_OUT = ['resultado', 'passo', 'pendencias'];
  function listHistory(current) {
    const now = cleanCharacter(current);
    return historyFiles(current.id).reverse().map(file => {
      const old = readHistory(current.id, file.slice(0, -5));
      if (!old) return null;
      const before = cleanCharacter(old);
      const fields = [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(field => !COMPARED_OUT.includes(field) && JSON.stringify(before[field]) !== JSON.stringify(now[field]));
      return { id: file.slice(0, -5), guardada: savedAt(file), versao: old.versao, nome: old.nome || '', role: old.role || '', atualizado: old.atualizado || null, diferencas: fields.sort() };
    }).filter(Boolean);
  }

  // ---------------- Regras da loja inicial ----------------
  // O que a loja de criação esconde, em cada campanha. Os jogadores da campanha leem; só o mestre muda.
  // Campanha sem regras gravadas usa as do Protocolo Morana (a campanha nova começa com uma cópia delas).
  // blackchrome: os itens do Black Chrome, que ficam à venda por padrão (o mestre esconde pela engrenagem da Loja).
  const SHOP_TAGS = ['exotica', 'excelente', 'borgware', 'municao-rara', 'raro', 'blackchrome'];
  // A vitrine do Night Market e o teto da campanha (o C72, loja-vitrine.js): fechada, e o teto da regra da casa.
  const DEFAULT_SHOP_RULES = {
    teto: 1000, esconder: SHOP_TAGS.filter(tag => tag !== 'blackchrome'), liberados: [], bloqueados: [],
    nightMarket: { itens: [], ate: '' }, tetoDaArma: shopShowcase.TETO_DA_ARMA, lendariasPorArma: shopShowcase.LENDARIAS_POR_ARMA,
    // A aprovação automática até Premium (a fase 6 da reestruturação de UX, decisão do usuário de 2026-12-04): desligada
    // por padrão. Ligada, o pedido em que toda linha custa até 100eb (Premium) e nenhuma é cyberware já nasce aprovado.
    autoAprovar: false,
    // Os balcões de Night City (a fase 6c): quem atende e a frase de cada um (vazio: o padrão do loja-vitrine.js). O
    // pedido aprovado chega como mensagem do NetWire, do balcão do primeiro item, quando avisarNetwire está ligado.
    balcoes: {}, avisarNetwire: true,
    // Segurar pedidos durante a sessão (a fase 6 da reestruturação de UX): ligada, o pedido do jogador feito no horário de
    // uma sessão da campanha na Agenda fica pendente (nem a aprovação automática passa), marcado "segurado", para a Loja
    // não interromper o combate. Fora do horário marcado a chave não faz nada.
    segurarNaSessao: false
  };
  const readShopRules = id => ({ ...DEFAULT_SHOP_RULES, ...(id ? campaigns.readShopRules(id) || campaigns.readShopRules(campaigns.first) || {} : {}) });
  const itemIds = list => (Array.isArray(list) ? list : []).map(String).filter(id => /^[a-z0-9_-]+:[a-z0-9-]+$/.test(id)).slice(0, 2000);
  const cleanShopRules = input => ({
    teto: Math.max(0, Math.min(1000000, Math.round(Number(input.teto)) || 0)),
    esconder: (Array.isArray(input.esconder) ? input.esconder : []).filter(tag => SHOP_TAGS.includes(tag)),
    liberados: itemIds(input.liberados),
    bloqueados: itemIds(input.bloqueados),
    nightMarket: shopShowcase.limparVitrine(input.nightMarket, id => catalog().get(id)),
    tetoDaArma: shopShowcase.tetoDaCampanha(input).arma,
    lendariasPorArma: shopShowcase.tetoDaCampanha(input).lendarias,
    autoAprovar: input.autoAprovar === true,
    balcoes: shopShowcase.limparBalcoes(input.balcoes),
    avisarNetwire: input.avisarNetwire !== false,
    segurarNaSessao: input.segurarNaSessao === true
  });
  // A sessão em que a Loja está segurando os pedidos agora ({ id, inicio, ate, titulo }), ou null.
  const holdingNow = id => (id && readShopRules(id).segurarNaSessao === true ? campaigns.sessionNow(id) : null);

  // O pedido aprovado chega como mensagem do NetWire (a fase 6c da reestruturação de UX): o balcão do primeiro item avisa
  // o dono do personagem, num canal só dele ("Entregas"), onde o pacote está. Sem a chave da campanha ou sem dono, nada.
  // O presente do mestre nunca chega aqui: nasce aprovado, sem passar pela espera.
  // A resposta espera o aviso gravar (o jogador já o vê na próxima leitura), mas um erro aqui não desfaz a aprovação.
  const STATIONS = ['Ebunike', 'Kabuki', 'Little China', 'Japantown', 'Vista del Rey', 'Heywood', 'Rancho Coronado', 'Northside', 'Corpo Plaza', 'Charter Hill'];
  function announceApproval(doc, pedido) {
    const campaign = campaignOf(doc);
    const rules = readShopRules(campaign);
    if (!campaign || !doc.dono || rules.avisarNetwire === false) return Promise.resolve();
    const counter = shopShowcase.balcaoNaCampanha(pedido.itens[0] && pedido.itens[0].cat, rules);
    const lines = pedido.itens.map(line => `${line.nome}${line.qtd > 1 ? ` ×${line.qtd}` : ''}`).join(', ');
    const locker = 10 + crypto.randomInt(90);
    const station = STATIONS[crypto.randomInt(STATIONS.length)];
    const texto = `${doc.apelido || doc.nome || 'Choom'}, seu pedido saiu: ${lines} (${pedido.total}eb). Está no armário ${locker} da estação ${station} do NCART. ${pedido.status === 'entregue' ? 'Já está na sua ficha.' : 'Entra na ficha na próxima vez que você estiver na mesa.'}`;
    return netwire.deliver(campaign, doc.dono, { nome: counter.quem || counter.titulo, texto, nota: `Pedido ${pedido.id} aprovado na Loja (${doc.nome || doc.id}).` })
      .catch(error => console.error('NetWire, o aviso do pedido aprovado:', error.message));
  }

  // ---------------- Retrato ----------------
  // O recorte (até 512 px) e a fonte opcional (até 1536 px) vêm reduzidos pelo navegador. Confere os bytes, não o nome.
  const portraitDir = () => path.join(charactersDir, 'retratos');
  const imageType = buffer => {
    if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
    if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
    if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    return null;
  };
  const portraitFiles = (id, original = false) => { try { return fs.readdirSync(portraitDir()).filter(file => file.startsWith(`${id}${original ? '-original' : ''}.`)); } catch { return []; } };
  const imageTypes = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
  const portraitBuffer = value => Buffer.from(String(value || '').replace(/^data:image\/[a-z]+;base64,/, ''), 'base64');
  function portraitCrop(value) {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'object' || Array.isArray(value)
      || !Number.isFinite(value.x) || !Number.isFinite(value.y) || !Number.isFinite(value.zoom)
      || value.x < 0 || value.x > 1 || value.y < 0 || value.y > 1 || value.zoom < 1 || value.zoom > 5) {
      throw Object.assign(new Error('Recorte inválido: x e y entre 0 e 1, zoom entre 1 e 5.'), { status: 400 });
    }
    return { x: value.x, y: value.y, zoom: value.zoom };
  }
  // Prepara os dois arquivos antes de trocar qualquer um. Uma falha na troca devolve os arquivos anteriores.
  function replacePortraitFiles(id, images) {
    fs.mkdirSync(portraitDir(), { recursive: true });
    const token = crypto.randomBytes(6).toString('hex');
    const prepared = images.map(({ nome, buffer }) => ({ nome, buffer, temp: `.${nome}-${token}.tmp` }));
    const backups = [], installed = [];
    const local = nome => path.join(portraitDir(), nome);
    try {
      for (const image of prepared) fs.writeFileSync(local(image.temp), image.buffer);
      for (const nome of [...portraitFiles(id), ...portraitFiles(id, true)]) {
        const backup = `.${nome}-${token}.bak`;
        fs.renameSync(local(nome), local(backup));
        backups.push({ nome, backup });
      }
      for (const image of prepared) {
        fs.renameSync(local(image.temp), local(image.nome));
        installed.push(image.nome);
      }
    } catch (error) {
      for (const nome of installed) fs.rmSync(local(nome), { force: true });
      for (const { nome, backup } of backups) fs.renameSync(local(backup), local(nome));
      throw error;
    } finally {
      for (const image of prepared) fs.rmSync(local(image.temp), { force: true });
    }
    for (const { backup } of backups) fs.rmSync(local(backup), { force: true });
  }

  function cors(request, response) {
    const origin = request.headers.origin;
    if (!origin || !foundryOrigins.has(origin)) return {};
    return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' };
  }

  // ---------------- Na hora: /api/personagens/:id/eventos (SSE) ----------------
  // A ficha aberta (do dono ou do mestre) ouve o personagem: quando a ficha da mesa chega do Foundry (a inteira ou só o
  // inventário, o C110), o aviso diz "mudou" (com a hora), e a página pede o personagem de novo, com o filtro de sempre (o
  // aviso não leva a ficha). A cada 20 s, um pulso e a conferência de quem ouve (saiu da conta, ou não edita mais este
  // personagem: a conexão fecha).
  const MAX_SHEET_STREAMS = 300;
  const sheetStreams = new Set(); // { id, request, response, account }
  let sheetPulse = null;
  function closeSheetStream(stream) {
    if (!sheetStreams.delete(stream)) return;
    try { stream.response.end(); } catch { /* já fechada */ }
    if (!sheetStreams.size && sheetPulse) { clearInterval(sheetPulse); sheetPulse = null; }
  }
  const writeSheetStream = (stream, text) => { try { stream.response.write(text); } catch { closeSheetStream(stream); } };
  function notifySheet(id, recebido) {
    for (const stream of [...sheetStreams]) if (stream.id === id) writeSheetStream(stream, `event: mesa\ndata: ${JSON.stringify({ recebido })}\n\n`);
  }
  // Uma troca da wiki mudou (o C127): a ficha aberta dos dois personagens relê a aba Trocas. Só o aviso, sem a troca: ela
  // vem pela API, que mostra a cada um só o que ele pode ver.
  function notifyTrade(ids) {
    for (const stream of [...sheetStreams]) if (ids.includes(stream.id)) writeSheetStream(stream, 'event: troca\ndata: {}\n\n');
  }
  function openSheetStream(request, response, id, identity, headers) {
    const account = identity.conta ? identity.conta.id : 'mestre';
    if (sheetStreams.size >= MAX_SHEET_STREAMS || [...sheetStreams].filter(item => item.account === account).length >= 6) {
      response.writeHead(503, { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' });
      return response.end('Conexões demais.');
    }
    response.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    response.write('retry: 3000\n\n');
    const stream = { id, request, response, account };
    sheetStreams.add(stream);
    request.on('close', () => closeSheetStream(stream));
    if (!sheetPulse) {
      sheetPulse = setInterval(() => {
        for (const item of [...sheetStreams]) {
          const doc = readCharacter(item.id);
          if (!doc || !canEdit(who(item.request), doc)) { closeSheetStream(item); continue; }
          writeSheetStream(item, ': pulso\n\n');
        }
      }, 20000);
      if (sheetPulse.unref) sheetPulse.unref();
    }
  }

  // ---------------- Rotas ----------------
  async function route(request, response, pathname) {
    const method = request.method;
    const identity = who(request);
    const query = new URL(request.url, 'http://localhost').searchParams;

    if (pathname === '/api/eu' && method === 'GET') {
      // Quem ainda tem o cookie de antes das sessões (o código) ganha uma sessão aqui.
      const upgrade = identity.cookieAntigo ? { 'Set-Cookie': sessionCookie(await sessions.create(identity.conta.id, request.headers['user-agent'])) } : {};
      return json(response, 200, { papel: identity.papel, jogador: identity.conta ? { id: identity.conta.id, nome: identity.conta.nome } : null, campanhas: identity.campanhas.map(id => campaignCard(campaigns.get(id), identity)) }, upgrade);
    }
    // Preferências da conta (o jogador, ou o mestre): o que a pessoa ajusta na wiki, igual em qualquer aparelho.
    if (pathname === '/api/eu/preferencias') {
      // O visitante lê uma lista vazia (sem erro: a wiki sempre pergunta); gravar exige conta.
      if (identity.papel === 'visitante') return method === 'GET' ? json(response, 200, { dono: null, valores: {}, atualizado: null }) : json(response, 401, { erro: 'Entre com o seu código.' });
      const owner = identity.papel === 'mestre' ? 'mestre' : identity.conta.id;
      if (method === 'GET') return json(response, 200, { dono: owner, ...preferences.read(owner) });
      if (method !== 'PUT') return json(response, 405, { erro: 'Use GET ou PUT.' });
      const input = await readJson(request, 256 * 1024);
      return json(response, 200, { dono: owner, ...(await preferences.merge(owner, input.valores)) });
    }
    // O hub (hub.js, a página que abre ao entrar na wiki): as campanhas de quem pede, com o grupo, a próxima sessão e a
    // chave da mesa de cada uma, e a conta. O jogador vê só as dele, pelo id público e pelo "nome para os jogadores", e o
    // nome de quem joga com ele (que ele já vê nos personagens da campanha); o mestre vê todas, com o mundo do Foundry, as
    // contagens, o último acesso de cada jogador e a lista dos jogadores (sem o código), para pôr alguém numa campanha pelo
    // hub. Quem está em cada mesa vem do /api/estado e do /api/mesa/resumo.
    if (pathname === '/api/hub') {
      if (method !== 'GET') return json(response, 405, { erro: 'Use GET.' });
      if (identity.papel === 'visitante') return json(response, 401, { erro: 'Entre com o seu código.' });
      const gm = identity.papel === 'mestre';
      const accounts = readAccounts();
      const characters = allCharacters();
      const cards = identity.campanhas.map(id => campaigns.get(id)).filter(Boolean).map(item => {
        const players = accounts.filter(account => account.campanhas.includes(item.id));
        const own = characters.filter(doc => campaignOf(doc) === item.id);
        const card = { ...campaignCard(item, identity), mesa: item.mesa, proxima: campaigns.upcoming(item.id)[0] || null };
        if (!gm) return { ...card, grupo: players.map(account => ({ nome: account.nome, eu: account.id === identity.conta.id })), meus: own.filter(doc => doc.dono === identity.conta.id).length };
        return {
          ...card, nomeJogadores: item.nomeJogadores, mundo: item.mundo, criada: item.criada, personagens: own.length,
          pedidos: own.reduce((sum, doc) => sum + (doc.pedidos || []).filter(order => order.status === 'pendente').length, 0),
          jogadores: players.map(account => ({ id: account.id, nome: account.nome, ultimoAcesso: sessions.summary(account.id).ultimoAcesso }))
        };
      });
      if (gm) return json(response, 200, { papel: 'mestre', campanhas: cards, contas: accounts.map(account => ({ id: account.id, nome: account.nome, campanhas: account.campanhas.filter(id => campaigns.get(id)), ...sessions.summary(account.id) })) });
      const account = identity.conta;
      return json(response, 200, { papel: 'jogador', campanhas: cards, conta: { id: account.id, nome: account.nome, criado: account.criado || null, ...sessions.summary(account.id), esteAparelho: identity.sessao ? identity.sessao.aparelho : null } });
    }

    if (pathname === '/api/entrar' && method === 'POST') {
      if (attempts.excedeu(clientIp(request))) return json(response, 429, { erro: 'Muitas tentativas. Espere 10 minutos.' });
      const { codigo } = await readJson(request);
      const account = findAccount(String(codigo || '').trim().toUpperCase());
      if (!account) return json(response, 403, { erro: 'Código não encontrado. Confira com o mestre.' });
      attempts.esquecer(clientIp(request));
      const token = await sessions.create(account.id, request.headers['user-agent']);
      return json(response, 200, { jogador: { id: account.id, nome: account.nome } }, { 'Set-Cookie': sessionCookie(token) });
    }
    if (pathname === '/api/sair' && method === 'POST') {
      if (identity.token) await sessions.remove(identity.token);
      return json(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
    }
    // Sair de todos os aparelhos.
    if (pathname === '/api/sair-de-todos' && method === 'POST') {
      if (identity.papel !== 'jogador') return json(response, 401, { erro: 'Entre com o seu código.' });
      await disconnect(identity.conta.id);
      return json(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
    }

    // Regras da loja inicial (?campanha=): os jogadores da campanha leem, só o mestre grava.
    // O visitante (ainda sem código) lê o padrão, igual para qualquer campanha pedida.
    if (pathname === '/api/loja/regras') {
      const id = identity.papel === 'visitante' ? null : chosenCampaign(identity, query.get('campanha'));
      if (id === undefined) return json(response, 404, { erro: 'Campanha não encontrada.' });
      // O agora do servidor (o C100): a loja da wiki conta o prazo da vitrine por ele, como o servidor confere o pedido.
      if (method === 'GET') return json(response, 200, { regras: readShopRules(id), etiquetas: SHOP_TAGS, campanha: idFor(identity, id), agora: new Date().toISOString(), segurando: holdingNow(id) });
      if (method === 'PUT') {
        if (identity.papel !== 'mestre') return json(response, 403, { erro: 'Só o mestre muda as regras da loja.' });
        const rules = cleanShopRules(await readJson(request));
        await campaigns.writeShopRules(id, rules);
        return json(response, 200, { regras: rules, campanha: id });
      }
      return json(response, 405, { erro: 'Método não permitido.' });
    }

    // Códigos dos jogadores: só o mestre. Cada código joga numa ou mais campanhas (campanhas: [ids]).
    if (pathname === '/api/contas' || pathname.startsWith('/api/contas/')) {
      if (identity.papel !== 'mestre') return json(response, 403, { erro: 'Só o mestre gerencia os códigos.' });
      const existing = campaigns.list().map(item => item.id);
      const campaignList = value => [...new Set((Array.isArray(value) ? value : []).map(String))].filter(id => existing.includes(id));
      // Com o último acesso e os aparelhos com sessão de cada código.
      if (pathname === '/api/contas' && method === 'GET') return json(response, 200, { contas: readAccounts().map(account => ({ ...account, ...sessions.summary(account.id) })) });
      if (pathname === '/api/contas' && method === 'POST') {
        const input = await readJson(request);
        const clean = String(input.nome || '').trim().slice(0, 60);
        if (!clean) return json(response, 400, { erro: 'Dê um nome ao jogador.' });
        const chosen = campaignList(input.campanhas);
        const account = { id: newId(), nome: clean, codigo: newCode(), criado: new Date().toISOString(), campanhas: chosen.length ? chosen : [campaigns.first] };
        await updateAccounts(list => ({ accounts: [...list, account] }));
        return json(response, 201, { conta: account });
      }
      const [id, action] = pathname.slice('/api/contas/'.length).split('/');
      if (!readAccounts().some(item => item.id === id)) return json(response, 404, { erro: 'Conta não encontrada.' });
      const missing = { status: 404, data: { erro: 'Conta não encontrada.' } };
      // Desconectar: tira o código de todos os aparelhos (ele entra de novo com o mesmo código).
      // Novo código: o antigo deixa de valer, e todos os aparelhos saem; os personagens e as campanhas ficam.
      if (action === 'desconectar' || action === 'novo-codigo') {
        if (method !== 'POST') return json(response, 405, { erro: 'Use POST.' });
        if (action === 'novo-codigo') {
          const done = await updateAccounts(list => { const item = list.find(entry => entry.id === id); if (!item) return missing; item.codigo = newCode(); return {}; });
          if (done.status) return json(response, done.status, done.data);
        }
        await disconnect(id);
        const fresh = readAccounts().find(item => item.id === id);
        return json(response, 200, { conta: { ...fresh, ...sessions.summary(id) } });
      }
      if (action) return json(response, 404, { erro: 'Rota não encontrada.' });
      // Em que campanhas o código joga. Sem nenhuma, o certo é revogar (DELETE).
      if (method === 'PUT') {
        const input = await readJson(request);
        const chosen = campaignList(input.campanhas);
        if (!chosen.length) return json(response, 400, { erro: 'O jogador precisa estar em pelo menos uma campanha. Para tirar o acesso, revogue o código.' });
        const done = await updateAccounts(list => { const item = list.find(entry => entry.id === id); if (!item) return missing; item.campanhas = chosen; return { conta: item }; });
        if (done.status) return json(response, done.status, done.data);
        return json(response, 200, { conta: done.conta });
      }
      if (method === 'DELETE') {
        await updateAccounts(list => ({ accounts: list.filter(item => item.id !== id) }));
        await sessions.removeAccount(id);
        preferences.remove(id);
        return json(response, 200, { ok: true });
      }
      return json(response, 405, { erro: 'Método não permitido.' });
    }

    // ---------------- Campanhas ----------------
    // A lista: o mestre vê todas (com o mundo do Foundry e quantos personagens e jogadores cada uma tem); o jogador,
    // só as dele; o visitante, nenhuma. Criar, mudar e apagar: só o mestre.
    if (pathname === '/api/campanhas' || pathname.startsWith('/api/campanhas/')) {
      const gm = identity.papel === 'mestre';
      // O Foundry do mestre (outra origem) lê a lista para saber a campanha do mundo.
      const corsHeaders = cors(request, response);
      if (method === 'OPTIONS') { response.writeHead(204, corsHeaders); return response.end(); }
      const gmCard = item => {
        const characters = allCharacters().filter(doc => campaignOf(doc) === item.id).length;
        const players = readAccounts().filter(account => account.campanhas.includes(item.id)).length;
        return { ...item, personagens: characters, jogadores: players, documentos: documentsOf(item.id), roteiros: campaigns.listScripts(item.id) };
      };
      if (pathname === '/api/campanhas') {
        if (method === 'GET') return json(response, 200, { campanhas: identity.campanhas.map(id => campaigns.get(id)).map(item => gm ? gmCard(item) : campaignCard(item, identity)), ...(gm ? { primeira: campaigns.first, compartilhados: documentsOf('night-city') } : {}) }, corsHeaders);
        if (method !== 'POST') return json(response, 405, { erro: 'Método não permitido.' });
        if (!gm) return json(response, 403, { erro: 'Só o mestre cria campanhas.' });
        const campaign = await campaigns.create(await readJson(request));
        // Regras próprias, começando como as do Protocolo Morana.
        await campaigns.writeShopRules(campaign.id, readShopRules(campaigns.first));
        return json(response, 201, { campanha: gmCard(campaign) });
      }
      if (!gm) return json(response, 403, { erro: 'Só o mestre.' });
      const [id, part, name] = pathname.slice('/api/campanhas/'.length).split('/');
      const campaign = campaigns.get(id);
      if (!campaign) return json(response, 404, { erro: 'Campanha não encontrada.' });
      // O roteiro de uma sessão: o .md que fica só na pasta de dados (fora do git), para a aba Roteiro. PUT { texto }:
      // o mestre manda (ou troca) o arquivo pela aba.
      if (part === 'roteiros' && name) {
        if (method === 'PUT') {
          campaigns.writeScript(id, name, (await readJson(request, 1024 * 1024)).texto);
          return json(response, 200, { ok: true });
        }
        if (method !== 'GET') return json(response, 405, { erro: 'Use GET ou PUT.' });
        const text = campaigns.readScript(id, name);
        if (text === null) return json(response, 404, { erro: 'Roteiro não encontrado.' });
        return send(response, 200, text, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'private, no-store' });
      }
      // Uma imagem dos roteiros (os retratos da aba NPCs), também só para o mestre.
      if (part === 'imagens' && name) {
        if (method !== 'GET') return json(response, 405, { erro: 'Use GET.' });
        const image = campaigns.readScriptImage(id, name);
        if (!image) return json(response, 404, { erro: 'Imagem não encontrada.' });
        return send(response, 200, image.buffer, { 'Content-Type': image.type, 'Cache-Control': 'private, max-age=3600' });
      }
      // O Publicar da campanha: o mestre lê tudo (com o que está escondido) e grava. O que vai para os jogadores o
      // servidor calcula: só os itens revelados, sem as notas do mestre.
      // A mesa do mestre: relógios, bloco de notas e quais relógios os jogadores veem.
      if (part === 'mesa') {
        if (method === 'GET') return json(response, 200, campaigns.readTable(id));
        if (method !== 'PUT') return json(response, 405, { erro: 'Use GET ou PUT.' });
        return json(response, 200, await campaigns.writeTable(id, await readJson(request, 128 * 1024)));
      }
      // Os defeitos escondidos das armas (o C71 do sistema do Foundry 14): o Foundry do mestre lê e grava; PUT { chave,
      // defeito } (defeito null apaga). Só o mestre (a checagem acima): o jogador não descobre o defeito pela wiki.
      // O Foundry fala de outra origem: as respostas levam o CORS (a lista de campanhas também), e o erro também.
      if (part === 'defeitos') {
        if (method === 'GET') return json(response, 200, campaigns.readDefects(id), corsHeaders);
        if (method !== 'PUT') return json(response, 405, { erro: 'Use GET ou PUT.' }, corsHeaders);
        try {
          return json(response, 200, await campaigns.writeDefect(id, await readJson(request, 16 * 1024)), corsHeaders);
        } catch (erro) {
          return json(response, erro.status || 500, { erro: erro.message }, corsHeaders);
        }
      }
      // Os itens com segredo (o C157 do sistema do Foundry 14), do mesmo jeito: PUT { chave, segredo } (segredo null apaga).
      if (part === 'segredos') {
        if (method === 'GET') return json(response, 200, campaigns.readItemSecrets(id), corsHeaders);
        if (method !== 'PUT') return json(response, 405, { erro: 'Use GET ou PUT.' }, corsHeaders);
        try {
          return json(response, 200, await campaigns.writeItemSecret(id, await readJson(request, 16 * 1024)), corsHeaders);
        } catch (erro) {
          return json(response, erro.status || 500, { erro: erro.message }, corsHeaders);
        }
      }
      if (part === 'publicar') {
        if (method === 'GET') { const { mestre, atualizado } = campaigns.readPublish(id); return json(response, 200, { ...mestre, atualizado }); }
        if (method !== 'POST') return json(response, 405, { erro: 'Use POST.' });
        const { mestre } = await readJson(request, MAX_PUBLISH);
        const atualizado = await campaigns.writePublish(id, mestre);
        return json(response, 200, { ok: true, atualizado });
      }
      if (part) return json(response, 404, { erro: 'Rota não encontrada.' });
      if (method === 'GET') return json(response, 200, { campanha: gmCard(campaign) });
      if (method === 'PUT') {
        const antes = campaigns.mesaNaWiki(id);
        const atual = await campaigns.update(id, await readJson(request));
        // A chave da mesa mudou: quem está em jogo ganha (ou solta) a ficha viva agora.
        if (campaigns.mesaNaWiki(id) !== antes) await settleCampaign(id);
        return json(response, 200, { campanha: gmCard(atual) });
      }
      if (method === 'DELETE') {
        const card = gmCard(campaign);
        if (campaigns.list().length < 2) return json(response, 400, { erro: 'Esta é a única campanha.' });
        if (card.personagens || card.jogadores) return json(response, 400, { erro: `A campanha ainda tem ${card.personagens} personagem(ns) e ${card.jogadores} jogador(es). Mova os personagens e tire os jogadores antes de apagar.` });
        await campaigns.remove(id);
        return json(response, 200, { ok: true });
      }
      return json(response, 405, { erro: 'Método não permitido.' });
    }

    // O que os jogadores de uma campanha veem (?campanha=): o que o mestre publicou nela e as Notícias de Night City.
    // De campanha que não é sua, "não encontrada"; sem código, nada.
    if (pathname === '/api/visao') {
      if (method !== 'GET') return json(response, 405, { erro: 'Use GET.' });
      if (identity.papel === 'visitante') return json(response, 401, { erro: 'Entre com o seu código para ver a campanha.' });
      const id = chosenCampaign(identity, query.get('campanha'));
      if (!id) return json(response, 404, { erro: 'Campanha não encontrada.' });
      const view = campaigns.readPublish(id);
      const news = campaigns.readNews();
      // Os relógios que o mestre mostra (o relógio da cidade, por exemplo): mudar um deles também conta como novidade.
      const clocks = campaigns.publicClocks(id);
      const table = clocks.length ? campaigns.readTable(id).atualizado : null;
      // As próximas sessões marcadas na agenda: marcar ou mudar uma também conta como novidade.
      const agenda = campaigns.upcoming(id);
      const scheduled = campaigns.agendaUpdated(id);
      // As mensagens do NetWire (uma nova, ou uma agendada que chegou) também contam como novidade.
      const messages = netwire.updated(id);
      // A base da campanha que mudou também, quando algum item revelado vem dela (view.daBase).
      return json(response, 200, { ...view.publicado, campanha: campaignCard(campaigns.get(id), identity), nightCity: news.publicado, relogios: clocks, agenda, mensagens: messages, atualizado: [view.atualizado, news.atualizado, table, scheduled, messages, view.daBase].filter(Boolean).sort().pop() || null });
    }
    // Agenda das mesas: só o mestre marca, muda e desmarca (os jogadores veem as da campanha deles em /api/visao).
    if (pathname === '/api/agenda' || pathname.startsWith('/api/agenda/')) {
      if (identity.papel !== 'mestre') return json(response, 403, { erro: 'Só o mestre.' });
      if (pathname === '/api/agenda') {
        if (method === 'GET') return json(response, 200, campaigns.agendaView());
        if (method !== 'POST') return json(response, 405, { erro: 'Use GET ou POST.' });
        const sessao = await campaigns.addSession(await readJson(request));
        return json(response, 201, { sessao, ...campaigns.agendaView() });
      }
      const sid = pathname.slice('/api/agenda/'.length);
      if (!/^[a-f0-9]{10}$/.test(sid)) return json(response, 404, { erro: 'Sessão não encontrada.' });
      if (method === 'PUT') {
        const sessao = await campaigns.updateSession(sid, await readJson(request));
        return sessao ? json(response, 200, { sessao, ...campaigns.agendaView() }) : json(response, 404, { erro: 'Sessão não encontrada.' });
      }
      if (method === 'DELETE') return (await campaigns.removeSession(sid)) ? json(response, 200, { ok: true, ...campaigns.agendaView() }) : json(response, 404, { erro: 'Sessão não encontrada.' });
      return json(response, 405, { erro: 'Use PUT ou DELETE.' });
    }
    // Notícias de Night City: o mural que todas as campanhas veem. Só o mestre lê o rascunho e publica.
    // NetWire: canais e mensagens dentro do jogo (api-netwire.js).
    if (pathname === '/api/netwire' || pathname.startsWith('/api/netwire/')) return netwire.route({ request, response, pathname, method, identity, query, json, readJson, chosenCampaign, characterName, who });

    if (pathname === '/api/night-city') {
      if (identity.papel !== 'mestre') return json(response, 403, { erro: 'Só o mestre.' });
      if (method === 'GET') { const { mestre, atualizado } = campaigns.readNews(); return json(response, 200, { noticias: mestre, atualizado }); }
      if (method !== 'POST') return json(response, 405, { erro: 'Use POST.' });
      const { noticias } = await readJson(request, MAX_PUBLISH);
      return json(response, 200, { ok: true, atualizado: await campaigns.writeNews(noticias) });
    }

    // O Foundry de quem aplica e a fila do inventário (o C111, api-inventario.js): as operações pendentes, com o vínculo de
    // cada personagem, e o aviso na hora (SSE). O mestre: os da campanha do mundo (?campanha=; sem ela, de todas). O jogador
    // (o C114: sem o mestre, o dono aplica): só os dele.
    if (pathname === '/api/inventario/pendentes' || pathname === '/api/inventario/eventos') {
      const headers = cors(request, response);
      if (method === 'OPTIONS') { response.writeHead(204, headers); return response.end(); }
      if (identity.papel === 'visitante') return json(response, 403, { erro: 'Entre com o seu código.' }, headers);
      if (method !== 'GET') return json(response, 405, { erro: 'Use GET.' }, headers);
      const mestre = identity.papel === 'mestre';
      const wanted = mestre ? realId(query.get('campanha')) : '';
      if (wanted === '-') return json(response, 404, { erro: 'Campanha não encontrada.' }, headers);
      const dele = doc => Boolean(doc) && canEdit(who(request), doc);
      if (pathname.endsWith('/eventos')) {
        return inventory.openStream(request, response, wanted, headers, mestre ? {} : { ouve: personagem => dele(readCharacter(personagem)), valido: atual => who(atual).papel === 'jogador' });
      }
      const personagens = inventory.allPending().map(({ id, ops }) => ({ doc: readCharacter(id), ops }))
        .filter(({ doc }) => doc && (mestre ? !wanted || campaignOf(doc) === wanted : dele(doc)))
        .map(({ doc, ops }) => ({ id: doc.id, nome: doc.nome || '', foundry14: doc.foundry14 || null, foundry: doc.foundry || null, ops }));
      return json(response, 200, { personagens }, headers);
    }

    // As trocas pela wiki entre as sessões (o C126, api-trocas.js). O jogador: as dos personagens dele (propõe do dele ao
    // de um colega da mesma campanha; muda o lado dele, aceita, retira ou recusa). O mestre: as da campanha (?campanha=),
    // cancela qualquer uma, e o Foundry dele lê as prontas (/api/trocas/pendentes) e responde (feita ou recusada).
    if (pathname === '/api/trocas' || pathname.startsWith('/api/trocas/')) {
      const headers = cors(request, response);
      if (method === 'OPTIONS') { response.writeHead(204, headers); return response.end(); }
      const reply = (status, data) => json(response, status, data, headers);
      if (identity.papel === 'visitante') return reply(401, { erro: 'Entre com o seu código.' });
      const mestre = identity.papel === 'mestre';
      // Os personagens do jogador (nas campanhas dele), pelo id.
      const meus = mestre ? new Set() : new Set(allCharacters().filter(doc => doc.dono === identity.conta.id && inCampaign(identity, campaignOf(doc))).map(doc => doc.id));
      const sair = (troca, lado) => ({ ...troca, campanha: idFor(identity, troca.campanha), meuLado: lado });
      const [, , , tradeId, action, ...more] = pathname.split('/');
      if (more.length) return reply(404, { erro: 'Rota desconhecida.' });
      if (!tradeId) {
        if (method === 'GET') {
          const wanted = realId(query.get('campanha'));
          if (wanted === '-') return reply(404, { erro: 'Campanha não encontrada.' });
          const personagem = String(query.get('personagem') || '');
          const filtro = mestre ? (personagem ? new Set([personagem]) : null) : personagem ? new Set(meus.has(personagem) ? [personagem] : []) : meus;
          const lista = await trades.list({ personagens: filtro, campanha: wanted && wanted !== '-' ? wanted : '' });
          return reply(200, { trocas: lista.map(troca => sair(trades.view(troca), mestre ? null : trades.sideOf(troca, meus))) });
        }
        if (method !== 'POST') return reply(405, { erro: 'Use GET ou POST.' });
        if (mestre) return reply(403, { erro: 'Os jogadores propõem as trocas: o mestre vê e cancela.' });
        const input = cleanValue(await readJson(request, 32 * 1024));
        const de = validId(String(input.de || '')) ? readCharacter(String(input.de)) : null;
        const para = validId(String(input.para || '')) ? readCharacter(String(input.para)) : null;
        if (!de || !meus.has(de.id)) return reply(403, { erro: 'Proponha do seu personagem.' });
        if (!para || !access(identity, para) || para.dono === identity.conta.id) return reply(404, { erro: 'Escolha o personagem de um colega da campanha.' });
        if (campaignOf(para) !== campaignOf(de)) return reply(409, { erro: 'Os dois personagens precisam ser da mesma campanha.' });
        if (wikiOwns(de)) {
          await settle(de.id);
          await settle(para.id);
          Object.assign(de, readCharacter(de.id));
          Object.assign(para, readCharacter(para.id));
          for (const doc of [de, para]) if (!livingSheet.viva(doc)) return reply(409, { erro: `${doc.nome || 'Este personagem'} ainda não está em jogo: a troca vem depois que o mestre o põe na mesa.` });
        }
        for (const doc of [de, para]) if (!inventory.onTable(doc)) return reply(409, { erro: `${doc.nome || 'Este personagem'} ainda não está na mesa do Foundry 14: a troca pela wiki vem depois da importação.` });
        const done = await trades.propose({ de, para, campanha: campaignOf(de), oferta: input.oferta, recado: input.recado, criador: identity.conta.nome, aberta: await mesaAberta(de) });
        if (done.status === 201) notifyTrade([de.id, para.id]);
        return reply(done.status, done.status === 201 ? { troca: sair(done.data.troca, 'a') } : done.data);
      }
      // Com quem o personagem troca (o C127, a aba Trocas da ficha): os personagens dos outros jogadores da mesma campanha
      // que estão na mesa do Foundry 14, só o nome. naMesa: este também está (sem ele, a troca pela wiki espera a importação).
      if (tradeId === 'colegas') {
        if (method !== 'GET' || action) return reply(405, { erro: 'Use GET.' });
        const doc = validId(String(query.get('personagem') || '')) ? readCharacter(String(query.get('personagem'))) : null;
        if (!doc || (!mestre && !meus.has(doc.id))) return reply(404, { erro: 'Personagem não encontrado.' });
        if (wikiOwns(doc)) { await settleCampaign(campaignOf(doc)); Object.assign(doc, readCharacter(doc.id)); }
        const colegas = allCharacters()
          .filter(outro => outro.id !== doc.id && outro.dono !== doc.dono && campaignOf(outro) === campaignOf(doc) && inventory.onTable(outro))
          .map(outro => ({ id: outro.id, nome: outro.nome || 'Sem nome' }))
          .sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
        return reply(200, { colegas, naMesa: inventory.onTable(doc) });
      }
      if (tradeId === 'pendentes') {
        if (!mestre) return reply(403, { erro: 'Só o Foundry do mestre faz as trocas.' });
        if (method !== 'GET' || action) return reply(405, { erro: 'Use GET.' });
        const wanted = realId(query.get('campanha'));
        if (wanted === '-') return reply(404, { erro: 'Campanha não encontrada.' });
        const vinculo = id => { const doc = readCharacter(id); return doc ? { id: doc.id, nome: doc.nome || '', foundry14: doc.foundry14 || null, foundry: doc.foundry || null } : null; };
        const lista = (await trades.pending(wanted)).map(troca => ({ ...trades.view(troca), personagens: { a: vinculo(troca.lados.a.ator), b: vinculo(troca.lados.b.ator) } }));
        return reply(200, { trocas: lista });
      }
      const troca = await trades.find(tradeId);
      const lado = troca ? trades.sideOf(troca, meus) : null;
      if (!troca || (!mestre && !lado)) return reply(404, { erro: 'Troca não encontrada.' });
      if (!action) {
        if (method === 'GET') return reply(200, { troca: sair(trades.view(troca), lado) });
        if (method !== 'PUT') return reply(405, { erro: 'Use GET ou PUT.' });
        if (!lado) return reply(403, { erro: 'Só quem está na troca muda a oferta.' });
        const input = cleanValue(await readJson(request, 32 * 1024));
        const doc = readCharacter(troca.lados[lado].ator);
        if (!doc || !inventory.onTable(doc)) return reply(409, { erro: `${troca.lados[lado].nome || 'Este personagem'} não está na mesa do Foundry 14.` });
        const done = await trades.change({ id: troca.id, lado, doc, oferta: input.oferta, versao: input.versao, aberta: await mesaAberta(doc) });
        if (done.status === 200) notifyTrade([troca.lados.a.ator, troca.lados.b.ator]);
        return reply(done.status, done.data.troca ? { ...done.data, troca: sair(done.data.troca, lado) } : done.data);
      }
      if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
      const input = cleanValue(await readJson(request).catch(() => ({})));
      let done;
      if (action === 'aceitar') {
        if (!lado) return reply(403, { erro: 'Só quem está na troca aceita.' });
        const docs = { a: readCharacter(troca.lados.a.ator), b: readCharacter(troca.lados.b.ator) };
        done = await trades.accept({ id: troca.id, lado, versao: input.versao, docs, aberta: await mesaAberta(docs[lado] || {}), executar: campaigns.mesaNaWiki(troca.campanha) ? executeTrade : null });
      } else if (action === 'cancelar') {
        const aberta = troca.estado === 'pronta' && await mesaAberta(readCharacter(troca.lados.a.ator) || {});
        done = await trades.cancel({ id: troca.id, lado, quem: lado ? troca.lados[lado].nome : '', motivo: input.motivo, aberta });
      } else if (action === 'feita' || action === 'recusada') {
        if (!mestre) return reply(403, { erro: 'Só o Foundry do mestre responde.' });
        if (campaigns.mesaNaWiki(troca.campanha)) return reply(409, { erro: 'A mesa desta campanha é na wiki: a troca acontece aqui, e o Foundry não responde por ela.', mesaNaWiki: true });
        done = await trades.decide(troca.id, action, { motivo: input.motivo, recibo: input.recibo });
      } else return reply(404, { erro: 'Rota desconhecida.' });
      if (done.status === 200) notifyTrade([troca.lados.a.ator, troca.lados.b.ator]);
      return reply(done.status, done.data.troca ? { ...done.data, troca: sair(done.data.troca, lado) } : done.data);
    }

    if (pathname === '/api/personagens' || pathname.startsWith('/api/personagens/')) {
      const headers = cors(request, response);
      if (method === 'OPTIONS') { response.writeHead(204, headers); return response.end(); }
      const accounts = readAccounts();
      const reply = (status, data) => json(response, status, data, headers);
      // Sem acesso: o visitante é chamado a entrar; o jogador de outra campanha ouve que o personagem não existe.
      const hidden = () => identity.papel === 'visitante' ? reply(401, { erro: 'Entre com o seu código.' }) : reply(404, { erro: 'Personagem não encontrado.' });

      if (pathname === '/api/personagens') {
        if (method === 'GET') {
          // ?campanha= filtra (o mestre, numa campanha; o jogador, numa das dele). Sem filtro: tudo o que pode ver.
          const wanted = realId(query.get('campanha'));
          const list = allCharacters().filter(doc => access(identity, doc) && (!wanted || campaignOf(doc) === wanted))
            .map(doc => forViewer(identity, canEdit(identity, doc) ? { ...summary(doc, accounts), meu: identity.papel === 'jogador' } : publicView(doc, accounts)));
          list.sort((a, b) => Number(Boolean(b.meu)) - Number(Boolean(a.meu)) || a.nome.localeCompare(b.nome, 'pt'));
          return reply(200, { personagens: list, papel: identity.papel });
        }
        if (method === 'POST') {
          if (identity.papel === 'visitante') return reply(401, { erro: 'Entre com o seu código para criar um personagem.' });
          const barrado = barrarEscrita(identity, { pesada: true });
          if (barrado) return reply(barrado.status, { erro: barrado.erro });
          const input = await readJson(request);
          // A campanha: a pedida (o jogador, só uma das dele) ou a primeira.
          const campanha = chosenCampaign(identity, input.campanha);
          if (campanha === undefined) return reply(404, { erro: 'Campanha não encontrada.' });
          if (!campanha) return reply(403, { erro: 'Você ainda não está em nenhuma campanha. Fale com o mestre.' });
          const dono = identity.papel === 'mestre' ? String(input.dono || '') : identity.conta.id;
          if (identity.papel === 'jogador' && allCharacters().filter(doc => doc.dono === dono).length >= MAX_PER_PLAYER) return reply(400, { erro: `Limite de ${MAX_PER_PLAYER} personagens por jogador.` });
          const now = new Date().toISOString();
          const doc = { ...cleanCharacter(input), id: newId(), dono, campanha, versao: 1, criado: now, atualizado: now, foundry: null };
          fs.mkdirSync(charactersDir, { recursive: true });
          await writeJsonAtomic(fileOf(doc.id), doc);
          changed(doc);
          return reply(201, { personagem: forViewer(identity, doc) });
        }
        return reply(405, { erro: 'Método não permitido.' });
      }

      const [id, extra] = pathname.slice('/api/personagens/'.length).split('/');
      if (identity.papel === 'visitante') return hidden();
      if (!validId(id)) return reply(404, { erro: 'Personagem não encontrado.' });
      let stored = readCharacter(id);
      if (!stored) return reply(404, { erro: 'Personagem não encontrado.' });
      const level = access(identity, stored);
      if (!level) return hidden();
      // A chave da campanha mudou (ou ele veio de outra): a ficha troca de dona antes de qualquer coisa.
      if (ownerChanges(stored)) { await settle(id); stored = readCharacter(id) || stored; }
      const gmOnly = () => reply(403, { erro: 'Só o mestre.' });

      // Toda mudança passa pelo write (lá em cima): a fila por personagem, com o arquivo relido.
      const update = (change, options) => write(id, change, options);
      const answer = (done, ok) => (done.status ? reply(done.status, done.data) : ok(done.doc));

      // Volta do Foundry: o importador grava o ator e o que já entregou. Não muda a versão (não atrapalha quem está editando).
      // campanha: a do mundo que importou (o Foundry de cada campanha manda a sua; sem ela, a do personagem agora).
      // geracao: 14 é o vínculo do Foundry 14 (doc.foundry14); sem ela, o do 12 (doc.foundry). Com removido, o Foundry
      // avisa que o ator ligado foi apagado (o vínculo fica, com a data, e a importação seguinte o troca).
      if (extra === 'foundry') {
        if (method !== 'PUT') return reply(405, { erro: 'Use PUT.' });
        if (identity.papel !== 'mestre') return gmOnly();
        const input = cleanValue(await readJson(request));
        // O aviso de ator apagado não é importação: a campanha do mundo não importa aqui.
        if (input.removido) delete input.campanha;
        const done = await update(doc => {
          const refused = foundryRefused(doc);
          if (refused) return refused;
          // O mundo de outra campanha (o antigo, depois de um crossover) não grava mais neste personagem.
          if (input.campanha && realId(input.campanha) !== campaignOf(doc)) return { status: 409, data: { erro: `${doc.nome || 'Este personagem'} agora é de outra campanha na wiki: importe no mundo dela.`, campanha: campaignOf(doc) } };
          const now = new Date().toISOString();
          const field = Number(input.geracao) === 14 ? 'foundry14' : 'foundry';
          const current = doc[field];
          if (input.removido) {
            if (current && current.ator === String(input.ator || '')) current.removido = now;
            return null;
          }
          const sameActor = current && current.importado && current.ator === String(input.ator || '');
          const table = campaigns.get(realId(input.campanha)) ? realId(input.campanha) : campaignOf(doc);
          const sameTable = sameActor && (current.campanha || campaignOf(doc)) === table;
          doc[field] = { ...(field === 'foundry14' ? { geracao: 14 } : {}), ator: String(input.ator || ''), nomeAtor: String(input.nomeAtor || ''), campanha: table, importado: sameTable ? current.importado : String(input.importado || now), sincronizado: now, versao: Number(input.versao) || doc.versao, entregues: Array.isArray(input.entregues) ? input.entregues.map(String) : [], resultadoHash: resultHash(doc) };
          return null;
        });
        return answer(done, doc => reply(200, { foundry: Number(input.geracao) === 14 ? doc.foundry14 : doc.foundry, estadoFoundry: foundryState(doc) }));
      }
      // Crossover: o mestre leva o personagem para outra campanha. O dono passa a jogar nela também (sem sair das
      // que já tinha). O ator do Foundry fica no mundo antigo; o estado "outra-mesa" avisa o Foundry da campanha nova.
      if (extra === 'campanha') {
        if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
        if (identity.papel !== 'mestre') return reply(403, { erro: 'Só o mestre muda um personagem de campanha.' });
        const target = campaigns.get(String((await readJson(request)).campanha || ''));
        if (!target) return reply(400, { erro: 'Campanha não encontrada.' });
        const done = await update(doc => {
          const from = campaignOf(doc);
          if (target.id === from) return { status: 400, data: { erro: 'O personagem já está nesta campanha.' } };
          for (const link of linksOf(doc)) if (!link.campanha) link.campanha = from;
          doc.campanha = target.id;
          doc.transferencias = [...(Array.isArray(doc.transferencias) ? doc.transferencias : []), { de: from, para: target.id, quando: new Date().toISOString() }].slice(-20);
          return null;
        });
        if (done.status) return reply(done.status, done.data);
        // O dono passa a jogar na campanha nova (sem sair das que já tinha).
        const joined = await updateAccounts(list => {
          const owner = list.find(account => account.id === done.doc.dono);
          if (!owner || owner.campanhas.includes(target.id)) return false;
          owner.campanhas.push(target.id);
          return { nome: owner.nome };
        });
        // Uma ficha mandada numa mudança anterior não vale para esta: o mundo antigo manda de novo.
        fs.rmSync(transferFile(id), { force: true });
        return reply(200, { personagem: summary(done.doc, readAccounts()), donoEntrou: joined.nome || null });
      }
      // Pôr em jogo, na campanha com a mesa na wiki (o mestre aprova que ele jogue, sem esperar o token numa cena): a ficha da
      // criação vira a ficha viva.
      if (extra === 'jogar') {
        if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
        if (identity.papel !== 'mestre') return gmOnly();
        const done = await putInPlay(id);
        return answer(done, doc => reply(200, { personagem: summary(doc, accounts) }));
      }
      // Pedidos da campanha (com o personagem em jogo): o jogador pede itens do catálogo e o mestre aprova ou recusa.
      // Quem entrega: o Foundry do mestre (cria os itens, desconta o dinheiro e marca como entregue), se o personagem
      // está nele; senão, a wiki entrega na hora de aprovar (personagem-jogo.js). O servidor confere cada item no catálogo
      // e calcula o total; ninguém escolhe o preço. Não muda a versão do personagem.
      if (extra === 'pedidos') {
        const [, , pid, action] = pathname.slice('/api/personagens/'.length).split('/');
        if (!canEdit(identity, stored)) return reply(identity.papel === 'visitante' ? 401 : 403, { erro: 'Este personagem é de outro jogador.' });
        const ordersOf = doc => (Array.isArray(doc.pedidos) ? doc.pedidos : []);
        // A contraproposta (a fase 6 da reestruturação de UX): o mestre muda o preço de uma ou mais linhas (a pechincha do
        // Fixer, os 2× do fabricante) e o pedido espera o jogador aceitar. Aceita, vira "aprovado" com o total novo: o
        // Foundry cobra o total do pedido, como sempre. Recusada (o jogador cancela), fica cancelada.
        const WAITING = ['pendente', 'contraproposta'];
        const lineCost = (line, preco) => preco * (line.lote > 1 ? line.qtd / line.lote : line.qtd);
        // Os erros de sempre já com o que estava no arquivo; dentro de update() confere de novo, com o arquivo relido.
        // O presente do mestre (o C118) não espera ninguém: os 5 pedidos do jogador esperando não o seguram.
        const orderBlock = (doc, presente = false) => {
          if (!inPlay(doc)) return { status: 400, data: { erro: 'Antes de entrar em jogo, as compras são na loja inicial.' } };
          if (!presente && ordersOf(doc).filter(item => WAITING.includes(item.status)).length >= 5) return { status: 400, data: { erro: 'Já há 5 pedidos esperando o mestre.' } };
          return null;
        };
        if (!pid) {
          if (method === 'GET') return reply(200, { pedidos: ordersOf(stored) });
          if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
          const input = await readJson(request);
          // O presente do mestre (o C72): o pedido que o mestre faz como recompensa entra sem cobrar (o valor fica anotado).
          // Ele já nasce aprovado (o C100, decisão do usuário de 2026-11-26): o Foundry entrega, ou a mesa da wiki, agora.
          // Só o mestre dá: o presente: true de um jogador vira um pedido como os outros, que espera o mestre.
          const presente = identity.papel === 'mestre' && input.presente === true;
          const blocked = orderBlock(stored, presente);
          if (blocked) return reply(blocked.status, blocked.data);
          const lines = Array.isArray(input.itens) ? input.itens.slice(0, 30) : [];
          const items = catalog();
          const pedidoId = newId();
          const itens = [];
          for (const [index, line] of lines.entries()) {
            const item = items.get(String(line.id || ''));
            const qtd = Math.round(Number(line.qtd));
            if (!item) return reply(400, { erro: `Item que não existe no catálogo: ${String(line.id || '').slice(0, 80)}` });
            if (!(qtd >= 1 && qtd <= 1000)) return reply(400, { erro: `Quantidade inválida para ${item.nome}.` });
            // Onde instalar e qual munição: um item que já está na ficha (o uid dele) ou outra linha deste pedido ("@2").
            const ref = value => {
              const text = String(value || '');
              const inOrder = text.match(/^@(\d{1,2})$/);
              if (inOrder) return Number(inOrder[1]) < lines.length && Number(inOrder[1]) !== index ? `pedido:${pedidoId}:${inOrder[1]}` : '';
              return /^[\w:.-]{1,80}$/.test(text) ? text : '';
            };
            const local = characterCyberware.normalizar(line.local, item.cyber?.tipo || '');
            if (local && qtd !== 1) return reply(400, { erro: `Escolha o local de cada unidade de ${item.nome} em uma linha separada.` });
            itens.push({ uid: `pedido:${pedidoId}:${index}`, id: item.id, nome: item.nome, qtd, preco: item.preco, lote: item.lote || 1, foundry: item.foundry, cat: item.cat, cyber: Boolean(item.cyber), em: ref(line.em), municao: ref(line.municao), ...(local ? { local } : {}) });
          }
          if (!itens.length) return reply(400, { erro: 'O pedido está vazio.' });
          // Opções seguem a base escolhida pelo UID, inclusive quando há duas peças com o mesmo nome.
          for (const line of itens.filter(entry => entry.cyber && entry.em)) {
            const parent = itens.find(entry => entry.uid === line.em) || (stored.mesa?.itens || []).find(entry => entry.uid === line.em || `foundry:${entry.id}` === line.em);
            if (!parent && line.em.startsWith('foundry:')) return reply(400, { erro: 'A base escolhida não está mais na ficha. Atualize a loja e escolha novamente.' });
            if (!parent) continue; // Um cliente antigo pode referenciar um UID ainda ausente no snapshot.
            const cyber = items.get(line.id).cyber;
            const base = items.get(parent.id)?.cyber || parent.cyber;
            if (!base?.tipo) continue;
            if (base.tipo !== cyber.tipo || !(base.base || parent.base)) return reply(400, { erro: 'A base escolhida não é compatível com este cyberware.' });
            const local = characterCyberware.normalizar(parent.local || parent.localPlanejado, cyber.tipo);
            if (line.local && local && line.local !== local) return reply(400, { erro: 'O local da opção deve ser o mesmo da base escolhida.' });
            if (local && line.qtd !== 1) return reply(400, { erro: 'Escolha o local de cada unidade em uma linha separada.' });
            if (local) line.local = local;
          }
          characterCyberware.duplicados(itens.map(entry => ({ ...entry, cyber: items.get(entry.id)?.cyber })));
          // O Night Market (o C72, loja-vitrine.js): a modificação Cara só se compra com a vitrine da campanha aberta (ou
          // liberada pelo mestre, uma a uma). O mestre pede o que quiser.
          if (identity.papel !== 'mestre') {
            const rules = readShopRules(campaignOf(stored));
            const outside = itens.find(line => shopShowcase.foraDaVitrine(items.get(line.id), rules));
            if (outside) return reply(400, { erro: `${outside.nome} só se compra num Night Market aberto pelo mestre.` });
          }
          const total = itens.reduce((sum, line) => sum + line.preco * (line.lote > 1 ? line.qtd / line.lote : line.qtd), 0);
          const criado = new Date().toISOString();
          // Durante a sessão marcada, com a chave ligada, o pedido do jogador espera o mestre (segurado), mesmo até Premium.
          const segurado = !presente && identity.papel !== 'mestre' && Boolean(holdingNow(campaignOf(stored)));
          // Até Premium (100eb a linha), sem cyberware: com a aprovação automática da campanha ligada, entra aprovado.
          const automatico = !presente && !segurado && identity.papel !== 'mestre' && readShopRules(campaignOf(stored)).autoAprovar === true
            && itens.every(line => line.preco <= shopShowcase.PRECO_PREMIUM && !line.cyber);
          const pedido = {
            id: pedidoId, criado, status: presente || automatico ? 'aprovado' : 'pendente', ...(presente || automatico ? { decidido: criado, erro: '' } : {}), ...(automatico ? { automatico: true } : {}), ...(segurado ? { segurado: true } : {}), itens, total: presente ? 0 : Math.round(total), ...(presente ? { presente: true, valor: Math.round(total) } : {}),
            nota: String(input.nota || '').trim().slice(0, 300), por: identity.papel
          };
          const done = await update(doc => {
            const late = orderBlock(doc, presente);
            if (late) return late;
            doc.pedidos = [...ordersOf(doc), pedido].slice(-50);
            if (presente) deliverInWiki(doc, pedido, criado);
            // O aprovado sozinho (até Premium) também entrega agora, na mesa da wiki.
            else if (automatico) deliverInWiki(doc, pedido, criado);
            return null;
          });
          if (done.status) return reply(done.status, done.data);
          if (automatico) await announceApproval(done.doc, ordersOf(done.doc).find(item => item.id === pedidoId) || pedido);
          return reply(201, { pedido });
        }
        if (!ordersOf(stored).some(item => item.id === pid)) return reply(404, { erro: 'Pedido não encontrado.' });
        if (method !== 'POST' && method !== 'PUT') return reply(405, { erro: 'Use POST.' });
        if (action !== 'cancelar' && action !== 'aceitar' && identity.papel !== 'mestre') return reply(403, { erro: 'Só o mestre.' });
        const input = action === 'cancelar' || action === 'aceitar' ? {} : await readJson(request).catch(() => ({}));
        // Só a aprovação nova avisa pelo NetWire (aprovar de novo o que deu erro na mesa, não).
        const waiting = WAITING.includes(ordersOf(stored).find(item => item.id === pid).status);
        const done = await update(doc => {
          const pedido = ordersOf(doc).find(item => item.id === pid);
          if (!pedido) return { status: 404, data: { erro: 'Pedido não encontrado.' } };
          // A entrega (ou o erro dela) vale só do ator ligado: o mundo antigo não entrega mais depois da migração.
          if (action === 'entregue' || action === 'erro') {
            const stale = foundryRefused(doc) || staleActor(doc, input.ator);
            if (stale) return stale;
          }
          const now = new Date().toISOString();
          if (action === 'cancelar') {
            if (!WAITING.includes(pedido.status)) return { status: 400, data: { erro: 'Só dá para cancelar um pedido que ainda espera o mestre.' } };
            Object.assign(pedido, { status: 'cancelado', decidido: now });
          } else if (action === 'ajustar') {
            // O mestre manda { precos: { <uid da linha>: <preço por unidade> }, motivo }. Só o pedido esperando o mestre (e
            // de novo a contraproposta, que ele pode refazer). O presente nasce aprovado: não chega aqui.
            if (!WAITING.includes(pedido.status)) return { status: 400, data: { erro: 'Este pedido não está esperando.' } };
            const precos = input && typeof input.precos === 'object' && input.precos ? input.precos : {};
            const novos = {};
            for (const line of pedido.itens) {
              if (!(line.uid in precos)) continue;
              const preco = Math.round(Number(precos[line.uid]));
              if (!(preco >= 0 && preco <= 10000000)) return { status: 400, data: { erro: `Preço inválido para ${line.nome}.` } };
              if (preco !== line.preco) novos[line.uid] = preco;
            }
            const total = Math.round(pedido.itens.reduce((sum, line) => sum + lineCost(line, line.uid in novos ? novos[line.uid] : line.preco), 0));
            if (!Object.keys(novos).length) return { status: 400, data: { erro: 'Mude o preço de pelo menos uma linha (ou aprove como está).' } };
            Object.assign(pedido, { status: 'contraproposta', ajuste: { precos: novos, total, motivo: String(input.motivo || '').trim().slice(0, 300), quando: now } });
          } else if (action === 'aceitar') {
            if (pedido.status !== 'contraproposta' || !pedido.ajuste) return { status: 400, data: { erro: 'Não há contraproposta para aceitar.' } };
            // Os preços novos entram nas linhas (o do catálogo fica anotado) e o total é o da contraproposta.
            for (const line of pedido.itens) if (line.uid in pedido.ajuste.precos) Object.assign(line, { precoCatalogo: line.preco, preco: pedido.ajuste.precos[line.uid] });
            Object.assign(pedido, { status: 'aprovado', decidido: now, erro: '', total: pedido.ajuste.total, aceito: now });
            deliverInWiki(doc, pedido, now);
          } else if (action === 'aprovar') {
            // Aprovar de novo um aprovado que deu erro (faltou dinheiro na mesa) limpa o erro: o Foundry tenta outra vez.
            if (!(pedido.status === 'pendente' || (pedido.status === 'aprovado' && pedido.erro))) return { status: 400, data: { erro: 'Este pedido não está esperando.' } };
            Object.assign(pedido, { status: 'aprovado', decidido: now, erro: '' });
            // Na mesa da wiki, a entrega é agora.
            deliverInWiki(doc, pedido, now);
          } else if (action === 'recusar') {
            if (!['pendente', 'aprovado', 'contraproposta'].includes(pedido.status)) return { status: 400, data: { erro: 'Este pedido já foi resolvido.' } };
            Object.assign(pedido, { status: 'recusado', decidido: now, motivo: String(input.motivo || '').trim().slice(0, 300) });
          } else if (action === 'entregue') {
            if (!['pendente', 'aprovado'].includes(pedido.status)) return { status: 400, data: { erro: 'Este pedido já foi resolvido.' } };
            Object.assign(pedido, { status: 'entregue', entregue: now, decidido: pedido.decidido || now, avisos: (Array.isArray(input.avisos) ? input.avisos : []).map(String).slice(0, 20), erro: '' });
          } else if (action === 'erro') {
            // O Foundry não conseguiu entregar (dinheiro insuficiente na mesa, por exemplo): fica aprovado, com o motivo.
            pedido.erro = String(input.erro || '').slice(0, 300);
          } else return { status: 404, data: { erro: 'Ação desconhecida.' } };
          return null;
        });
        if (done.status) return reply(done.status, done.data);
        const pedido = ordersOf(done.doc).find(item => item.id === pid);
        if (waiting && (action === 'aprovar' || action === 'aceitar') && ['aprovado', 'entregue'].includes(pedido.status)) await announceApproval(done.doc, pedido);
        return reply(200, { pedido });
      }
      // Na mesa: o estado do ator no Foundry (HP, Humanidade, dinheiro, itens…), mandado pelo módulo do Foundry do
      // mestre a cada mudança. Depois da importação o Foundry manda; a ficha da wiki mostra isto. Não muda a versão.
      if (extra === 'mesa') {
        if (method !== 'PUT') return reply(405, { erro: 'Use PUT.' });
        if (identity.papel !== 'mestre') return reply(403, { erro: 'Só o mestre.' });
        const input = cleanValue(await readJson(request));
        const done = await update(doc => {
          // Depois de um crossover, o mundo antigo para de mandar a ficha (a da mesa nova é que vale).
          if (input.campanha && realId(input.campanha) !== campaignOf(doc)) return { status: 409, data: { erro: `${doc.nome || 'Este personagem'} agora é de outra campanha na wiki.`, campanha: campaignOf(doc) } };
          // Depois de importar de novo (num mundo novo ou noutro ator), só o ator ligado manda a ficha. Com a mesa da campanha
          // na wiki, nenhum.
          const stale = foundryRefused(doc) || staleActor(doc, input.ator);
          if (stale) return stale;
          delete input.campanha;
          // Clientes antigos enviam só a Role ativa. Atualize essa entrada sem apagar as outras já conhecidas
          // da mesma geração do Foundry. Não copie Roles entre o 12 e o 14 como se fossem o mesmo ator.
          if (!Array.isArray(input.roles) && doc.mesa && Array.isArray(doc.mesa.roles) && Number(input.geracao || 12) === Number(doc.mesa.geracao || 12)) {
            const roles = [...doc.mesa.roles];
            if (input.role) {
              const idRole = characterRoles.canonico(input.role.id || input.role.nome);
              const index = roles.findIndex(role => idRole ? characterRoles.canonico(role.id || role.nome) === idRole : role.nome === input.role.nome);
              if (index >= 0) roles[index] = input.role;
              else roles.push(input.role);
            }
            input.roles = roles;
          }
          doc.mesa = { ...input, recebido: new Date().toISOString() };
          return null;
        });
        return answer(done, doc => { notifySheet(id, doc.mesa.recebido); return reply(200, { recebido: doc.mesa.recebido }); });
      }
      // A volta rápida do inventário (o C110): só os itens (com o lugar na grade), os lugares e o combate, meio segundo
      // depois de mexer no Foundry 14. Entra por cima da ficha da mesa que já está aqui, a do mesmo Foundry e do mesmo ator;
      // sem ela, não grava (a inteira vem 4 s depois). O que chega atrasado, mais velho que a ficha guardada, também não.
      if (extra === 'inventario') {
        const [, , sub, opId, action, ...more] = pathname.slice('/api/personagens/'.length).split('/');
        // O inventário mexido na wiki (o C111): GET, as operações (as pendentes e as das últimas 24 h) e o estado projetado;
        // POST, uma operação nova (o dono e o mestre), conferida com a regra do sistema contra o estado projetado (409 com o
        // motivo); POST .../ops/<id>/aplicada ou /recusada, a resposta do Foundry (o mestre, do ator ligado).
        // Provar antes de comprar (a Loja): POST { itens: [{ id, qtd, em }] }, as linhas do pedido em montagem; devolve onde
        // cada uma deve cair na grade (api-inventario.js, trial), ou { grade: null } sem a grade. Só lê: nada se guarda.
        if (sub === 'prova' && !opId) {
          if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
          if (!canEdit(identity, stored)) return reply(403, { erro: 'Este personagem é de outro jogador.' });
          const input = cleanValue(await readJson(request, 16 * 1024).catch(() => ({})));
          const grade = await inventory.trial(id, readCharacter(id) || stored, input && input.itens);
          return reply(200, grade ? { grade } : { grade: null });
        }
        if (sub === 'ops') {
          if (!opId) {
            if (!canEdit(identity, stored)) return reply(403, { erro: 'Este personagem é de outro jogador.' });
            const atual = readCharacter(id) || stored;
            // Antes da importação (o C113, parte 2): a grade da criação, sem fila; o lugar fica salvo no personagem.
            // Só quem tem a ficha pronta (o resultado) e nunca foi para mesa nenhuma (a ficha da mesa só chega depois do vínculo).
            const emCriacao = !inPlay(atual) && Boolean(atual.resultado);
            if (method === 'GET') return reply(200, await inventory.view(id, atual, { emCriacao }));
            if (method !== 'POST') return reply(405, { erro: 'Use GET ou POST.' });
            const input = cleanValue(await readJson(request, 16 * 1024));
            if (emCriacao) {
              const loaded = await inventory.loadCreation();
              const done = await update(doc => {
                if (inPlay(doc)) return { status: 409, data: { erro: `${doc.nome || 'Este personagem'} já foi para a mesa: mexa pela grade da mesa.` } };
                const checked = inventory.checkCreationMove(loaded, doc, input);
                if (checked.motivo) return { status: 409, data: { erro: checked.motivo } };
                doc.inventarioCriacao = { ...(doc.inventarioCriacao || {}), ...checked.lugares };
                return null;
              });
              if (!done.status) notifySheet(id, new Date().toISOString());
              return answer(done, doc => reply(200, { criacao: true, item: input.item, grade: doc.inventarioCriacao[String(input.item)] }));
            }
            // A ficha da wiki: aplica agora, com a mesma conferência, e a resposta já traz o estado novo. Nada fica na fila.
            if (livingSheet.viva(atual)) {
              let op = null;
              const done = await update((doc, V) => {
                if (!V) return { status: 409, data: { erro: 'A mesa da campanha voltou para o Foundry: abra a ficha de novo.' } };
                const feito = V.operar(doc, cleanRequest(input), { autor: identity.papel === 'mestre' ? 'mestre' : identity.conta.nome, reservados: trades.reserved(id) });
                if (feito.erro) return { status: 409, data: { erro: feito.erro } };
                op = feito.op;
                return null;
              });
              return done.status ? reply(done.status, done.data) : reply(201, { op, ...(await inventory.view(id, done.doc)) });
            }
            const done = await inventory.add(id, readCharacter(id) || stored, input, identity.papel === 'mestre' ? 'mestre' : identity.conta.nome);
            if (done.status === 201) { inventory.notify(campaignOf(stored), id); notifySheet(id, done.data.op.quando); }
            return reply(done.status, done.data);
          }
          // O Desfazer da wiki (o C138): o dono ou o mestre cancela o último pedido que espera a mesa.
          if (action === 'cancelada' && !more.length) {
            if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
            if (!canEdit(identity, stored)) return reply(403, { erro: 'Este personagem é de outro jogador.' });
            if (livingSheet.viva(stored)) {
              let op = null;
              const done = await update((doc, V) => {
                const feito = V ? V.desfazer(doc, opId) : { erro: 'Esse movimento não volta mais.' };
                if (feito.erro) return { status: 409, data: { erro: feito.erro } };
                op = feito.op;
                return null;
              });
              return done.status ? reply(done.status, done.data) : reply(200, { op, ...(await inventory.view(id, done.doc)) });
            }
            const done = await inventory.cancel(id, opId);
            if (done.status === 200) notifySheet(id, new Date().toISOString());
            return reply(done.status, done.data);
          }
          if (!['aplicada', 'recusada'].includes(action) || more.length) return reply(404, { erro: 'Rota desconhecida.' });
          if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
          // Quem aplica responde: o mestre, ou o dono (o C114, sem o mestre).
          if (!canEdit(identity, stored)) return reply(403, { erro: 'Este personagem é de outro jogador.' });
          const input = cleanValue(await readJson(request).catch(() => ({})));
          const stale = foundryRefused(stored) || staleActor(readCharacter(id) || stored, input.ator);
          if (stale) return reply(stale.status, stale.data);
          const done = await inventory.decide(id, opId, action, input.motivo);
          if (done.status === 200) notifySheet(id, new Date().toISOString());
          return reply(done.status, done.data);
        }
        if (sub !== 'estado') return reply(404, { erro: 'Rota desconhecida.' });
        if (method !== 'PUT') return reply(405, { erro: 'Use PUT.' });
        // O mestre, ou o dono quando aplica sem o mestre (o C114); o combate, só o mestre muda (o jogador não tira a trava).
        if (!canEdit(identity, stored)) return reply(403, { erro: 'Este personagem é de outro jogador.' });
        const mestre = identity.papel === 'mestre';
        const input = cleanValue(await readJson(request));
        const done = await update(doc => {
          if (input.campanha && realId(input.campanha) !== campaignOf(doc)) return { status: 409, data: { erro: `${doc.nome || 'Este personagem'} agora é de outra campanha na wiki.`, campanha: campaignOf(doc) } };
          const stale = foundryRefused(doc) || staleActor(doc, input.ator);
          if (stale) return stale;
          const mesa = doc.mesa;
          const quando = typeof input.quando === 'string' ? input.quando : '';
          const daMesma = mesa && Number(mesa.geracao || 12) === Number(input.geracao || 12) && String(mesa.ator || '') === String(input.ator || '');
          if (!daMesma || (quando && [mesa.quando, mesa.inventarioQuando].some(antes => typeof antes === 'string' && antes > quando))) return { status: 200, data: { guardado: false } };
          const agora = new Date().toISOString();
          doc.mesa = { ...mesa, itens: Array.isArray(input.itens) ? input.itens : [], lugares: Array.isArray(input.lugares) ? input.lugares : [], emCombate: mestre ? input.emCombate === true : mesa.emCombate === true, inventarioQuando: quando || agora, recebido: agora };
          return null;
        });
        return answer(done, doc => { notifySheet(id, doc.mesa.recebido); return reply(200, { guardado: true, recebido: doc.mesa.recebido }); });
      }
      // A ficha aberta ouve o personagem (o C110): o aviso chega quando a ficha da mesa muda.
      if (extra === 'eventos') {
        if (method !== 'GET') return reply(405, { erro: 'Use GET.' });
        if (!canEdit(identity, stored)) return reply(403, { erro: 'Este personagem é de outro jogador.' });
        return openSheetStream(request, response, id, identity, headers);
      }
      // A ficha do ator para o crossover: o mundo antigo manda (PUT, depois que o personagem mudou de campanha) e o mundo
      // novo lê (GET) para criar o ator como estava. Só o mestre; o que vem é o ator do Foundry inteiro (até 4 MB).
      if (extra === 'ator') {
        if (identity.papel !== 'mestre') return gmOnly();
        if (method === 'GET') {
          try { return reply(200, JSON.parse(fs.readFileSync(transferFile(id), 'utf8'))); } catch { return reply(404, { erro: 'O mundo da campanha antiga ainda não mandou a ficha deste personagem.' }); }
        }
        // O mundo novo já criou o ator: a ficha da transferência não serve mais.
        if (method === 'DELETE') { fs.rmSync(transferFile(id), { force: true }); return reply(200, { ok: true }); }
        if (method !== 'PUT') return reply(405, { erro: 'Use PUT, GET ou DELETE.' });
        const input = await readJson(request, 4 * 1024 * 1024);
        const from = realId(input.campanha);
        const now = readCharacter(id) || stored;
        if (!campaigns.get(from) || from === campaignOf(now)) return reply(400, { erro: 'Só o mundo da campanha antiga manda a ficha, depois que o personagem muda de campanha.' });
        if (!input.ator || typeof input.ator !== 'object' || input.ator.type !== 'character') return reply(400, { erro: 'Mande o ator do Foundry (actor.toObject()).' });
        fs.mkdirSync(path.dirname(transferFile(id)), { recursive: true });
        await lockOn(transferFile(id), () => writeJsonAtomic(transferFile(id), { de: from, para: campaignOf(now), quando: new Date().toISOString(), nomeAtor: String(input.ator.name || '').slice(0, 120), ator: input.ator }));
        return reply(200, { transferencia: transferInfo(id) });
      }
      // Anotações do personagem (pistas, contatos, dívidas, o que o NPC prometeu): o dono e o mestre leem e escrevem.
      // Rota própria: não muda a versão (não atrapalha quem está com o criador aberto).
      if (extra === 'anotacoes') {
        if (!canEdit(identity, stored)) return reply(403, { erro: 'Este personagem é de outro jogador.' });
        if (method === 'GET') return reply(200, { anotacoes: stored.anotacoes || null });
        if (method !== 'PUT') return reply(405, { erro: 'Use GET ou PUT.' });
        const input = await readJson(request, 64 * 1024);
        const done = await update(doc => {
          doc.anotacoes = { texto: String(input.texto || '').slice(0, 20000), atualizado: new Date().toISOString(), por: identity.papel === 'mestre' ? 'mestre' : identity.conta.nome };
          return null;
        });
        return answer(done, doc => reply(200, { anotacoes: doc.anotacoes }));
      }
      // Retrato: quem joga na campanha do personagem vê (é o rosto dele); o dono ou o mestre trocam.
      if (extra === 'retrato') {
        if (method === 'GET') {
          const original = query.get('original') === '1';
          if (original && !canEdit(identity, stored)) return reply(403, { erro: 'Só o dono ou o mestre vê a imagem original.' });
          const [file] = portraitFiles(id, original);
          if (!file) return reply(404, { erro: 'Sem retrato.' });
          const data = fs.readFileSync(path.join(portraitDir(), file));
          response.writeHead(200, { ...headers, 'Content-Type': imageTypes[path.extname(file).slice(1)] || 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'private, max-age=60' });
          return response.end(data);
        }
        if (!canEdit(identity, stored)) return reply(identity.papel === 'visitante' ? 401 : 403, { erro: 'Este personagem é de outro jogador.' });
        if (method === 'POST') {
          const barrado = barrarEscrita(identity, { pesada: true });
          if (barrado) return reply(barrado.status, { erro: barrado.erro });
          const { imagem, original, recorte } = await readJson(request, 3 * 1024 * 1024);
          const buffer = portraitBuffer(imagem);
          const source = original === undefined || original === null ? null : portraitBuffer(original);
          if (buffer.length + (source?.length || 0) > 2 * 1024 * 1024) return reply(413, { erro: 'Imagens grandes demais (até 2 MB no total).' });
          const type = imageType(buffer);
          if (!type) return reply(400, { erro: 'Envie uma imagem PNG, JPEG ou WebP.' });
          const sourceType = source && imageType(source);
          if (source && !sourceType) return reply(400, { erro: 'A imagem original precisa ser PNG, JPEG ou WebP.' });
          const crop = portraitCrop(recorte);
          const done = await update(doc => {
            replacePortraitFiles(id, [{ nome: `${id}.${type}`, buffer }, ...(source ? [{ nome: `${id}-original.${sourceType}`, buffer: source }] : [])]);
            doc.retrato = `api/personagens/${id}/retrato?v=${Date.now()}`;
            doc.retratoOriginal = Boolean(source);
            doc.retratoRecorte = crop;
            return null;
          });
          return answer(done, doc => reply(200, { retrato: doc.retrato, retratoOriginal: doc.retratoOriginal, retratoRecorte: doc.retratoRecorte }));
        }
        if (method === 'DELETE') {
          const done = await update(doc => {
            replacePortraitFiles(id, []);
            doc.retrato = null;
            doc.retratoLink = '';
            doc.retratoOriginal = false;
            doc.retratoRecorte = null;
            return null;
          });
          return answer(done, () => reply(200, { retrato: null, retratoOriginal: false, retratoRecorte: null }));
        }
        return reply(405, { erro: 'Método não permitido.' });
      }
      // Enviar para o mestre: marca o personagem como pronto para importar. Também não muda a versão.
      if (extra === 'enviar') {
        if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
        if (!canEdit(identity, stored)) return reply(identity.papel === 'visitante' ? 401 : 403, { erro: 'Este personagem é de outro jogador.' });
        const done = await update(doc => { doc.envio = { quando: new Date().toISOString(), versao: doc.versao, resultadoHash: resultHash(doc) }; return null; });
        return answer(done, doc => reply(200, { envio: doc.envio, estadoFoundry: foundryState(doc) }));
      }
      // Pontos de Melhoria: só o mestre dá (ou tira, com número negativo).
      if (extra === 'ip') {
        if (method !== 'POST') return reply(405, { erro: 'Use POST.' });
        if (identity.papel !== 'mestre') return reply(403, { erro: 'Só o mestre dá Pontos de Melhoria.' });
        const input = await readJson(request);
        const amount = Math.round(Number(input.qtd));
        if (!amount || Math.abs(amount) > 1000) return reply(400, { erro: 'Quantidade entre −1000 e 1000.' });
        const done = await update(doc => {
          const granted = [...((doc.ip && doc.ip.ganhos) || []), { qtd: amount, motivo: String(input.motivo || '').trim().slice(0, 200), quando: new Date().toISOString() }];
          if (granted.reduce((sum, entry) => sum + entry.qtd, 0) < ipSpent(doc)) return { status: 400, data: { erro: 'Não dá para tirar mais do que sobra: o jogador já gastou esses pontos.' } };
          doc.ip = { ganhos: granted };
          // A mesa da wiki já conta o IP (doc.jogo): soma lá também.
          if (livingSheet.viva(doc)) characterGame.gravar(doc, { ip: Math.max(0, (Number(doc.mesa.ip) || 0) + amount) });
          const game = characterGame.jogoValido(doc);
          if (game && game.ip !== undefined && game.ip !== null) doc.jogo = characterGame.comJogo(doc, { ip: Math.max(0, (Number(game.ip) || 0) + amount) });
          doc.versao += 1; // o avanço muda o que o jogador pode fazer: quem estiver com a ficha aberta recarrega
          doc.atualizado = new Date().toISOString();
          return null;
        });
        return answer(done, doc => reply(200, { ip: doc.ip, versao: doc.versao }));
      }
      // Histórico de versões (só o mestre): as versões guardadas antes de cada rodada de edição, e Restaurar uma delas.
      // Restaurar volta o que o jogador preenche (STATs, perícias, itens, Lifepath...) e mantém o que é do servidor
      // (Foundry, mesa, pedidos, Pontos de Melhoria, retrato, anotações). A versão de agora vai para o histórico antes.
      if (extra === 'versoes') {
        if (identity.papel !== 'mestre') return gmOnly();
        const [, , vid, action] = pathname.slice('/api/personagens/'.length).split('/');
        if (!vid) return method === 'GET' ? reply(200, { versoes: listHistory(stored), atual: stored.versao }) : reply(405, { erro: 'Use GET.' });
        if (action !== 'restaurar' || method !== 'POST') return reply(404, { erro: 'Rota não encontrada.' });
        const old = readHistory(id, vid);
        if (!old) return reply(404, { erro: 'Versão não encontrada.' });
        const done = await update(doc => {
          const kept = Object.fromEntries(['foundry', 'foundry14', 'envio', 'retrato', 'retratoOriginal', 'retratoRecorte', 'ip', 'mesa', 'jogo', 'pedidos', 'transferencias', 'anotacoes', 'inventarioCriacao'].map(field => [field, doc[field] ?? null]));
          const restored = { ...cleanCharacter(old), ...kept, id, dono: doc.dono, campanha: campaignOf(doc), versao: doc.versao + 1, criado: doc.criado, atualizado: new Date().toISOString() };
          if (ipSpent(restored) > ipGranted(restored)) return { status: 400, data: { erro: 'Essa versão gasta mais Pontos de Melhoria do que o personagem tem agora.' } };
          snapshot(doc, true);
          return { doc: restored };
        });
        return answer(done, doc => reply(200, { personagem: withLinks(doc), restaurada: old.versao }));
      }
      if (extra) return reply(404, { erro: 'Rota não encontrada.' });

      if (method === 'GET') {
        // O Foundry 14 ainda usa uma Role. O importador declara o suporte antes de ler a ficha para que
        // um cliente antigo não crie um ator descartando a segunda. A navegação da própria wiki segue normal.
        if (stored.roleSecundaria && foundryOrigins.has(request.headers.origin) && query.get('roles') !== '2') {
          return reply(409, { erro: 'Este personagem tem duas Roles. Use o módulo atualizado do Foundry 12; a importação de duas Roles no Foundry 14 ainda não está disponível.' });
        }
        const temLocais = (stored.resultado?.itens || []).some(entry => entry?.local)
          || Object.values(stored.montagem || {}).some(entry => entry?.local);
        if (temLocais && foundryOrigins.has(request.headers.origin) && query.get('locais') !== '1') {
          return reply(409, { erro: 'Este personagem tem locais de instalação de cyberware. Use o módulo atualizado do Foundry 12 para preservar os lados escolhidos; o importador do Foundry 14 ainda não oferece esse suporte.' });
        }
        return reply(200, { personagem: forViewer(identity, canEdit(identity, stored) ? { ...withLinks(stored), campanha: campaignOf(stored), donoNome: ownerName(accounts, stored.dono) } : publicView(stored, accounts)) });
      }
      if (!canEdit(identity, stored)) return reply(identity.papel === 'visitante' ? 401 : 403, { erro: 'Este personagem é de outro jogador.' });
      if (method === 'PUT') {
        const barrado = barrarEscrita(identity);
        if (barrado) return reply(barrado.status, { erro: barrado.erro });
        const input = await readJson(request);
        const done = await update(current => {
          // Alguém salvou antes (outra aba, outro aparelho): devolve a versão atual em vez de apagar o trabalho.
          if (Number(input.versao) !== current.versao) return { status: 409, data: { erro: 'O personagem mudou em outro lugar. Recarregue para ver a versão mais nova.', personagem: forViewer(identity, withLinks(current)) } };
          const kept = Object.fromEntries(['foundry', 'foundry14', 'envio', 'retrato', 'retratoOriginal', 'retratoRecorte', 'ip', 'mesa', 'jogo', 'pedidos', 'transferencias', 'anotacoes', 'inventarioCriacao'].map(field => [field, current[field] ?? null]));
          const doc = { ...cleanCharacter(input), ...kept, id, dono: identity.papel === 'mestre' && input.dono !== undefined ? String(input.dono) : current.dono, campanha: campaignOf(current), versao: current.versao + 1, criado: current.criado, atualizado: new Date().toISOString() };
          // Em jogo (no Foundry ou na mesa da wiki), a mesa manda: o jogador só muda nome, apelido, aparência, notas,
          // retrato e Lifepath. O resto (e o resultado, menos o Lifepath) fica como estava.
          if (inPlay(current) && identity.papel !== 'mestre') {
            for (const field of LOCKED_AFTER_IMPORT) {
              if (current[field] === undefined) delete doc[field];
              else doc[field] = current[field];
            }
            if (current.resultado) doc.resultado = { ...current.resultado, lifepath: (input.resultado && input.resultado.lifepath) || current.resultado.lifepath };
            else delete doc.resultado;
          }
          if (ipSpent(doc) > ipGranted(doc)) return { status: 400, data: { erro: 'Pontos de Melhoria insuficientes para esse avanço.' } };
          // A versão de antes vai para o histórico (uma por rodada de edição).
          snapshot(current);
          return { doc };
        });
        return answer(done, doc => reply(200, { personagem: forViewer(identity, withLinks(doc)) }));
      }
      if (method === 'DELETE') {
        const barrado = barrarEscrita(identity, { pesada: true });
        if (barrado) return reply(barrado.status, { erro: barrado.erro });
        await lockOn(fileOf(id), async () => {
          const trash = path.join(charactersDir, 'apagados');
          fs.mkdirSync(trash, { recursive: true });
          if (fs.existsSync(fileOf(id))) fs.renameSync(fileOf(id), path.join(trash, `${id}-${Date.now()}.json`));
        });
        changed({ id, campanha: stored.campanha });
        return reply(200, { ok: true });
      }
      return reply(405, { erro: 'Método não permitido.' });
    }
    return false;
  }

  // Põe em jogo na mesa da wiki (a ficha da criação vira a ficha viva). O que já está em jogo fica como está.
  async function putInPlay(id) {
    const doc = readCharacter(id);
    if (!doc) return { status: 404, data: { erro: 'Personagem não encontrado.' } };
    if (!wikiOwns(doc)) return { status: 409, data: { erro: 'A mesa desta campanha é no Foundry: o personagem entra em jogo quando o Foundry o importa.' } };
    if (!hasSheet(doc)) return { status: 409, data: { erro: `${doc.nome || 'Este personagem'} ainda não tem a ficha pronta: abra no criador e deixe salvar.` } };
    return write(id, () => null, { jogar: true });
  }

  // Devolve true se a rota é desta API (respondida), false para o server.js seguir.
  async function handle(request, response, pathname) {
    if (!ROUTES.test(pathname)) return false;
    try {
      await route(request, response, pathname);
    } catch (error) {
      if (!response.headersSent) json(response, error.status || 500, { erro: error.status ? error.message : `Erro no servidor: ${error.message}` });
    }
    return true;
  }
  // O server.js usa quem é quem e a lista de campanhas para a barra da mesa (/api/estado).
  handle.who = who;
  handle.campaigns = campaigns;
  handle.campaignCard = campaignCard;
  // A mesa da wiki (Tabletop/mesa-api.js) grava no personagem pela mesma fila por arquivo (o HP da mesa, em doc.jogo):
  // change(doc) muda o documento; { status, data } desiste. Com a mesa da campanha na wiki, o doc já chega com a ficha viva
  // (jogar: põe em jogo quem ainda só tem a criação).
  const missing = () => Promise.resolve({ status: 404, data: { erro: 'Personagem não encontrado.' } });
  const known = id => validId(String(id));
  handle.updateCharacter = (id, change, options) => (known(id) ? write(id, change, options) : missing());
  // Avisa depois de cada gravação de personagem (a compra, a grade, a troca, o ajuste, o retrato...): fn({ id, campanha }).
  // Devolve a função que para de ouvir.
  handle.aoMudar = fn => { changeListeners.add(fn); return () => changeListeners.delete(fn); };
  handle.mesaNaWiki = campaign => campaigns.mesaNaWiki(campaign);
  // Adota quem falta na campanha (a mesa chama ao abrir).
  handle.acertarCampanha = campaign => settleCampaign(campaign);
  handle.porEmJogo = id => (known(id) ? putInPlay(id) : missing());
  // A mesa diz que o personagem está (ou saiu de) num combate: com true, a wiki não muda o uso dos itens nem troca.
  handle.emCombate = (id, sim) => {
    const doc = known(id) ? readCharacter(id) : null;
    if (!doc) return missing();
    if (!livingSheet.viva(doc) || Boolean(doc.mesa.emCombate) === Boolean(sim)) return Promise.resolve({ doc });
    return write(id, (atual, V) => { if (V) atual.mesa.emCombate = Boolean(sim); return null; });
  };
  // Os itens na mesa (a parte 5): tirar, pôr, passar e usar, pela fila. O pacote é o do ficha-viva.js (o item com tudo o
  // que vai com ele). Erro: { status, data: { erro } }, com a frase em português.
  const notInPlay = doc => ({ status: 409, data: { erro: `${doc.nome || 'Este personagem'} ainda não está em jogo na mesa da wiki.` } });
  const refuse = erro => ({ status: 409, data: { erro } });
  const plainId = id => String(id || '').replace(/^foundry:/, '');
  const inTrade = (doc, item) => { const linha = doc.mesa.itens.find(outra => outra.id === plainId(item)); return trades.reserved(doc.id).has(plainId(item)) ? refuse(`${(linha && linha.nome) || 'Este item'} está numa troca na wiki: ele fica como está até a troca acabar.`) : null; };
  // Uma mudança na ficha viva que também devolve alguma coisa: fazer(doc, V) devolve { erro } ou o que sai junto do doc.
  async function onSheet(id, fazer) {
    if (!known(id)) return missing();
    let saiu = null;
    const done = await write(id, (doc, V) => {
      if (!V) return notInPlay(doc);
      saiu = fazer(doc, V);
      return saiu.status ? saiu : saiu.erro ? refuse(saiu.erro) : null;
    });
    return done.status ? done : { ...saiu, doc: done.doc };
  }
  handle.itens = {
    tirar: (id, item, { qtd, comBalas = false } = {}) => onSheet(id, (doc, V) => inTrade(doc, item) || V.tirar(doc, item, { qtd, comBalas })),
    por: (id, pacote, { para = null, soSeCouber = false } = {}) => onSheet(id, (doc, V) => { const posto = V.porPacote(doc, pacote, { para, soSeCouber }); return posto.erro ? posto : { item: posto }; }),
    usar: (id, item, uso) => onSheet(id, doc => {
      const trocou = characterGame.comUso(doc, shopCatalog(), `foundry:${plainId(item)}`, uso);
      if (trocou.erro) return trocou;
      characterGame.gravar(doc, trocou.mudancas);
      return { item: { id: plainId(item), uso } };
    }),
    async passar(de, para, { itens = [], eb = 0, comBalas = false } = {}) {
      if (!known(de) || !known(para)) return missing();
      const done = await writeTwo(de, para, (a, b, V) => {
        for (const item of itens) { const preso = inTrade(a, item.id); if (preso) return preso; }
        const feita = V.trocar(a, b, { a: { itens: itens.map(item => ({ ...item, id: plainId(item.id), quantidade: item.quantidade ?? item.qtd ?? a.mesa.itens.find(linha => linha.id === plainId(item.id))?.qtd ?? 1 })), eb }, b: { itens: [], eb: 0 } }, { motivo: 'Entrega na mesa', comBalas });
        return feita.erro ? refuse(feita.erro) : feita;
      });
      return done.status ? done : { de: done.a, para: done.b, itens: done.chegaram.b };
    },
    async doCatalogo(id, { qtd = 1 } = {}) {
      const feito = (await livingSheet.carregar()).pacoteDoCatalogo(id, { qtd });
      return feito.erro ? refuse(feito.erro) : feito;
    }
  };
  // A loja como o personagem-jogo.js a lê.
  function shopCatalog() {
    const itens = catalog();
    return { item: id => itens.get(id) || null, porNome: nome => [...itens.values()].find(item => item.nome === nome || item.en === nome) || null };
  }
  return handle;
};
const ROUTES = /^\/api\/(eu|hub|entrar|sair|sair-de-todos|contas|personagens|loja|campanhas|visao|night-city|agenda|netwire|inventario|trocas)(\/|$)/;
module.exports.ROUTES = ROUTES;
module.exports.ipDoCliente = ipDoCliente;
module.exports.limiteDeTentativas = limiteDeTentativas;
