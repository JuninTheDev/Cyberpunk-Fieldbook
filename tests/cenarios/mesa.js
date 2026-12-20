// A mesa da wiki pela wiki (o básico; a sessão inteira é da parte 7 da mesa nova): a campanha nasce no Foundry, o mestre
// prepara uma cena e vira a chave no painel Campanhas, e cada um entra pelo botão da barra. Servidor no modo hospedado e
// pasta de dados só deste cenário; o mestre usa localhost e o jogador 127.0.0.1 (os cookies não se misturam).
// Um Foundry de mentira responde o /api/status, para a barra ter as duas mesas.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { subir } = require('../lib/servidores');

module.exports = async ({ edge, r }) => {
  const SENHA = 'senha-longa-de-teste';
  const porta = 8777;
  const doMestre = `http://localhost:${porta}`;
  const doJogador = `http://127.0.0.1:${porta}`;
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-mesa-'));
  const foundry = http.createServer((request, response) => { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ active: true, world: 'mundo-de-teste', users: 3, version: '14.369' })); });
  await new Promise(resolve => foundry.listen(0, '127.0.0.1', resolve));
  const tela = (width, height, mobile = false) => edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const ate = async (expressao, ms = 8000) => {
    for (const fim = Date.now() + ms; Date.now() < fim; await edge.sleep(150)) { try { if (await edge.evaluate(expressao)) return true; } catch { /* a página carregando */ } }
    return false;
  };
  const textoDe = seletor => edge.evaluate(`(document.querySelector(${JSON.stringify(seletor)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
  const abrirMesa = url => edge.send('Page.navigate', { url });
  const aoVivo = () => ate(`document.querySelector('#ligacao')?.textContent === 'ao vivo'`);
  let servidor = null;
  let ouvinte = null;
  try {
    servidor = await subir(porta, { HOST: '127.0.0.1', MODO: 'hospedado', GM_KEY: SENHA, DADOS: dados, FOUNDRY_URL: 'https://mesa.exemplo.com', FOUNDRY_STATUS: `http://127.0.0.1:${foundry.address().port}/api/status` });
    const json = { 'Content-Type': 'application/json' };
    const entrada = await fetch(`${doMestre}/api/mestre/entrar`, { method: 'POST', headers: json, body: JSON.stringify({ senha: SENHA }) });
    const cookie = (entrada.headers.get('set-cookie') || '').split(';')[0];
    const api = async (caminho, method, body) => (await fetch(doMestre + caminho, { method, headers: { ...json, cookie }, body: JSON.stringify(body) })).json();
    await api('/api/campanhas/morana', 'PUT', { mundo: 'mundo-de-teste' });
    const { conta } = await api('/api/contas', 'POST', { nome: 'Jogadora de teste', campanhas: ['morana'] });
    const { personagem } = await api('/api/personagens', 'POST', { nome: 'Sable "Teste"', campanha: 'morana' });
    await api(`/api/personagens/${personagem?.id}`, 'PUT', { dono: conta.id });
    await tela(1366, 768);

    // ---------------- A chave no Foundry ----------------
    await r.passo('a campanha no Foundry: a barra do jogador é a de sempre, e /mesa diz a ele por que não dá para entrar', async () => {
      await edge.ir(`${doJogador}/`, 300);
      await edge.evaluate(`fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: ${JSON.stringify(conta.codigo)} }) }).then(resposta => resposta.status)`);
      await edge.ir(`${doJogador}/`, 800);
      const barra = await textoDe('#side-status');
      const link = await edge.evaluate(`document.querySelector('#side-status .table-link')?.href`);
      await edge.shot('jogador-foundry');
      await abrirMesa(`${doJogador}/mesa`);
      const avisou = await ate(`!document.querySelector('#entrada')?.hidden && /ainda é no Foundry/.test(document.querySelector('#entrada')?.textContent || '')`);
      await edge.shot('mesa-no-foundry');
      return [/Mesa aberta \/\/ 3 conectados/.test(barra) && link === 'https://mesa.exemplo.com/' && !/wiki/i.test(barra) && avisou, `${barra} · ${link} · aviso ${avisou}`];
    });
    await r.passo('o mestre, com a campanha no Foundry: a barra tem as duas, e ele prepara a cena em "Preparar a mesa da wiki"', async () => {
      await abrirMesa(`${doMestre}/mestre`);
      await ate(`!!document.getElementById('senha')`);
      await edge.evaluate(`(() => { document.getElementById('senha').value = ${JSON.stringify(SENHA)}; document.getElementById('login').requestSubmit(); })()`);
      await ate(`!!document.querySelector('#side-status .table-prepare')`, 15000);
      const barra = await textoDe('#side-status');
      await edge.shot('mestre-foundry');
      await edge.evaluate(`(() => { const link = document.querySelector('#side-status .table-prepare'); link.removeAttribute('target'); link.click(); })()`);
      const vivo = await aoVivo();
      await edge.evaluate(`Mesa.op('cena.criar', { nome: 'O beco' }).then(() => null)`);
      const cena = await ate(`Mesa.S.cena?.nome === 'O beco'`);
      const marca = await edge.evaluate(`(() => { const marca = document.querySelector('.entrada-chave'); return marca && !marca.hidden ? marca.textContent : ''; })()`);
      return [/Mesa aberta/.test(barra) && /Preparar a mesa da wiki/.test(barra) && vivo && cena && marca === 'só o mestre entra', `${barra} · ao vivo ${vivo} · cena ${cena} · ${marca}`];
    });

    // ---------------- Virar a chave ----------------
    await r.passo('o painel Campanhas: "Wiki" explica, confirma e vira a chave; a barra do mestre passa a ser a da mesa da wiki', async () => {
      await edge.ir(`${doMestre}/#campanhas`, 600);
      await ate(`!!document.querySelector('[data-cp-table="wiki"]')`);
      await edge.evaluate(`document.querySelector('[data-cp-table="wiki"]').scrollIntoView({ block: 'center' })`);
      await edge.shot('painel-foundry');
      await edge.evaluate(`document.querySelector('[data-cp-table="wiki"]').click()`);
      const perguntou = await ate(`/entram na mesa da wiki/.test(document.querySelector('dialog[open]')?.textContent || '')`);
      await edge.shot('painel-confirmar');
      await edge.evaluate(`[...document.querySelectorAll('button')].find(botao => botao.textContent.trim() === 'Jogar na wiki').click()`);
      const virou = await ate(`document.querySelector('[data-cp-table="wiki"]')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('#side-status .table-link')`, 15000);
      const barra = await textoDe('#side-status');
      const link = await edge.evaluate(`document.querySelector('#side-status .table-link').getAttribute('href')`);
      await edge.evaluate(`document.querySelector('[data-cp-table="wiki"]').scrollIntoView({ block: 'center' })`);
      await edge.shot('painel-wiki');
      return [perguntou && virou && /Mesa da wiki \/\/ ninguém ainda/.test(barra) && !/Foundry/.test(barra.replace(/Servidor:.*/, '')) && link === '/mesa?campanha=morana', `${barra.slice(0, 90)} · ${link}`];
    });

    // ---------------- Entrar pelo botão ----------------
    // O mestre continua na mesa (uma conexão à parte), enquanto o navegador passa a ser o da jogadora.
    const parar = new AbortController();
    ouvinte = parar;
    const aberta = await fetch(`${doMestre}/api/mesa/eventos?campanha=morana`, { headers: { cookie }, signal: parar.signal });
    (async () => { try { for await (const _ of aberta.body) { /* só mantém a conexão */ } } catch { /* fechada no fim */ } })();
    await r.passo('a jogadora entra pelo botão da barra dela e vê a cena que o mestre preparou', async () => {
      await edge.ir(`${doJogador}/`, 800);
      const barra = await textoDe('#side-status');
      await edge.shot('jogador-wiki');
      const link = await edge.evaluate(`document.querySelector('#side-status .table-link').getAttribute('href')`);
      await edge.evaluate(`(() => { const link = document.querySelector('#side-status .table-link'); link.removeAttribute('target'); link.click(); })()`);
      const vivo = await aoVivo();
      const visto = await edge.evaluate(`({ cena: Mesa.S.cena?.nome, papel: Mesa.S.eu?.papel, aviso: !document.querySelector('#entrada').hidden, pessoas: Mesa.S.presenca.length })`);
      await edge.shot('mesa-jogador');
      return [/Mesa da wiki \/\/ 1 conectado\b/.test(barra) && /^\/mesa\?campanha=[0-9a-f]{12}$/.test(link) && vivo && visto.cena === 'O beco' && visto.papel === 'jogador' && !visto.aviso && visto.pessoas === 2, `${barra} · ${link} · ${JSON.stringify(visto)}`];
    });
    await r.passo('os itens: o mestre põe uma mala na cena, a jogadora abre, pega tudo, larga uma arma, e a ficha da wiki mostra o mesmo', async () => {
      const op = (tipo, dados) => api('/api/mesa/op?campanha=morana', 'POST', { tipo, ...dados });
      const cena = await edge.evaluate('Mesa.S.cena.id');
      // Um personagem da jogadora, com a criação (o mestre cria com o dono; o de cima não tem dono nem criação, e a ficha viva
      // só existe para quem passou pela criação).
      const { personagem: dela } = await api('/api/personagens', 'POST', { nome: 'Kit "Mala"', campanha: 'morana', dono: conta.id, resultado: { stats: { INT: 5, REF: 6, DEX: 6, TECH: 5, COOL: 5, WILL: 5, LUCK: 5, MOVE: 5, BODY: 6, EMP: 5 }, derivados: { hp: 40 }, pericias: [], dinheiro: { saldo: 50 }, itens: [] } });
      const ficha = await op('token.criar', { cena, personagem: dela.id, x: 250, y: 250 });
      const mala = await op('itens.criar', { cena, x: 350, y: 250, nome: 'Mala do fixer', recipiente: true, eb: 120, itens: [{ id: 'core_weapons:smg', qtd: 1 }, { id: 'core_gear:agent', qtd: 1 }] });
      const perto = await ate(`/Mala do fixer/.test(document.querySelector('#itens-perto')?.textContent || '')`);
      if (!perto) return [false, `sem o aviso: ${JSON.stringify({ ficha, mala, montes: await edge.evaluate('Mesa.S.cena && JSON.stringify([...Mesa.S.tokens.values()].map(token => [token.nome, token.x, token.y, token.meu, token.tipo]))') })}`];
      await edge.evaluate(`document.querySelector('#itens-perto button').click()`);
      const dentro = await textoDe('#itens-janela');
      await edge.shot('itens-mala');
      await edge.evaluate(`document.querySelector('[data-pegar-tudo]').click()`);
      const pegou = await ate(`/Vazio/.test(document.querySelector('#itens-janela')?.textContent || '')`);
      await edge.evaluate(`document.querySelector('[data-itens-fechar]').click(); Mesa.abrirAba('fichas')`);
      const listou = await ate(`[...document.querySelectorAll('.inventario b')].some(nome => nome.textContent === 'SMG')`);
      await edge.evaluate(`[...document.querySelectorAll('.inventario li')].find(linha => linha.querySelector('b')?.textContent === 'SMG').querySelector('.itens-mais').click()`);
      await ate(`!!document.querySelector('[data-item-acao="largar"]')`);
      await edge.evaluate(`document.querySelector('[data-item-acao="largar"]').click()`);
      const largou = await ate(`/No chão\\s*SMG/i.test(document.querySelector('#itens-perto')?.textContent || '')`);
      await edge.shot('itens-largou');
      await edge.evaluate(`document.querySelector('[data-inventario]').click()`);
      const naWiki = await ate(`(() => { const pagina = document.querySelector('#inventario-janela iframe')?.contentDocument; return pagina?.querySelector('[data-cc-tab="inventario"]')?.classList.contains('active') && /Agent/.test(pagina.querySelector('[data-cc-part="inventario"]')?.textContent || ''); })()`, 15000);
      const semArma = await edge.evaluate(`!/SMG/.test(document.querySelector('#inventario-janela iframe').contentDocument.querySelector('[data-cc-part="inventario"]').textContent)`);
      await edge.shot('itens-inventario');
      return [Boolean(ficha.resultado && mala.resultado) && perto && /SMG/.test(dentro) && /120eb/.test(dentro) && pegou && listou && largou && naWiki && semArma, `perto ${perto} · ${dentro.slice(0, 60)} · pegou ${pegou} · listou ${listou} · largou ${largou} · na wiki ${naWiki} · sem a arma ${semArma}`];
    });
    await r.passo('no celular (400x860): a gaveta tem o botão, e a mesa cabe na tela', async () => {
      await tela(400, 860, true);
      await edge.ir(`${doJogador}/#pvHome`, 800);
      await edge.evaluate(`document.querySelector('#menu-toggle, [aria-controls][aria-expanded="false"]')?.click()`);
      await edge.sleep(500);
      const botao = await edge.evaluate(`(() => { const caixa = document.querySelector('#side-status .table-link').getBoundingClientRect(); return [Math.round(caixa.left), Math.round(caixa.right), Math.round(caixa.height), caixa.bottom <= innerHeight]; })()`);
      await edge.shot('celular-barra');
      await abrirMesa(`${doJogador}/mesa`);
      const vivo = await aoVivo();
      const cabe = await edge.evaluate('document.documentElement.scrollWidth <= innerWidth');
      await edge.shot('celular-mesa');
      return [botao[0] >= 0 && botao[1] <= 400 && botao[2] >= 40 && botao[3] && vivo && cabe, `botão ${botao} · ao vivo ${vivo} · cabe ${cabe}`];
    });
    await r.passo('de volta para o Foundry: quem está na mesa recebe o aviso, sem erro', async () => {
      await tela(1366, 768);
      await api('/api/campanhas/morana', 'PUT', { mesa: 'foundry' });
      await abrirMesa(`${doJogador}/mesa`);
      const avisou = await ate(`document.querySelector('#entrada') && !document.querySelector('#entrada').hidden`);
      // A página confere a cada 15 segundos e entra sozinha quando a chave volta.
      await api('/api/campanhas/morana', 'PUT', { mesa: 'wiki' });
      const entrou = await ate(`document.querySelector('#ligacao')?.textContent === 'ao vivo'`, 25000);
      return [avisou && entrou, `aviso ${avisou} · entrou sozinha ${entrou}`];
    });
  } finally {
    ouvinte?.abort();
    await edge.send('Emulation.clearDeviceMetricsOverride');
    if (servidor) servidor.kill();
    foundry.close();
    await edge.sleep(300);
    fs.rmSync(dados, { recursive: true, force: true });
  }
};
