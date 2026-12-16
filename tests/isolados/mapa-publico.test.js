// O mapa-base é público; os pins do mestre e os dados da campanha continuam protegidos pela API.
// Servidor real em memória e service worker em vm: sem navegador, portas ou acesso à rede.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

const raiz = path.resolve(__dirname, '../..');
const TILE = '/assets/nightcity-map/tiles/3/0/0.webp';
const FONTE_SW = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');

test('mapa público: renderer e tiles WebP são acessíveis ao visitante e ao mestre com mesmo ETag e cache revalidado', async t => {
  const wiki = criarServidorIsolado(t), mestre = await wiki.entrarComoMestre();
  for (const arquivo of ['/nightcity-map.js', TILE]) {
    const visitante = await wiki.pedir(arquivo), gm = await wiki.pedir(arquivo, { cookie: mestre });
    assert.equal(visitante.status, 200, arquivo); assert.equal(gm.status, 200, arquivo);
    assert.equal(visitante.headers['cache-control'], 'no-cache'); assert.equal(gm.headers['cache-control'], 'no-cache');
    assert.ok(visitante.headers.etag); assert.equal(visitante.headers.etag, gm.headers.etag);
    assert.equal(visitante.text, gm.text);
    assert.match(visitante.headers['content-type'], arquivo.endsWith('.webp') ? /^image\/webp$/ : /javascript/);
    const confirmado = await wiki.pedir(arquivo, { headers: { 'If-None-Match': visitante.headers.etag } });
    assert.equal(confirmado.status, 304); assert.equal(confirmado.text, '');
    assert.equal(confirmado.headers['cache-control'], 'no-cache'); assert.equal(confirmado.headers.etag, visitante.headers.etag);
  }
});

test('mapa público: HEAD não envia o tile, todos os zooms locais servem e coordenada inexistente retorna 404', async t => {
  const wiki = criarServidorIsolado(t);
  const cabecalho = await wiki.pedir(TILE, { method: 'HEAD' });
  assert.equal(cabecalho.status, 200); assert.equal(cabecalho.text, '');
  assert.equal(Number(cabecalho.headers['content-length']), fs.statSync(path.join(raiz, TILE)).size);
  for (const z of [3, 4, 5, 6, 7]) assert.equal((await wiki.pedir(`/assets/nightcity-map/tiles/${z}/0/0.webp`)).status, 200);
  const ausente = await wiki.pedir('/assets/nightcity-map/tiles/7/9999/9999.webp');
  assert.equal(ausente.status, 404); assert.equal(ausente.headers.etag, undefined);
  assert.equal((await wiki.pedir(TILE, { method: 'POST' })).status, 405);
});

test('mapa público: só a edição explícita dos tiles ganha cache longo, sem ampliar o acesso público', async t => {
  const wiki = criarServidorIsolado(t);
  const arquivo = TILE + '?v=20261025', resposta = await wiki.pedir(arquivo);
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers['cache-control'], 'public, max-age=31536000, immutable');
  const confirmado = await wiki.pedir(arquivo, { headers: { 'If-None-Match': resposta.headers.etag } });
  assert.equal(confirmado.status, 304);
  assert.equal(confirmado.headers['cache-control'], resposta.headers['cache-control']);
  for (const sufixo of ['', '?v=outra-edicao', '?v=20261025&outro=1']) {
    assert.equal((await wiki.pedir(TILE + sufixo)).headers['cache-control'], 'no-cache');
  }
  assert.equal((await wiki.pedir('/nightcity-map.js?v=20261025')).headers['cache-control'], 'no-cache');
  for (const privado of ['/campaign-map.js', '/nightcity-map-reference.webp']) {
    assert.equal((await wiki.pedir(privado + '?v=20261025')).status, 403);
  }
});

test('mapa público: somente caminho numérico de tile é liberado; pasta, outras extensões e escapes não expõem arquivos do mestre', async t => {
  const wiki = criarServidorIsolado(t);
  for (const url of [
    '/assets/nightcity-map/', '/assets/nightcity-map/tiles/', '/assets/nightcity-map/map_config.js',
    '/assets/nightcity-map/tiles/2/0/0.webp', '/assets/nightcity-map/tiles/8/0/0.webp',
    '/assets/nightcity-map/tiles/3/-1/0.webp', '/assets/nightcity-map/tiles/3/00/0.webp',
    '/assets/nightcity-map/tiles/3/0/a.webp', '/assets/nightcity-map/tiles/3/0/0.png',
    '/assets/nightcity-map/tiles/3/0/0.webp/index.html',
    '/assets/nightcity-map/tiles/3/0/..%5c..%5c..%5c..%5c..%5cindex.html',
    '/assets/nightcity-map/tiles/3/0/..%2f..%2f..%2f..%2f..%2fcampaign-map.js',
    '/index.html', '/campaign-map.js', '/jogadores-mestre.json', '/nightcity-map-reference.webp', '/server.js'
  ]) assert.equal((await wiki.pedir(url)).status, 403, url);
  const mestre = await wiki.entrarComoMestre(), index = await wiki.pedir('/index.html', { cookie: mestre });
  assert.equal(index.status, 200); assert.equal(index.headers['cache-control'], 'private, no-store');
  assert.equal((await wiki.pedir('/index.html', { headers: { 'If-None-Match': index.headers.etag || 'qualquer' } })).status, 403);
});

function serviceWorker() {
  const origem = 'https://wiki.example', ouvintes = new Map(), stores = new Map();
  // esperaDaRede: uma promessa que a rede de mentira espera antes de responder (a rede lenta); escala: os prazos do
  // service worker (o setTimeout dele) multiplicados, para a rede lenta não precisar de segundos de verdade.
  const e = { rede: true, fetches: [], precache: [], respostas: new Map(), stores, falharGravacao: false, adiarGravacao: null,
    falharCache: false, gravacoes: 0, listagens: 0, skipWaiting: 0, claim: 0, esperaDaRede: null, escala: 1 };
  const endereco = pedido => new URL(typeof pedido === 'string' ? pedido : pedido.url, origem).href;
  const cacheDe = nome => {
    if (!stores.has(nome)) {
      const respostas = new Map();
      stores.set(nome, {
        respostas,
        match: async pedido => respostas.get(endereco(pedido))?.clone(),
        put: async (pedido, resposta) => {
          e.gravacoes++;
          if (e.adiarGravacao) await e.adiarGravacao;
          if (e.falharGravacao) throw new Error('Quota excedida');
          respostas.delete(endereco(pedido));
          respostas.set(endereco(pedido), resposta.clone());
        },
        keys: async () => { e.listagens++; return [...respostas.keys()].map(url => new Request(url)); },
        delete: async pedido => respostas.delete(endereco(pedido)),
        addAll: async urls => {
          e.precache.push(...urls);
          for (const url of urls) respostas.set(endereco(url), new Response('precache ' + url));
        }
      });
    }
    return stores.get(nome);
  };
  const caches = {
    open: async nome => { if (e.falharCache) throw new Error('Cache indisponível'); return cacheDe(nome); },
    keys: async () => [...stores.keys()], delete: async nome => stores.delete(nome),
    match: async pedido => {
      for (const cache of stores.values()) { const r = await cache.match(pedido); if (r) return r; }
      return undefined;
    }
  };
  // O importScripts do service worker: roda o arquivo do repositório (a lista dos públicos) no mesmo contexto.
  e.importados = [];
  const importScripts = (...urls) => {
    for (const url of urls) {
      e.importados.push(url);
      vm.runInContext(fs.readFileSync(path.join(raiz, new URL(url, origem).pathname), 'utf8'), contexto);
    }
  };
  const contexto = vm.createContext({
    self: { location: { origin: origem }, addEventListener: (nome, ouvir) => ouvintes.set(nome, ouvir),
      skipWaiting: async () => { e.skipWaiting++; }, clients: { claim: async () => { e.claim++; } } },
    importScripts, caches, URL, Response, setTimeout: (fn, ms, ...args) => setTimeout(fn, ms * e.escala, ...args), clearTimeout,
    fetch: async pedido => {
      const url = endereco(pedido); e.fetches.push(url);
      if (e.esperaDaRede) await e.esperaDaRede;
      if (!e.rede) throw new Error('Sem internet');
      const resposta = e.respostas.get(url);
      return resposta ? resposta.clone() : new Response('rede ' + new URL(url).pathname, { headers: { 'Content-Type': 'image/webp' } });
    }
  });
  vm.runInContext(FONTE_SW, contexto, { filename: 'sw.js' });
  e.evento = async nome => {
    const pendentes = []; ouvintes.get(nome)({ waitUntil: p => pendentes.push(p) });
    await Promise.all(pendentes);
  };
  e.iniciarPedido = (url, { method = 'GET', mode = 'cors', referrer = '' } = {}) => {
    const pendentes = []; let resposta, ativo = true;
    ouvintes.get('fetch')({ request: { url: endereco(url), method, mode, referrer: referrer && endereco(referrer) },
      waitUntil: p => { assert.equal(ativo, true, 'waitUntil deve ser registrado durante o evento'); pendentes.push(p); },
      respondWith: p => { resposta = p; } });
    ativo = false;
    return { resposta: resposta || Promise.resolve(null), concluido: Promise.all(pendentes) };
  };
  e.pedir = async (url, options) => {
    const pedido = e.iniciarPedido(url, options), recebida = await pedido.resposta;
    await pedido.concluido;
    return recebida;
  };
  e.cache = () => [...stores.values()][0];
  e.caminhos = async () => (await e.cache().keys()).map(k => new URL(k.url).pathname + new URL(k.url).search);
  return e;
}

test('mapa offline: instalação guarda só renderer leve, nunca baixa os tiles; atualização remove cache antigo', async () => {
  const e = serviceWorker(); e.stores.set('fieldbook-jogadores-v16', {});
  await e.evento('install'); await e.evento('activate');
  assert.ok(e.precache.includes('/nightcity-map.js'));
  // O arquivo comum dos nomes (as duas wikis carregam) vai junto; a base da campanha, que é do mestre, não.
  assert.ok(e.precache.includes('/wiki-nomes.js')); assert.equal(e.precache.includes('/campanha-base.js'), false);
  assert.equal(e.precache.some(url => url.startsWith('/assets/nightcity-map/tiles/')), false);
  assert.equal(e.precache.includes('/index.html'), false); assert.equal(e.precache.includes('/campaign-map.js'), false);
  assert.equal(e.fetches.length, 0); assert.equal(e.skipWaiting, 1); assert.equal(e.claim, 1);
  assert.equal(e.stores.has('fieldbook-jogadores-v16'), false); assert.equal(e.stores.size, 1);
  assert.ok(e.stores.has('fieldbook-jogadores-v17'));
});

test('mapa offline: tile versionado é cache-first, funciona sem rede e não inventa regiões ainda não visitadas', async () => {
  const tile = TILE + '?v=20261025', e = serviceWorker(), primeira = await e.pedir(tile);
  assert.equal(await primeira.text(), 'rede ' + TILE);
  assert.deepEqual(await e.caminhos(), [tile]);
  e.respostas.set('https://wiki.example' + tile, new Response('não precisa buscar'));
  assert.equal(await (await e.pedir(tile)).text(), 'rede ' + TILE);
  assert.equal(e.fetches.length, 1, 'Uma segunda visita não revalida o tile conhecido');
  e.rede = false;
  assert.equal(await (await e.pedir(tile)).text(), 'rede ' + TILE);
  assert.equal(e.fetches.length, 1);
  await assert.rejects(e.pedir('/assets/nightcity-map/tiles/3/0/1.webp?v=20261025'), /Sem internet/);
  assert.deepEqual(await e.caminhos(), [tile]);
});

test('mapa offline: somente a versão exata usa chave própria; tiles legados, desconhecidos, mapa base e fontes continuam SWR', async () => {
  for (const arquivo of [TILE, TILE + '?v=20261024', TILE + '?v=20261025&extra=1', '/nightcity-map-base.webp',
    '/cyberpunk-css-main/cyberpunk-css-main/fonts/Oxanium.woff2']) {
    const e = serviceWorker(), pathname = new URL(arquivo, 'https://wiki.example').pathname;
    await e.pedir(arquivo);
    e.respostas.set('https://wiki.example' + arquivo, new Response('atualizado'));
    assert.equal(await (await e.pedir(arquivo)).text(), 'rede ' + pathname);
    assert.equal(await (await e.pedir(arquivo)).text(), 'atualizado');
    assert.equal(e.fetches.length, 3, arquivo);
    assert.deepEqual(await e.caminhos(), [pathname]);
    e.respostas.set('https://wiki.example' + arquivo, new Response('ausente', { status: 404 }));
    assert.equal(await (await e.pedir(arquivo)).text(), 'atualizado');
    e.rede = false; assert.equal(await (await e.pedir(arquivo)).text(), 'atualizado');
  }
});

test('mapa offline: versões desconhecidas não substituem nem satisfazem a cópia versionada conhecida', async () => {
  const e = serviceWorker(), atual = TILE + '?v=20261025', antiga = TILE + '?v=20261024';
  e.respostas.set('https://wiki.example' + antiga, new Response('versão antiga'));
  await e.pedir(antiga);
  e.respostas.set('https://wiki.example' + atual, new Response('versão atual'));
  assert.equal(await (await e.pedir(atual)).text(), 'versão atual');
  e.respostas.set('https://wiki.example' + antiga, new Response('antiga alterada'));
  await e.pedir(antiga);
  e.rede = false;
  assert.equal(await (await e.pedir(atual)).text(), 'versão atual');
  assert.deepEqual(await e.caminhos(), [atual, TILE]);
});

test('mapa offline: exibe a rede antes de gravar ou podar e espera o trabalho em segundo plano com waitUntil síncrono', async () => {
  for (const arquivo of [TILE + '?v=20261025', '/nightcity-map-base.webp', '/cyberpunk-css-main/cyberpunk-css-main/fonts/Oxanium.woff2']) {
    const e = serviceWorker(); let liberar;
    e.adiarGravacao = new Promise(resolve => { liberar = resolve; });
    const pedido = e.iniciarPedido(arquivo); let terminou = false;
    pedido.concluido.then(() => { terminou = true; });
    try {
      const resultado = await Promise.race([pedido.resposta.then(response => ({ response })),
        new Promise(resolve => setTimeout(() => resolve({ atrasou: true }), 100))]);
      assert.equal(resultado.atrasou, undefined, 'A imagem não pode esperar CacheStorage.put');
      assert.equal(resultado.response.status, 200);
      assert.equal(await resultado.response.text(), 'rede ' + new URL(arquivo, 'https://wiki.example').pathname);
      assert.equal(terminou, false, 'O trabalho de persistência deve manter o evento vivo');
      assert.equal(e.gravacoes, 1); assert.equal(e.listagens, 0);
    } finally { liberar(); await pedido.concluido; }
    assert.equal(terminou, true);
    assert.equal((await e.caminhos()).length, 1);
  }
});

test('mapa offline: 404 sem cópia e cota de armazenamento excedida não são guardados nem impedem exibir a resposta da rede', async () => {
  const e = serviceWorker(), tile = TILE + '?v=20261025';
  e.respostas.set('https://wiki.example' + tile, new Response('ausente', { status: 404 }));
  assert.equal((await e.pedir(tile)).status, 404); assert.deepEqual(await e.caminhos(), []);
  e.respostas.delete('https://wiki.example' + tile); e.falharGravacao = true;
  assert.equal(await (await e.pedir(tile)).text(), 'rede ' + TILE); assert.deepEqual(await e.caminhos(), []);
  const indisponivel = serviceWorker(); indisponivel.falharCache = true;
  assert.equal(await (await indisponivel.pedir(tile)).text(), 'rede ' + TILE);
});

test('mapa offline: uma visão de 581 tiles cabe inteira, sem rede na revisita e com manutenção em lote', async () => {
  const e = serviceWorker(), tile = i => `/assets/nightcity-map/tiles/7/${Math.floor(i / 108)}/${i % 108}.webp?v=20261025`;
  await Promise.all(Array.from({ length: 581 }, (_, i) => e.pedir(tile(i))));
  assert.equal(e.gravacoes, 581);
  assert.ok(e.listagens <= 3, `A rajada não pode enumerar o cache por imagem: ${e.listagens}`);
  assert.equal((await e.caminhos()).length, 581);
  e.rede = false;
  await Promise.all(Array.from({ length: 581 }, (_, i) => e.pedir(tile(i))));
  assert.equal(e.fetches.length, 581);
});

test('mapa offline: orçamento de 768 tiles preserva regras, visões privadas por campanha e a saída da conta', async () => {
  const e = serviceWorker(); await e.evento('install');
  await e.cache().put('/api/eu', new Response('identidade'));
  await e.cache().put('/api/visao?campanha=morana', new Response('somente publicado'));
  const tile = i => `/assets/nightcity-map/tiles/7/${Math.floor(i / 108)}/${i % 108}.webp?v=20261025`;
  await Promise.all(Array.from({ length: 780 }, (_, i) => e.pedir(tile(i))));
  const caminhos = await e.caminhos(), tiles = caminhos.filter(p => p.startsWith('/assets/nightcity-map/tiles/'));
  assert.equal(tiles.length, 768); assert.equal(tiles.includes(tile(0)), false); assert.equal(tiles.includes(tile(779)), true);
  assert.ok(caminhos.includes('/system-rules.js')); assert.ok(caminhos.includes('/api/eu')); assert.ok(caminhos.includes('/api/visao?campanha=morana'));
  await e.pedir('/api/sair', { method: 'POST' });
  const depois = await e.caminhos();
  assert.equal(depois.some(p => p.startsWith('/api/')), false); assert.equal(depois.filter(p => p.startsWith('/assets/nightcity-map/tiles/')).length, 768);
});

test('mapa offline: caminhos privados, vizinhos dos tiles e outro domínio passam direto sem cache', async () => {
  const e = serviceWorker();
  for (const url of ['/index.html', '/campaign-map.js', '/nightcity-map-reference.webp', '/jogadores-mestre.json',
    '/api/campanhas', '/api/night-city', '/assets/nightcity-map/map_config.js', '/assets/nightcity-map/tiles/8/0/0.webp',
    '/assets/nightcity-map/tiles/3/0/index.html', 'https://outro.example' + TILE]) assert.equal(await e.pedir(url), null, url);
  assert.equal(e.stores.size, 0); assert.equal(e.fetches.length, 0);
  assert.ok(await e.pedir('/index.html', { mode: 'navigate' }));
  assert.equal(e.stores.size, 0);
});

test('rede lenta (a auditoria de 2026-11-16): sem a cópia guardada, o api/eu espera a rede, sem o erro dos 4 s; com a cópia, a rede tem os 4 s e depois vale a cópia', async () => {
  const e = serviceWorker();
  e.escala = 0.01; // os 4 s do prazo viram 40 ms
  e.respostas.set('https://wiki.example/api/eu', new Response('{"papel":"jogador"}'));
  let soltar;
  e.esperaDaRede = new Promise(resolve => { soltar = resolve; });
  setTimeout(() => soltar(), 200); // a rede responde depois do prazo
  const primeira = await e.pedir('/api/eu');
  assert.equal(primeira.type === 'error', false, 'sem cópia, não devolve o erro de rede');
  assert.equal(await primeira.text(), '{"papel":"jogador"}');
  // Com a cópia guardada (a resposta da primeira), a rede lenta perde para ela.
  e.respostas.set('https://wiki.example/api/eu', new Response('{"papel":"novo"}'));
  e.esperaDaRede = new Promise(resolve => setTimeout(resolve, 200));
  const segunda = await e.pedir('/api/eu');
  assert.equal(await segunda.text(), '{"papel":"jogador"}', 'a cópia, depois dos 4 s');
  // Sem rede e sem cópia: o erro de rede (não há o que mostrar).
  e.esperaDaRede = null; e.rede = false;
  assert.equal((await e.pedir('/api/visao?campanha=outra')).type, 'error');
});

// A lista única e a versão (a fase 3 da auditoria de 2026-11-16): o servidor e o service worker leem o mesmo
// arquivos-publicos.js, e o sw.js sai com a versão dos arquivos que ele guarda.
const PUBLICOS = require('../../arquivos-publicos.js');

test('a lista única: o visitante baixa tudo o que ela tem, e o service worker guarda exatamente os "guardados"', async t => {
  const wiki = criarServidorIsolado(t);
  for (const arquivo of [...PUBLICOS.guardados, ...PUBLICOS.servidos]) assert.equal((await wiki.pedir(arquivo, { method: 'HEAD' })).status, 200, arquivo);
  assert.equal((await wiki.pedir('/campanha-base.js', { method: 'HEAD' })).status, 403, 'fora da lista, só o mestre');
  const e = serviceWorker();
  await e.evento('install');
  assert.deepEqual(e.importados, ['/arquivos-publicos.js?v=dev']);
  assert.deepEqual(e.precache, PUBLICOS.guardados);
});

// Os módulos do sistema que a ficha da wiki importa (a grade do C110, a prontidão do C134, a troca do C127) e o que eles
// importam: todos na lista. Fora dela, o jogador recebe 403 e a grade inteira não carrega (os módulos vêm juntos); o
// mestre, que baixa tudo, não vê o problema, nem o G4, que abre a ficha como mestre.
test('os módulos que a ficha da wiki importa (e os que eles importam) estão na lista', () => {
  const raiz = path.join(__dirname, '..', '..');
  const criador = fs.readFileSync(path.join(raiz, 'criador.js'), 'utf8');
  const pasta = '/foundry-sistema/scripts/compartilhado/';
  const diretos = [...criador.matchAll(/\$\{pasta\}([\w-]+\.mjs)/g), ...criador.matchAll(/'foundry-sistema\/scripts\/compartilhado\/([\w-]+\.mjs)'/g)].map(m => pasta + m[1]);
  assert.ok(diretos.includes(pasta + 'prontidao.mjs') && diretos.includes(pasta + 'grade-ui.mjs') && diretos.includes(pasta + 'regras-troca.mjs'), diretos.join(', '));
  const vistos = new Set();
  const visitar = arquivo => {
    if (vistos.has(arquivo)) return;
    vistos.add(arquivo);
    const texto = fs.readFileSync(path.join(raiz, arquivo), 'utf8');
    for (const m of texto.matchAll(/\bfrom\s+'(\.\/[\w-]+\.mjs)'/g)) visitar(path.posix.join(path.posix.dirname(arquivo), m[1]));
  };
  diretos.forEach(visitar);
  for (const arquivo of vistos) assert.ok(PUBLICOS.guardados.includes(arquivo), `${arquivo} fora do arquivos-publicos.js`);
});

test('o sw.js sai com a versão dos arquivos públicos (o tamanho e a hora de cada um), com ETag e 304', async t => {
  const crypto = require('node:crypto');
  const wiki = criarServidorIsolado(t);
  const sw = await wiki.pedir('/sw.js');
  assert.equal(sw.status, 200);
  assert.match(sw.headers['content-type'], /javascript/); assert.equal(sw.headers['cache-control'], 'no-cache');
  const partes = [...PUBLICOS.guardados, '/arquivos-publicos.js', '/sw.js'].map(arquivo => {
    const s = fs.statSync(path.join(raiz, arquivo)); return `${arquivo}:${s.size}:${Math.round(s.mtimeMs)}`;
  });
  const versao = crypto.createHash('sha256').update(partes.join('\n')).digest('hex').slice(0, 16);
  // Só a linha da versão muda; o resto é o arquivo.
  assert.equal(sw.text, FONTE_SW.replace("const VERSAO_DOS_PUBLICOS = 'dev';", `const VERSAO_DOS_PUBLICOS = '${versao}';`));
  assert.notEqual(sw.text, FONTE_SW);
  const confirmado = await wiki.pedir('/sw.js', { headers: { 'If-None-Match': sw.headers.etag } });
  assert.equal(confirmado.status, 304); assert.equal(confirmado.text, '');
  const head = await wiki.pedir('/sw.js', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.text, '');
});

test('ao ativar, sai do cache o arquivo que deixou de ser público; os da lista, a API deste aparelho e o mapa ficam', async () => {
  const e = serviceWorker();
  await e.pedir(TILE + '?v=20261025');
  const cache = e.cache();
  for (const url of ['/arquivo-que-saiu.js', '/system-rules.js', '/api/eu']) await cache.put(url, new Response('antigo ' + url));
  await e.evento('install'); await e.evento('activate');
  const caminhos = await e.caminhos();
  assert.equal(caminhos.includes('/arquivo-que-saiu.js'), false);
  for (const fica of ['/system-rules.js', '/api/eu', TILE + '?v=20261025']) assert.ok(caminhos.includes(fica), fica);
  assert.equal(await (await cache.match('/system-rules.js')).text(), 'precache /system-rules.js', 'a instalação baixou de novo');
});

test('o service worker não entra na mesa da wiki: nem a página, nem a API, nem as regras que ela pede', async () => {
  const e = serviceWorker(); await e.evento('install');
  e.rede = false;
  assert.equal(await e.pedir('/mesa?campanha=abc', { mode: 'navigate' }), null, 'sem rede, a página dos jogadores não entra no lugar da mesa');
  for (const caminho of ['/mesa.js', '/mesa-entrada.js', '/mesa.css', '/api/mesa/estado?campanha=abc', '/api/mesa/eventos?campanha=abc']) assert.equal(await e.pedir(caminho), null, caminho);
  assert.equal(await e.pedir('/system-rules.js', { referrer: '/mesa?campanha=abc' }), null, 'as regras da mesa vêm do servidor');
  assert.ok(await e.pedir('/system-rules.js', { referrer: '/jogadores.html' }), 'as da wiki continuam guardadas');
  assert.ok(await e.pedir('/', { mode: 'navigate' }), 'a wiki abre sem rede');
});
