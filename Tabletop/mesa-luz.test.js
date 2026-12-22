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

// ---------------- O bloco 3 (o mapa), a onda 1: a treva, a visão do cyberware e as animações novas ----------------
test('a treva e as animações novas: a conta', () => {
  // A treva: cheia na parte clara do raio, some devagar até a borda.
  assert.deepEqual(L.paradasDaTreva(0.5, 4).map(([t, nivel]) => [t, Math.round(nivel * 100) / 100]), [[0, 1], [0.25, 1], [0.5, 1], [0.75, 0.5], [1, 0]]);
  for (const clara of [0, 0.4, 1]) {
    let antes = Infinity;
    for (let t = 0; t <= 1.0001; t += 0.05) { const nivel = L.quedaDaTreva(t, clara); assert.ok(nivel <= antes && nivel >= 0, `desce em ${t}`); antes = nivel; }
    assert.equal(L.quedaDaTreva(1, clara), 0, 'zero na borda');
  }
  assert.equal(L.quedaDaTreva(0.5, 1), 1, 'toda clara: cheia até a borda');
  const media = cor => cor.reduce((a, b) => a + b, 0) / 3;
  assert.ok(media(L.corDaTreva(true)) > media(L.corDaTreva(false)), 'o mestre vê a treva mais clara');
  assert.ok(media(L.corDaTreva(false)) < media(L.ambienteDaCena(1)), 'a treva é mais escura que a noite fechada');

  // As animações: oito, cada uma com o nome.
  assert.deepEqual(L.ANIMACOES, ['', 'tremular', 'pulsar', 'neon', 'estrobo', 'sirene', 'faisca', 'onda']);
  for (const animacao of L.ANIMACOES) assert.ok(L.NOMES_DAS_ANIMACOES[animacao], animacao);
  const niveis = (animacao, velocidade = 5) => Array.from({ length: 2000 }, (_, i) => L.animar({ animacao, velocidade }, i * 7, 0.3));
  const parte = (lista, conta) => lista.filter(conta).length / lista.length;
  // O estroboscópio: aceso ou quase apagado, aceso um quarto do tempo.
  const estrobo = niveis('estrobo');
  assert.deepEqual([...new Set(estrobo.map(n => n.nivel))].sort(), [0.22, 1]);
  assert.ok(parte(estrobo, n => n.nivel === 1) > 0.2 && parte(estrobo, n => n.nivel === 1) < 0.3, 'um quarto do tempo');
  // A sirene: o feixe forte passa rápido.
  const sirene = niveis('sirene');
  assert.ok(Math.max(...sirene.map(n => n.nivel)) > 0.99 && Math.min(...sirene.map(n => n.nivel)) < 0.31);
  assert.ok(parte(sirene, n => n.nivel > 0.9) < 0.15, 'forte só quando o feixe passa');
  // A faísca: quase sempre fraca, com estalos.
  const faisca = niveis('faisca');
  assert.ok(parte(faisca, n => n.nivel < 0.36) > 0.6 && parte(faisca, n => n.nivel > 0.85) > 0.05);
  // A onda: o raio vai junto com a força.
  assert.ok(niveis('onda').every(n => Math.abs((n.nivel - 0.65) / 0.35 - (n.raio - 0.9) / 0.1) < 1e-9));
  for (const animacao of ['estrobo', 'sirene', 'faisca', 'onda']) assert.notDeepEqual(niveis(animacao, 1), niveis(animacao, 10), `${animacao}: a velocidade conta`);
});

test('a treva na vista: só a visão no escuro enxerga dentro, e a parede de luz a segura', () => {
  const treva = { x: 500, y: 0, raio: 200 };
  const dentro = { x: 500, y: 50 };
  const normal = [{ x: 0, y: 0, alcance: 1000 }];
  const ciber = [{ x: 0, y: 0, alcance: 1000, escuro: true }];
  const curto = [{ x: 0, y: 0, alcance: 300, escuro: true }];
  const dia = { global: true, luzes: [], trevas: [treva] };
  assert.deepEqual([V.naTreva([], [treva], dentro), V.naTreva([], [{ ...treva, raio: 0 }], dentro), V.naTreva([], [treva], { x: 800, y: 0 })], [true, false, false]);
  assert.equal(V.pontoVisto(normal, dentro, [], dia), false, 'nem de dia, com a luz global');
  assert.equal(V.pontoVisto(normal, { x: 800, y: 0 }, [], dia), true, 'fora dela, como antes');
  assert.equal(V.pontoVisto(ciber, dentro, [], dia), true, 'a visão no escuro vê');
  assert.equal(V.pontoVisto(curto, dentro, [], dia), false, 'só no alcance dela');
  assert.equal(V.pontoVisto([...normal, ...ciber], dentro, [], dia), true, 'basta um olho');
  const lampada = { global: false, luzes: [{ x: 500, y: 0, raio: 400 }], trevas: [treva] };
  assert.equal(V.pontoVisto(normal, dentro, [], lampada), false, 'a luz não clareia a treva');
  assert.equal(V.pontoVisto(normal, { x: 800, y: 0 }, [], lampada), true, 'fora da treva, a luz clareia');
  // A parede que segura só a luz (a vista passa) também segura a treva.
  const vidro = { c: [400, -300, 400, 300], porta: 0, estado: 0, visao: 0, luz: 20, movimento: 20 };
  assert.equal(V.pontoVisto(normal, { x: 330, y: 0 }, [], dia), false);
  assert.equal(V.pontoVisto(normal, { x: 330, y: 0 }, [vidro], dia), true, 'a parede de luz segura a treva');
  const muro = { ...vidro, visao: 20 };
  assert.equal(V.pontoVisto(ciber, { x: 330, y: 0 }, [muro], dia), true, 'do lado de cá do muro, sem treva');
  assert.equal(V.pontoVisto(ciber, dentro, [muro], dia), false, 'a visão no escuro não atravessa o muro');
  assert.equal(V.pontoVisto(normal, dentro, [], { global: true, luzes: [], trevas: [] }), true, 'sem treva, como antes');
});

test('a treva no explorado: só a visão no escuro marca o que está nela', () => {
  const E = require('./mesa-explorado');
  const viu = (mapa, x, y) => Boolean(mapa.vistas[Math.floor(y / mapa.celula) * mapa.colunas + Math.floor(x / mapa.celula)]);
  const treva = [{ x: 1000, y: 500, raio: 200 }];
  const olho = { x: 250, y: 500, alcance: 2000 };
  const poligono = V.poligono([], olho, 2000, 1000);
  const normal = E.novo(2000, 1000);
  const escuras = E.iluminadas(normal, V, [], treva, 2000, 1000);
  E.marcar(normal, olho, poligono, null, escuras);
  assert.deepEqual([viu(normal, 600, 500), viu(normal, 1000, 500), viu(normal, 1300, 500)], [true, false, true], 'com a luz global, tudo menos a treva');
  const ciber = E.novo(2000, 1000);
  E.marcar(ciber, { ...olho, escuro: true }, poligono, null, escuras);
  assert.ok(viu(ciber, 1000, 500), 'a visão no escuro marca');
  const curto = E.novo(2000, 1000);
  E.marcar(curto, { ...olho, escuro: true, alcance: 500 }, poligono, null, escuras);
  assert.deepEqual([viu(curto, 1000, 500), viu(curto, 1500, 200)], [false, true], 'na treva, só no alcance; fora dela, a luz global');
});

test('o servidor: a treva esconde quem está nela, menos de quem enxerga no escuro (o Low Light / IR / UV da ficha)', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', { ...fichaNyx, resultado: { ...fichaNyx.resultado, itens: [{ uid: 'o', id: 'core_cyberware:low-light-ir-uv', nome: 'Low Light / IR / UV' }] } });
  const ids = await cenaComTokens(m, ana, bruno);
  // De dia, com a luz global e a visão ligada: o capanga em (950, 750), a uns 16 m dos dois.
  await m.op('cena.editar', { cena: ids.cena, visao: true });
  const estado = cookie => m.pedir('/api/mesa/estado', { cookie }).then(r => r.json);
  const ve = async cookie => JSON.stringify(await estado(cookie)).includes(ids.capanga);
  assert.deepEqual([await ve(ana.cookie), await ve(bruno.cookie)], [true, true]);
  assert.equal((await m.op('luz.criar', { cena: ids.cena, x: 950, y: 750, claro: 3, penumbra: 4, trevas: true }, ana.cookie)).status, 403, 'só o mestre');
  const { luz } = (await m.op('luz.criar', { cena: ids.cena, x: 950, y: 750, claro: 3, penumbra: 4, trevas: true, cor: '#ff0000', angulo: 60, direcao: 0 })).json.resultado;
  const doMestre = async () => (await estado()).cena.luzes.find(item => item.id === luz);
  assert.deepEqual((({ trevas, cor, angulo }) => ({ trevas, cor, angulo }))(await doMestre()), { trevas: true, cor: null, angulo: undefined }, 'a treva: sem cor, sempre um círculo');
  assert.deepEqual((await estado(ana.cookie)).cena.luzes.map(item => item.trevas), [true], 'o jogador recebe a treva, para desenhar');
  assert.equal(await ve(ana.cookie), false, 'o Jax não vê o capanga na treva, nem de dia');
  assert.equal(await ve(bruno.cookie), true, 'a Nyx, com o Low Light / IR / UV, vê');
  const tokenDe = async (cookie, id) => (await estado(cookie)).cena.tokens.find(item => item.id === id);
  assert.deepEqual((await tokenDe(bruno.cookie, ids.nyx)).visao, { modo: 'escuro', alcance: 30, cyber: true }, 'a visão diz que vem do cyberware');
  assert.deepEqual((await tokenDe(ana.cookie, ids.jax)).visao, { modo: 'normal', alcance: 30 });
  // O mestre desliga a visão no escuro do token: a do cyberware continua.
  await m.op('token.editar', { token: ids.nyx, visao: { modo: 'normal' } });
  assert.equal(await ve(bruno.cookie), true);
  // O mestre liga no Jax: ele vê, no alcance da visão.
  await m.op('token.editar', { token: ids.jax, visao: { modo: 'escuro' } });
  assert.equal(await ve(ana.cookie), true, 'com a visão no escuro ligada');
  await m.op('token.editar', { token: ids.jax, alcance: 10 });
  assert.equal(await ve(ana.cookie), false, 'fora do alcance dela, não');
  await m.op('token.editar', { token: ids.jax, alcance: 30, visao: { modo: 'normal' } });
  // A treva escondida não vale (como a luz escondida); a que volta a ser luz, também não.
  await m.op('luz.editar', { luz, escondido: true });
  assert.deepEqual([(await estado(ana.cookie)).cena.luzes.length, await ve(ana.cookie)], [0, true]);
  await m.op('luz.editar', { luz, escondido: false });
  assert.equal(await ve(ana.cookie), false);
  await m.op('luz.editar', { luz, trevas: false, cor: '#00ff00' });
  assert.deepEqual([(await doMestre()).trevas, (await doMestre()).cor, await ve(ana.cookie)], [undefined, '#00ff00', true], 'virou luz');
  await m.op('luz.editar', { luz, trevas: true });
  assert.deepEqual([(await doMestre()).trevas, (await doMestre()).cor, (await doMestre()).metros.claro, await ve(ana.cookie)], [true, null, 3, false], 'e treva de novo, com o mesmo raio');
  // O explorado: a Ana não marca a treva; a Nyx marca.
  const E = require('./mesa-explorado');
  const viu = (mapa, x, y) => Boolean(mapa.vistas[Math.floor(y / mapa.celula) * mapa.colunas + Math.floor(x / mapa.celula)]);
  await m.op('visao.esquecer', { cena: ids.cena });
  const mapaDe = async cookie => E.abrir((await estado(cookie)).cena.explorado, 2000, 1500);
  assert.deepEqual([viu(await mapaDe(ana.cookie), 950, 750), viu(await mapaDe(ana.cookie), 950, 1100)], [false, true]);
  assert.equal(viu(await mapaDe(bruno.cookie), 950, 750), true);
});
