// Traz um mundo do Foundry para a mesa da wiki: o do Foundry 14 com o sistema do Fieldbook (importar-foundry-14.js) e o do
// Foundry 12 com o CORE (aqui). Vêm:
//   · as cenas: o mapa (imagem ou vídeo), a grade, a margem, os tiles, as paredes com as portas, as luzes, a escuridão, as
//     notas e os tokens. Cada token vira o personagem da wiki (o ator ligado a ele), a ficha de NPC do mestre que veio do
//     ator, a ficha de NPC da wiki (o "base" do cpr-2077, no 12) ou um token livre com a imagem e o HP do ator;
//   · os atores que não são a ficha da wiki, como fichas de NPC do mestre (antes das cenas: o token do ator usa a dele);
//   · as playlists, com as músicas, a biblioteca do yt-jukebox (os vídeos do YouTube), os sons do lugar e a música da cena;
//   · as arquiteturas da NET: as do NET Architect (12) e as do sistema (14), dos itens e dos compêndios do mundo;
//   · o diário, com as páginas de texto e de imagem.
//
// Lê o banco do Foundry com o classic-level do próprio Foundry instalado (nada novo para instalar), numa cópia (o Foundry
// pode estar aberto), e manda tudo pela API da mesa, como o mestre faria. Não muda nada no Foundry.
// Rodar de novo não duplica nada: o que já veio fica como está (ou é trocado, com --substituir), e o arquivo que já está
// na mesa não sobe outra vez. Por isso, se cair no meio, é só rodar de novo.
//
//   node Tabletop/importar-foundry.js                          o backup mais novo deste PC, para a mesa de teste
//   node Tabletop/importar-foundry.js --listar                 só mostra o que viria, o tamanho e o que fica de fora
//   node Tabletop/importar-foundry.js --tar "C:\...\foundry14-data-completo-2026-12-14.tar.gz" --mundo protocolo
//   $env:MESA_SENHA = "..."; node Tabletop/importar-foundry.js --mundo protocolo --mesa https://wiki.SEUDOMINIO
//
// Opções:
//   --tar ARQUIVO     o backup do Foundry, .tar ou .tar.gz (padrão: o mais novo da pasta de backups deste PC)
//   --dados PASTA     no lugar do backup, a pasta Data do Foundry
//   --mundo ID        o mundo (ou mais de um, com ";"; padrão: todos os do sistema do Fieldbook)
//   --mesa URL        a wiki com a mesa (padrão: http://127.0.0.1:8010, a de teste)
//   --senha SENHA     a senha do mestre; melhor na variável MESA_SENHA, que não fica no histórico do terminal
//   --campanha ID     a campanha (padrão: a que tem este mundo do Foundry na wiki, ou a única)
//   --listar          só mostra, sem mandar nada
//   --cenas "A; B"    só estas cenas (pelo nome ou pelo id)
//   --substituir      troca o que já veio deste mundo
//   --limite-mb N     deixa de fora o arquivo maior do que isto (padrão: 95)
//   --sem-audio       sem as playlists (e sem a música das cenas)
//   --sem-npcs        sem as fichas de NPC (os tokens viram a ficha da wiki pelo nome, ou token livre)
//   --sem-net         sem as arquiteturas da NET
//   --sem-diario      sem o diário
//   --foundry-app DIR a pasta do Foundry instalado (de onde vem o classic-level)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { caminhoDe, resto, nivelDoFoundry, textoDe, semHtml, idDoAtor, juntar, sonsDoMapa } = require('./importar-foundry-comum');
const { tipoDe, porQueNaoVai, classicLevel, lerBanco, origemTar, origemDados, mundosDe, backupMaisNovo, enviarMidia, emMB, LIMITE_MB, PESADO_MB } = require('./importar-foundry-arquivos');
const { converterCena14, converterAtores14, converterDiario, playlistDosLugares, nomesDasPericias } = require('./importar-foundry-14');

function argumentos(lista) {
  const opcoes = {};
  for (let i = 0; i < lista.length; i += 1) {
    const chave = lista[i].replace(/^--/, '');
    if (!lista[i].startsWith('--')) continue;
    if (lista[i + 1] === undefined || lista[i + 1].startsWith('--')) opcoes[chave] = true;
    else { opcoes[chave] = lista[i + 1]; i += 1; }
  }
  return opcoes;
}

// ---------------- Da cena do Foundry 12 para a da mesa ----------------
function converter(cena, embutidos, atores, mundo) {
  const grid = typeof cena.grid === 'object' && cena.grid ? cena.grid : { size: cena.grid, distance: cena.gridDistance, units: cena.gridUnits, type: cena.gridType };
  const tamanho = Number(grid.size) || 100;
  const tipo = Number(grid.type ?? 1);
  const avisos = [];
  if (tipo > 1) avisos.push('grade hexagonal virou quadrada');
  const largura = Number(cena.width) || 1000;
  const altura = Number(cena.height) || 1000;
  const padding = Number(cena.padding) || 0;
  const fundo = cena.background || { src: cena.img, offsetX: cena.shiftX, offsetY: cena.shiftY };
  const deslocX = Number(fundo.offsetX) || 0;
  const deslocY = Number(fundo.offsetY) || 0;
  // Onde o mapa começa no canvas do Foundry: a margem arredondada para a grade, menos o deslocamento do fundo
  // (common/grid/square.mjs:917 e foundry.js:21511 do Foundry 12). Tudo da cena é trazido para a coordenada do mapa.
  const origemX = Math.ceil((padding * largura) * (1 / tamanho)) * tamanho - deslocX;
  const origemY = Math.ceil((padding * altura) * (1 / tamanho)) * tamanho - deslocY;
  const midias = new Set();
  const usar = src => { const caminho = caminhoDe(src); if (caminho) midias.add(caminho); return caminho; };
  const deltaDe = token => [...embutidos.deltas.entries()].find(([chave]) => chave.startsWith(`${cena._id}.${token._id}.`))?.[1] || null;

  const tokens = embutidos.tokens.map(token => {
    const ator = atores.get(`!actors!${token.actorId}`) || null;
    const flags = (ator && ator.flags && ator.flags['cpr-2077']) || {};
    const delta = deltaDe(token);
    const hpAtor = ator && ator.system && ator.system.derivedStats && ator.system.derivedStats.hp;
    const hpDelta = delta && delta.system && delta.system.derivedStats && delta.system.derivedStats.hp;
    const w = Number(token.width) || 1;
    const h = Number(token.height) || 1;
    return {
      nome: token.name || (ator && ator.name) || 'Token',
      x: token.x - origemX + (w * tamanho) / 2, y: token.y - origemY + (h * tamanho) / 2,
      tamanho: Math.max(1, Math.min(4, Math.round(Math.max(w, h)))), escondido: Boolean(token.hidden),
      midia: usar(token.texture && token.texture.src),
      personagem: token.actorLink && flags.wiki && flags.wiki.id ? flags.wiki.id : undefined,
      // A ficha do mestre que veio deste ator (se a importação trouxe); senão, a da wiki pelo nome.
      npcOrigem: ator && ator.type !== 'character' ? { mundo, id: ator._id } : undefined,
      npcNome: flags.base || undefined,
      hp: Number((hpDelta && hpDelta.max) || (hpAtor && hpAtor.max)) || undefined,
      // A visão e a luz do token (em metros, como no Foundry). Token sem visão ligada não enxerga no escuro.
      alcance: token.sight ? (token.sight.enabled ? Number(token.sight.range) || 0 : 0) : undefined,
      luz: token.light ? { claro: Number(token.light.bright) || 0, penumbra: Number(token.light.dim) || 0 } : undefined
    };
  });
  const tiles = embutidos.tiles.filter(tile => tile.texture && tile.texture.src).map(tile => ({
    midia: usar(tile.texture.src), x: tile.x - origemX, y: tile.y - origemY, largura: tile.width, altura: tile.height,
    rotacao: tile.rotation || 0, alpha: tile.alpha ?? 1, escondido: Boolean(tile.hidden)
  }));
  // Os pontos de acesso da NET (M13): o tile com o ponto do NET Architect (Foundry 12) ou do sistema cpr-fieldbook (Foundry
  // 14, o mesmo formato) vira o marcador da mesa, no centro do tile. A arquitetura vai pelo id do item (do uuid): a mesa
  // troca pela que veio dele. O tile escondido deixa o ponto oculto; quem o Scanner achou no Foundry não vem.
  const pontosNet = embutidos.tiles.map(tile => [tile, tile.flags && ((tile.flags['net-architect'] || {}).pontoDeAcesso || (tile.flags['cpr-fieldbook'] || {}).pontoDeAcesso)])
    .filter(([, ponto]) => ponto && typeof ponto === 'object' && ponto.ativo !== false)
    .map(([tile, ponto]) => ({
      x: tile.x - origemX + (Number(tile.width) || 0) / 2, y: tile.y - origemY + (Number(tile.height) || 0) / 2,
      nome: ponto.nome || 'Ponto de acesso', arqOrigem: ponto.arquitetura ? idDoAtor(ponto.arquitetura) : '',
      alcance: ponto.alcance ?? 6, dv: Number(ponto.dv) || 0, exigeDeck: ponto.exigeDeck !== false, rankMinimo: ponto.rankMinimo ?? 1,
      oculto: Boolean(ponto.oculto || tile.hidden), dvScanner: ponto.dvScanner ?? 10, reiniciar: ponto.reiniciar !== false
    }));
  const paredes = embutidos.paredes.filter(parede => Array.isArray(parede.c) && parede.c.length === 4).map(parede => ({
    c: [parede.c[0] - origemX, parede.c[1] - origemY, parede.c[2] - origemX, parede.c[3] - origemY],
    porta: parede.door || 0, estado: parede.ds || 0, movimento: parede.move ?? 20, visao: parede.sight ?? 20, luz: parede.light ?? 20, som: parede.sound ?? 20
  }));
  const luzes = embutidos.luzes.map(luz => ({
    x: luz.x - origemX, y: luz.y - origemY, claro: (luz.config && luz.config.bright) || 0, penumbra: (luz.config && luz.config.dim) || 0,
    angulo: (luz.config && luz.config.angle) || 360, cor: (luz.config && luz.config.color) || null, alpha: luz.config && luz.config.alpha, escondido: Boolean(luz.hidden)
  }));
  // A luz da cena: no Foundry 12, environment.globalLight e o darknessLevel (antes do 12, globalLight e darkness). A luz
  // global só vale até a escuridão máxima dela.
  const ambiente = cena.environment || {};
  const escuridao = Number(ambiente.darknessLevel ?? cena.darkness) || 0;
  const globalLight = ambiente.globalLight || {};
  const limite = Number(globalLight.darkness ? globalLight.darkness.max : cena.globalLightThreshold ?? 1);
  const luz = { global: Boolean(ambiente.globalLight ? globalLight.enabled : cena.globalLight) && escuridao <= (Number.isFinite(limite) ? limite : 1), escuridao };
  if (luzes.some(item => item.angulo < 360)) avisos.push('luz em cone virou círculo');
  return {
    avisos, midias,
    cena: {
      nome: cena.name || 'Cena', imagem: usar(fundo.src), largura, altura,
      // A margem do Foundry (o padding, arredondado para a grade, mais o deslocamento do fundo): o token que estava
      // fora do mapa continua lá.
      margem: { x: origemX + deslocX + Math.abs(deslocX), y: origemY + deslocY + Math.abs(deslocY) },
      grade: { tamanho, tipo: tipo === 0 ? 'nenhuma' : 'quadrada', metros: Number(grid.distance) || 2, unidade: grid.units || 'm', visivel: tipo !== 0, x: resto(deslocX, tamanho), y: resto(deslocY, tamanho) },
      // A visão liga como no Foundry (tokenVision) se ela muda alguma coisa: a cena tem paredes ou está no escuro. Com
      // luz global e sem paredes, ela só deixaria sem ver nada quem não tem token na cena.
      nevoa: false, visao: Boolean(cena.tokenVision) && (paredes.length > 0 || !luz.global), luz, tokens, tiles, paredes, luzes, pontosNet, origem: { mundo, id: cena._id },
      // Os sons com lugar (M27, onda 4), no raio da unidade da cena.
      sons: sonsDoMapa(embutidos.sons, { origemX, origemY, usar }),
      // A música da cena, com os ids do Foundry: a importação troca pelos da mesa depois de importar as playlists.
      musica: cena.playlist ? { playlist: cena.playlist, faixa: cena.playlistSound || null } : null
    }
  };
}

// ---------------- As playlists ----------------
// As playlists do Foundry (a ordem das músicas: alfabética, ou a manual com sorting "m") e a biblioteca do yt-jukebox
// (cada grupo vira uma playlist de vídeos do YouTube). midia: o caminho do arquivo na pasta Data.
function converterPlaylists(playlists, configuracoes, mundo) {
  const avisos = [];
  const midias = new Set();
  const sons = [...playlists.entries()].filter(([chave]) => chave.startsWith('!playlists.sounds!'));
  const lista = [...playlists.entries()].filter(([chave]) => chave.startsWith('!playlists!')).map(([, valor]) => valor)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || String(a.name).localeCompare(String(b.name), 'pt'));
  const resultado = lista.map(playlist => {
    const faixas = sons.filter(([chave]) => chave.startsWith(`!playlists.sounds!${playlist._id}.`)).map(([, som]) => som)
      .sort(playlist.sorting === 'm' ? (a, b) => (a.sort ?? 0) - (b.sort ?? 0) : (a, b) => String(a.name).localeCompare(String(b.name), 'pt'))
      .map(som => {
        const caminho = caminhoDe(som.path);
        if (caminho) midias.add(caminho);
        return { nome: som.name || path.basename(caminho), midia: caminho, volume: nivelDoFoundry(som.volume ?? 0.5), repetir: Boolean(som.repeat), origem: som._id };
      })
      .filter(faixa => faixa.midia);
    // Os modos do Foundry: 0 em ordem, 1 aleatória, 2 todas juntas (vira em ordem), −1 só à mão.
    if (playlist.mode === 2) avisos.push(`${playlist.name}: "todas juntas" virou em ordem`);
    return {
      nome: playlist.name || 'Playlist', canal: playlist.channel === 'music' || !playlist.channel ? 'musica' : 'ambiente',
      modo: playlist.mode === 1 ? 'aleatorio' : 'sequencia', repetir: false, faixas, origem: { mundo, id: playlist._id }
    };
  });
  const biblioteca = [...configuracoes.values()].find(item => item && item.key === 'yt-jukebox.library');
  if (biblioteca) {
    let valor = biblioteca.value;
    try { if (typeof valor === 'string') valor = JSON.parse(valor); } catch { valor = null; }
    for (const grupo of (valor && Array.isArray(valor.groups) ? valor.groups : [])) {
      const faixas = (Array.isArray(grupo.items) ? grupo.items : []).filter(item => item && item.id)
        .map(item => ({ nome: item.title && item.title !== item.id ? item.title : '', youtube: item.id, volume: 0.5, repetir: false, origem: item.id }));
      if (!faixas.length) continue;
      resultado.push({
        nome: grupo.id === 'unsorted' ? 'YouTube (sem grupo)' : `YouTube: ${grupo.name || 'grupo'}`, canal: 'musica', modo: 'sequencia', repetir: false,
        faixas, origem: { mundo, id: `yt-jukebox:${grupo.id}` }
      });
    }
  }
  return { playlists: resultado, midias, avisos };
}

// ---------------- Os atores: as fichas de NPC do mestre ----------------
// Viram ficha do mestre: o mook que não é a ficha da wiki sem mudança (a variante, o feito à mão, o que mudou do
// livro), o Black ICE com números e o veículo. Ficam de fora: o personagem (é a ficha da wiki), o mook igual ao do
// livro (o token vira a ficha da wiki pelo nome) e o que a mesa não tem (o contêiner, os modelos vazios do sistema).
// pastas: as pastas do Foundry (o grupo da ficha). midia: o caminho da imagem do token na pasta Data.
// retratos: o retrato do Painel Tático (um PNG por estado de ferimento) dos personagens da wiki, para a mesa.
const STATS_DO_FOUNDRY = { int: 'INT', ref: 'REF', dex: 'DEX', tech: 'TECH', cool: 'COOL', will: 'WILL', move: 'MOVE', body: 'BODY', emp: 'EMP' };
// As peças de base do CORE que todo mook tem (os 7 slots do corpo): não são cyberware de verdade.
const SLOTS_DO_CORE = /^(Internal|External|Fashionware|Neural Link|Cyberaudio Suite|Cybereye|Cyberarm|Cyberleg) \(\d+ Option Slots\)$/i;
function converterAtores(atores, pastas, mundo) {
  const npcs = [];
  const retratos = [];
  const fora = [];
  const midias = new Set();
  const itensDe = id => [...atores.entries()].filter(([chave]) => chave.startsWith(`!actors.items!${id}.`)).map(([, valor]) => valor);
  const pastaDe = id => { const pasta = id && pastas.get(`!folders!${id}`); return pasta ? String(pasta.name || '') : ''; };
  const lista = [...atores.entries()].filter(([chave]) => chave.startsWith('!actors!')).map(([, ator]) => ator).filter(Boolean)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt'));
  for (const ator of lista) {
    const flags = (ator.flags && ator.flags['cpr-2077']) || {};
    const s = ator.system || {};
    const itens = itensDe(ator._id);
    const imagem = caminhoDe((ator.prototypeToken && ator.prototypeToken.texture && ator.prototypeToken.texture.src) || ator.img);
    const midia = imagem && !imagem.startsWith('icons/') ? imagem : '';
    const ficha = { nome: String(ator.name || 'NPC').slice(0, 40), grupo: pastaDe(ator.folder) || 'Do Foundry', midia };
    const notasDoAtor = [textoDe(s.information && s.information.description), textoDe(s.information && s.information.notes), textoDe(typeof s.notes === 'string' ? s.notes : '')];
    let npc = null;
    const retrato = ator.flags && ator.flags['painel-tatico'] && ator.flags['painel-tatico'].retrato;
    if (ator.type === 'character' && flags.wiki && flags.wiki.id && retrato && retrato.imagens) {
      const imagens = Object.fromEntries(Object.entries(retrato.imagens).map(([estado, src]) => [estado, caminhoDe(src)]).filter(([, caminho]) => caminho));
      if (Object.keys(imagens).length) {
        for (const caminho of Object.values(imagens)) midias.add(caminho);
        retratos.push({ nome: String(ator.name || ''), personagem: String(flags.wiki.id), retrato: { ...retrato, imagens } });
      }
    }
    if (ator.type === 'character') fora.push(`${ator.name}: personagem (entra pela ficha da wiki)`);
    else if (ator.type === 'mook' && flags.base && !flags.variante && !(flags.diferencasDoLivro || []).length) fora.push(`${ator.name}: é a ficha da wiki "${flags.base}"`);
    else if (ator.type === 'mook') {
      const stats = Object.fromEntries(Object.entries(STATS_DO_FOUNDRY).map(([de, para]) => [para, Number(s.stats && s.stats[de] && s.stats[de].value) || 0]));
      // As perícias com a base (STAT + nível), como as fichas do livro.
      const pericias = itens.filter(item => item.type === 'skill' && Number(item.system && item.system.level) > 0)
        .map(item => ({ nome: item.name, base: Number(item.system.level) + (stats[STATS_DO_FOUNDRY[item.system.stat]] || 0) }));
      const armas = itens.filter(item => item.type === 'weapon').map(item => ({ nome: item.name, dano: String((item.system && item.system.damage) || ''), cdt: Number(item.system && item.system.rof) || 1,
        pericia: (item.system && item.system.weaponSkill) || '', distancia: Boolean(item.system && item.system.isRanged), classe: (item.system && item.system.weaponType) || '' }));
      // A armadura: a maior vestida em cada lugar.
      const vestidas = itens.filter(item => item.type === 'armor' && item.system && item.system.equipped === 'equipped');
      const maior = lugar => Math.max(0, ...vestidas.map(item => Number(item.system[lugar] && item.system[lugar].sp) || 0));
      const cyberware = itens.filter(item => item.type === 'cyberware' && item.system && item.system.isInstalled && !SLOTS_DO_CORE.test(item.name)).map(item => item.name);
      const equipamento = itens.filter(item => ['gear', 'clothing', 'cyberdeck', 'drug'].includes(item.type)).map(item => item.name);
      npc = { ...ficha, tipo: 'pessoa', hp: Number(s.derivedStats && s.derivedStats.hp && s.derivedStats.hp.max) || 0, stats, pericias, armas, sp: { cabeca: maior('headLocation'), corpo: maior('bodyLocation') },
        notas: juntar([...notasDoAtor, cyberware.length ? `Cyberware no Foundry: ${cyberware.join(', ')}.` : '', equipamento.length ? `Equipamento no Foundry: ${equipamento.join(', ')}.` : '']) };
    } else if (ator.type === 'blackIce') {
      const n = s.stats || {};
      const rez = Number(n.rez && (n.rez.max ?? n.rez.value)) || 0;
      // O modelo do sistema ("não apague") vem zerado: não é um Black ICE de verdade.
      if (!Number(n.per) && !Number(n.spd) && !Number(n.atk) && !Number(n.def)) fora.push(`${ator.name}: modelo vazio do sistema`);
      else {
        const programas = itens.map(item => item.name);
        npc = { ...ficha, tipo: 'ice', hp: rez, stats: { REF: Number(n.spd) || 0 }, sp: { cabeca: 0, corpo: 0 }, armas: [],
          pericias: [{ nome: 'ATK', base: Number(n.atk) || 0 }, { nome: 'DEF', base: Number(n.def) || 0 }, { nome: 'PER', base: Number(n.per) || 0 }],
          notas: juntar([`Black ICE${s.class ? ` (${s.class})` : ''}: PER ${Number(n.per) || 0} · SPD ${Number(n.spd) || 0} · ATK ${Number(n.atk) || 0} · DEF ${Number(n.def) || 0} · REZ ${rez}.`, ...notasDoAtor, programas.length ? `Programas: ${programas.join(', ')}.` : '']) };
      }
    } else if (/vehicle/i.test(ator.type)) {
      const sdp = Number(s.sdp && (s.sdp.max ?? s.sdp.value)) || 0;
      const sp = Number(s.sp && (s.sp.max ?? s.sp.value)) || 0;
      npc = { ...ficha, tipo: 'veiculo', hp: sdp, assentos: Number(s.seats) || 2, stats: { MOVE: Number(s.speedCombat) || 0 }, pericias: [], armas: [], sp: { cabeca: sp, corpo: sp },
        notas: juntar([`Veículo${s.vehicleType ? ` (${s.vehicleType === 'land' ? 'terrestre' : s.vehicleType === 'air' ? 'aéreo' : s.vehicleType === 'sea' ? 'aquático' : s.vehicleType})` : ''}: SDP ${sdp} · SP ${sp} · ${Number(s.seats) || 0} assentos · MOVE ${Number(s.speedCombat) || 0}${s.speedNarrative ? ` (${s.speedNarrative})` : ''}.`, ...notasDoAtor]) };
    } else if (ator.type === 'container') fora.push(`${ator.name}: contêiner (a mesa não tem${itens.length ? `; os itens: ${itens.map(item => item.name).join(', ')}` : ', e ele está vazio'})`);
    else fora.push(`${ator.name}: tipo ${ator.type} (a mesa não tem)`);
    if (!npc) continue;
    if (midia) midias.add(midia);
    npcs.push({ npc, origem: { mundo, id: ator._id } });
  }
  return { npcs, retratos, fora, midias };
}

// ---------------- As arquiteturas da NET (M13) ----------------
// Do Foundry 12: o item netarch do CORE (system.floors: o andar, o ramo, o conteúdo, a DV, o Black ICE e a descrição), com
// os demônios e os netrunners inimigos nas flags do NET Architect (defensores). Do Foundry 14 (o sistema cpr-fieldbook): a
// arquitetura já em linhas (system.andares, como a da mesa). O netrunner inimigo aponta para o ator (o uuid): a importação
// troca pela ficha de NPC que veio dele (atorParaNpc), ou deixa só o nome.
const CONTEUDO_DO_CORE = {
  'CPR.netArchitecture.floor.options.password': 'senha', 'CPR.netArchitecture.floor.options.file': 'arquivo',
  'CPR.netArchitecture.floor.options.controlnode': 'controle', 'CPR.global.programClass.blackice': 'ice'
};
const ICE_DO_CORE = 'CPR.netArchitecture.floor.options.blackIce.';
function converterArquiteturas(itens, mundo) {
  const arquiteturas = [];
  for (const item of itens) {
    if (!item || (item.type !== 'netarch' && item.type !== 'arquitetura')) continue;
    let andares;
    if (item.type === 'netarch') {
      andares = ((item.system && item.system.floors) || []).map(andar => {
        const tipo = CONTEUDO_DO_CORE[andar.content] || 'vazio';
        const ice = tipo === 'ice' && String(andar.blackice || '').startsWith(ICE_DO_CORE) ? andar.blackice.slice(ICE_DO_CORE.length) : '';
        return { andar: Number(andar.floor), ramo: andar.branch || 'a', tipo, dv: Number(andar.dv) || 0, ice, descricao: semHtml(andar.description) };
      });
      const defensores = (item.flags && item.flags['net-architect'] && item.flags['net-architect'].defensores) || [];
      for (const def of defensores) {
        andares.push({ andar: Number(def.andar), ramo: def.ramo || 'a', tipo: def.tipo === 'netrunner' ? 'netrunner' : 'demonio', demonio: def.modelo || 'imp', ator: idDoAtor(def.ator), nome: def.nome || '', descricao: semHtml(def.descricao) });
      }
    } else {
      andares = ((item.system && item.system.andares) || []).map(linha => ({ ...linha, ator: idDoAtor(linha.ator), descricao: semHtml(linha.descricao) }));
    }
    andares = andares.filter(linha => Number.isInteger(linha.andar) && linha.andar >= 1);
    if (!andares.length) continue;
    arquiteturas.push({
      arquitetura: { nome: String(item.name || 'Arquitetura').slice(0, 60), descricao: semHtml(item.system && (item.system.descricao || (item.system.description && item.system.description.value))), dv: Number(item.system && item.system.dv) || 0, andares },
      origem: { mundo, id: item._id }
    });
  }
  return arquiteturas;
}
// O netrunner inimigo vira a ficha de NPC que veio do mesmo ator; sem ela, fica só com o nome.
const comNpcs = (arquitetura, atorParaNpc) => ({ ...arquitetura, andares: arquitetura.andares.map(({ ator, ...linha }) => (linha.tipo === 'netrunner' && ator && atorParaNpc.has(ator) ? { ...linha, npc: atorParaNpc.get(ator) } : linha)) });

// ---------------- A conversa com a mesa ----------------
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
// A resposta que passa sozinha (o servidor reiniciando, o túnel engasgado): tenta de novo, cada vez mais devagar.
const PASSAGEIRAS = new Set([429, 502, 503, 504]);
// pedir(caminho, { method, body (vira JSON), corpo (a função que dá um arquivo), tipo, vezes }) devolve { status, dados, texto }.
function cliente(mesa, cookie, campanha, { espera = 1500 } = {}) {
  const comCampanha = caminho => `${mesa}${caminho}${campanha ? `${caminho.includes('?') ? '&' : '?'}campanha=${encodeURIComponent(campanha)}` : ''}`;
  return async (caminho, { method = 'GET', body, corpo, tipo, vezes = 4 } = {}) => {
    for (let vez = 1; ; vez += 1) {
      try {
        const response = await fetch(comCampanha(caminho), {
          method,
          headers: { ...(body === undefined && !corpo ? {} : { 'Content-Type': tipo || 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
          body: corpo ? await corpo() : body === undefined ? undefined : JSON.stringify(body)
        });
        const texto = await response.text();
        if (!PASSAGEIRAS.has(response.status) || vez >= vezes) {
          let dados = null;
          try { dados = JSON.parse(texto); } catch { /* sem JSON */ }
          return { status: response.status, dados, texto };
        }
      } catch (error) {
        if (vez >= vezes) throw new Error(`A mesa em ${mesa} não respondeu (${(error.cause && error.cause.code) || error.message}). Ela está ligada? Rode de novo: o que já foi não vai outra vez.`);
      }
      await esperar(espera * vez);
    }
  };
}
const erroDe = resposta => (resposta.dados && resposta.dados.erro) || `o servidor respondeu ${resposta.status}`;

// Quem manda é o mestre: em casa, este computador; no servidor, com a senha, de --senha ou da variável MESA_SENHA (que não
// fica no histórico do terminal). Ela nunca é escrita na tela, e só sai do computador por https.
async function entrar(mesa, opcoes) {
  if (opcoes.cookie) return opcoes.cookie;
  const senha = typeof opcoes.senha === 'string' ? opcoes.senha : process.env.MESA_SENHA || '';
  if (!senha && opcoes.senha) throw new Error('Ponha a senha do mestre na variável MESA_SENHA (ou depois de --senha).');
  if (!senha) return '';
  if (/^http:/i.test(mesa) && !/^http:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:|$)/i.test(mesa)) throw new Error('A senha só vai por https: use --mesa https://…');
  const entrada = await fetch(`${mesa}/api/mestre/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha }) })
    .catch(error => { throw new Error(`A mesa em ${mesa} não respondeu (${(error.cause && error.cause.code) || error.message}).`); });
  // 400: a wiki não tem senha (a de teste); quem decide é a conferência do papel, logo depois.
  if (!entrada.ok && entrada.status !== 400) throw new Error(entrada.status === 429 ? 'Muitas senhas erradas: espere 10 minutos.' : `A senha do mestre não entrou (${entrada.status}).`);
  return (entrada.headers.get('set-cookie') || '').split(';')[0];
}
// A campanha de um mundo: a de --campanha, a que a wiki já liga a ele (o "Mundo do Foundry" dela) ou a única. Com mais de
// uma e nenhuma ligada, não adivinha: a campanha errada ficaria com os segredos da outra.
async function campanhaDoMundo(mundo, opcoes, mesa, cookie) {
  if (opcoes.campanha) return opcoes.campanha;
  const resposta = await cliente(mesa, cookie)('/api/campanhas');
  const lista = (resposta.dados && resposta.dados.campanhas) || [];
  const ligada = lista.find(item => item.mundo === mundo);
  if (ligada || lista.length < 2) return ligada ? ligada.id : '';
  throw new Error(`o mundo não está ligado a nenhuma campanha da wiki. Diga qual com --campanha: ${lista.map(item => item.id).join(', ')}`);
}

// ---------------- A importação ----------------
const contar = (quantos, um, muitos) => `${quantos} ${quantos === 1 ? um : muitos}`;
const ordemDasCenas = (a, b) => Number(Boolean(b.navigation)) - Number(Boolean(a.navigation)) || (a.navOrder ?? a.sort ?? 0) - (b.navOrder ?? b.sort ?? 0) || String(a.name).localeCompare(String(b.name), 'pt');

// Lê um mundo e converte tudo, sem falar com a mesa. vinculos: do id do ator do Foundry para o do personagem da wiki.
async function converterMundo(fonte, mundo, ClassicLevel, opcoes, vinculos) {
  const lerSeHouver = async nome => (fs.existsSync(fonte.banco(nome)) ? lerBanco(ClassicLevel, fonte.banco(nome)) : new Map());
  const banco = await lerSeHouver('scenes');
  const atores = await lerSeHouver('actors');
  const pastas = await lerSeHouver('folders');
  const documentos = await lerSeHouver('journal');
  // O mundo do sistema do Fieldbook (Foundry 14) tem os atores e os itens dele; o de antes é o do CORE (Foundry 12).
  const do14 = fonte.mundo.system === 'cpr-fieldbook';
  const elenco = opcoes['sem-npcs'] ? { npcs: [], retratos: [], fora: [], midias: new Set() }
    : do14 ? converterAtores14(atores, pastas, mundo, { ...await nomesDasPericias(), vinculos }) : converterAtores(atores, pastas, mundo);
  const audio = opcoes['sem-audio'] ? { playlists: [], midias: new Set(), avisos: [] } : converterPlaylists(await lerSeHouver('playlists'), await lerSeHouver('settings'), mundo);
  const diario = opcoes['sem-diario'] ? { entradas: [], midias: new Set(), avisos: [] } : converterDiario(documentos, pastas, mundo);
  // As arquiteturas da NET: dos itens do mundo e dos compêndios do mundo (cada um é um banco).
  const itens = [...(await lerSeHouver('items')).entries()].filter(([chave]) => chave.startsWith('!items!')).map(([, valor]) => valor);
  if (!opcoes['sem-net'] && fs.existsSync(fonte.pacotes)) {
    for (const pacote of fs.readdirSync(fonte.pacotes, { withFileTypes: true }).filter(entrada => entrada.isDirectory())) {
      const compendio = await lerBanco(ClassicLevel, path.join(fonte.pacotes, pacote.name)).catch(() => new Map());
      itens.push(...[...compendio.entries()].filter(([chave]) => chave.startsWith('!items!')).map(([, valor]) => valor));
    }
  }
  const arquiteturas = opcoes['sem-net'] ? [] : converterArquiteturas(itens, mundo);

  const fora = [...elenco.fora];
  const de = (colecao, cenaId) => [...banco.entries()].filter(([chave]) => chave.startsWith(`!scenes.${colecao}!${cenaId}.`)).map(([, valor]) => valor);
  let cenas = [...banco.entries()].filter(([chave]) => chave.startsWith('!scenes!')).map(([, valor]) => valor).sort(ordemDasCenas);
  // A cena que o próprio Foundry cria num mundo novo (o tutorial) só tem arquivos dele.
  const tutorial = cenas.filter(cena => /^NUEDEFAULTSCENE/.test(cena._id));
  if (tutorial.length) { cenas = cenas.filter(cena => !tutorial.includes(cena)); fora.push('a cena do tutorial do Foundry'); }
  if (opcoes.cenas) {
    const quero = new Set(String(opcoes.cenas).split(';').map(nome => nome.trim().toLowerCase()).filter(Boolean));
    cenas = cenas.filter(cena => quero.has(String(cena.name).toLowerCase()) || quero.has(String(cena._id).toLowerCase()));
  }
  const temNiveis = do14 || [...banco.keys()].some(chave => chave.startsWith('!scenes.levels!'));
  const convertidas = cenas.flatMap(cena => {
    const comuns = { tokens: de('tokens', cena._id), tiles: de('tiles', cena._id), paredes: de('walls', cena._id), luzes: de('lights', cena._id), sons: de('sounds', cena._id) };
    const deltas = [...banco.entries()].filter(([chave]) => chave.startsWith(`!scenes.tokens.delta!${cena._id}.`)).map(([chave, valor]) => [chave.slice('!scenes.tokens.delta!'.length), valor]);
    if (!temNiveis) return [converter(cena, { ...comuns, deltas: new Map(deltas) }, atores, mundo)];
    const porToken = new Map(deltas.map(([chave, delta]) => [chave.split('.')[1], { delta, efeitos: de('tokens.delta.effects', chave) }]));
    return converterCena14(cena, { ...comuns, niveis: de('levels', cena._id), notas: de('notes', cena._id), desenhos: de('drawings', cena._id), regioes: de('regions', cena._id).map(regiao => ({ ...regiao, behaviors: de('regions.behaviors', `${cena._id}.${regiao._id}`) })), deltas: porToken },
      { mundo, atores, diario: documentos, vinculos });
  });
  const ambiente = opcoes['sem-audio'] ? null : playlistDosLugares(convertidas, mundo);
  if (ambiente) { audio.playlists.push(ambiente); for (const { midia } of ambiente.faixas) audio.midias.add(midia); }
  return { convertidas, elenco, audio, diario, arquiteturas, fora };
}

// O resumo do --listar: o que viria, com o tamanho, e o que fica de fora e por quê.
function resumir({ convertidas, elenco, audio, diario, arquiteturas, fora }, fonte, opcoes, log) {
  const teto = Number(opcoes['limite-mb']) || LIMITE_MB;
  const pesos = new Map();
  const peso = caminho => { if (!pesos.has(caminho)) pesos.set(caminho, fonte.tamanho(caminho)); return pesos.get(caminho) || 0; };
  const soma = caminhos => [...caminhos].reduce((total, caminho) => total + peso(caminho), 0);
  for (const { cena, avisos, midias } of convertidas) {
    const partes = [[cena.tokens.length, 'token', 'tokens'], [cena.tiles.length, 'tile', 'tiles'], [cena.paredes.length, 'parede', 'paredes'], [cena.paredes.filter(parede => parede.porta).length, 'porta', 'portas'], [cena.luzes.length, 'luz', 'luzes'],
      [(cena.notas || []).length, 'nota', 'notas'], [cena.pontosNet.length, 'ponto de acesso', 'pontos de acesso']].filter(([quantos]) => quantos).map(([quantos, um, muitos]) => contar(quantos, um, muitos));
    log(`${cena.nome.padEnd(34)} ${cena.largura}×${cena.altura}  grade ${cena.grade.tipo === 'nenhuma' ? 'nenhuma' : `${cena.grade.tamanho}px = ${cena.grade.metros} ${cena.grade.unidade}`}  ${emMB(soma(midias))}  ${partes.join(', ') || 'só o mapa'}${cena.musica ? ', com música' : ''}${avisos.length ? `  (${avisos.join('; ')})` : ''}`);
  }
  for (const playlist of audio.playlists) log(`♪ ${playlist.nome.padEnd(32)} ${playlist.canal === 'ambiente' ? 'ambiente' : 'música'}, ${contar(playlist.faixas.length, 'faixa', 'faixas')}${playlist.faixas[0] && playlist.faixas[0].youtube ? ' do YouTube' : ''}`);
  for (const { npc } of elenco.npcs) log(`☺ ${npc.nome.padEnd(32)} ${npc.grupo}, ${npc.tipo === 'ice' ? `REZ ${npc.hp}` : npc.tipo === 'veiculo' ? `veículo, SDP ${npc.hp}` : `HP ${npc.hp}`}`);
  for (const { nome, retrato } of elenco.retratos) log(`▣ retrato de ${nome}: ${contar(Object.keys(retrato.imagens).length, 'estado', 'estados')}`);
  for (const { arquitetura } of arquiteturas) log(`⌗ ${arquitetura.nome.padEnd(32)} ${contar(arquitetura.andares.length, 'linha', 'linhas')}`);
  for (const entrada of diario.entradas) log(`≡ ${entrada.nome.padEnd(32)} ${contar(entrada.paginas.length, 'página', 'páginas')}, ${entrada.mostrar === 'todos' ? 'todos leem' : 'só o mestre'}`);
  const todas = new Set([...convertidas.flatMap(item => [...item.midias]), ...audio.midias, ...elenco.midias, ...diario.midias]);
  log(`Arquivos: ${todas.size}, ${emMB(soma(todas))}.`);
  for (const motivo of [...fora, ...audio.avisos, ...diario.avisos]) log(`  (fora: ${motivo})`);
  for (const caminho of todas) {
    if (pesos.get(caminho) === null) log(`  (fora: ${caminho}: não está no ${opcoes.tar ? 'backup' : 'Foundry'})`);
    else if (peso(caminho) > teto * 1048576) log(`  (fora: ${caminho}: grande demais, ${emMB(peso(caminho))}; o limite é ${teto} MB)`);
    else if (peso(caminho) > PESADO_MB * 1048576) log(`  (pesado para quem joga: ${caminho}, ${emMB(peso(caminho))})`);
  }
}

async function importarMundo(mundo, opcoes, { mesa, cookie, ClassicLevel, log }) {
  // A pasta curta: o classic-level não abre um caminho longo demais no Windows.
  const trabalho = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-imp-'));
  const substituir = Boolean(opcoes.substituir);
  try {
    log(`Lendo o mundo "${mundo}"…`);
    const fonte = opcoes.tar ? origemTar(opcoes.tar, mundo, trabalho) : origemDados(opcoes.dados, mundo, trabalho);
    // Sem --mundo, entram só os mundos do sistema do Fieldbook.
    if (!opcoes.mundo && fonte.mundo.system !== 'cpr-fieldbook') { log('  não é do sistema do Fieldbook: para trazer, diga --mundo.'); return null; }
    if (opcoes.listar) {
      const lido = await converterMundo(fonte, mundo, ClassicLevel, opcoes, new Map());
      resumir(lido, fonte, opcoes, log);
      return { cenas: lido.convertidas.map(item => item.cena), playlists: lido.audio.playlists, npcs: lido.elenco.npcs, retratos: lido.elenco.retratos, arquiteturas: lido.arquiteturas, diario: lido.diario.entradas };
    }

    const campanha = await campanhaDoMundo(mundo, opcoes, mesa, cookie);
    const pedir = cliente(mesa, cookie, campanha);
    const operar = (tipo, corpo) => pedir('/api/mesa/op', { method: 'POST', body: { tipo, ...corpo } });
    const lerEstado = async () => {
      const resposta = await pedir('/api/mesa/estado');
      if (resposta.status !== 200 || !resposta.dados || resposta.dados.eu.papel !== 'mestre') throw new Error(`A mesa em ${mesa} não respondeu como mestre (${resposta.status}). No servidor, use a senha (MESA_SENHA ou --senha).`);
      return resposta.dados;
    };
    const estado = await lerEstado();
    // Os personagens da campanha que já estão ligados a um ator deste Foundry.
    const fichas = await pedir('/api/personagens');
    const vinculos = new Map(((fichas.dados && fichas.dados.personagens) || []).filter(item => item.foundry14 && item.foundry14.ator && !item.foundry14.removido).map(item => [item.foundry14.ator, item.id]));
    const { convertidas, elenco, audio, diario, arquiteturas, fora } = await converterMundo(fonte, mundo, ClassicLevel, opcoes, vinculos);

    const deste = origem => Boolean(origem && origem.mundo === mundo);
    const idsDe = lista => new Map((lista || []).filter(item => deste(item.origem)).map(item => [item.origem.id, item]));
    const cenasNaMesa = idsDe(estado.cenas);
    const jaVeio = ({ cena }) => !substituir && cenasNaMesa.has(cena.origem.id);
    // A operação que a mesa ainda não tem (o diário) responde que não a conhece: aí as imagens dele nem sobem.
    const temDiario = diario.entradas.length > 0 && !/desconhecida/i.test(erroDe(await operar('diario.importar', { entradas: [] })));

    // ---- Os arquivos: todos de uma vez do backup, e depois um por um ----
    const teto = Number(opcoes['limite-mb']) || LIMITE_MB;
    const todas = [...new Set([...convertidas.filter(item => !jaVeio(item)).flatMap(item => [...item.midias]), ...audio.midias, ...elenco.midias, ...(temDiario ? diario.midias : [])])];
    log(`${contar(convertidas.length, 'cena', 'cenas')}, ${contar(audio.playlists.length, 'playlist', 'playlists')}, ${contar(elenco.npcs.length, 'ficha', 'fichas')} de NPC, ${contar(arquiteturas.length, 'arquitetura', 'arquiteturas')}, ${contar(todas.length, 'arquivo', 'arquivos')}.`);
    fonte.buscar(todas.filter(caminho => (fonte.tamanho(caminho) || 0) <= teto * 1048576));
    const enviados = new Map();
    const conta = { novos: 0, bytes: 0, ja: 0 };
    for (const caminho of todas) {
      const tamanho = fonte.tamanho(caminho);
      const arquivo = fonte.arquivo(caminho);
      const tipo = arquivo && tipoDe(arquivo, caminho);
      const motivo = tamanho === null ? `não está no ${opcoes.tar ? 'backup' : 'Foundry'}` : tamanho > teto * 1048576 ? `grande demais: ${emMB(tamanho)} (até ${teto} MB)` : !arquivo ? 'não saiu do backup' : porQueNaoVai(arquivo, tipo, teto);
      if (motivo) { log(`  de fora: ${caminho}: ${motivo}`); continue; }
      const envio = await enviarMidia(pedir, arquivo, tipo);
      if (envio.erro) {
        if (envio.status === 507) throw new Error(envio.erro);
        log(`  não subiu: ${caminho} (${envio.erro})`);
        continue;
      }
      enviados.set(caminho, envio.midia);
      if (envio.novo) { conta.novos += 1; conta.bytes += tamanho; if (tamanho > PESADO_MB * 1048576) log(`  pesado para quem joga: ${caminho} (${emMB(tamanho)})`); } else conta.ja += 1;
    }
    log(`  arquivos: ${contar(conta.novos, 'enviado', 'enviados')} (${emMB(conta.bytes)})${conta.ja ? `, ${conta.ja} já estavam lá` : ''}.`);
    const trocar = caminho => (caminho && enviados.get(caminho)) || '';

    // Manda um documento. O que falha não para os outros: fica no resumo, e rodar de novo traz só ele.
    const mandar = async (marca, nome, tipo, corpo) => {
      const resposta = await operar(tipo, { ...corpo, substituir });
      if (resposta.status === 409) { log(`  ${marca}${nome}: já importado (use --substituir para trocar).`); return { nome, status: 'ja' }; }
      if (resposta.status === 401 || resposta.status === 403) throw new Error(erroDe(resposta));
      if (resposta.status !== 200) { log(`  ${marca}${nome}: NÃO VEIO (${erroDe(resposta)})`); return { nome, status: 'erro', erro: erroDe(resposta) }; }
      return { nome, status: 'ok', ...resposta.dados.resultado };
    };

    // ---- As fichas de NPC, antes das cenas: o token do ator vira a ficha dele ----
    const npcs = [];
    // O ator do Foundry e a ficha de NPC que veio dele (o netrunner inimigo das arquiteturas aponta para ela).
    const atorParaNpc = new Map([...idsDe(estado.meusNpcs)].map(([id, npc]) => [id, npc.id]));
    for (const { npc, origem } of elenco.npcs) {
      const feito = await mandar('☺ ', npc.nome, 'npc.salvar', { npc: { ...npc, midia: trocar(npc.midia) }, origem });
      if (feito.status === 'ok') { log(`  ☺ ${npc.nome} (${npc.grupo})`); atorParaNpc.set(origem.id, feito.id); }
      npcs.push(feito);
    }
    // ---- As arquiteturas da NET, depois das fichas (o netrunner inimigo aponta para a ficha que veio do ator) ----
    const importadas = [];
    for (const { arquitetura, origem } of arquiteturas) {
      const feito = await mandar('⌗ ', arquitetura.nome, 'arquitetura.salvar', { arquitetura: comNpcs(arquitetura, atorParaNpc), origem });
      if (feito.status === 'ok') log(`  ⌗ ${arquitetura.nome}: ${contar(arquitetura.andares.length, 'linha', 'linhas')}`);
      importadas.push(feito);
    }
    // ---- O retrato do Painel Tático de cada personagem da wiki (o que não é desta campanha fica de fora) ----
    const retratos = [];
    for (const { nome, personagem, retrato } of elenco.retratos) {
      const imagens = Object.fromEntries(Object.entries(retrato.imagens).map(([qual, caminho]) => [qual, trocar(caminho)]).filter(([, midia]) => midia));
      if (!Object.keys(imagens).length) { log(`  ▣ ${nome}: as imagens do retrato não vieram.`); continue; }
      const resposta = await operar('retrato.salvar', { personagem, retrato: { ...retrato, imagens } });
      if (resposta.status === 404) { log(`  ▣ ${nome}: o personagem não está nesta campanha (o retrato fica de fora).`); continue; }
      const deu = resposta.status === 200;
      log(`  ▣ retrato de ${nome}: ${deu ? contar(Object.keys(imagens).length, 'estado', 'estados') : `NÃO VEIO (${erroDe(resposta)})`}`);
      retratos.push({ nome, status: deu ? 'ok' : 'erro' });
    }

    // ---- As playlists antes das cenas: a música da cena aponta para elas. ids: do Foundry para os da mesa ----
    const ids = { playlists: new Map(), faixas: new Map() };
    const playlistsNaMesa = idsDe(estado.audio && estado.audio.playlists);
    const playlists = [];
    for (const playlist of audio.playlists) {
      const pronta = { ...playlist, faixas: playlist.faixas.map(faixa => (faixa.youtube ? faixa : { ...faixa, midia: trocar(faixa.midia) })).filter(faixa => faixa.youtube || faixa.midia) };
      const feito = await mandar('♪ ', playlist.nome, 'audio.importar', { playlist: pronta });
      const antiga = feito.status === 'ja' && playlistsNaMesa.get(playlist.origem.id);
      if (antiga) {
        // Já importada: valem os ids que a mesa deu da outra vez.
        ids.playlists.set(playlist.origem.id, antiga.id);
        for (const faixa of antiga.faixas) if (faixa.origem) ids.faixas.set(faixa.origem, faixa.id);
      }
      if (feito.status === 'ok') {
        ids.playlists.set(playlist.origem.id, feito.playlist);
        for (const [da, para] of Object.entries(feito.faixas)) ids.faixas.set(da, para);
        const faltam = playlist.faixas.length - feito.total;
        log(`  ♪ ${playlist.nome}: ${contar(feito.total, 'faixa', 'faixas')}${faltam ? ` (${faltam} sem o arquivo)` : ''}`);
      }
      playlists.push({ nome: playlist.nome, status: feito.status, ...(feito.status === 'ok' ? { faixas: feito.total } : {}) });
    }

    // ---- O diário ----
    const paginas = diario.entradas.length;
    const entradas = [];
    if (paginas && !temDiario) log(`  ≡ o diário (${contar(paginas, 'entrada', 'entradas')}) ficou de fora: esta mesa ainda não tem o diário.`);
    if (temDiario) {
      // Em lotes: o pedido tem até 1 MB.
      let lote = [];
      const mandarLote = async () => {
        if (!lote.length) return;
        const resposta = await operar('diario.importar', { entradas: lote, substituir });
        const status = resposta.status === 200 ? 'ok' : resposta.status === 409 ? 'ja' : 'erro';
        log(`  ≡ ${contar(lote.length, 'entrada', 'entradas')} do diário${status === 'ok' ? '' : status === 'ja' ? ': já importadas (use --substituir para trocar)' : `: NÃO VIERAM (${erroDe(resposta)})`}`);
        entradas.push(...lote.map(({ nome }) => ({ nome, status })));
        lote = [];
      };
      for (const entrada of diario.entradas) {
        const pronta = { ...entrada, paginas: entrada.paginas.map(pagina => ({ ...pagina, midia: trocar(pagina.midia) })).filter(pagina => pagina.midia || pagina.texto) };
        if (!pronta.paginas.length) continue;
        if (JSON.stringify([...lote, pronta]).length > 600_000) await mandarLote();
        lote.push(pronta);
      }
      await mandarLote();
    }

    // ---- As cenas ----
    const resultado = [];
    for (const item of convertidas) {
      const { cena, avisos } = item;
      if (jaVeio(item)) { log(`  ${cena.nome}: já importada (use --substituir para trocar).`); resultado.push({ nome: cena.nome, status: 'ja' }); continue; }
      const musica = cena.musica && ids.playlists.has(cena.musica.playlist)
        ? { playlist: ids.playlists.get(cena.musica.playlist), faixa: (cena.musica.faixa && ids.faixas.get(cena.musica.faixa)) || null } : null;
      const pronta = {
        ...cena, imagem: trocar(cena.imagem), musica,
        ...(cena.andares ? { andares: cena.andares.map(andar => ({ ...andar, imagem: trocar(andar.imagem) })) } : {}),
        tiles: cena.tiles.map(tile => ({ ...tile, midia: trocar(tile.midia) })).filter(tile => tile.midia),
        tokens: cena.tokens.map(token => ({ ...token, midia: trocar(token.midia) })),
        notas: (cena.notas || []).map(nota => ({ ...nota, midia: trocar(nota.midia) })),
        sons: (cena.sons || []).map(som => ({ ...som, midia: trocar(som.midia) })).filter(som => som.midia)
      };
      const feito = await mandar('', cena.nome, 'cena.importar', { cena: pronta });
      resultado.push(feito);
      if (feito.status !== 'ok') continue;
      const partes = [[feito.tokens, 'token', 'tokens'], [feito.tiles, 'tile', 'tiles'], [feito.paredes, 'parede', 'paredes'], [feito.luzes, 'luz', 'luzes'], [feito.sons || 0, 'som', 'sons'], [feito.notas || 0, 'nota', 'notas'], [feito.pontos || 0, 'ponto de acesso', 'pontos de acesso']];
      log(`  ${cena.nome}: ${partes.filter(([quantos]) => quantos).map(([quantos, um, muitos]) => contar(quantos, um, muitos)).join(', ') || 'só o mapa'}${musica ? ', com música' : ''}${cena.imagem && !pronta.imagem ? ' · SEM O MAPA' : ''}${avisos.length ? ` (${avisos.join('; ')})` : ''}`);
    }
    for (const motivo of [...fora, ...audio.avisos, ...(temDiario ? diario.avisos : [])]) log(`  (fora: ${motivo})`);
    return { cenas: resultado, playlists, npcs, retratos, arquiteturas: importadas, diario: entradas, midias: conta };
  } finally {
    fs.rmSync(trabalho, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// Importa um mundo (ou todos os do Fieldbook, sem opcoes.mundo) e devolve o que aconteceu com cada coisa: { cenas,
// playlists, npcs, retratos, arquiteturas, diario }, listas de { nome, status: 'ok' | 'ja' | 'erro' }.
async function importar(opcoesDadas) {
  const opcoes = { ...opcoesDadas };
  const log = opcoes.silencioso ? () => {} : console.log;
  if (!opcoes.tar && !opcoes.dados) {
    opcoes.tar = backupMaisNovo();
    if (!opcoes.tar) throw new Error('Use --tar <backup do Foundry> ou --dados <pasta Data do Foundry>: não achei um backup neste computador.');
    log(`Backup: ${path.basename(opcoes.tar)}`);
  }
  const mundos = opcoes.mundo ? String(opcoes.mundo).split(';').map(nome => nome.trim()).filter(Boolean) : mundosDe(opcoes);
  const mesa = String(opcoes.mesa || 'http://127.0.0.1:8010').replace(/\/+$/, '');
  const contexto = { mesa, cookie: opcoes.listar ? '' : await entrar(mesa, opcoes), ClassicLevel: classicLevel(opcoes['foundry-app']), log };
  if (!opcoes.listar) await cliente(mesa, contexto.cookie)('/api/mesa/estado', { vezes: 1 });
  const tudo = { cenas: [], playlists: [], npcs: [], retratos: [], arquiteturas: [], diario: [] };
  let vieram = 0;
  for (const mundo of mundos) {
    let feito;
    try { feito = await importarMundo(mundo, opcoes, contexto); } catch (error) {
      // Com mais de um mundo, o que falhou não leva o outro junto.
      if (mundos.length < 2) throw error;
      log(`  O mundo "${mundo}" não veio: ${error.message}`);
      tudo.cenas.push({ nome: mundo, status: 'erro', erro: error.message });
      continue;
    }
    if (!feito) continue;
    vieram += 1;
    for (const lista of Object.keys(tudo)) tudo[lista].push(...(feito[lista] || []));
  }
  if (!vieram && !tudo.cenas.length) throw new Error(`Nenhum mundo do sistema do Fieldbook aqui. Diga qual com --mundo: ${mundos.join(', ')}`);
  return tudo;
}

if (require.main === module) {
  importar(argumentos(process.argv.slice(2))).then(tudo => {
    const erros = Object.values(tudo).flat().filter(item => item.status === 'erro').length;
    console.log(erros ? `Pronto, com ${contar(erros, 'coisa que não veio', 'coisas que não vieram')}: rode de novo para tentar só elas.` : 'Pronto.');
    if (erros) process.exitCode = 1;
  }).catch(error => {
    console.error(`Não importou: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { importar, converter, converterPlaylists, converterAtores, converterArquiteturas, comNpcs, caminhoDe };
