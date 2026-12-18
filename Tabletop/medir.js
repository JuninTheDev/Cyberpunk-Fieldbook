// Mede o motor da mesa sob carga, para comparar versões (e para o MOTOR.md): uma cena pesada, com paredes, luzes, tokens
// e gente conectada, pela API de verdade, com dados temporários. Nada aqui é teste: só imprime números.
//
//   node Tabletop/medir.js                 o servidor (o tempo de cada operação, o que cada um recebe, a gravação)
//   node Tabletop/medir.js --tela          também o navegador (o tempo de cada quadro no Edge sem janela, com a trava)
//   PAREDES=1000 LUZES=40 TOKENS=40 JOGADORES=6 CENAS=13   o tamanho da carga
const fs = require('fs');
const os = require('os');
const path = require('path');
const { performance, monitorEventLoopDelay } = require('perf_hooks');
const { iniciar } = require('./testar');

const numero = (nome, padrao) => Number(process.env[nome] || padrao);
const CARGA = { paredes: numero('PAREDES', 1000), luzes: numero('LUZES', 40), tokens: numero('TOKENS', 40), jogadores: numero('JOGADORES', 6), cenas: numero('CENAS', 13) };
// Números repetíveis: a mesma cena em toda medida.
let semente = 7;
const sorte = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
const ordenar = lista => [...lista].sort((a, b) => a - b);
const resumo = lista => { const l = ordenar(lista); const em = p => l[Math.min(l.length - 1, Math.floor(l.length * p))] || 0; return { mediana: +em(0.5).toFixed(1), p95: +em(0.95).toFixed(1), pior: +(l.at(-1) || 0).toFixed(1) }; };
const kb = bytes => `${(bytes / 1024).toFixed(1)} KB`;

// Salas numa grade, com uma abertura em cada parede: o mapa de um prédio.
function cenaPesada(nome) {
  const largura = 6000; const altura = 4000; const passo = Math.max(100, Math.floor(Math.sqrt((largura * altura * 2) / Math.max(1, CARGA.paredes)) / 10) * 10);
  const paredes = [];
  for (let y = 0; y < altura && paredes.length < CARGA.paredes; y += passo) {
    for (let x = 0; x < largura && paredes.length < CARGA.paredes; x += passo) {
      const vao = passo * 0.3;
      paredes.push({ c: [x, y, x + passo - vao, y] }, { c: [x, y, x, y + passo - vao] });
      if (sorte() < 0.1) paredes.push({ c: [x + passo - vao, y, x + passo, y], porta: 1 });
    }
  }
  return {
    nome, largura, altura, grade: { tamanho: 100, metros: 2 }, visao: true, luz: { global: false, escuridao: 0.8 },
    paredes: paredes.slice(0, CARGA.paredes),
    luzes: Array.from({ length: CARGA.luzes }, () => ({ x: Math.round(sorte() * largura), y: Math.round(sorte() * altura), claro: 5, penumbra: 12, cor: '#ffb35c' })),
    origem: { mundo: 'medida', id: nome }
  };
}

async function servidor() {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-medida-'));
  const mesa = await iniciar({ porta: 0, dados, semente: false, silencioso: true, chave: true });
  const base = mesa.url.replace('localhost', '127.0.0.1');
  const pedir = async (caminho, body, cookie) => {
    const r = await fetch(base + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    const texto = await r.text();
    if (!r.ok) throw new Error(`${caminho} ${body.tipo || ''}: ${r.status} ${texto.slice(0, 200)}`);
    return { json: JSON.parse(texto), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const op = (tipo, corpo, cookie) => pedir('/api/mesa/op', { tipo, ...corpo }, cookie).then(r => r.json.resultado);
  const pessoas = [];
  for (let i = 0; i < CARGA.jogadores; i += 1) {
    const { json: { conta } } = await pedir('/api/contas', { nome: `Pessoa ${i + 1}` });
    const { cookie } = await pedir('/api/entrar', { codigo: conta.codigo });
    const { json: { personagem } } = await pedir('/api/personagens', { nome: `Pessoa ${i + 1}`, role: 'solo', stats: { REF: 7, DEX: 6, MOVE: 6, BODY: 6, WILL: 6 }, resultado: { stats: { REF: 7, DEX: 6, MOVE: 6, BODY: 6, WILL: 6 }, derivados: { hp: 40 }, pericias: [], itens: [] } }, cookie);
    pessoas.push({ cookie, personagem: personagem.id });
  }
  const cenas = [];
  for (let i = 0; i < CARGA.cenas; i += 1) cenas.push((await op('cena.importar', { cena: cenaPesada(`Medida ${i + 1}`) })).cena);
  const cena = cenas[0];
  await op('cena.ativar', { cena }).catch(() => null);
  for (const pessoa of pessoas) pessoa.token = (await op('token.criar', { cena, personagem: pessoa.personagem, x: Math.round(sorte() * 5000 + 500), y: Math.round(sorte() * 3000 + 500) })).token;
  const npcs = [];
  for (let i = pessoas.length; i < CARGA.tokens; i += 1) npcs.push((await op('token.criar', { cena, npc: 'mooks:0', x: Math.round(sorte() * 5800 + 100), y: Math.round(sorte() * 3800 + 100) })).token);

  // Quem ouve: o mestre e cada jogador, contando os bytes e a hora do último evento.
  const ouvintes = [];
  for (const pessoa of [{ nome: 'mestre' }, ...pessoas]) {
    const ouvinte = { bytes: 0, ultimo: 0, eventos: {}, parar: new AbortController() };
    const r = await fetch(`${base}/api/mesa/eventos`, { headers: pessoa.cookie ? { Cookie: pessoa.cookie } : {}, signal: ouvinte.parar.signal });
    (async () => {
      try {
        for await (const pedaco of r.body) {
          ouvinte.bytes += pedaco.length;
          ouvinte.ultimo = performance.now();
          for (const [, nome] of Buffer.from(pedaco).toString('utf8').matchAll(/^event: (\S+)/gm)) ouvinte.eventos[nome] = (ouvinte.eventos[nome] || 0) + 1;
        }
      } catch { /* fechado */ }
    })();
    ouvintes.push(ouvinte);
  }
  await new Promise(resolve => setTimeout(resolve, 800));
  const entrada = ouvintes.map(o => o.bytes);

  // Uma operação por vez, e o tempo até o último evento dela chegar em alguém.
  async function medir(nome, vezes, fazer) {
    const respostas = []; const chegadas = [];
    ouvintes.forEach(o => { o.bytes = 0; o.eventos = {}; });
    for (let i = 0; i < vezes; i += 1) {
      const t0 = performance.now();
      await fazer(i);
      respostas.push(performance.now() - t0);
      await new Promise(resolve => setTimeout(resolve, 15));
      const ultimo = Math.max(...ouvintes.map(o => o.ultimo));
      if (ultimo > t0) chegadas.push(ultimo - t0);
    }
    const eventos = {};
    for (const o of ouvintes) for (const [evento, n] of Object.entries(o.eventos)) eventos[evento] = (eventos[evento] || 0) + n;
    console.log(`  ${nome}: resposta ${JSON.stringify(resumo(respostas))} ms · chega em ${JSON.stringify(resumo(chegadas))} ms · ${kb(ouvintes.reduce((s, o) => s + o.bytes, 0) / vezes)} por vez, para todos · ${Object.entries(eventos).map(([e, n]) => `${e} ${(n / vezes).toFixed(1)}`).join(', ')}`);
  }
  console.log(`Carga: ${JSON.stringify(CARGA)}`);
  console.log(`  entrar na mesa: ${entrada.map(kb).join(', ')} (o mestre e cada jogador)`);
  const andar = i => ({ x: 500 + (i * 137) % 5000, y: 500 + (i * 89) % 3000 });
  await medir('o mestre move um NPC', 60, i => op('token.mover', { token: npcs[i % npcs.length], ...andar(i) }));
  await medir('o mestre move um personagem (a visão do dono muda)', 60, i => op('token.mover', { token: pessoas[i % pessoas.length].token, ...andar(i) }));
  await medir('uma mensagem no chat', 30, i => op('chat', { texto: `teste ${i}` }));
  const { luzes, paredes } = (await (await fetch(`${base}/api/mesa/estado`)).json()).cena;
  const porta = paredes.find(parede => parede.porta);
  await medir('o mestre muda uma luz', 30, i => op('luz.editar', { luz: luzes[i % luzes.length].id, claro: 4 + (i % 3) }));
  if (porta) await medir('uma porta abre ou fecha', 30, () => op('porta', { parede: porta.id }));
  const t0 = performance.now();
  await Promise.all(Array.from({ length: 100 }, (_, i) => op('token.mover', { token: npcs[i % npcs.length], ...andar(i) })));
  console.log(`  100 movimentos ao mesmo tempo: ${(performance.now() - t0).toFixed(0)} ms`);
  // A gravação: o que um passo põe no disco e por quanto tempo o servidor para de atender enquanto grava.
  await mesa.tableApi.flush();
  const pasta = path.join(dados, 'mesa', 'morana');
  const arquivos = () => fs.readdirSync(pasta, { recursive: true }).filter(nome => String(nome).endsWith('.json')).map(nome => { const f = fs.statSync(path.join(pasta, String(nome))); return { nome: String(nome), tamanho: f.size, quando: f.mtimeMs }; });
  const total = arquivos().reduce((soma, f) => soma + f.tamanho, 0);
  const desde = Date.now();
  await new Promise(resolve => setTimeout(resolve, 30));
  await op('token.mover', { token: npcs[0], ...andar(3) });
  const atraso = monitorEventLoopDelay({ resolution: 1 });
  atraso.enable();
  const antes = performance.now();
  await mesa.tableApi.flush();
  const levou = performance.now() - antes;
  await new Promise(resolve => setTimeout(resolve, 20));
  atraso.disable();
  const gravados = arquivos().filter(f => f.quando > desde);
  console.log(`  gravar um passo: ${gravados.length} arquivo(s), ${kb(gravados.reduce((soma, f) => soma + f.tamanho, 0))} de ${kb(total)} · levou ${levou.toFixed(0)} ms · a maior parada do servidor, ${(atraso.max / 1e6).toFixed(1)} ms`);
  console.log(`  memória do processo: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
  ouvintes.forEach(o => o.parar.abort());
  return { mesa, dados, pessoas, cena };
}

// O navegador: o trabalho de cada quadro (o JavaScript e o total da página, pelo DevTools), e não o intervalo entre os
// quadros, que é sempre o do monitor. A foto de cada caso fica em tests/.saida, para ver que a cena está mesmo na tela.
async function tela({ mesa, pessoas }) {
  const { abrirEdge, sleep } = require('../tests/lib/edge');
  const { travar } = require('../tests/lib/trava');
  const soltar = await travar();
  const edge = await abrirEdge({ porta: 9399, largura: 1600, altura: 900 });
  const saida = path.join(__dirname, '..', 'tests', '.saida');
  fs.mkdirSync(saida, { recursive: true });
  const gasto = async () => Object.fromEntries((await edge.send('Performance.getMetrics')).result.metrics.map(m => [m.name, m.value]));
  try {
    await edge.send('Performance.enable');
    if (process.env.CPU) await edge.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
    for (const quem of ['mestre', 'jogador']) {
      if (quem === 'jogador') {
        await edge.send('Network.enable');
        await edge.send('Network.setExtraHTTPHeaders', { headers: { Cookie: pessoas[0].cookie } });
      }
      const antes = Date.now();
      await edge.send('Page.navigate', { url: `${mesa.url}/mesa` });
      for (let i = 0; i < 100 && !(await edge.evaluate('Boolean(window.Mesa && Mesa.S.cena)').catch(() => false)); i += 1) await sleep(100);
      const abriu = Date.now() - antes;
      await sleep(2500);
      const cena = await edge.evaluate('Mesa.S.cena && JSON.stringify({ nome: Mesa.S.cena.nome, paredes: (Mesa.S.cena.paredes || []).length, luzes: (Mesa.S.cena.luzes || []).length, tokens: Mesa.S.tokens.size, papel: Mesa.S.eu && Mesa.S.eu.papel })');
      console.log(`  ${quem}: abriu em ${abriu} ms, ${cena}`);
      for (const [nome, acao] of [
        ['parado', ''],
        ['zoom e arrasto do mapa', 'Mesa.S.vista.escala = 0.35 + 0.3 * Math.abs(Math.sin(i / 20)); Mesa.S.vista.x = 400 + 300 * Math.sin(i / 15); Mesa.redesenhar();'],
        ['um token com visão andando', 'const t = [...Mesa.S.tokens.values()].find(t => t.personagem) || [...Mesa.S.tokens.values()][0]; if (t) { t.x = 1500 + 12 * i; t.y = 1520; } Mesa.redesenhar();'],
        ['uma porta abrindo e fechando', 'const p = (Mesa.S.cena.paredes || []).find(p => p.porta); if (p && i % 10 === 0) { p.estado = p.estado ? 0 : 1; if (Mesa.S.visao) Mesa.S.visao.versao = (Mesa.S.visao.versao || 0) + 1; } Mesa.redesenhar();']
      ]) {
        const a = await gasto();
        const { quadros, escopo } = await edge.evaluate(`new Promise(fim => { const l = []; let i = 0; let antes = performance.now(); const passo = agora => { l.push(agora - antes); antes = agora; i += 1; ${acao} if (i < 120) requestAnimationFrame(passo); else fim({ quadros: l.slice(5), escopo: i }); }; requestAnimationFrame(passo); })`);
        const b = await gasto();
        const por = nomeDela => +(((b[nomeDela] - a[nomeDela]) * 1000) / escopo).toFixed(2);
        console.log(`    ${nome}: intervalo ${JSON.stringify(resumo(quadros))} ms · por quadro, ${por('ScriptDuration')} ms de JavaScript e ${por('TaskDuration')} ms no total`);
        const foto = await edge.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
        fs.writeFileSync(path.join(saida, `medir-${quem}-${nome.replace(/\W+/g, '-')}.jpg`), Buffer.from(foto.result.data, 'base64'));
      }
    }
    if (edge.erros.length) console.log('  erros:', edge.erros.slice(0, 3));
  } finally { await edge.fechar(); if (typeof soltar === 'function') soltar(); }
}

(async () => {
  const partida = await servidor();
  if (process.argv.includes('--tela')) await tela(partida);
  await partida.mesa.fechar();
  fs.rmSync(partida.dados, { recursive: true, force: true });
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
