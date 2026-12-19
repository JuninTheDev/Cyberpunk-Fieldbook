// A onda 1 da rodada 2 do visual da mesa (2026-12-19): a mesa de duas campanhas aberta ao mesmo tempo, uma em cada aba
// do navegador, sem uma atrapalhar a outra. O mestre com duas abas no mesmo Edge (o mesmo perfil: o localStorage e o
// BroadcastChannel são os mesmos) e uma jogadora noutro.
// - A campanha e a aba da barra são de cada aba do navegador: recarregar, ou abrir /mesa sem nada, volta à campanha da
//   aba, mesmo com a outra aberta por último.
// - O título da aba e a pastilha dizem a campanha ("NOME › cena"), só para quem joga em duas ou mais.
// - O menu lista as mesas: a desta aba marcada, as outras com o Abrir aqui e o ↗ (noutra aba).
// - O som toca numa aba só: a outra fica no volume zero, com "♪ tocando em: … · Tocar aqui"; o clique troca a dona; a
//   dona que fecha passa o som à outra.
// Servidor próprio (modo hospedado), pasta de dados só deste cenário; o mestre em localhost, a Ana em 127.0.0.1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');
const { abrirEdge } = require('../lib/edge');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8783;
  const portaDoMestre = 9372;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const saida = path.join(__dirname, '..', '.saida');
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-r2-onda1-'));
  const js = valor => JSON.stringify(valor);
  const json = { 'Content-Type': 'application/json' };
  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ate = async (pagina, expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await esperar(150)) { try { if (await pagina.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const tela = (pagina, width, height) => pagina.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const aoVivo = (pagina, ms = 12000) => ate(pagina, `document.querySelector('#ligacao')?.textContent === 'ao vivo' && !!window.Mesa?.S.conexao && !!Mesa.S.campanhaInfo`, ms);
  const ir = async (pagina, url) => { await pagina.send('Page.navigate', { url }); await esperar(300); return aoVivo(pagina); };
  // Uma segunda aba no Edge do mestre, pela porta de depuração dele.
  async function outraAba(url) {
    const alvo = await (await fetch(`http://127.0.0.1:${portaDoMestre}/json/new?${url}`, { method: 'PUT' })).json();
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let id = 0;
    const pendentes = {};
    ws.onmessage = event => { const mensagem = JSON.parse(event.data); if (mensagem.id && pendentes[mensagem.id]) { pendentes[mensagem.id](mensagem); delete pendentes[mensagem.id]; } };
    const send = (method, params = {}) => new Promise(resolve => { const i = ++id; pendentes[i] = resolve; ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async expression => {
      const resposta = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      const detalhe = resposta.result?.exceptionDetails;
      if (detalhe) throw new Error(detalhe.exception?.description?.split('\n')[0] || detalhe.text);
      return resposta.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    const fechar = async () => {
      try { await fetch(`http://127.0.0.1:${portaDoMestre}/json/close/${alvo.id}`); } catch { /* já fechada */ }
      try { ws.close(); } catch { /* já fechado */ }
    };
    return { send, evaluate, fechar };
  }

  let servidor = null;
  let abaA = null;
  let abaB = null;
  try {
    servidor = await subir(porta, { HOST: '127.0.0.1', MODO: 'hospedado', GM_KEY: SENHA, DADOS: dados });
    const entrada = await fetch(`${doMestre}/api/mestre/entrar`, { method: 'POST', headers: json, body: js({ senha: SENHA }) });
    const cookie = (entrada.headers.get('set-cookie') || '').split(';')[0];
    const api = async (caminho, method = 'GET', body, tipo) => {
      const resposta = await fetch(doMestre + caminho, { method, headers: { 'Content-Type': tipo || 'application/json', cookie }, ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? body : js(body) }) });
      const dado = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(`${method} ${caminho}: ${resposta.status} ${dado.erro || ''}`);
      return dado;
    };

    // ---------------- Duas campanhas, cada uma com a sua cena e a sua música ----------------
    const { campanha: { id: f9 } } = await api('/api/campanhas', 'POST', { nome: 'Fundição 9' });
    for (const id of ['morana', f9]) await api(`/api/campanhas/${id}`, 'PUT', { mesa: 'wiki' });
    const op = (campanha, tipo, mais) => api(`/api/mesa/op?campanha=${campanha}`, 'POST', { tipo, ...mais });
    for (const [campanha, nome] of [['morana', 'Beco atrás do clube'], [f9, 'Doca 7']]) {
      const { resultado: { cena } } = await op(campanha, 'cena.criar', { nome, largura: 2000, altura: 1400, grade: { tamanho: 100 } });
      await op(campanha, 'cena.ativar', { cena });
    }
    const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, 0, 0, 0, 10]), Buffer.alloc(2000, 0x55)]);
    const musicaDe = async campanha => {
      const { midia } = await api(`/api/mesa/midia?campanha=${campanha}`, 'POST', MP3, 'audio/mpeg');
      const { resultado: { playlist } } = await op(campanha, 'audio.playlist.criar', { nome: 'Trilha' });
      const { resultado: { faixas } } = await op(campanha, 'audio.faixa.criar', { playlist, faixas: [{ midia, nome: `Trilha de ${campanha === 'morana' ? 'Morana' : 'F9'}`, repetir: true }] });
      return faixas[0];
    };
    const musicaMorana = await musicaDe('morana');
    const musicaF9 = await musicaDe(f9);
    const { conta: ana } = await api('/api/contas', 'POST', { nome: 'Ana', campanhas: ['morana'] });

    // O mestre: a aba A na Morana; depois a aba B na Fundição 9 (a última aberta: o padrão de uma aba nova).
    abaA = await abrirEdge({ porta: portaDoMestre, saida, prefixo: 'mesa-r2-onda1-' });
    await tela(abaA, 1366, 768);
    await abaA.send('Page.navigate', { url: `${doMestre}/mestre` });
    await ate(abaA, `!!document.getElementById('senha')`);
    await abaA.evaluate(`(() => { document.getElementById('senha').value = ${js(SENHA)}; document.getElementById('login').requestSubmit(); })()`);
    await ate(abaA, `!!document.querySelector('#side-status')`, 15000);
    const vivaA = await ir(abaA, `${doMestre}/mesa?campanha=morana`);
    abaB = await outraAba(`${doMestre}/mesa?campanha=${f9}`);
    await tela(abaB, 1366, 768);
    const vivaB = await aoVivo(abaB);

    // ---------------- 1. A campanha de cada aba ----------------
    await r.passo('cada aba fica com a sua campanha: o título, a pastilha e o /mesa sem nada voltam à da aba', async () => {
      if (!vivaA || !vivaB) return [false, `ao vivo: A ${vivaA}, B ${vivaB}`];
      const ver = pagina => pagina.evaluate(`({ campanha: Mesa.S.campanha, nome: Mesa.S.campanhaInfo.nome, titulo: document.title, pastilha: document.querySelector('#pastilha-campanha').hidden ? '' : document.querySelector('#pastilha-campanha').textContent, url: location.search })`);
      await ate(abaA, `/Beco atrás do clube/.test(document.title)`);
      await ate(abaB, `/Doca 7/.test(document.title)`);
      const a = await ver(abaA);
      const b = await ver(abaB);
      // A aba A abre /mesa sem a campanha: o padrão do aparelho é a F9 (a última aberta), mas a aba é da Morana.
      const voltou = await ir(abaA, `${doMestre}/mesa`);
      const depois = await ver(abaA);
      await abaA.shot('duas-abas-A');
      const ok = a.campanha === 'morana' && b.campanha === f9 && a.titulo === `${a.nome} · Beco atrás do clube · Mesa` && b.titulo === `${b.nome} · Doca 7 · Mesa`
        && a.pastilha === a.nome && b.pastilha === 'Fundição 9' && voltou && depois.campanha === 'morana' && /campanha=morana/.test(depois.url);
      return [ok, `A ${JSON.stringify(a)} · B ${JSON.stringify(b)} · depois ${JSON.stringify(depois)}`];
    });

    await r.passo('a aba da barra é de cada aba do navegador, e os grupos de NPC abertos são de cada campanha', async () => {
      await abaA.evaluate(`(() => { Mesa.abrirAba('combate'); Mesa.store.set('npcsAbertos', 'Gangue do Sato'); return true; })()`);
      await abaB.evaluate(`(() => { Mesa.abrirAba('fichas'); Mesa.store.set('npcsAbertos', 'Seguranças da doca'); return true; })()`);
      await abaA.send('Page.reload');
      await esperar(300);
      const viva = await aoVivo(abaA);
      const ativas = { A: await abaA.evaluate(`document.querySelector('.abas [data-aba].ativa').dataset.aba`), B: await abaB.evaluate(`document.querySelector('.abas [data-aba].ativa').dataset.aba`) };
      const grupos = { A: await abaA.evaluate(`Mesa.store.get('npcsAbertos')`), B: await abaB.evaluate(`Mesa.store.get('npcsAbertos')`) };
      return [viva && ativas.A === 'combate' && ativas.B === 'fichas' && grupos.A === 'Gangue do Sato' && grupos.B === 'Seguranças da doca', `${JSON.stringify(ativas)} · ${JSON.stringify(grupos)}`];
    });

    // ---------------- 2. O menu com as mesas ----------------
    await r.passo('o nome da campanha na pastilha abre o menu com as mesas: a desta aba marcada, a outra com Abrir aqui e ↗', async () => {
      await abaA.evaluate(`(() => { document.querySelector('#pastilha-campanha').click(); return true; })()`);
      const aberto = await ate(abaA, `!document.querySelector('#menu').hidden`);
      const lista = await abaA.evaluate(`[...document.querySelectorAll('#mesas .mesa-linha')].map(linha => ({ nome: linha.querySelector('.mesa-nome').textContent, aqui: !!linha.querySelector('.mesa-aqui'),
        abrir: linha.querySelector('a.botao')?.getAttribute('href') || '', outra: linha.querySelector('a.mesa-outra-aba')?.target || '' }))`);
      const titulo = await abaA.evaluate(`document.querySelector('#mesas-titulo').textContent`);
      await abaA.shot('mesas-no-menu');
      // Abrir aqui leva esta aba à F9 (e ela fica nela); de volta à Morana pelo endereço.
      await abaA.evaluate(`(() => { document.querySelector('#mesas .mesa-linha:not(.atual) a.botao').click(); return true; })()`);
      const foi = await ate(abaA, `Mesa.S.campanha === ${js(f9)} && document.querySelector('#ligacao')?.textContent === 'ao vivo'`, 12000);
      const voltou = await ir(abaA, `${doMestre}/mesa?campanha=morana`);
      const atual = lista.find(linha => linha.aqui);
      const outra = lista.find(linha => !linha.aqui);
      const ok = aberto && titulo === 'Mesas' && lista.length === 2 && atual && !atual.abrir && outra && outra.nome === 'Fundição 9' && outra.abrir === `/mesa?campanha=${encodeURIComponent(f9)}` && outra.outra === '_blank' && foi && voltou;
      return [ok, `aberto ${aberto} · ${titulo} · ${JSON.stringify(lista)} · foi ${foi} · voltou ${voltou}`];
    });

    // ---------------- 3. O som numa aba só ----------------
    await r.passo('o som toca numa aba só: a outra fica calada com o Tocar aqui, o clique troca a dona e a dona que fecha passa o som', async () => {
      const som = pagina => pagina.evaluate(`({ ...Mesa.somDaAba(), botao: document.querySelector('#som').hidden ? '' : document.querySelector('#som').textContent })`);
      await op('morana', 'audio.tocar', { faixa: musicaMorana });
      await ate(abaA, 'Mesa.somDaAba().tem');
      await op(f9, 'audio.tocar', { faixa: musicaF9 });
      await ate(abaB, 'Mesa.somDaAba().tem');
      // A Morana começou antes: toca; a F9 fica calada.
      const primeiro = await ate(abaB, 'Mesa.somDaAba().calado') && await ate(abaA, '!Mesa.somDaAba().calado');
      const antes = { A: await som(abaA), B: await som(abaB) };
      await abaB.evaluate(`(() => { document.querySelector('#som').click(); return true; })()`);
      const trocou = await ate(abaA, 'Mesa.somDaAba().calado') && await ate(abaB, '!Mesa.somDaAba().calado');
      const depois = { A: await som(abaA), B: await som(abaB) };
      await abaA.shot('som-calado');
      // A dona (a B) fecha: a A volta a tocar.
      await abaB.fechar();
      abaB = null;
      const passou = await ate(abaA, '!Mesa.somDaAba().calado');
      const fim = await som(abaA);
      // Uma aba nova com a música já tocando nas duas campanhas: ela pergunta quem está aberto, a A responde, e a nova
      // fica calada (a A já tocava).
      const abaC = await outraAba(`${doMestre}/mesa?campanha=${f9}`);
      const novaCalada = await aoVivo(abaC) && await ate(abaC, 'Mesa.somDaAba().tem && Mesa.somDaAba().calado');
      const daNova = await som(abaC);
      const aSegue = !(await som(abaA)).calado;
      await abaC.fechar();
      const ok = primeiro && antes.B.botao.includes('tocando em:') && antes.B.botao.includes(antes.A.dona || '§') && antes.B.botao.includes('Tocar aqui') && antes.B.ganho === 0 && antes.A.ganho > 0
        && trocou && depois.A.botao.includes('tocando em: Fundição 9') && depois.A.ganho === 0 && depois.B.ganho > 0 && passou && fim.ganho > 0 && !fim.botao.includes('tocando em')
        && novaCalada && daNova.dona === antes.A.dona && aSegue;
      return [ok, `nova ${novaCalada} ${JSON.stringify(daNova)} · A segue ${aSegue} · primeiro ${primeiro} · trocou ${trocou} · passou ${passou} · ${JSON.stringify({ antes, depois, fim })}`];
    });

    // ---------------- 4. A jogadora de uma campanha só ----------------
    await r.passo('a jogadora de uma campanha só: sem o nome na pastilha, o título com a campanha e o menu sem a lista', async () => {
      await tela(edge, 1366, 768);
      await edge.send('Page.navigate', { url: `${doJogador}/mesa` });
      await ate(edge, `document.readyState === 'complete'`);
      await edge.evaluate(`fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: ${js(ana.codigo)} }) }).then(resposta => resposta.status)`);
      const viva = await ir(edge, `${doJogador}/mesa`);
      await ate(edge, `/Beco atrás do clube/.test(document.title)`);
      const visto = await edge.evaluate(`({ titulo: document.title, nome: Mesa.S.campanhaInfo.nome, pastilha: document.querySelector('#pastilha-campanha').hidden, lista: document.querySelector('#mesas').hidden, chip: document.querySelector('#campanha-nome').textContent, url: location.search })`);
      const ok = viva && visto.titulo === `${visto.nome} · Beco atrás do clube · Mesa` && visto.pastilha && visto.lista && visto.chip === visto.nome && /campanha=/.test(visto.url);
      return [ok, JSON.stringify(visto)];
    });
  } finally {
    if (abaB) await abaB.fechar();
    if (abaA) await abaA.fechar();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) { servidor.kill(); await new Promise(resolve => (servidor.exitCode !== null ? resolve() : servidor.once('exit', resolve))); }
    await esperar(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};
