// O conversor da cena do Foundry 12 (importar-foundry.js), sem o banco: uma cena de mentira com margem, paredes e porta.
// Rodar: node --test Tabletop/
const assert = require('node:assert/strict');
const test = require('node:test');
const { converter, converterPlaylists, converterArquiteturas, comNpcs } = require('./importar-foundry');
const N = require('./mesa-net');

// Margem de 25% numa cena de 1000 × 800 com grade de 100: o mapa começa em (300, 200) no canvas do Foundry.
const cena = (extra = {}) => ({ _id: 'cena1', name: 'Clínica', width: 1000, height: 800, padding: 0.25, grid: { size: 100, type: 1, distance: 2, units: 'm' }, background: { src: 'mapas/clinica.webp' }, ...extra });
const embutidos = paredes => ({ tokens: [], tiles: [], luzes: [], deltas: new Map(), paredes });
const paredes = [{ c: [300, 200, 400, 200] }, { c: [400, 200, 400, 300], door: 1, ds: 2, sight: 10, move: 0, sound: 0 }];

test('as paredes vêm para a coordenada do mapa, com porta, trinco e o quanto bloqueiam', () => {
  const { cena: convertida } = converter(cena({ tokenVision: true }), embutidos(paredes), new Map(), 'mundo');
  assert.deepEqual(convertida.paredes, [
    { c: [0, 0, 100, 0], porta: 0, estado: 0, movimento: 20, visao: 20, luz: 20, som: 20 },
    { c: [100, 0, 100, 100], porta: 1, estado: 2, movimento: 0, visao: 10, luz: 20, som: 0 }
  ]);
  assert.equal(convertida.visao, true, 'a cena com a visão dos tokens ligada no Foundry chega com a visão ligada');
});

test('os sons do lugar (Foundry 12) vêm no mapa, na coordenada dele e com o arquivo junto', () => {
  const comSons = { ...embutidos([]), sons: [{ path: 'sons/chuva.ogg', x: 400, y: 300, radius: 6, volume: 1, walls: false, hidden: true }, { path: '' }] };
  const { cena: convertida, midias } = converter(cena(), comSons, new Map(), 'mundo');
  assert.deepEqual(convertida.sons, [{ nome: '', midia: 'sons/chuva.ogg', x: 100, y: 100, raio: 6, volume: 1, paredes: false, suave: true, repetir: false, escondido: true }]);
  assert.ok(midias.has('sons/chuva.ogg'));
  assert.deepEqual(converter(cena(), embutidos([]), new Map(), 'mundo').cena.sons, [], 'sem sons');
});

test('a margem do Foundry vem junto, e o token que estava nela fica fora do mapa', () => {
  const comToken = { ...embutidos([]), tokens: [{ name: 'Drone', x: 100, y: 250, width: 1, height: 1 }] };
  const { cena: convertida } = converter(cena(), comToken, new Map(), 'mundo');
  assert.deepEqual(convertida.margem, { x: 300, y: 200 });
  assert.deepEqual([convertida.tokens[0].x, convertida.tokens[0].y], [-150, 100]);
  const deslocada = converter(cena({ background: { src: 'mapas/clinica.webp', offsetX: 40, offsetY: -30 } }), embutidos([]), new Map(), 'mundo').cena;
  assert.deepEqual(deslocada.margem, { x: 340, y: 230 }, 'com o fundo deslocado, a margem cresce para os dois lados');
});

const iluminada = { environment: { darknessLevel: 0, globalLight: { enabled: true, darkness: { max: 1 } } } };
test('a visão só liga se o Foundry tinha e ela muda alguma coisa (paredes ou escuro)', () => {
  assert.equal(converter(cena({ tokenVision: false }), embutidos(paredes), new Map(), 'mundo').cena.visao, false);
  assert.equal(converter(cena({ tokenVision: true, ...iluminada }), embutidos([]), new Map(), 'mundo').cena.visao, false, 'clara e sem paredes: quem não tem token só deixaria de ver');
  assert.equal(converter(cena({ tokenVision: true }), embutidos([]), new Map(), 'mundo').cena.visao, true, 'no escuro, mesmo sem paredes (o alcance dos tokens)');
});

test('a luz da cena, a visão e a luz dos tokens, e as luzes com a transparência', () => {
  const comTudo = { ...embutidos([]), tokens: [{ name: 'Jax', x: 300, y: 200, sight: { enabled: true, range: 30 }, light: { bright: 6, dim: 12 } }, { name: 'ICE', x: 400, y: 200, sight: { enabled: false, range: 0 }, light: { bright: 0, dim: 0 } }],
    luzes: [{ x: 500, y: 400, config: { bright: 3, dim: 7, angle: 60, color: '#ff7300', alpha: 0.4 } }] };
  const { cena: convertida, avisos } = converter(cena({ environment: { darknessLevel: 0.7, globalLight: { enabled: true, darkness: { max: 0.5 } } } }), comTudo, new Map(), 'mundo');
  assert.deepEqual(convertida.luz, { global: false, escuridao: 0.7 }, 'a luz global só vale até a escuridão máxima dela');
  assert.deepEqual(convertida.tokens.map(({ alcance, luz }) => ({ alcance, luz })), [{ alcance: 30, luz: { claro: 6, penumbra: 12 } }, { alcance: 0, luz: { claro: 0, penumbra: 0 } }]);
  assert.deepEqual((({ x, y, claro, penumbra, cor, alpha }) => ({ x, y, claro, penumbra, cor, alpha }))(convertida.luzes[0]), { x: 200, y: 200, claro: 3, penumbra: 7, cor: '#ff7300', alpha: 0.4 });
  assert.ok(avisos.includes('luz em cone virou círculo'));
  assert.deepEqual(converter(cena({ globalLight: true, darkness: 0.2, globalLightThreshold: 0.5 }), embutidos([]), new Map(), 'mundo').cena.luz, { global: true, escuridao: 0.2 }, 'o formato de antes do Foundry 12');
});

// As playlists como estão no backup de 12/10: Intro (a da cena Intro), Fundo com duas faixas e a biblioteca do yt-jukebox.
test('as playlists do Foundry e a biblioteca do yt-jukebox viram playlists da mesa, e a cena leva a música dela', () => {
  const banco = new Map([
    ['!playlists!plFundo', { _id: 'plFundo', name: 'Fundo', channel: 'music', mode: 0, sorting: 'a', sort: 0 }],
    ['!playlists!plIntro', { _id: 'plIntro', name: 'Intro', channel: 'music', mode: 1, sorting: 'a', sort: 0 }],
    ['!playlists!plChuva', { _id: 'plChuva', name: 'Chuva', channel: 'environment', mode: 2, sorting: 'm', sort: 5 }],
    ['!playlists.sounds!plFundo.s2', { _id: 's2', name: 'fundo 2', path: 'The%20Rebel%20Path%20_%20Cyberpunk%202077%20OST.mp3', volume: 0.09, repeat: false }],
    ['!playlists.sounds!plFundo.s1', { _id: 's1', name: 'Fundo 1', path: 'The%20Rebel%20Path%20_%20Cyberpunk%202077%20OST.mp3', volume: 0.09, repeat: false }],
    ['!playlists.sounds!plIntro.s3', { _id: 's3', name: 'Intro hyper', path: 'Hyper%20-%20Spoiler.mp3', volume: 0.03, repeat: true }],
    ['!playlists.sounds!plChuva.s5', { _id: 's5', name: 'Trovão', path: 'sons/trovao.ogg', volume: 1, sort: 1 }],
    ['!playlists.sounds!plChuva.s4', { _id: 's4', name: 'Garoa', path: 'sons/garoa.ogg', volume: 1, sort: 2 }],
    ['!playlists.sounds!plFundo.s9', { _id: 's9', name: 'Da internet', path: 'https://exemplo.com/fundo.mp3', volume: 0.5 }]
  ]);
  const biblioteca = { groups: [{ id: 'unsorted', name: 'Unsorted', items: [{ id: 'uuMXysKmoYM', title: 'Storm II' }] }, { id: 'g_vwiphbgu', name: 'Playlist RDmrwC', items: [{ id: 'RSL6KqWKFvo', title: 'RSL6KqWKFvo' }] }, { id: 'vazio', name: 'Vazio', items: [] }] };
  const configuracoes = new Map([['!settings!a', { key: 'yt-jukebox.library', value: JSON.stringify(biblioteca) }], ['!settings!b', { key: 'core.time', value: '0' }]]);
  const { playlists, midias, avisos } = converterPlaylists(banco, configuracoes, 'mundo');
  assert.deepEqual(playlists.map(item => [item.nome, item.canal, item.modo, item.origem.id]), [
    ['Fundo', 'musica', 'sequencia', 'plFundo'], ['Intro', 'musica', 'aleatorio', 'plIntro'], ['Chuva', 'ambiente', 'sequencia', 'plChuva'],
    ['YouTube (sem grupo)', 'musica', 'sequencia', 'yt-jukebox:unsorted'], ['YouTube: Playlist RDmrwC', 'musica', 'sequencia', 'yt-jukebox:g_vwiphbgu']
  ], 'o grupo vazio do yt-jukebox fica de fora');
  assert.deepEqual(playlists[0].faixas.map(faixa => [faixa.nome, faixa.origem]), [['Fundo 1', 's1'], ['fundo 2', 's2']], 'em ordem alfabética; o som da internet fica de fora');
  assert.deepEqual(playlists[2].faixas.map(faixa => faixa.nome), ['Trovão', 'Garoa'], 'sorting "m": a ordem manual');
  // O volume do Foundry é o ganho; a mesa guarda o controle (ganho elevado a 1/1,5): 0,03 → 0,1 e 0,09 → 0,2.
  assert.deepEqual(playlists[1].faixas, [{ nome: 'Intro hyper', midia: 'Hyper - Spoiler.mp3', volume: 0.1, repetir: true, origem: 's3' }]);
  assert.equal(playlists[0].faixas[0].volume, 0.2);
  assert.deepEqual([...midias].sort(), ['Hyper - Spoiler.mp3', 'The Rebel Path _ Cyberpunk 2077 OST.mp3', 'sons/garoa.ogg', 'sons/trovao.ogg']);
  assert.deepEqual(playlists[3].faixas, [{ nome: 'Storm II', youtube: 'uuMXysKmoYM', volume: 0.5, repetir: false, origem: 'uuMXysKmoYM' }]);
  assert.equal(playlists[4].faixas[0].nome, '', 'sem título (só o id): o servidor pergunta ao YouTube');
  assert.deepEqual(avisos, ['Chuva: "todas juntas" virou em ordem']);
  assert.deepEqual(converterPlaylists(new Map(), new Map(), 'mundo').playlists, []);
  const intro = converter(cena({ playlist: 'plIntro', playlistSound: 's3' }), embutidos([]), new Map(), 'mundo').cena;
  assert.deepEqual(intro.musica, { playlist: 'plIntro', faixa: 's3' }, 'a música da cena, com os ids do Foundry');
  assert.equal(converter(cena(), embutidos([]), new Map(), 'mundo').cena.musica, null);
});

test('as arquiteturas da NET: o netarch do Foundry 12 (com os demônios do NET Architect) e a do Foundry 14, em linhas', () => {
  const netarch = {
    _id: 'arq12', name: 'Armazém', type: 'netarch',
    system: { description: { value: '<p>Do livro.</p>' }, floors: [
      { floor: '1', branch: 'a', content: 'CPR.global.programClass.blackice', dv: 'N/A', blackice: 'CPR.netArchitecture.floor.options.blackIce.hellhound', description: '' },
      { floor: '2', branch: 'a', content: 'CPR.netArchitecture.floor.options.password', dv: '8', blackice: '--', description: '' },
      { floor: '3', branch: 'b', content: 'CPR.netArchitecture.floor.options.controlnode', dv: '10', blackice: '--', description: '<p>A <b>torreta</b>.</p>' }
    ] },
    flags: { 'net-architect': { defensores: [{ id: '2a-1', tipo: 'demonio', andar: 2, ramo: 'a', modelo: 'efreet', nome: 'Guardião' }, { id: '3b-2', tipo: 'netrunner', andar: 3, ramo: 'b', ator: 'Actor.xyz', nome: 'Spider' }] } }
  };
  const doV14 = { _id: 'arq14', name: 'Clínica', type: 'arquitetura', system: { descricao: '<p>Dois ramos.</p>', dv: 12, andares: [{ andar: 1, ramo: 'a', tipo: 'senha', dv: 8, ice: '', demonio: '', ator: '', nome: '', descricao: '' }] } };
  const lista = converterArquiteturas([netarch, doV14, { _id: 'x', type: 'weapon' }, { _id: 'vazia', name: 'Vazia', type: 'netarch', system: { floors: [] } }], 'mundo');
  assert.equal(lista.length, 2, 'só as arquiteturas com andares');
  const [doze, catorze] = lista;
  assert.deepEqual(doze.origem, { mundo: 'mundo', id: 'arq12' });
  assert.equal(doze.arquitetura.descricao, 'Do livro.');
  const linhas = N.limparAndares(doze.arquitetura.andares);
  assert.deepEqual(linhas.map(linha => [`${linha.andar}${linha.ramo}`, linha.tipo, linha.dv || linha.ice || linha.demonio || ''].join(':')), ['1a:ice:hellhound', '2a:senha:8', '3b:controle:10', '2a:demonio:efreet', '3b:netrunner:']);
  assert.equal(linhas[2].descricao, 'A torreta.', 'a descrição sem o HTML');
  assert.equal(doze.arquitetura.andares[4].ator, 'xyz', 'o netrunner inimigo aponta para o ator');
  // O ator que virou ficha de NPC: o netrunner inimigo passa a apontar para ela.
  const comFicha = N.limparAndares(comNpcs(doze.arquitetura, new Map([['xyz', 'meu:abc']])).andares);
  assert.equal(comFicha[4].npc, 'meu:abc');
  assert.equal(N.limparAndares(comNpcs(doze.arquitetura, new Map()).andares)[4].nome, 'Spider', 'sem a ficha, fica o nome');
  assert.deepEqual([catorze.arquitetura.nome, catorze.arquitetura.dv, catorze.arquitetura.descricao, catorze.arquitetura.andares.length], ['Clínica', 12, 'Dois ramos.', 1]);
});
