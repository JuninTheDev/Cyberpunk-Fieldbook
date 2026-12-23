// Os outros efeitos no mapa (M28, onda 2): o agarrão, o Death Save, os perigos, a recarga, o quickhack e a fumaça que fica.
// Quem recebe segue o cartão do chat; a tela desenha e toca. O visual, as fotos conferem.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('./mesa-efeitos');
const { sleep, montar } = require('./teste-ajuda');

const SCRIPTS = '../foundry-sistema/scripts/';
const coreografia = async () => ({ ...await import(SCRIPTS + 'regras-coreografia.mjs'), textoNoToken: (await import(SCRIPTS + 'regras.mjs')).textoNoToken });
const deck = { uid: 'd1', id: 'core_gear:cyberdeck', nome: 'Cyberdeck', uso: 'equipado' };
const pericias = [['Handgun', 'REF', 6], ['Heavy Weapons', 'REF', 6], ['Brawling', 'DEX', 6], ['Athletics', 'DEX', 6]].map(([nome, stat, nivel]) => ({ nome, stat, nivel }));
const fichaJax = {
  nome: 'Jax', role: 'solo', stats: { REF: 8, DEX: 7, WILL: 6, MOVE: 6, BODY: 7 },
  resultado: { stats: { REF: 8, DEX: 7, WILL: 6, MOVE: 6, BODY: 7 }, derivados: { hp: 45 }, pericias, itens: [
    { uid: 'u1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'u9' },
    { uid: 'u9', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição de pistola pesada', qtd: 30, uso: 'carregando' },
    { uid: 'u2', id: 'core_weapons:grenade-launcher', nome: 'Lança-granadas', qtd: 1, uso: 'carregando', municao: 'u10' },
    { uid: 'u10', id: 'core_ammo:grenade-smoke', nome: 'Granada de fumaça', qtd: 6, uso: 'carregando' },
    { uid: 'u3', id: 'core_weapons:grenade-launcher', nome: 'Lança-granadas', qtd: 1, uso: 'carregando', municao: 'u11' },
    { uid: 'u11', id: 'core_ammo:grenade-incendiary', nome: 'Granada incendiária', qtd: 6, uso: 'carregando' },
    { uid: 'n', id: 'cyberware-2077:neuroport', nome: 'Neuroport' }
  ] }
};
const fichaNyx = { nome: 'Nyx', role: 'netrunner', rankRole: 6, stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, BODY: 6 }, resultado: { stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, BODY: 6 }, derivados: { hp: 40 }, pericias: [], itens: [deck, { uid: 'n', id: 'cyberware-2077:neuroport', nome: 'Neuroport' }] } };

async function arena(t) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const cena = (await m.op('cena.criar', { nome: 'Arena', largura: 3000, altura: 2000, grade: { tamanho: 100 } })).json.resultado.cena;
  const criar = async dados => (await m.op('token.criar', { cena, ...dados })).json.resultado.token;
  const jax = await criar({ personagem: ana.personagem.id, x: 550, y: 550 });
  const nyx = await criar({ personagem: bruno.personagem.id, x: 650, y: 650 });
  const capanga = await criar({ npc: 'mooks:0', x: 650, y: 550 });
  const v = { mestre: await m.ouvir(), ana: await m.ouvir(ana.cookie), bruno: await m.ouvir(bruno.cookie) };
  const efeitos = quem => v[quem].eventos.filter(item => item.evento === 'efeito').map(item => item.data);
  // Faz a operação e devolve os efeitos que cada um recebeu dela.
  const fazer = async (tipo, corpo, cookie) => {
    for (const quem of Object.values(v)) quem.limpar();
    const resposta = await m.op(tipo, corpo, cookie);
    assert.equal(resposta.status, 200, resposta.text);
    await sleep(120);
    return { mestre: efeitos('mestre'), ana: efeitos('ana'), bruno: efeitos('bruno'), resposta: resposta.json };
  };
  const estado = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json;
  return { m, ana, bruno, cena, jax, nyx, capanga, v, fazer, estado };
}

test('servidor: o agarrão, a derrubada e o Death Save saem com o cartão, para quem vê o token', async t => {
  const a = await arena(t);
  a.m.fila.push(9, 2);
  const agarrou = await a.fazer('luta.agarrar', { token: a.jax, alvo: a.capanga }, a.ana.cookie);
  for (const quem of ['mestre', 'ana', 'bruno']) {
    assert.equal(agarrou[quem].length, 1, quem);
    const [um] = agarrou[quem];
    assert.deepEqual([um.tipo, um.acao, um.cena, um.origem.token], ['agarrao', 'agarrar', a.cena, a.jax]);
    assert.deepEqual(um.alvos, [{ token: a.capanga, resultado: 'acertou', texto: ['Agarrado!', 'acerto'], x: 650, y: 550, tamanho: 1 }]);
  }
  const derrubou = await a.fazer('luta.derrubar', { token: a.jax }, a.ana.cookie);
  assert.equal(derrubou.bruno[0].alvos[0].derrubado, true);
  // O escondido: nem o efeito, nem o lugar dele, chega aos jogadores.
  await a.m.op('token.editar', { token: a.capanga, escondido: true });
  await a.m.op('dano.aplicar', { token: a.capanga, valor: 200, semArmadura: true });
  a.m.fila.push(10);
  const morreu = await a.fazer('deathsave', { token: a.capanga });
  assert.deepEqual([morreu.mestre[0].tipo, morreu.mestre[0].alvos[0].resultado, morreu.mestre[0].alvos[0].texto[0]], ['corpo', 'acertou', 'FLATLINE']);
  assert.deepEqual([morreu.ana, morreu.bruno], [[], []]);
  await a.m.op('dano.aplicar', { token: a.nyx, valor: 45, semArmadura: true });
  a.m.fila.push(1);
  const vive = await a.fazer('deathsave', { token: a.nyx }, a.bruno.cookie);
  assert.deepEqual([vive.ana[0].alvos[0].resultado, vive.ana[0].alvos[0].texto[0]], ['errou', 'Resiste']);
});

test('servidor: o perigo que pegou tem efeito, o que não fez nada não, e o fogo volta no fim da vez', async t => {
  const a = await arena(t);
  const fogo = await a.fazer('perigo', { token: a.jax, perigo: 'fogo', intensidade: 'brando' });
  assert.deepEqual([fogo.bruno[0].tipo, fogo.bruno[0].acao, fogo.bruno[0].alvos[0].texto], ['perigo', 'fogo', undefined], 'pegou fogo: ainda não perdeu nada');
  assert.deepEqual((await a.fazer('perigo', { token: a.jax, perigo: 'queda', metros: 5 })).ana, [], 'abaixo de 10 m, nada');
  a.m.fila.push(5, 6, 6, 6, 6);
  const queda = await a.fazer('perigo', { token: a.jax, perigo: 'queda', metros: 20 });
  assert.equal(queda.ana[0].acao, 'queda');
  assert.match(queda.ana[0].alvos[0].texto[0], /^−\d+ HP$/);
  assert.deepEqual((await a.fazer('perigo', { token: a.jax, perigo: 'afogamento', intensidade: 'folego' })).ana, [], 'prendeu o fôlego');
  assert.equal((await a.fazer('perigo', { token: a.jax, perigo: 'afogamento', intensidade: 'semAr' })).ana[0].acao, 'semAr');
  a.m.fila.push(10);
  assert.deepEqual((await a.fazer('perigo', { token: a.jax, perigo: 'veneno', intensidade: 'brando' })).ana, [], 'resistiu');
  a.m.fila.push(1, 1, 3);
  assert.equal((await a.fazer('perigo', { token: a.jax, perigo: 'veneno', intensidade: 'brando' })).ana[0].acao, 'veneno');
  assert.deepEqual((await a.fazer('perigo', { token: a.nyx, perigo: 'radiacao', intensidade: 'baixa' })).ana, [], 'a baixa fica com o mestre');
  // No combate: quem acaba a vez queimando.
  await a.m.op('efeito.encerrar', { token: a.jax, efeito: 'semAr' });
  await a.m.op('tokens.combate', { tokens: [a.jax, a.nyx] });
  let queimou = null;
  for (let i = 0; i < 2 && !queimou; i += 1) queimou = (await a.fazer('combate.proximo')).bruno.find(um => um.acao === 'fogo');
  assert.deepEqual([queimou.tipo, queimou.alvos[0].token, queimou.alvos[0].texto], ['perigo', a.jax, ['−2 HP', 'acerto']]);
});

test('servidor: a recarga soa só para quem vê quem recarrega', async t => {
  const a = await arena(t);
  a.m.fila.push(1);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  await sleep(250);
  const minha = await a.fazer('arma.recarregar', { token: a.jax, arma: 'u1' }, a.ana.cookie);
  assert.deepEqual([minha.bruno[0].tipo, minha.bruno[0].arma, minha.bruno[0].origem.token, minha.bruno[0].alvos], ['recarga', 'heavyPistol', a.jax, []]);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  await a.m.op('token.editar', { token: a.jax, escondido: true });
  await sleep(250);
  const escondido = await a.fazer('arma.recarregar', { token: a.jax, arma: 'u1' });
  assert.deepEqual([escondido.mestre.length, escondido.ana.length, escondido.bruno], [1, 1, []], 'a dona vê o próprio token escondido');
});

test('servidor: quem está noutra cena não recebe', async t => {
  const a = await arena(t);
  const outra = (await a.m.op('cena.criar', { nome: 'Outra', largura: 1000, altura: 1000 })).json.resultado.cena;
  const longe = (await a.m.op('token.criar', { cena: outra, nome: 'Vulto', x: 100, y: 100, hp: 20 })).json.resultado.token;
  const la = await a.fazer('perigo', { token: longe, perigo: 'fogo', intensidade: 'brando' });
  assert.deepEqual([la.ana, la.bruno], [[], []]);
});

test('servidor: o Jack In e o quickhack só aparecem para quem recebe o cartão: o alvo que não percebeu não é avisado', async t => {
  const a = await arena(t);
  // Jack In 10 + 6 contra WILL 6 + 1: não percebido.
  a.m.fila.push(10, 1, 1);
  const entrou = await a.fazer('net.jackin', { token: a.nyx, alvo: a.jax }, a.bruno.cookie);
  assert.equal(entrou.resposta.resultado.percebido, false);
  assert.deepEqual([entrou.bruno[0].tipo, entrou.bruno[0].acao, entrou.bruno[0].origem, entrou.bruno[0].alvos[0].token], ['net', 'jackin', null, a.jax]);
  assert.equal(entrou.mestre.length, 1);
  assert.deepEqual(entrou.ana, [], 'a Ana não sabe');
  a.m.fila.push(1);
  const falhou = await a.fazer('net.quickhack', { token: a.nyx, alvo: a.jax, quickhack: 'system-reset' }, a.bruno.cookie);
  assert.deepEqual([falhou.bruno[0].alvos[0].resultado, falhou.bruno[0].alvos[0].texto[0], falhou.ana], ['errou', 'Falhou', []]);
  a.m.fila.push(9);
  const passou = await a.fazer('net.quickhack', { token: a.nyx, alvo: a.jax, quickhack: 'overheat' }, a.bruno.cookie);
  assert.deepEqual([passou.ana[0].tipo, passou.ana[0].alvos[0].texto, passou.ana[0].origem], ['quickhack', ['Overheat', 'acerto'], null], 'percebeu: sente, sem saber de onde pelo efeito');
});

test('servidor: a fumaça fica no mapa no lugar da explosão, some em 20 rodadas, e o desfazer a tira', async t => {
  const a = await arena(t);
  await a.m.op('tokens.combate', { tokens: [a.jax, a.capanga] });
  // O Jax sai da área: com REF 8, a explosão esperaria a esquiva dele.
  await a.m.op('token.mover', { token: a.jax, x: 150, y: 550 });
  const nuvens = async cookie => ((await a.estado(cookie)).cena.desenhos || []).filter(item => item.nuvem);
  a.m.fila.push(9);
  await a.fazer('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  for (let i = 0; i < 20 && !(await nuvens()).length; i += 1) await sleep(20);
  const pendente = (await a.estado()).registro.at(-1);
  assert.equal(pendente.pendente, false, 'ninguém esquiva: resolve na hora');
  const [nuvem] = await nuvens(a.bruno.cookie);
  assert.deepEqual([nuvem.nuvem, nuvem.x, nuvem.y, nuvem.w, nuvem.h, nuvem.ate, nuvem.meu], ['fumaca', 400, 300, 500, 500, 21, false], '10 × 10 m em volta do alvo');
  assert.equal(JSON.stringify((await a.estado(a.bruno.cookie)).registro).includes(nuvem.id), false);
  const desfeito = await a.fazer('ataque.desfazer', { entrada: pendente.id });
  assert.ok(desfeito.resposta.ok);
  assert.ok(await a.v.bruno.esperar(item => item.evento === 'desenhos' && !item.data.desenhos.some(d => d.nuvem)));
  assert.deepEqual(await nuvens(), []);
  // A granada que erra não deixa fumaça (o lugar é do mestre).
  a.m.fila.push(1, 5);
  await a.fazer('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.deepEqual(await nuvens(), []);
  a.m.fila.push(9);
  await a.fazer('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.equal((await nuvens()).length, 1);
  a.m.fila.push(9);
  await a.fazer('ataque', { atacante: a.jax, arma: 'u3', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.equal((await nuvens()).length, 1, 'só a de fumaça deixa a nuvem');
  await a.fazer('arma.recarregar', { token: a.jax, arma: 'u2' }, a.ana.cookie);
  while ((await a.estado()).combate.rodada < 3) await a.m.op('combate.proximo');
  a.m.fila.push(9);
  await a.fazer('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.deepEqual((await nuvens()).map(item => item.ate), [21, 23]);
  while ((await a.estado()).combate.rodada < 20) await a.m.op('combate.proximo');
  assert.equal((await nuvens()).length, 2, 'na 20ª rodada, ainda estão lá');
  while ((await a.estado()).combate.rodada < 21) await a.m.op('combate.proximo');
  assert.deepEqual((await nuvens()).map(item => item.ate), [23], 'na 21ª, some a primeira e fica a outra');
  while ((await a.estado()).combate.rodada < 23) await a.m.op('combate.proximo');
  assert.deepEqual(await nuvens(), []);
});

test('a ponte: o que cada resultado da luta vira, e quem não vê o alvo não recebe', () => {
  const quem = { id: 'q' };
  const alvo = { id: 'a' };
  const de = (acao, resultado) => E.daLuta({ cena: 'c', acao, resultado, quem, alvo });
  assert.equal(de('soltar', 'soltou'), null);
  assert.equal(de('agarrar', 'outra'), null);
  assert.deepEqual(de('agarrar', 'resistiu').alvos, [{ token: 'a', resultado: 'errou', texto: ['Resistiu', 'defesa'] }]);
  assert.deepEqual([de('escapar', 'escapou').alvos[0].token, de('escapar', 'escapou').origem], ['q', null], 'o texto é de quem escapa');
  assert.equal(de('contraQueda', 'passou').alvos[0].derrubado, true);
  assert.equal(E.daLuta({ cena: 'c', acao: 'agarrar', resultado: 'agarrou', quem, alvo: null }), null);
  const lugares = { q: { x: 1.4, y: 2 }, a: { x: 9, y: 9, tamanho: 2 } };
  const dados = ve => E.dadosDoOutro(de('agarrar', 'agarrou'), { id: 'x', lugarDe: id => (ve.includes(id) ? lugares[id] : null) });
  assert.equal(dados('q'), null);
  assert.equal(dados('a').origem, null);
  assert.deepEqual(dados('qa').origem, { token: 'q', x: 1, y: 2, tamanho: 1 });
  assert.equal(E.dadosDoOutro({ tipo: 'recarga', cena: 'c', origem: 'q' }, { id: 'x', lugarDe: () => null }), null);
});

function tela(extra = {}) {
  const window = { mesaEfeitos: E, ...extra };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-efeitos-tela.js'), 'utf8'), { window, Math, Map, performance, console, fetch: extra.fetch });
  return window.MesaEfeitosTela;
}
function papel() {
  const feitos = [];
  let abertos = 0;
  const ctx = new Proxy({}, {
    get: (alvo, nome) => (nome in alvo ? alvo[nome] : /Gradient$/.test(String(nome)) ? () => ({ addColorStop() {} }) : (...args) => {
      if (nome === 'save') abertos += 1;
      if (nome === 'restore') abertos -= 1;
      for (const n of args) if (typeof n === 'number') assert.ok(Number.isFinite(n), String(nome));
      feitos.push([nome, ...args]);
    }),
    set: (alvo, nome, valor) => { if (typeof valor === 'number') assert.ok(Number.isFinite(valor), String(nome)); alvo[nome] = valor; return true; }
  });
  return { ctx, feitos, abertos: () => abertos };
}
const outro = (tipo, acao, alvo = {}) => ({ id: 'e1', cena: 'c', tipo, acao, fase: 'desfecho', origem: { token: 'o', x: 50, y: 50, tamanho: 1 }, alvos: tipo === 'recarga' ? [] : [{ token: 't', x: 150, y: 50, tamanho: 1, resultado: 'acertou', ...alvo }], area: null, ...(tipo === 'recarga' ? { arma: 'assaultRifle' } : {}) });

test('tela: cada um dos outros efeitos é um evento válido, com desenho e som, e acaba sozinho', async () => {
  const C = await coreografia();
  const S = await import(SCRIPTS + 'catalogo-efeitos.mjs');
  const T = tela();
  const casos = [outro('agarrao', 'agarrar'), outro('agarrao', 'derrubar', { derrubado: true }), outro('corpo', 'deathsave'), outro('corpo', 'deathsave', { resultado: 'errou', texto: ['Resiste', 'defesa'] }), outro('quickhack', 'quickhack', { texto: ['Overheat', 'acerto'] }), outro('net', 'jackin'), outro('recarga', null),
    ...Object.keys(E.DO_PERIGO).map(acao => outro('perigo', acao, { texto: ['−2 HP', 'acerto'] }))];
  const chaves = {};
  for (const dados of casos) {
    assert.equal(C.validarEvento(E.eventoDoOutro(dados, C)), null, dados.tipo + ' ' + dados.acao);
    for (const nivel of ['completo', 'reduzido', 'texto', 'nada']) {
      const { evento, desenho, sons } = T.passosDe(dados, C, { nivel, g: 100, metros: 2 });
      if (nivel === 'completo') chaves[dados.tipo + ':' + dados.acao + (dados.alvos[0] && dados.alvos[0].resultado === 'errou' ? ':nao' : '')] = [...sons].map(p => p.chave);
      for (const passo of desenho) assert.ok(passo.passo === 'tremor' || T.PECAS[passo.passo], passo.passo);
      for (const passo of sons) assert.ok(S.temEfeito(passo.chave), passo.chave);
      if (nivel === 'completo' && dados.tipo !== 'recarga') assert.ok(desenho.length, dados.acao);
      if (nivel === 'reduzido') assert.ok(!desenho.some(p => p.passo === 'tremor'));
      if (nivel === 'texto') assert.ok(desenho.every(p => p.passo === 'texto'));
      if (nivel === 'nada') assert.equal(desenho.length, 0);
      const P = T.palco();
      P.comecar(evento, desenho, { g: 100, agora: 0, sorte: () => 0.5 });
      const { ctx, abertos } = papel();
      for (const ms of [0, 50, 200, 500, 1200]) P.desenhar(ctx, ms, 1);
      assert.equal(abertos(), 0);
      P.desenhar(ctx, 60000, 1);
      assert.equal(P.vivos, 0);
    }
  }
  assert.deepEqual(chaves, {
    'agarrao:agarrar': ['golpe.soco'], 'agarrao:derrubar': ['impacto.contundente'], 'corpo:deathsave': ['corpo.flatline'], 'corpo:deathsave:nao': ['corpo.batimento'],
    'quickhack:quickhack': ['glitch.padrao'], 'net:jackin': ['glitch.padrao'], 'recarga:null': ['recarga.fuzil'], 'perigo:fogo': ['tiro.lanca-chamas'], 'perigo:eletrocucao': ['explosao.emp'],
    'perigo:queda': ['impacto.contundente'], 'perigo:semAr': ['corpo.batimento'], 'perigo:veneno': [], 'perigo:droga': [], 'perigo:radiacao': []
  });
  // O que falhou não tem o glitch nem o som, só o texto.
  const falhou = T.passosDe(outro('quickhack', 'quickhack', { resultado: 'errou', texto: ['Falhou', 'erro'] }), C, { nivel: 'completo', g: 100, metros: 2 });
  assert.deepEqual([[...falhou.desenho].map(p => p.passo), falhou.sons.length], [['texto'], 0]);
});

test('tela: o som do perigo toca na parte dele do volume', async () => {
  const R = await import(SCRIPTS + 'regras-sons.mjs');
  const T = tela();
  const S = T.som({ R, banco: { sons: { 'explosao.emp': ['/a.ogg'] } }, onde: () => ({ ouvintes: [], metro: 50, paredes: [], volume: 1, calado: false }), enxerga: () => true });
  const evento = { id: 'e', fase: 'desfecho' };
  const inteiro = S.conta(evento, { chave: 'explosao.emp', t: 0, para: { x: 0, y: 0 } }).volume;
  assert.equal(S.conta(evento, { chave: 'explosao.emp', t: 0, para: { x: 0, y: 0 }, parte: 0.5 }).volume, inteiro / 2);
});

test('tela: o fogo e os raios ficam no token enquanto duram; parados no reduzido, e nada no só o texto', () => {
  const T = tela();
  const token = { id: 't', x: 100, y: 100, vx: 300, vy: 100 };
  const como = (dele, nivel, agora = 0) => { const p = papel(); const mexe = T.nosTokens(p.ctx, [{ ...token, ...dele }], { agora, g: 100, nivel }); assert.equal(p.abertos(), 0); return [mexe, p.feitos.length, JSON.stringify(p.feitos)]; };
  assert.deepEqual(como({}, 'completo').slice(0, 2), [false, 0]);
  const fogo = como({ fogo: true }, 'completo');
  assert.ok(fogo[0] && fogo[1] > 0);
  assert.notEqual(fogo[2], como({ fogo: true }, 'completo', 300)[2], 'se mexe');
  const parado = como({ fogo: true }, 'reduzido');
  assert.ok(!parado[0] && parado[1] > 0);
  assert.equal(parado[2], como({ fogo: true }, 'reduzido', 300)[2]);
  assert.equal(como({ fogo: true }, 'texto')[1], 0);
  assert.equal(como({ fogo: true }, 'nada')[1], 0);
  assert.ok(como({ eletrocucao: true }, 'completo')[0]);
  assert.equal(como({ eletrocucao: true, morto: true }, 'completo')[1], 0);
  // Onde o token está na tela, no meio do passo.
  const p = papel();
  T.nosTokens(p.ctx, [{ ...token, fogo: true }], { agora: 0, g: 100, nivel: 'completo' });
  for (const [, x] of p.feitos.filter(([nome]) => nome === 'moveTo')) assert.ok(Math.abs(x - 300) < 60, String(x));
});

test('tela: a fumaça é sempre a mesma no mesmo lugar, e não sai da área', () => {
  const T = tela();
  const de = id => { const p = papel(); T.nuvemNoChao(p.ctx, { id, nuvem: 'fumaca', x: 100, y: 100, w: 500, h: 500 }); assert.equal(p.abertos(), 0); return p.feitos; };
  assert.deepEqual(de('a1'), de('a1'));
  assert.notDeepEqual(de('a1'), de('b2'));
  const nomes = de('a1').map(([nome]) => nome);
  assert.ok(nomes.indexOf('clip') >= 0 && nomes.indexOf('clip') < nomes.indexOf('fill'), 'recorta antes de pintar');
  assert.deepEqual(de('a1').find(([nome]) => nome === 'rect'), ['rect', 100, 100, 500, 500]);
});
