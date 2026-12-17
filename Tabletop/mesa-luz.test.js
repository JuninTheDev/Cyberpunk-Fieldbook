// Os testes da luz da mesa: a conta (mesa-luz.js e o cone em mesa-visao.js) e o que o servidor guarda e manda de cada luz.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./mesa-luz');
const V = require('./mesa-visao');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

test('a conta da luz: os campos, a queda, a escuridão e a animação', () => {
  assert.deepEqual(L.camposDaLuz({}), { intensidade: 0.5, angulo: 360, direcao: 0, animacao: '', velocidade: 5 });
  assert.deepEqual(L.camposDaLuz({ alpha: 0.3 }).intensidade, 0.3, 'a cena antiga tem alpha');
  assert.deepEqual(L.camposDaLuz({ intensidade: 9, angulo: 999, direcao: -90, animacao: 'explodir', velocidade: 99 }), { intensidade: 1, angulo: 360, direcao: 270, animacao: '', velocidade: 10 });
  const antes = { intensidade: 0.8, angulo: 60, direcao: 45, animacao: 'neon', velocidade: 3 };
  assert.deepEqual(L.camposDaLuz({ direcao: 100 }, antes), { ...antes, direcao: 100 }, 'editar troca só o que veio');
  assert.equal(L.guardada({ angulo: 60 }).angulo, 360, 'o ângulo antigo, sem direção, nunca valeu: continua um círculo');
  assert.equal(L.guardada({ angulo: 60, direcao: 0 }).angulo, 60);

  // A queda: cheia no centro, sempre descendo, zero na borda, e clara ainda no fim da parte clara.
  for (const clara of [0, 0.3, 0.5, 1]) {
    let antesDela = Infinity;
    for (let t = 0; t <= 1.0001; t += 0.05) { const nivel = L.queda(t, clara); assert.ok(nivel <= antesDela && nivel >= 0, `desce em ${t}`); antesDela = nivel; }
    assert.equal(L.queda(1, clara), 0);
  }
  assert.equal(L.queda(0, 0.5), 1);
  assert.ok(L.queda(0.5, 0.5) > 0.6, 'na borda da parte clara ainda se vê bem');
  assert.ok(L.queda(0.95, 0.5) < 0.1, 'e some sem degrau');
  const luz = { x: 0, y: 0, claro: 100, penumbra: 200, angulo: 90, direcao: 0 };
  assert.ok(L.nivelNoPonto(luz, { x: 0, y: 50 }, V.noCone) > 0.9);
  assert.equal(L.nivelNoPonto(luz, { x: 0, y: -50 }, V.noCone), 0, 'atrás do cone');
  assert.equal(L.nivelNoPonto(luz, { x: 0, y: 250 }, V.noCone), 0, 'fora do raio');

  // A escuridão: de dia não muda o mapa; de noite escurece, menos para o mestre. O explorado é mais escuro que o visto.
  assert.deepEqual(L.ambienteDaCena(0), [1, 1, 1]);
  const media = cor => cor.reduce((a, b) => a + b, 0) / 3;
  assert.ok(media(L.ambienteDaCena(1)) < 0.25 && media(L.ambienteDaCena(1)) > 0.05);
  assert.ok(media(L.ambienteDaCena(1, true)) > media(L.ambienteDaCena(1)) * 1.8);
  for (const d of [0, 0.5, 1]) assert.ok(media(L.penumbraDoExplorado(d)) < media(L.ambienteDaCena(d)), `o explorado é mais escuro que o visto (${d})`);

  // A animação: discreta, parada quando não há, e duas luzes não tremem juntas.
  assert.deepEqual(L.animar({ animacao: '' }, 1234), { nivel: 1, raio: 1 });
  for (const animacao of L.ANIMACOES.filter(Boolean)) {
    const niveis = Array.from({ length: 600 }, (_, i) => L.animar({ animacao, velocidade: 5 }, i * 33, 0.2));
    assert.ok(niveis.every(n => n.nivel >= 0.2 && n.nivel <= 1.03 && n.raio >= 0.9 && n.raio <= 1.02), animacao);
    assert.ok(Math.max(...niveis.map(n => n.nivel)) - Math.min(...niveis.map(n => n.nivel)) > 0.1, `${animacao} se mexe`);
  }
  assert.notEqual(L.animar({ animacao: 'tremular' }, 500, 0.1).nivel, L.animar({ animacao: 'tremular' }, 500, 0.7).nivel);
});

test('o cone: 0 aponta para baixo e cresce no sentido horário, e só ilumina dentro dele', () => {
  const luz = (direcao, angulo = 60) => [{ x: 0, y: 0, raio: 500, angulo, direcao }];
  const [baixo, esquerda, cima, direita] = [{ x: 0, y: 100 }, { x: -100, y: 0 }, { x: 0, y: -100 }, { x: 100, y: 0 }];
  for (const [direcao, dentro] of [[0, baixo], [90, esquerda], [180, cima], [270, direita], [360, baixo]]) {
    for (const p of [baixo, esquerda, cima, direita]) assert.equal(V.iluminado([], luz(direcao), p), p === dentro, `${direcao} graus, ${JSON.stringify(p)}`);
  }
  assert.ok(V.iluminado([], luz(0), { x: 50, y: 100 }), '27 graus do meio: dentro dos 30');
  assert.ok(!V.iluminado([], luz(0), { x: 70, y: 100 }), '35 graus: fora');
  assert.ok(V.iluminado([], luz(350), { x: 50, y: 100 }) !== V.iluminado([], luz(350), { x: -50, y: 100 }), 'a volta passa pelo zero');
  for (const p of [baixo, cima]) assert.ok(V.iluminado([], luz(0, 360), p), '360 é um círculo');
  const parede = { c: [-50, 50, 50, 50], porta: 0, estado: 0, visao: 20, luz: 20, movimento: 20 };
  assert.ok(!V.iluminado([parede], luz(0), baixo), 'a parede continua segurando a luz do cone');
});

test('o servidor: a luz em cone guarda o jeito dela, e o que fica fora do cone não chega ao jogador', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  // O Jax em (150, 150), sem ver nada no escuro; o capanga a 14 m dele.
  await m.op('cena.editar', { cena: ids.cena, visao: true, luz: { global: false, escuridao: 1 } });
  await m.op('token.editar', { token: ids.jax, alcance: 0 });
  await m.op('token.mover', { token: ids.capanga, x: 850, y: 450 });
  const estado = cookie => m.pedir('/api/mesa/estado', { cookie }).then(r => r.json);
  const ve = async () => JSON.stringify(await estado(ana.cookie)).includes(ids.capanga);
  assert.ok(!(await ve()));
  // Uma luz acima do capanga, em cone, apontada para baixo: ilumina o capanga.
  const { luz } = (await m.op('luz.criar', { cena: ids.cena, x: 850, y: 250, claro: 4, penumbra: 8, cor: '#ff2d55', intensidade: 0.8, angulo: 60, direcao: 0, animacao: 'neon', velocidade: 7 })).json.resultado;
  const jeito = ({ intensidade, angulo, direcao, animacao, velocidade }) => ({ intensidade, angulo, direcao, animacao, velocidade });
  const daAna = (await estado(ana.cookie)).cena.luzes;
  assert.deepEqual(daAna.map(jeito), [{ intensidade: 0.8, angulo: 60, direcao: 0, animacao: 'neon', velocidade: 7 }]);
  assert.equal(daAna[0].id, undefined);
  assert.ok(await ve(), 'dentro do cone, aparece');
  // Virada para cima, ela não ilumina mais o capanga: ele some, também nos eventos.
  const visao = await m.ouvir(ana.cookie);
  visao.limpar();
  await m.op('luz.editar', { luz, direcao: 180 });
  assert.ok(await visao.esperar(item => item.evento === 'token.sumir' && item.data.id === ids.capanga), 'o capanga some para a Ana');
  assert.ok(!(await ve()));
  assert.deepEqual((await estado()).cena.luzes.map(jeito), [{ intensidade: 0.8, angulo: 60, direcao: 180, animacao: 'neon', velocidade: 7 }], 'o resto ficou como estava');
  // Um círculo de novo: ilumina de todos os lados. O que não vale é conferido.
  await m.op('luz.editar', { luz, angulo: 360, intensidade: 40, animacao: '<b>', velocidade: -3 });
  assert.ok(await ve());
  const doMestre = (await estado()).cena.luzes[0];
  assert.deepEqual([doMestre.intensidade, doMestre.angulo, doMestre.animacao, doMestre.cor, doMestre.metros.claro], [1, undefined, undefined, '#ff2d55', 4]);
  assert.equal((await m.op('luz.editar', { luz, intensidade: 1 }, ana.cookie)).status, 403);
  await m.op('luz.editar', { luz, escondida: true });
  assert.deepEqual([(await estado(ana.cookie)).cena.luzes.length, await ve()], [0, false], 'a escondida não chega nem ilumina');
  await m.op('luz.criar', { cena: ids.cena, x: 850, y: 250, claro: 4, penumbra: 8, escondida: true });
  assert.deepEqual([(await estado(ana.cookie)).cena.luzes.length, (await estado()).cena.luzes.length], [0, 2], 'a que já nasce escondida, também não');
});
