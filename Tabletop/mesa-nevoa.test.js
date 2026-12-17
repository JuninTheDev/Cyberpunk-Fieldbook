// Os testes do explorado: a conta das células (mesa-explorado.js) e o que o servidor guarda e manda de cada conta
// (mesa-nevoa.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('./mesa-explorado');
const V = require('./mesa-visao');
const { iniciar } = require('./testar');
const { sleep, montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const viu = (mapa, x, y) => Boolean(mapa.vistas[Math.floor(y / mapa.celula) * mapa.colunas + Math.floor(x / mapa.celula)]);

test('a grade do explorado: marca o que o olho vê, com a parede, o alcance e a luz, e vai e volta compacta', () => {
  const parede = { c: [500, -10, 500, 1010], porta: 0, estado: 0, visao: 20, luz: 20, movimento: 20 };
  const olho = { x: 250, y: 500, alcance: 100 };
  const poligono = V.poligono([parede], olho, 2000, 1000);
  const tudo = E.novo(2000, 1000);
  assert.ok(E.marcar(tudo, olho, poligono) > 0);
  assert.deepEqual([viu(tudo, 20, 20), viu(tudo, 480, 900), viu(tudo, 520, 500)], [true, true, false], 'com a luz global, tudo até a parede');
  assert.equal(E.marcar(tudo, olho, poligono), 0, 'de novo: nada de novo');
  // Sem a luz global: o alcance do olho e o que uma luz alcança (deste lado da parede).
  const escuro = E.novo(2000, 1000);
  const luzes = [{ x: 100, y: 900, raio: 90 }, { x: 560, y: 500, raio: 300 }];
  E.marcar(escuro, olho, poligono, E.iluminadas(escuro, V, [parede], luzes, 2000, 1000));
  assert.deepEqual([viu(escuro, 250, 450), viu(escuro, 100, 880), viu(escuro, 100, 200), viu(escuro, 440, 500), viu(escuro, 600, 500)], [true, true, false, false, false]);
  const cone = E.iluminadas(escuro, V, [], [{ x: 1000, y: 500, raio: 200, angulo: 90, direcao: 0 }], 2000, 1000);
  assert.deepEqual([viu({ ...escuro, vistas: cone }, 1000, 600), viu({ ...escuro, vistas: cone }, 1000, 400)], [true, false], 'a luz em cone');
  // As células de cada luz ficam guardadas: só a luz que mudou, ou que tem a porta no alcance, é refeita.
  const guardadas = new Map();
  const porta = { c: [700, 400, 700, 600], porta: 1, estado: 0, visao: 20, luz: 20, movimento: 20 };
  const claras = quais => { const vistas = E.iluminadas(escuro, V, [porta], quais, 2000, 1000, guardadas); return (x, y) => viu({ ...escuro, vistas }, x, y); };
  const duas = [{ x: 600, y: 500, raio: 200 }, { x: 1500, y: 500, raio: 200 }];
  assert.deepEqual([claras(duas)(600, 500), claras(duas)(1500, 500), claras(duas)(750, 500), guardadas.size], [true, true, false, 2]);
  porta.estado = 1;
  assert.deepEqual([claras(duas)(750, 500), guardadas.size], [true, 3], 'a porta aberta deixa a luz passar, e só ela foi refeita');
  // Guardar e abrir.
  const pacote = JSON.parse(JSON.stringify(E.empacotar(escuro)));
  assert.deepEqual(E.abrir(pacote, 2000, 1000).vistas, escuro.vistas);
  assert.ok(JSON.stringify(pacote).length < 600, `${JSON.stringify(pacote).length} bytes`);
  assert.equal(E.quantas(E.abrir(pacote, 3000, 1000)), 0, 'outro tamanho de mapa: começa do zero');
  for (const dados of ['', '!!!', '/////w==', pacote.dados.slice(0, 8)]) assert.equal(E.quantas(E.abrir({ ...pacote, dados }, 2000, 1000)), 0, `estragado: ${dados}`);
});

test('o explorado no servidor: por conta, pelo caminho que o token andou, em qualquer aparelho, e o mestre manda esquecer', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  // Três salas lado a lado: A (até 600), B (600 a 1200, com a passagem de baixo) e C (depois de 1200, fechada).
  await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [600, 0, 600, 1200] }, { c: [1200, 0, 1200, 1500] }] });
  const mapaDe = cena => E.abrir(cena.explorado, 2000, 1500);
  const cenaDe = cookie => m.pedir('/api/mesa/estado', { cookie }).then(r => r.json.cena);
  assert.equal('explorado' in (await cenaDe(ana.cookie)), false, 'sem a visão ligada, não há o que explorar');
  await m.op('cena.editar', { cena: ids.cena, visao: true });
  let daAna = mapaDe(await cenaDe(ana.cookie));
  assert.deepEqual([viu(daAna, 300, 700), viu(daAna, 900, 300), viu(daAna, 1500, 300)], [true, false, false], 'a sala dela');
  assert.equal('explorado' in (await cenaDe()), false, 'o mestre vê tudo: não recebe');

  // A Ana vai à sala B e volta. O Bruno, parado, não ganha nada com isso, nem recebe o dela.
  await m.op('token.mover', { token: ids.jax, x: 350, y: 1350 }, ana.cookie);
  await m.op('token.mover', { token: ids.jax, x: 350, y: 1350, caminho: [{ x: 900, y: 1350 }] }, ana.cookie);
  daAna = mapaDe(await cenaDe(ana.cookie));
  assert.deepEqual([viu(daAna, 900, 300), viu(daAna, 1500, 300)], [true, false], 'a sala B ficou vista; a C, não');
  const doBruno = mapaDe(await cenaDe(bruno.cookie));
  assert.deepEqual([viu(doBruno, 300, 700), viu(doBruno, 900, 300)], [true, false], 'cada conta com o dela');
  // O navegador não tem como mandar o que viu: nenhuma operação aceita.
  await m.op('token.editar', { token: ids.nyx, hp: { atual: 40 }, explorado: (await cenaDe(ana.cookie)).explorado }, bruno.cookie);
  assert.ok(!viu(mapaDe(await cenaDe(bruno.cookie)), 900, 300));

  // Fica fora do mesa.json, e outro servidor com os mesmos dados (reiniciou) lê de volta.
  await m.mesa.tableApi.flush();
  const pasta = path.join(m.dados, 'mesa', 'morana');
  const guardado = fs.readFileSync(path.join(pasta, 'explorado', `${ids.cena}.json`), 'utf8');
  assert.ok(guardado.length < 2500, `${guardado.length} bytes para duas contas`);
  for (const nome of fs.readdirSync(pasta, { recursive: true }).filter(item => /\.json$/.test(item) && !/explorado/.test(item))) assert.ok(!fs.readFileSync(path.join(pasta, nome), 'utf8').includes('colunas'), nome);
  const outro = await iniciar({ porta: 0, dados: m.dados, semente: false, silencioso: true, chave: true });
  try {
    const cena = await (await fetch(`${outro.url.replace('localhost', '127.0.0.1')}/api/mesa/estado`, { headers: { Cookie: ana.cookie } })).json();
    assert.ok(viu(mapaDe(cena.cena), 900, 300), 'depois de reiniciar, ela ainda lembra da sala B');
  } finally { await outro.fechar(); }

  // Esquecer: todos voltam só ao que veem agora.
  await m.op('visao.esquecer', { cena: ids.cena });
  daAna = mapaDe(await cenaDe(ana.cookie));
  assert.deepEqual([viu(daAna, 900, 300), viu(daAna, 300, 700)], [false, true]);
  // O mapa novo, do mesmo tamanho, e a cena apagada: o explorado antigo não vale nem fica no disco.
  await m.op('token.mover', { token: ids.jax, x: 900, y: 1350 });
  await m.op('token.mover', { token: ids.jax, x: 350, y: 1350 });
  assert.ok(viu(mapaDe(await cenaDe(ana.cookie)), 900, 300));
  const imagem = (await m.pedir('/api/mesa/midia?nome=mapa.svg', { method: 'POST', body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), type: 'image/svg+xml' })).json;
  await m.op('cena.editar', { cena: ids.cena, imagem: imagem && (imagem.midia || imagem.arquivo || imagem.nome) });
  assert.ok(!viu(mapaDe(await cenaDe(ana.cookie)), 900, 300), 'outro mapa: começa do zero');
  await m.mesa.tableApi.flush();
  assert.ok(fs.existsSync(path.join(pasta, 'explorado', `${ids.cena}.json`)));
  await m.op('cena.apagar', { cena: ids.cena });
  await m.mesa.tableApi.flush();
  await sleep(50);
  assert.ok(!fs.existsSync(path.join(pasta, 'explorado', `${ids.cena}.json`)), 'a cena apagada leva o explorado dela');
});

test('o explorado sem a luz global: só o alcance e o que está claro, e a porta que abre conta sem ninguém andar', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  const porta = (await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [600, 0, 600, 100] }, { c: [600, 200, 600, 1500] }, { c: [600, 100, 600, 200], porta: 1 }] })).json.resultado.paredes[2];
  await m.op('cena.editar', { cena: ids.cena, visao: true, luz: { global: false, escuridao: 1 } });
  await m.op('token.editar', { token: ids.jax, alcance: 2 });
  await m.op('visao.esquecer', { cena: ids.cena });
  const mapa = async () => E.abrir((await m.pedir('/api/mesa/estado', { cookie: ana.cookie })).json.cena.explorado, 2000, 1500);
  let visto = await mapa();
  assert.deepEqual([viu(visto, 150, 200), viu(visto, 150, 900), viu(visto, 900, 150)], [true, false, false], 'só os 2 m em volta');
  // Uma luz escondida do outro lado não conta; uma que se vê, conta quando a porta abre.
  await m.op('luz.criar', { cena: ids.cena, x: 1300, y: 150, claro: 2, penumbra: 4, escondido: true });
  await m.op('luz.criar', { cena: ids.cena, x: 900, y: 150, claro: 2, penumbra: 4 });
  visto = await mapa();
  assert.ok(!viu(visto, 900, 150), 'a porta ainda está fechada');
  await m.op('porta', { parede: porta, estado: 1 });
  visto = await mapa();
  assert.deepEqual([viu(visto, 900, 150), viu(visto, 1300, 150)], [true, false]);
});
