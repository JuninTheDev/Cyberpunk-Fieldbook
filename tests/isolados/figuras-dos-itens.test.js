// As figuras dos itens do inventário (o C145): a wiki serve ao visitante a figura de cada família, e só ela: nada mais da
// pasta do sistema. O service worker guarda a figura aberta, como faz com o mapa.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

const raiz = path.resolve(__dirname, '../..');
const PASTA = '/foundry-sistema/icones/itens/';

test('figuras dos itens: o visitante e o mestre recebem a figura, com o mesmo cache revalidado', async t => {
  const wiki = criarServidorIsolado(t), mestre = await wiki.entrarComoMestre();
  for (const quem of [{}, { cookie: mestre }]) {
    const figura = await wiki.pedir(`${PASTA}pistola-pesada.webp`, quem);
    assert.equal(figura.status, 200);
    assert.equal(figura.headers['content-type'], 'image/webp');
    assert.equal(figura.headers['cache-control'], 'no-cache');
    assert.equal((await wiki.pedir(`${PASTA}pistola-pesada.webp`, { ...quem, headers: { 'If-None-Match': figura.headers.etag } })).status, 304);
  }
});

test('figuras dos itens: o resto da pasta do sistema continua do mestre', async t => {
  const wiki = criarServidorIsolado(t);
  for (const url of [PASTA, `${PASTA}ORIGEM.md`, `${PASTA}../neon/caido.svg`, `${PASTA}%2e%2e/%2e%2e/system.json`, `${PASTA}Pistola.webp`, `${PASTA}x.webp.js`, '/foundry-sistema/system.json', '/foundry-sistema/dados/catalogo.json']) {
    assert.equal((await wiki.pedir(url)).status, 403, url);
  }
  assert.equal((await wiki.pedir(`${PASTA}nao-existe.webp`)).status, 404);
});

test('figuras dos itens: o caminho que o service worker guarda é o que o servidor libera', () => {
  const regra = /const publicItemImage = (\/.*\/);/.exec(fs.readFileSync(path.join(raiz, 'server.js'), 'utf8'));
  const doSw = /const FIGURAS = (\/.*\/);/.exec(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'));
  assert.ok(regra && doSw);
  assert.equal(doSw[1], regra[1]);
  const figuras = fs.readdirSync(path.join(raiz, PASTA)).filter(nome => nome.endsWith('.webp'));
  const expressao = new RegExp(regra[1].slice(1, -1));
  assert.ok(figuras.length > 80 && figuras.every(nome => expressao.test(PASTA + nome)));
});
