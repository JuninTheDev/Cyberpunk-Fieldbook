// A música sem a página do mestre: os navegadores contam a duração (audio.duracao), e o servidor passa para a próxima.
// Rodar: node --test Tabletop/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { sleep, montar, fichaJax } = require('./teste-ajuda');

async function preparar(t, extra = {}) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const lista = (await m.op('audio.playlist.criar', { nome: 'Fundo', ...extra })).json.resultado.playlist;
  const [a, b, c] = (await m.op('audio.faixa.criar', { playlist: lista, faixas: ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'].map((youtube, i) => ({ youtube, nome: 'ABC'[i] })) })).json.resultado.faixas;
  const canal = async () => (await m.pedir('/api/mesa/estado')).json.audio.canais.musica;
  const duracoes = async () => (await m.pedir('/api/mesa/estado')).json.audio.playlists[0].faixas.map(faixa => faixa.duracao || 0);
  // O que o navegador de alguém conta da música que toca agora.
  const contar = async (duracao, cookie, muda = {}) => { const atual = await canal(); const feita = await m.op('audio.duracao', { canal: 'musica', faixa: atual.faixa.id, inicio: atual.inicio, duracao, ...muda }, cookie); assert.equal(feita.status, 200, feita.text); };
  return { m, ana, lista, a, b, c, canal, duracoes, contar };
}
const tocaDepois = (visao, nome, ms = 4000) => visao.esperar(item => item.evento === 'audio' && (nome ? item.data.canais.musica && item.data.canais.musica.faixa.nome === nome : !item.data.canais.musica), ms);

test('sem o mestre: a jogadora conta a duração, e o servidor passa quando acaba; a que ninguém contou espera', async t => {
  const { m, ana, a, b, canal, duracoes, contar } = await preparar(t);
  const visao = await m.ouvir(ana.cookie);
  await m.op('audio.tocar', { faixa: a });
  const inicio = (await canal()).inicio;
  await contar(1, ana.cookie);
  assert.deepEqual(await duracoes(), [1, 0, 0]);
  const passou = await tocaDepois(visao, 'B');
  assert.ok(passou, 'passou sozinha');
  const levou = passou.data.canais.musica.inicio - inicio;
  assert.ok(levou >= 2450 && levou < 3500, 'depois do fim, com a folga: ' + levou);
  await sleep(300);
  assert.equal((await canal()).faixa.id, b, 'a B, sem duração, continua');
  // Tocando de novo, a duração já se sabe: passa sem ninguém contar. Perto do fim (o mestre foi para lá), logo.
  visao.limpar();
  await m.op('audio.tocar', { faixa: a, posicao: 0.9 });
  assert.ok(await tocaDepois(visao, 'B', 2500));
});

test('pausada e a que repete não passam; continuar e tirar o repetir acertam o relógio', async t => {
  const { m, ana, a, canal, contar } = await preparar(t);
  const visao = await m.ouvir(ana.cookie);
  await m.op('audio.tocar', { faixa: a });
  await contar(1, ana.cookie);
  await m.op('audio.pausar', { canal: 'musica' });
  await sleep(2800);
  assert.equal((await canal()).faixa.id, a, 'pausada');
  await m.op('audio.faixa.editar', { faixa: a, repetir: true });
  await m.op('audio.continuar', { canal: 'musica' });
  await sleep(2800);
  assert.equal((await canal()).faixa.id, a, 'repetindo');
  visao.limpar();
  await m.op('audio.faixa.editar', { faixa: a, repetir: false });
  assert.ok(await tocaDepois(visao, 'B', 1500), 'já tinha passado do fim');
});

test('a mesa vazia espera: a música passa quando alguém entra, e a nova começa do começo', async t => {
  const { m, ana, a, canal, contar } = await preparar(t);
  await m.op('audio.tocar', { faixa: a });
  await contar(1, ana.cookie);
  await sleep(2800);
  assert.equal((await canal()).faixa.id, a, 'ninguém na mesa');
  const visao = await m.ouvir(ana.cookie);
  const passou = await tocaDepois(visao, 'B', 1500);
  assert.ok(passou && Date.now() - passou.data.canais.musica.inicio < 1500);
});

test('quem manda na duração: o jogador só diz a que ninguém disse; o mestre corrige; o que não é da vez não vale', async t => {
  const { m, ana, a, b, duracoes, contar } = await preparar(t);
  await m.op('audio.tocar', { faixa: a });
  await contar(200, ana.cookie, { inicio: 5 });
  await contar(200, ana.cookie, { faixa: b });
  for (const ruim of [0.4, -3, 90000, 'x', null]) await contar(ruim, undefined);
  assert.deepEqual(await duracoes(), [0, 0, 0]);
  await contar(200.04, ana.cookie);
  await contar(10, ana.cookie);
  assert.deepEqual(await duracoes(), [200, 0, 0], 'a do jogador não troca');
  await contar(180);
  assert.deepEqual(await duracoes(), [180, 0, 0], 'a do mestre troca');
  assert.equal((await m.op('audio.duracao', { canal: 'x' })).status, 400);
  assert.equal((await m.op('audio.duracao', { canal: 'ambiente', faixa: a, inicio: 0, duracao: 5 })).status, 200, 'nada toca: nada muda');
});

test('o vídeo que não abre: passa sem o mestre na mesa; com ele, com a duração conhecida ou pausado, não', async t => {
  const { m, ana, a, b, canal, contar } = await preparar(t);
  await m.op('audio.tocar', { faixa: a });
  await m.op('audio.pausar', { canal: 'musica' });
  await contar(0, ana.cookie);
  assert.equal((await canal()).faixa.id, a, 'pausado');
  await m.op('audio.continuar', { canal: 'musica' });
  const { inicio } = await canal();
  await contar(0, ana.cookie);
  assert.equal((await canal()).faixa.id, b, 'passou');
  await contar(0, ana.cookie, { faixa: a, inicio });
  assert.equal((await canal()).faixa.id, b, 'o aviso atrasado não pula a B');
  await contar(100, ana.cookie);
  await contar(0, ana.cookie);
  assert.equal((await canal()).faixa.id, b, 'a B já tocou para alguém');
  await m.ouvir();
  await m.op('audio.tocar', { faixa: a });
  await contar(0, ana.cookie);
  assert.equal((await canal()).faixa.id, a, 'com o mestre na mesa, é a página dele que decide');
});

// O tocador, com um <audio> e um player do YouTube de mentira.
function tocador() {
  const contou = [];
  let conferir = null;
  const audios = [];
  class Audio { constructor() { this.duration = NaN; this.paused = true; this.readyState = 1; this.currentTime = 0; this.ouvintes = {}; audios.push(this); } addEventListener(nome, fn) { this.ouvintes[nome] = fn; } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } removeAttribute() {} getAttribute() { return 'x'; } load() {} }
  const yt = { estado: 1, duracao: 0, video: '', getPlayerState: () => yt.estado, getDuration: () => yt.duracao, getVideoData: () => ({ video_id: yt.video }), getCurrentTime: () => 0, loadVideoById() {}, cueVideoById() {}, setVolume() {}, seekTo() {}, playVideo() {}, pauseVideo() {}, stopVideo() {} };
  const eventos = {};
  const window = { YT: { Player: function (host, opcoes) { Object.assign(eventos, opcoes.events); setTimeout(opcoes.events.onReady, 0); return yt; } } };
  const document = { createElement: () => ({}) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-tocador.js'), 'utf8'), { window, document, location: { origin: '' }, Audio, setInterval: fn => { conferir = fn; }, setTimeout: (fn, ms) => (ms ? 0 : setTimeout(fn, 0)), clearTimeout() {}, console });
  const caixa = { querySelector: () => ({ append() {} }) };
  const t = window.MesaTocador.criar({ caixa, aoSaber: (canal, alvo, duracao) => contou.push([canal, alvo.faixa.id, duracao]) });
  const toca = (faixa, inicio = Date.now()) => t.aplicar({ agora: Date.now(), canais: { musica: { faixa: { volume: 1, repetir: false, ...faixa }, inicio, pausa: null }, ambiente: null } });
  return { contou, toca, yt, eventos, audios, conferir: () => conferir() };
}

test('tocador: conta a duração uma vez por música, e só se for outra', () => {
  const { contou, toca, audios, conferir } = tocador();
  toca({ id: 'a', url: '/a' });
  assert.deepEqual(contou, [], 'ainda carregando');
  audios[0].duration = 95.4;
  audios[0].ouvintes.loadedmetadata();
  conferir();
  assert.deepEqual(contou, [['musica', 'a', 95.4]]);
  toca({ id: 'b', url: '/b', duracao: 95 });
  conferir();
  assert.equal(contou.length, 1, 'o servidor já sabe (a menos de 1 s)');
  toca({ id: 'c', url: '/c', duracao: 60 });
  assert.deepEqual(contou[1], ['musica', 'c', 95.4], 'diferente: conta');
});

test('tocador: o YouTube só conta tocando o vídeo certo, e o que não abre conta zero', async () => {
  const { contou, toca, yt, eventos, conferir } = tocador();
  Object.assign(yt, { duracao: 300, video: 'antigo' });
  toca({ id: 'v', youtube: 'novo' });
  await sleep(20);
  conferir();
  assert.deepEqual(contou, [], 'a duração ainda é a do vídeo de antes');
  Object.assign(yt, { duracao: 120, video: 'novo', estado: 3 });
  conferir();
  assert.deepEqual(contou, [], 'carregando');
  yt.estado = 1;
  conferir();
  assert.deepEqual(contou, [['musica', 'v', 120]]);
  eventos.onError({ data: 5 });
  assert.equal(contou.length, 1, 'erro do player, não do vídeo');
  eventos.onError({ data: 150 });
  assert.deepEqual(contou[1], ['musica', 'v', 0]);
});
