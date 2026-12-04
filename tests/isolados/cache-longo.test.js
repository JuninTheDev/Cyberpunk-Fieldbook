// O cache longo dos scripts e do CSS (a fase 4 da reestruturação de UX, 2026-12-04): as páginas saem com "?v=<versão>"
// em cada script e CSS local; com a versão certa, o arquivo fica um ano no navegador ("immutable"); sem ela, ou com uma
// versão velha, continua conferido a cada abertura. O do mestre nunca é "public". Servidor real em memória.
const assert = require('node:assert/strict');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

const versaoNaPagina = (html, arquivo) => (html.match(new RegExp(`(?:src|href)="${arquivo.replace(/[.]/g, '\\.')}\\?v=([0-9a-z]+-[0-9a-z]+)"`)) || [])[1];

test('a página dos jogadores leva a versão de cada script e CSS, e o arquivo com a versão certa fica um ano em cache', async t => {
  const wiki = criarServidorIsolado(t);
  const pagina = await wiki.pedir('/jogadores.html');
  assert.equal(pagina.status, 200);
  for (const arquivo of ['tokens.css', 'wiki.css', 'netwire.css', 'criador.js', 'popup.js']) {
    const versao = versaoNaPagina(pagina.text, arquivo);
    assert.ok(versao, `${arquivo} sem versão na página`);
    const certo = await wiki.pedir(`/${arquivo}?v=${versao}`);
    assert.equal(certo.status, 200, arquivo);
    assert.equal(certo.headers['cache-control'], 'public, max-age=31536000, immutable', arquivo);
    assert.equal((await wiki.pedir(`/${arquivo}`)).headers['cache-control'], 'no-cache', `${arquivo} sem versão`);
    assert.equal((await wiki.pedir(`/${arquivo}?v=0-0`)).headers['cache-control'], 'no-cache', `${arquivo} com versão velha`);
  }
  // A página em si nunca fica em cache longo, e o ETag dela segue o que sai (com as versões), não o arquivo.
  assert.equal(pagina.headers['cache-control'], 'no-cache');
  assert.ok(pagina.headers.etag);
  assert.equal(Number(pagina.headers['content-length']), Buffer.byteLength(pagina.text));
  assert.equal((await wiki.pedir('/jogadores.html', { headers: { 'If-None-Match': pagina.headers.etag } })).status, 304);
});

test('o script só do mestre, com a versão certa, fica em cache só no navegador dele ("private"), nunca no do túnel', async t => {
  const wiki = criarServidorIsolado(t);
  const mestre = await wiki.entrarComoMestre();
  const pagina = await wiki.pedir('/index.html', { cookie: mestre });
  assert.equal(pagina.headers['cache-control'], 'private, no-store');
  const versao = versaoNaPagina(pagina.text, 'campanhas-painel.js');
  assert.ok(versao, 'campanhas-painel.js sem versão na página do mestre');
  const doMestre = await wiki.pedir(`/campanhas-painel.js?v=${versao}`, { cookie: mestre });
  assert.equal(doMestre.status, 200);
  assert.equal(doMestre.headers['cache-control'], 'private, max-age=31536000, immutable');
  // O visitante continua sem acesso, com ou sem a versão.
  assert.equal((await wiki.pedir(`/campanhas-painel.js?v=${versao}`)).status, 403);
  // A regra, que os jogadores também baixam, sai "public" na página do mestre também.
  const regras = versaoNaPagina(pagina.text, 'system-rules.js');
  assert.equal((await wiki.pedir(`/system-rules.js?v=${regras}`)).headers['cache-control'], 'public, max-age=31536000, immutable');
});
