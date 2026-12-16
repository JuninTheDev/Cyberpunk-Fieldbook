// A mesa da wiki ligada pelo server.js de verdade (a parte 1 da mesa nova): a rota e a versão da página, quem entra com a
// chave da campanha e sem ela, o que o /api/estado diz para cada um, os tetos e o desligar. As regras da mesa em si são
// dos testes de Tabletop/.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

const publico = id => crypto.createHash('sha1').update(`fieldbook-campanha:${id}`).digest('hex').slice(0, 12);
async function montar(t, opcoes) {
  const s = criarServidorIsolado(t, opcoes);
  const mestre = await s.entrarComoMestre();
  const jogador = async (nome, campanhas = ['morana']) => {
    const { conta } = (await s.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome, campanhas } })).json;
    return s.cookieDe(await s.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.codigo } }));
  };
  const chave = (mesa, campanha = 'morana', cookie = mestre) => s.pedir(`/api/campanhas/${campanha}`, { method: 'PUT', cookie, body: { mesa } });
  const op = (tipo, corpo = {}, cookie = mestre) => s.pedir('/api/mesa/op', { method: 'POST', cookie, body: { tipo, ...corpo } });
  return { ...s, mestre, jogador, chave, op };
}

test('a página da mesa sai da memória com a versão, só ela com o YouTube na CSP, e o visitante vê a tela de entrar', async t => {
  const s = await montar(t);
  const pagina = await s.pedir('/mesa');
  assert.equal(pagina.status, 200);
  assert.match(pagina.headers['content-type'], /^text\/html/);
  assert.match(pagina.text, /id="entrar-codigo"/);
  assert.doesNotMatch(pagina.text, /mesa-config/, 'os jogadores de teste são só do testar.js');
  const { versao } = (await s.pedir('/api/mesa/estado', { cookie: s.mestre })).json;
  assert.equal(pagina.headers.etag, `"${versao}"`, 'a versão da página é a do servidor da mesa');
  assert.equal((await s.pedir('/mesa', { headers: { 'If-None-Match': pagina.headers.etag } })).status, 304);
  assert.equal((await s.pedir('/mesa', { headers: { 'If-None-Match': '"outra"' } })).status, 200);
  assert.equal((await s.pedir('/mesa', { method: 'HEAD' })).text, '');
  for (const [, arquivo] of pagina.text.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|svg))"/g)) assert.equal((await s.pedir(arquivo)).status, 200, arquivo);
  const csp = pagina.headers['content-security-policy-report-only'];
  assert.match(csp, /script-src 'self'[^;]* https:\/\/www\.youtube\.com/);
  assert.match(csp, /frame-src 'self' https:\/\/www\.youtube-nocookie\.com/);
  assert.doesNotMatch((await s.pedir('/jogadores.html')).headers['content-security-policy-report-only'], /youtube/);
  // O código do servidor da mesa e os testes não saem.
  for (const arquivo of ['/mesa-api.js', '/Tabletop/mesa-api.js', '/Tabletop/mesa.js', '/mesa-config.js']) assert.notEqual((await s.pedir(arquivo)).status, 200, arquivo);
});

test('a chave da campanha: o jogador só entra com ela na wiki; o mestre entra sempre; o visitante e quem é de outra campanha, nunca', async t => {
  const s = await montar(t);
  const outra = (await s.pedir('/api/campanhas', { method: 'POST', cookie: s.mestre, body: { nome: 'Segredo do mestre', nomeJogadores: 'Pacifica' } })).json.campanha.id;
  const ana = await s.jogador('Ana'), bia = await s.jogador('Bia', [outra]);
  for (const caminho of ['/api/mesa/estado', '/api/mesa/campanhas']) assert.equal((await s.pedir(caminho)).status, 401, caminho);
  // Como nasce, no Foundry: o mestre prepara, e o jogador recebe o porquê em todas as rotas.
  assert.equal((await s.op('cena.criar', { nome: 'O beco' })).status, 200);
  for (const pedido of [s.pedir('/api/mesa/estado', { cookie: ana }), s.pedir('/api/mesa/eventos', { cookie: ana }), s.op('rolar', { modo: 'dados', expressao: '1d6' }, ana)]) {
    const recusa = await pedido;
    assert.equal(recusa.status, 403);
    assert.equal(recusa.json.erro, 'A mesa desta campanha ainda é no Foundry.');
  }
  assert.deepEqual((await s.pedir('/api/mesa/campanhas', { cookie: ana })).json.campanhas.map(c => [c.id, c.nome, c.ligada]), [[publico('morana'), 'Night City, 2077', false]]);
  // Só o mestre vira.
  assert.equal((await s.chave('wiki', 'morana', ana)).status, 403);
  assert.equal((await s.chave('wiki')).status, 200);
  const estado = await s.pedir(`/api/mesa/estado?campanha=${publico('morana')}`, { cookie: ana });
  assert.equal(estado.status, 200);
  assert.equal(estado.json.cena.nome, 'O beco');
  // A de outra campanha: nem com a chave desta, nem pelo id.
  assert.equal((await s.pedir(`/api/mesa/estado?campanha=${publico('morana')}`, { cookie: bia })).status, 404);
  assert.equal((await s.pedir('/api/mesa/estado', { cookie: bia })).status, 403, 'a dela ainda é no Foundry');
  assert.doesNotMatch((await s.pedir('/api/mesa/campanhas', { cookie: bia })).text, /Segredo|morana|Night City/);
  // De volta para o Foundry: o jogador sai, e as cenas ficam.
  await s.chave('foundry');
  assert.equal((await s.op('rolar', { modo: 'dados', expressao: '1d6' }, ana)).status, 403);
  assert.equal((await s.pedir('/api/mesa/estado', { cookie: s.mestre })).json.cena.nome, 'O beco');
});

test('quem joga em duas campanhas entra, sem escolher, na que tem a mesa na wiki', async t => {
  const s = await montar(t);
  const outra = (await s.pedir('/api/campanhas', { method: 'POST', cookie: s.mestre, body: { nome: 'Pacifica' } })).json.campanha.id;
  const caio = await s.jogador('Caio', ['morana', outra]);
  await s.chave('wiki', outra);
  assert.equal((await s.pedir('/api/mesa/estado', { cookie: caio })).json.campanha.nome, 'Pacifica');
});

test('o /api/estado: a mesa da wiki de cada campanha, com quantos estão nela, só para quem joga; e o Foundry some para o jogador', async t => {
  const foundry = { ok: true, json: async () => ({ active: true, world: 'mundo-morana', users: 4, version: '14.369' }) };
  const s = await montar(t, { env: { FOUNDRY_URL: 'https://mesa.exemplo', FOUNDRY_STATUS: 'http://127.0.0.1:30000/api/status' }, fetch: async () => foundry });
  const outra = (await s.pedir('/api/campanhas', { method: 'POST', cookie: s.mestre, body: { nome: 'Pacifica' } })).json.campanha.id;
  await s.pedir('/api/campanhas/morana', { method: 'PUT', cookie: s.mestre, body: { mundo: 'mundo-morana' } });
  const ana = await s.jogador('Ana');
  const estado = async cookie => (await s.pedir('/api/estado', { cookie })).json;
  const mesas = async cookie => (await estado(cookie)).mesaDaWiki.map(m => [m.id, m.ligada, m.pessoas]);
  // No Foundry: como sempre.
  assert.deepEqual([(await estado(ana)).mesa.aberta, (await estado(ana)).mesa.usuarios], [true, 4]);
  assert.deepEqual(await mesas(ana), [[publico('morana'), false, 0]]);
  assert.deepEqual(await mesas(), [], 'o visitante não vê nenhuma');
  // Na wiki, com a Ana em duas abas (uma pessoa) e o mestre.
  await s.chave('wiki');
  const conexoes = [s.ouvir('/api/mesa/eventos', { cookie: ana }), s.ouvir('/api/mesa/eventos', { cookie: ana }), s.ouvir('/api/mesa/eventos', { cookie: s.mestre })];
  t.after(() => conexoes.forEach(c => c.fechar()));
  assert.deepEqual(await mesas(ana), [[publico('morana'), true, 2]]);
  assert.deepEqual(await mesas(s.mestre), [['morana', true, 2], [outra, false, 0]]);
  assert.equal((await estado(ana)).mesa, null, 'todas as campanhas dela são na wiki: nada do Foundry');
  assert.equal((await estado(s.mestre)).mesa.usuarios, 4, 'o mestre continua vendo o Foundry');
  // O atualizar.sh conta os jogadores, só de dentro do servidor.
  assert.deepEqual((await s.pedir('/api/mesa/pessoas')).json, { pessoas: 2, jogadores: 1 });
  assert.equal((await s.pedir('/api/mesa/pessoas', { headers: { 'X-Forwarded-For': '203.0.113.7' } })).status, 404, 'pelo Caddy, não');
  assert.equal((await s.pedir('/api/mesa/pessoas', { ip: '203.0.113.7' })).status, 404);
  conexoes[0].fechar(); conexoes[1].fechar();
  assert.deepEqual((await s.pedir('/api/mesa/pessoas')).json, { pessoas: 1, jogadores: 0 });
});

test('desligar (SIGTERM): a mesa grava o que esperava, fecha quem está ao vivo e sai; ao ligar de novo, está tudo lá', async t => {
  const s = await montar(t);
  await s.chave('wiki');
  const ana = await s.jogador('Ana');
  const viva = s.ouvir('/api/mesa/eventos', { cookie: ana });
  await s.op('cena.criar', { nome: 'A doca' });
  const arquivo = path.join(s.dados, 'mesa', 'morana', 'mesa.json');
  assert.equal(fs.existsSync(arquivo), false, 'ainda esperando para gravar');
  assert.equal(await s.desligar('SIGTERM'), 0);
  assert.equal(viva.response.writableEnded, true);
  assert.ok(fs.existsSync(arquivo));
  const depois = criarServidorIsolado(t, { dados: s.dados });
  const estado = (await depois.pedir('/api/mesa/estado', { cookie: ana })).json;
  assert.equal(estado.cena.nome, 'A doca', 'a mesma sessão, a mesma cena');
});

test('a mesa que não carrega não derruba a wiki', async t => {
  const erro = t.mock.method(console, 'error', () => {});
  const s = await montar(t, { modulos: { './Tabletop/mesa-api': () => { throw new Error('quebrada de propósito'); } } });
  assert.equal(erro.mock.callCount(), 1);
  assert.equal((await s.pedir('/api/campanhas', { cookie: s.mestre })).status, 200);
  assert.deepEqual((await s.pedir('/api/estado', { cookie: s.mestre })).json.mesaDaWiki, []);
  const recusa = await s.pedir('/api/mesa/estado', { cookie: s.mestre });
  assert.equal(recusa.status, 503);
  assert.match(recusa.json.erro, /não ligou/);
  assert.equal(await s.desligar('SIGINT'), 0);
});

test('um personagem gravado faz a mesa conferir as fichas na hora, uma vez só para várias gravações seguidas', async t => {
  let avisar = null, conferidas = 0;
  await montar(t, { modulos: {
    './api-personagens': carregar => { const real = carregar(); return Object.assign(opcoes => { const api = real(opcoes); const antes = api.aoMudar; api.aoMudar = fn => { avisar = fn; antes?.(fn); }; return api; }, real); },
    './Tabletop/mesa-api': carregar => { const real = carregar(); return opcoes => { const api = real(opcoes); const antes = api.syncCharacters; api.syncCharacters = () => { conferidas += 1; antes(); }; return api; }; }
  } });
  assert.equal(typeof avisar, 'function');
  conferidas = 0;
  for (let i = 0; i < 5; i += 1) avisar({ id: 'x', campanha: 'morana' });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(conferidas, 1);
  avisar({ id: 'x', campanha: 'morana' });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(conferidas, 2);
});

test('os tetos: 8 conexões ao vivo por pessoa (a mais antiga sai avisada), 40 imagens por hora do jogador e o disco livre', async t => {
  const s = await montar(t);
  await s.chave('wiki');
  const ana = await s.jogador('Ana'), bia = await s.jogador('Bia');
  const daBia = s.ouvir('/api/mesa/eventos', { cookie: bia });
  const daAna = Array.from({ length: 9 }, () => s.ouvir('/api/mesa/eventos', { cookie: ana }));
  t.after(() => [daBia, ...daAna].forEach(c => c.fechar()));
  assert.match(daAna[0].texto(), /event: trocada/);
  assert.deepEqual(daAna.map(c => c.response.writableEnded), [true, ...Array(8).fill(false)]);
  assert.equal(daBia.response.writableEnded, false);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const enviar = (cookie, servidor = s) => servidor.pedir('/api/mesa/midia?nome=foto.png', { method: 'POST', cookie, body: png, headers: { 'Content-Type': 'image/png' } });
  const respostas = [];
  for (let i = 0; i < 41; i += 1) respostas.push((await enviar(ana)).status);
  assert.ok(respostas.slice(0, 40).every(status => status === respostas[0] && status < 300), respostas.join());
  assert.equal(respostas[40], 429);
  assert.equal((await enviar(bia)).status, respostas[0], 'a conta é de cada um');
  assert.equal((await enviar(s.mestre)).status, respostas[0]);
  const cheio = criarServidorIsolado(t, { dados: s.dados, env: { DISCO_MIN_LIVRE_MB: '1000000000' } });
  assert.equal((await enviar(s.mestre, cheio)).status, 507);
});
