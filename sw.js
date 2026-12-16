// Wiki dos jogadores sem internet (a wiki instalada no celular): guarda neste aparelho as regras e o que o mestre
// publicou. Com rede, sempre busca primeiro a versão nova (a wiki muda quando o mestre publica); sem rede, ou com a
// rede travada por mais de 4 segundos, usa a última cópia.
// Guarda os arquivos públicos (os mesmos que qualquer jogador baixa) e, da API, só o que é deste aparelho: quem
// entrou (api/eu) e o que o mestre publicou nas campanhas dele (api/visao). Entrar ou sair apaga essas duas.
// A wiki do mestre e o resto da API passam direto.
// A versão dos arquivos públicos: o server.js troca o 'dev' ao servir este arquivo (veja o publicVersion de lá). Uma
// publicação que muda um deles muda este arquivo, e o navegador instala de novo: a instalação baixa a lista inteira
// outra vez, e ao ativar sai o que não está mais nela. O nome do cache não muda: os tiles do mapa e quem entrou ficam.
const VERSAO_DOS_PUBLICOS = 'dev';
const CACHE = 'fieldbook-jogadores-v17';
const TILE_VERSION = '20261025';
// A lista é a mesma do servidor (o arquivos-publicos.js, a fase 3 da auditoria de 2026-11-16).
importScripts(`/arquivos-publicos.js?v=${VERSAO_DOS_PUBLICOS}`);
const PUBLICOS = self.ARQUIVOS_PUBLICOS.guardados;
const PRIVADOS = ['/api/eu', '/api/visao'];
const TROCA_DE_QUEM = ['/api/entrar', '/api/sair', '/api/sair-de-todos', '/api/mestre/entrar', '/api/mestre/sair', '/api/mestre/sair-de-todos'];
// O mapa, seus tiles visíveis, as fontes e as figuras dos itens entram quando forem abertos, não na instalação.
const MAPA = '/nightcity-map-base.webp';
const TILES = /^\/assets\/nightcity-map\/tiles\/[3-7]\/(?:0|[1-9]\d*)\/(?:0|[1-9]\d*)\.webp$/;
const LIMITE_TILES = 768;
const FONTES = '/cyberpunk-css-main/cyberpunk-css-main/fonts/';
// As figuras dos itens do inventário (o C144): a cópia do aparelho na hora, e a nova por trás.
const FIGURAS = /^\/foundry-sistema\/icones\/itens\/[a-z-]+\.webp$/;
const estatico = url => url.origin === self.location.origin && (url.pathname === MAPA || FIGURAS.test(url.pathname) || TILES.test(url.pathname) || url.pathname.startsWith(FONTES));
const guardavel = url => url.origin === self.location.origin
  && (PUBLICOS.includes(url.pathname) || PRIVADOS.includes(url.pathname) || estatico(url));
// A visão de cada campanha é guardada separada (?campanha=).
const tileVersionado = url => TILES.test(url.pathname) && url.search === `?v=${TILE_VERSION}`;
const chave = url => (PRIVADOS.includes(url.pathname) || tileVersionado(url) ? url.pathname + url.search : url.pathname);
const limparPrivados = () => caches.open(CACHE).then(cache => cache.keys().then(keys => Promise.all(keys.filter(key => PRIVADOS.includes(new URL(key.url).pathname)).map(key => cache.delete(key)))));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PUBLICOS)).then(() => self.skipWaiting()));
});
// Ao ativar: os caches de outras versões saem, e deste sai o arquivo que deixou de ser público (o que não está mais na
// lista nem é da API ou do mapa).
const limparForaDaLista = () => caches.open(CACHE).then(cache => cache.keys().then(keys => Promise.all(keys.filter(key => !guardavel(new URL(key.url))).map(key => cache.delete(key)))));
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(limparForaDaLista).catch(() => null).then(() => self.clients.claim()));
});

const comPrazo = (request, ms = 4000) => Promise.race([fetch(request), new Promise((_, reject) => setTimeout(() => reject(new Error('rede lenta')), ms))]);
// Agrupa as gravações da mesma rajada: enumerar e podar o cache não é trabalho de cada imagem.
// Se outra gravação terminar durante a poda, uma nova rodada mantém o orçamento após a rajada.
let manutencaoTiles = null;
let tilesAlterados = false;
const limitarTiles = cache => {
  tilesAlterados = true;
  if (!manutencaoTiles) manutencaoTiles = (async () => {
    try {
      do {
        await new Promise(resolve => setTimeout(resolve, 40));
        tilesAlterados = false;
        const tiles = (await cache.keys()).filter(key => TILES.test(new URL(key.url).pathname));
        await Promise.all(tiles.slice(0, Math.max(0, tiles.length - LIMITE_TILES)).map(key => cache.delete(key)));
      } while (tilesAlterados);
    } finally { manutencaoTiles = null; }
  })();
  return manutencaoTiles;
};
// A gravação usa uma cópia e nunca segura a resposta da rede. Só os tiles são limitados;
// regras e a visão da campanha continuam guardadas. Cota cheia não impede mostrar a imagem.
const guardarEstatico = async (cache, url, response) => {
  try {
    await cache.put(chave(url), response);
    if (TILES.test(url.pathname)) await limitarTiles(cache);
  } catch { /* cache cheio ou indisponível: o mapa continua vindo da rede */ }
};

const daMesa = (request, url) => {
  const mesa = endereco => endereco.origin === self.location.origin && /^\/(?:api\/)?mesa(?:[./-]|$)/.test(endereco.pathname);
  if (mesa(url)) return true;
  if (request.mode === 'navigate' || !request.referrer || estatico(url)) return false;
  try { return mesa(new URL(request.referrer)); } catch { return false; }
};
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method === 'POST' && url.origin === self.location.origin && TROCA_DE_QUEM.includes(url.pathname)) { event.waitUntil(limparPrivados()); return; }
  if (request.method !== 'GET') return;
  // Abrir a wiki sem rede: a página dos jogadores guardada. Aqui não há prazo (numa rede lenta o mestre cairia na
  // visão dos jogadores), e a resposta da raiz não é guardada (para o mestre ela é a wiki do mestre).
  // A mesa da wiki (/mesa) é ao vivo: sem rede não há mesa, e a página e o que ela pede vêm sempre do servidor (as regras
  // guardadas de ontem não servem). Nem a página dos jogadores entra no lugar dela.
  if (daMesa(request, url)) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/jogadores.html')));
    return;
  }
  // Tiles da versão conhecida são imutáveis: uma cópia local basta, sem revalidação por imagem.
  // O mapa base, as fontes e tiles sem versão conhecida continuam atualizando por trás.
  // A primeira visita espera a rede, mas a exibição não espera gravação ou limpeza do cache.
  if (estatico(url)) {
    const cache = caches.open(CACHE).catch(() => null);
    const cached = cache.then(store => store ? store.match(chave(url)).catch(() => null) : null);
    const fresh = cached.then(previous => {
      if (previous && tileVersionado(url)) return null;
      return fetch(request).then(response => ({ response, copy: response.ok ? response.clone() : null }));
    });
    // Registra a vida do trabalho durante o próprio evento; nenhum waitUntil depende de um await anterior.
    event.waitUntil(Promise.all([cache, fresh]).then(([store, result]) => {
      if (store && result?.copy) return guardarEstatico(store, url, result.copy);
    }).catch(() => null));
    event.respondWith(cached.then(previous => previous || fresh.then(result => result.response)));
    return;
  }
  if (!guardavel(url)) return;
  // Os 4 segundos só valem com a cópia guardada: sem ela (a primeira visita, logo depois de entrar), espera a rede o tempo
  // que for. O erro de rede, ali, fazia a wiki abrir como visitante com o jogador logado, num 4G fraco (a auditoria de
  // 2026-11-16).
  event.respondWith(caches.match(chave(url)).catch(() => null).then(guardada => (guardada ? comPrazo(request) : fetch(request)).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(chave(url), copy)).catch(() => {});
    }
    return response;
  }).catch(() => guardada || Response.error())));
});
