// Os testes do caminho de um token: a conta (mesa-caminho.js), o servidor conferindo cada trecho e o que cada um vê passar.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('./mesa-caminho');
const { sleep, montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

test('a conta do caminho: as paradas, os metros, a velocidade e a faixa do MOVE', () => {
  assert.deepEqual(C.limparParadas([{ x: 1, y: '2' }, { x: 'a', y: 1 }, null, 7, { x: 3 }]), [{ x: 1, y: 2 }]);
  assert.deepEqual(C.limparParadas('x'), []);
  assert.equal(C.limparParadas(Array.from({ length: 90 }, (_, i) => ({ x: i, y: 0 }))).length, C.MAX_PARADAS);
  const pontos = C.montar({ x: 0, y: 0 }, [{ x: 0, y: 0 }, { x: 300, y: 0 }], { x: 300, y: 400 });
  assert.deepEqual(pontos, [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 400 }], 'sem pontos repetidos');
  assert.equal(C.comprimento(pontos), 700);
  assert.deepEqual(C.noCaminho(pontos, 500), { x: 300, y: 200, trecho: 1 });

  // O token na tela: a mesma velocidade no caminho todo, pelas paradas.
  const token = {};
  C.comecar(token, pontos, 1000, 100);
  const { duracao } = token.anda;
  assert.equal(duracao, 1000, '7 quadrados, a 7 por segundo');
  const onde = agora => { C.passo(token, agora); return [Math.round(token.vx), Math.round(token.vy)]; };
  assert.deepEqual(onde(1000 + 100), [70, 0]);
  assert.deepEqual(onde(1000 + 200), [140, 0]);
  assert.deepEqual(C.resto(token), [{ x: 140, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 400 }], 'o que falta');
  assert.deepEqual(onde(1000 + 700), [300, 190]);
  assert.equal(C.resto(token).length, 2, 'a parada já passou');
  assert.deepEqual(C.chegada(token), { x: 300, y: 400 });
  assert.equal(C.passo(token, 2000), false, 'chegou');
  assert.deepEqual([token.vx, token.vy, token.anda], [300, 400, null]);
  C.comecar(token, [{ x: 0, y: 0 }, { x: 90000, y: 0 }], 0, 100);
  assert.equal(token.anda.duracao, 2400, 'o caminho comprido demais não prende a tela');

  // MOVE 6: anda 12 m, corre 24 m.
  assert.deepEqual([0, 12, 12.1, 24, 25].map(metros => C.faixa(metros, 6)), ['anda', 'anda', 'corre', 'corre', 'alem']);
  assert.equal(C.faixa(99, 0), 'livre', 'sem MOVE, sem limite');

  // O pedaço que alguém vê: só o fim (quem chega) ou só o começo (quem sai), nunca um ponto escondido.
  const lista = [1, 2, 3, 4, 5].map(x => ({ x, y: 0 }));
  const ve = p => p.x !== 3;
  assert.deepEqual(C.trechoVisto(lista, ve, 'chegando').map(p => p.x), [4, 5]);
  assert.deepEqual(C.trechoVisto(lista, ve, 'saindo').map(p => p.x), [1, 2]);
  assert.deepEqual(C.enxugar([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 5 }]), [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 5 }]);
});

test('o servidor: o jogador dá a volta na parede com paradas, e nenhum trecho atravessa', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  // Uma parede em x = 600, de cima até 700: passa-se por baixo.
  await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [600, 0, 600, 700] }] });
  const onde = async id => { const { x, y } = (await m.pedir('/api/mesa/estado')).json.cena.tokens.find(token => token.id === id); return [x, y]; };
  const mover = (corpo, cookie = ana.cookie) => m.op('token.mover', { token: ids.jax, ...corpo }, cookie);
  assert.equal((await mover({ x: 950, y: 150 })).status, 409, 'reto, a parede segura');
  assert.equal((await mover({ x: 950, y: 150, caminho: [{ x: 350, y: 350 }] })).status, 409, 'o segundo trecho ainda atravessa');
  assert.equal((await mover({ x: 250, y: 450, caminho: [{ x: 950, y: 450 }] })).status, 409, 'a ida e a volta pela parede também não: cada trecho conta');
  assert.deepEqual(await onde(ids.jax), [150, 150]);
  const visao = await m.ouvir(bruno.cookie);
  visao.limpar();
  assert.equal((await mover({ x: 950, y: 150, caminho: [{ x: 350, y: 850 }, { x: 950, y: 850 }] })).status, 200);
  assert.deepEqual(await onde(ids.jax), [950, 150]);
  const evento = (await visao.esperar(item => item.evento === 'token' && item.data.id === ids.jax)).data;
  assert.deepEqual(evento.caminho, [{ x: 150, y: 150 }, { x: 350, y: 850 }, { x: 950, y: 850 }, { x: 950, y: 150 }], 'sem a visão ligada, todos veem o caminho inteiro');
  assert.equal((await m.pedir('/api/mesa/estado', { cookie: bruno.cookie })).json.cena.tokens.find(token => token.id === ids.jax).caminho, undefined, 'é só do passo, não fica guardado');
  assert.equal((await mover({ x: 950, y: 250, caminho: 'lixo' })).status, 200, 'paradas que não são pontos: em linha reta');
  // O mestre passa por tudo.
  assert.equal((await mover({ x: 150, y: 150, caminho: [{ x: 350, y: 350 }] }, '')).status, 200);
});

test('cada um vê passar só o pedaço do caminho que os olhos dele alcançam, e nada do resto sai do servidor', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  // Os dois à esquerda da parede em x = 600, que tem uma abertura embaixo (1200 a 1500). O capanga, à direita.
  await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [600, 0, 600, 1200] }] });
  await m.op('cena.editar', { cena: ids.cena, visao: true });
  await m.op('token.mover', { token: ids.jax, x: 150, y: 1350 });
  await m.op('token.mover', { token: ids.capanga, x: 950, y: 150 });
  const daAna = await m.ouvir(ana.cookie);
  const doMestre = await m.ouvir();
  assert.ok(!daAna.estado.cena.tokens.some(token => token.id === ids.capanga));
  // O capanga desce por trás da parede e passa pela abertura: a Ana recebe só o fim do caminho, do lugar em que ele aparece.
  const caminho = [{ x: 950, y: 750 }, { x: 750, y: 1350 }];
  await m.op('token.mover', { token: ids.capanga, x: 450, y: 1350, caminho });
  const veio = (await daAna.esperar(item => item.evento === 'token' && item.data.id === ids.capanga)).data;
  assert.ok(veio.caminho.length > 1 && veio.caminho.every(p => p.y > 900), JSON.stringify(veio.caminho));
  assert.deepEqual(veio.caminho[veio.caminho.length - 1], { x: 450, y: 1350 });
  assert.deepEqual((await doMestre.esperar(item => item.evento === 'token' && item.data.id === ids.capanga)).data.caminho.length, 4, 'o mestre, o caminho inteiro');
  // Ele volta para trás da parede: some, e o caminho vai só até a borda do que ela vê.
  daAna.limpar();
  await m.op('token.mover', { token: ids.capanga, x: 950, y: 150, caminho: [...caminho].reverse() });
  const foi = (await daAna.esperar(item => item.evento === 'token.sumir' && item.data.id === ids.capanga)).data;
  assert.ok(foi.caminho.length > 1 && foi.caminho.every(p => p.y > 900), JSON.stringify(foi.caminho));
  assert.deepEqual(foi.caminho[0], { x: 450, y: 1350 });
  assert.ok(!JSON.stringify(daAna.eventos).includes('"y":150,"tamanho"') || !JSON.stringify(daAna.eventos).includes(`"id":"${ids.capanga}","nome"`), 'o lugar em que ele parou não chega');
  // O que anda sempre fora da vista, e o escondido, não mandam nada.
  daAna.limpar();
  await m.op('token.mover', { token: ids.capanga, x: 1450, y: 250, caminho: [{ x: 1000, y: 300 }] });
  await m.op('token.mover', { token: ids.emboscada, x: 250, y: 1050 });
  await sleep(150);
  assert.ok(!JSON.stringify(daAna.eventos).includes(ids.capanga) && !JSON.stringify(daAna.eventos).includes(ids.emboscada));
});

test('quem agarra arrasta o agarrado pelo caminho, e o passo com paradas soma os metros de cada trecho', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  await m.op('token.mover', { token: ids.capanga, x: 250, y: 250 });
  await m.op('token.mover', { token: ids.nyx, x: 1500, y: 1400 });
  m.fila.push(10, 9, 1, 2);
  assert.equal((await m.op('luta.agarrar', { token: ids.jax, alvo: ids.capanga })).json.resultado.agarrou, true);
  await m.op('combate.iniciar', { cena: ids.cena });
  const doMestre = await m.ouvir();
  const passo = async corpo => { doMestre.limpar(); const feito = await m.op('token.mover', { token: ids.jax, ...corpo }, ana.cookie); assert.equal(feito.status, 200, feito.text); return (await doMestre.esperar(item => item.evento === 'token' && item.data.id === ids.capanga)).data; };
  // O Jax dá a volta: 4 quadrados para a direita e 3 para baixo. O capanga, a (100, 100) dele, vai ao lado pelo mesmo caminho.
  let capanga = await passo({ x: 550, y: 450, caminho: [{ x: 550, y: 150 }] });
  assert.deepEqual([capanga.x, capanga.y, capanga.caminho], [650, 550, [{ x: 250, y: 250 }, { x: 650, y: 250 }, { x: 650, y: 550 }]]);
  await m.mesa.tableApi.flush();
  const combate = () => JSON.parse(fs.readFileSync(path.join(m.dados, 'mesa', 'morana', 'mesa.json'), 'utf8')).combate;
  assert.equal(combate().andou[ids.jax].metros, 14, '7 quadrados de 2 m, e não os 4 em linha reta');
  // Uma parede só no lado do capanga: ele vem atrás, até a última parada de quem o agarra.
  await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [700, 500, 700, 1500] }] });
  capanga = await passo({ x: 850, y: 350, caminho: [{ x: 550, y: 350 }] });
  assert.deepEqual([capanga.x, capanga.y], [950, 450], 'por cima da parede, os dois passam');
  capanga = await passo({ x: 550, y: 450, caminho: [{ x: 850, y: 450 }] });
  assert.deepEqual([capanga.x, capanga.y, capanga.caminho], [850, 450, [{ x: 950, y: 450 }, { x: 850, y: 350 }, { x: 850, y: 450 }]]);
});
