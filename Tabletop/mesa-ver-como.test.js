// A visão de cada token (o modo e o alcance, no servidor) e o "ver como" do mestre (mesa-ver-como.js): o mapa dele com os
// olhos de um token tem de mostrar o mesmo que o servidor manda ao jogador.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const VC = require('./mesa-ver-como');
const VIS = require('./mesa-visao');
const E = require('./mesa-explorado');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

test('a visão do token: o mestre escolhe o modo e o alcance, e o nome antigo continua valendo', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  const token = async (id, cookie) => (await m.pedir('/api/mesa/estado', cookie ? { cookie } : {})).json.cena.tokens.find(item => item.id === id);
  assert.deepEqual((await token(ids.jax)).visao, { modo: 'normal', alcance: 30 });
  await m.op('token.editar', { token: ids.jax, visao: { modo: 'escuro', alcance: 12.4 } });
  assert.deepEqual([(await token(ids.jax, ana.cookie)).visao, (await token(ids.jax)).alcance], [{ modo: 'escuro', alcance: 12 }, 12]);
  assert.equal((await token(ids.jax, bruno.cookie)).visao, undefined, 'a visão de um não é da conta do outro');
  // O jogador não muda a própria visão.
  await m.op('token.editar', { token: ids.jax, visao: { modo: 'normal', alcance: 900 }, alcance: 900 }, ana.cookie);
  assert.deepEqual((await token(ids.jax)).visao, { modo: 'escuro', alcance: 12 });
  // Só o alcance (o campo antigo) não apaga o modo, e o modo que não existe vira o normal.
  await m.op('token.editar', { token: ids.jax, alcance: 40 });
  assert.deepEqual((await token(ids.jax)).visao, { modo: 'escuro', alcance: 40 });
  await m.op('token.editar', { token: ids.jax, visao: { modo: 'raio x' } });
  assert.deepEqual((await token(ids.jax)).visao, { modo: 'normal', alcance: 40 });
  const novo = (await m.op('token.criar', { cena: ids.cena, nome: 'Drone', x: 550, y: 550, visao: { modo: 'escuro', alcance: 20 } })).json.resultado.token;
  assert.deepEqual((await token(novo)).visao, { modo: 'escuro', alcance: 20 });
});

test('ver como: o mapa do mestre mostra os mesmos tokens e as mesmas notas que o servidor manda ao jogador', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [600, 0, 600, 1000] }] });
  await m.op('token.criar', { cena: ids.cena, nome: 'Perto', x: 450, y: 450 });
  await m.op('token.criar', { cena: ids.cena, nome: 'Longe', x: 350, y: 1450 });
  for (const [titulo, mostrar, x, y] of [['Aqui', 'vista', 350, 350], ['Atrás', 'vista', 950, 350], ['Sempre', 'sempre', 1850, 350], ['Minha', 'mestre', 350, 250]]) await m.op('nota.criar', { cena: ids.cena, titulo, texto: 'x', mostrar, x, y });
  const cenaDe = async cookie => (await m.pedir('/api/mesa/estado', cookie ? { cookie } : {})).json.cena;
  const comparar = async (nome, quantos) => {
    const tudo = await cenaDe();
    const dela = await cenaDe(ana.cookie);
    const jax = tudo.tokens.find(item => item.id === ids.jax);
    const olham = new Set(VC.olhosDe(tudo.tokens, jax));
    const px = metros => metros / tudo.grade.metros * tudo.grade.tamanho;
    const nevoaMostra = (x, y) => { let mostra = !tudo.nevoa.ativa; if (tudo.nevoa.ativa) for (const traco of tudo.nevoa.tracos) if (traco.tudo || (x - traco.x) ** 2 + (y - traco.y) ** 2 <= traco.r ** 2) mostra = traco.modo === 'revelar'; return mostra; };
    const vistos = VC.vistos({
      VIS, visao: tudo.visao, ids: olham, olhos: tudo.tokens.filter(item => olham.has(item.id)).map(item => ({ x: item.x, y: item.y, alcance: px(item.alcance) })),
      paredes: tudo.paredes, quadrado: tudo.grade.tamanho, nevoaMostra, ambiente: { global: tudo.luz.global, luzes: tudo.luzes.filter(luz => !luz.escondido).map(luz => ({ ...luz, raio: Math.max(luz.claro, luz.penumbra) })) }
    }, { tokens: tudo.tokens, notas: tudo.notas });
    const servidor = [...dela.tokens, ...dela.notas].map(item => item.id).sort();
    assert.deepEqual([...vistos].sort(), servidor, nome);
    assert.equal(servidor.length, quantos, nome);
  };
  await comparar('sem a visão', 8);   // todos, menos o escondido e a nota só do mestre
  await m.op('cena.editar', { cena: ids.cena, visao: true });
  await comparar('com a parede no meio', 6);
  await m.op('cena.editar', { cena: ids.cena, luz: { global: false, escuridao: 0.9 } });
  await m.op('token.editar', { token: ids.jax, visao: { alcance: 4 } });
  await comparar('no escuro, só o que está perto', 3);
  await m.op('luz.criar', { cena: ids.cena, x: 350, y: 1350, claro: 4, penumbra: 6 });
  await comparar('a luz lá longe mostra quem está nela', 4);
  await m.op('nevoa.ligar', { cena: ids.cena, ativa: true });
  assert.equal((await m.op('nevoa.traco', { cena: ids.cena, modo: 'revelar', pontos: [{ x: 150, y: 150 }], r: 180 })).status, 200);
  await m.op('token.editar', { token: ids.jax, visao: { alcance: 40 } });
  await comparar('a névoa cobre quem está fora do que o mestre revelou, e a nota também', 3);
  await m.op('token.editar', { token: ids.jax, escondido: true });
  await comparar('o próprio token escondido continua aparecendo para o dono', 3);

  // O token com dono olha junto com os outros dele; o sem dono, sozinho.
  const tokens = [{ id: 'a', dono: 'ana' }, { id: 'b', dono: 'ana' }, { id: 'c', dono: 'bruno' }, { id: 'd', dono: null }, { id: 'e', dono: null }];
  assert.deepEqual(VC.olhosDe(tokens, tokens[0]), ['a', 'b']);
  assert.deepEqual(VC.olhosDe(tokens, tokens[3]), ['d']);
  assert.deepEqual(VC.olhosDe(tokens, undefined), []);
});

test('ver como: o mestre recebe o explorado do dono do token, só na conexão dele', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  await m.op('cena.editar', { cena: ids.cena, visao: true });
  const mestre = await m.ouvir('');
  const daAna = await m.ouvir(ana.cookie);
  const conexao = async visao => (await visao.esperar(item => item.evento === 'estado')).data.conexao;
  const [doMestre, dela] = [await conexao(mestre), await conexao(daAna)];
  assert.equal((await m.op('visao.como', { token: ids.jax, conexao: dela }, ana.cookie)).status, 403, 'só o mestre');
  assert.equal((await m.op('visao.como', { token: ids.jax, conexao: doMestre })).status, 200);
  const resposta = (await mestre.esperar(item => item.evento === 'visao.como')).data;
  assert.deepEqual([resposta.token, resposta.cena], [ids.jax, ids.cena]);
  assert.ok(E.quantas(E.abrir(resposta.explorado, 2000, 1500)) > 100);
  assert.deepEqual(resposta.explorado, (await m.pedir('/api/mesa/estado', { cookie: ana.cookie })).json.cena.explorado);
  mestre.limpar();
  await m.op('visao.como', { token: ids.capanga, conexao: doMestre });
  assert.equal((await mestre.esperar(item => item.evento === 'visao.como')).data.explorado, null, 'o guarda não tem dono: nada explorado');
  assert.ok(!daAna.eventos.some(item => item.evento === 'visao.como'), 'ninguém mais fica sabendo');
});
