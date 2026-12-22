// Os andares na mesma cena (M27, onda 5), como os níveis do Foundry 14: a conta (mesa-andares.js) e a mesa (os andares
// do mestre; o andar de cada coisa; a visão, o passo, a escada, o teleporte, a névoa e o explorado de cada andar; o
// ataque, a luta, a NET, os itens e o veículo só no mesmo andar; apagar, copiar e importar).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const AN = require('./mesa-andares');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const certo = resposta => { assert.equal(resposta.status, 200, resposta.text); return resposta.json.resultado; };
const recusado = (resposta, status, texto) => { assert.equal(resposta.status, status, resposta.text); if (texto) assert.match(resposta.json.erro, texto); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==', 'base64');

// ---------------- A conta ----------------
test('o andar de cada coisa: o que não tem (ou tem um que sumiu) fica no primeiro; a cena de um andar só não muda', () => {
  const cena = { andares: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], tokens: [{ id: 1, andar: 'b' }, { id: 2 }, { id: 3, andar: 'x' }], paredes: [{ id: 'p', andar: 'c' }], nevoa: { ativa: true, tracos: [{ x: 1, andar: 'b' }, { x: 2 }] } };
  assert.deepEqual(cena.tokens.map(token => AN.andarDe(cena, token)), ['b', 'a', 'a']);
  const doB = AN.doAndar(cena, 'b');
  assert.deepEqual([doB.tokens.map(token => token.id), doB.paredes, doB.nevoa.tracos.map(traco => traco.x)], [[1], [], [1]]);
  assert.equal(cena.tokens.length, 3, 'a cena não muda');
  assert.deepEqual(AN.doAndar(cena, 'a').tokens.map(token => token.id), [2, 3]);
  assert.equal(AN.inicial(cena), 'a');
  assert.equal(AN.inicial({ ...cena, andarInicial: 'c' }), 'c');
  assert.equal(AN.inicial({ ...cena, andarInicial: 'x' }), 'a', 'o inicial que sumiu');
  assert.deepEqual([AN.conferir(cena, 'b'), AN.conferir(cena, 'x'), AN.conferir(cena, undefined)], ['b', 'a', 'a']);
  assert.equal(AN.mesmo(cena, { andar: 'a' }, {}), true);
  assert.equal(AN.mesmo(cena, { andar: 'b' }, {}), false);
  // Um andar só (ou nenhum): tudo como antes.
  const um = { andares: [{ id: 'a' }], tokens: [{ id: 1, andar: 'z' }] };
  assert.equal(AN.doAndar(um, 'z'), um);
  assert.deepEqual([AN.andarDe(um, um.tokens[0]), AN.inicial(um), AN.varios(um), AN.varios({}), AN.varios(null)], ['', '', false, false, false]);
  assert.equal(AN.mesmo({}, { andar: 'a' }, { andar: 'b' }), true);
  // A escada leva a outro andar que existe.
  assert.deepEqual([AN.destinoDaEscada(cena, { andar: 'a', leva: 'b' }), AN.destinoDaEscada(cena, { andar: 'b', leva: 'b' }), AN.destinoDaEscada(cena, { leva: 'x' }), AN.destinoDaEscada(cena, {}), AN.destinoDaEscada(um, { leva: 'a' })], ['b', '', '', '', '']);
  // A região diz aonde a escada leva.
  assert.equal(require('./mesa-regioes').descrever({ leva: 'b', terreno: 2 }, [], cena.andares.map(andar => ({ ...andar, nome: andar.id.toUpperCase() }))), 'terreno × 2 · escada para B');
  assert.equal(require('./mesa-regioes').descrever({ leva: 'x' }, [], cena.andares), 'sem efeito');
  // Quem olha: o andar do token escolhido; senão, o do primeiro token; senão, o inicial.
  const tokens = [{ id: 't1', andar: 'c' }, { id: 't2', andar: 'b' }];
  assert.deepEqual([AN.deQuemOlha(cena, tokens, 't2'), AN.deQuemOlha(cena, tokens, 'nenhum'), AN.deQuemOlha(cena, [], null), AN.deQuemOlha(um, tokens, 't2')], ['b', 'c', 'a', '']);
});

// ---------------- A mesa ----------------
async function predio(t, extra = {}) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno, extra);
  const ver = async (cookie) => (await m.pedir('/api/mesa/estado', { cookie })).json.cena;
  const mapa = (await m.pedir('/api/mesa/midia', { method: 'POST', body: Buffer.concat([PNG, Buffer.from('andar de cima')]), type: 'image/png' })).json.midia;
  return { m, ana, bruno, ver, mapa, ...ids };
}

test('o mestre cria os andares: o mapa da cena vira o primeiro, com tudo o que já estava; cada um recebe os andares e o andar de cada coisa', async t => {
  const { m, ana, ver, mapa, jax, capanga, ...ids } = await predio(t);
  certo(await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [500, 0, 500, 400] }] }));
  recusado(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' }, ana.cookie), 403);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura', imagem: mapa, primeiro: 'Rua' })).andar;
  const doMestre = await ver();
  const [rua] = doMestre.andares;
  assert.deepEqual(doMestre.andares.map(andar => [andar.nome, Boolean(andar.imagem), andar.ve]), [['Rua', false, []], ['Cobertura', true, []]], 'o primeiro usa o mapa da cena (a cena de teste não tem mapa)');
  assert.equal(doMestre.andarInicial, rua.id);
  assert.ok(doMestre.tokens.every(token => token.andar === rua.id) && doMestre.paredes.every(parede => parede.andar === rua.id), 'o que já estava vai para o primeiro');
  // O que se cria vai para o andar pedido; sem ele, para o do token do pedido ou para o inicial.
  const parede = certo(await m.op('parede.criar', { cena: ids.cena, andar: cima, paredes: [{ c: [0, 500, 400, 500] }] })).paredes[0];
  const luz = certo(await m.op('luz.criar', { cena: ids.cena, x: 100, y: 100, claro: 4 })).luz;
  const drone = certo(await m.op('token.criar', { cena: ids.cena, npc: 'mooks:0', x: 300, y: 300, andar: cima })).token;
  const agora = await ver();
  assert.deepEqual([agora.paredes.find(item => item.id === parede).andar, agora.luzes.find(item => item.id === luz).andar, agora.tokens.find(item => item.id === drone).andar], [cima, rua.id, cima]);
  // O jogador recebe os andares (sem o mapa do primeiro, que é o da cena) e o andar das coisas que vê.
  const daAna = await ver(ana.cookie);
  assert.deepEqual(daAna.andares.map(andar => andar.nome), ['Rua', 'Cobertura']);
  assert.equal(daAna.tokens.find(token => token.id === jax).andar, rua.id);
  // Mudar o andar: o nome, o inicial, o que aparece por baixo; o mapa do primeiro é o da cena.
  certo(await m.op('andar.editar', { cena: ids.cena, andar: cima, mudancas: { nome: 'Telhado', inicial: true, ve: [rua.id, 'sumiu', cima] } }));
  const editado = await ver();
  assert.deepEqual([editado.andares[1].nome, editado.andares[1].ve, editado.andarInicial], ['Telhado', [rua.id], cima]);
  recusado(await m.op('andar.editar', { cena: ids.cena, andar: rua.id, mudancas: { imagem: mapa } }), 400, /primeiro andar é o da cena/);
  recusado(await m.op('andar.editar', { cena: ids.cena, andar: 'nada', mudancas: {} }), 404, /Andar não encontrado/);
  // Levar um token a outro andar (o mestre).
  recusado(await m.op('token.andar', { token: jax, andar: cima }, ana.cookie), 403);
  recusado(await m.op('token.andar', { token: jax, andar: 'nada' }), 404);
  certo(await m.op('token.andar', { token: capanga, andar: cima }));
  assert.equal((await ver()).tokens.find(token => token.id === capanga).andar, cima);
});

test('a visão, a névoa e as paredes são do andar: o token de outro andar não aparece, e a parede de lá não segura o passo daqui', async t => {
  const { m, ana, ver, jax, capanga, ...ids } = await predio(t);
  certo(await m.op('cena.editar', { cena: ids.cena, visao: true }));
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  const rua = (await ver()).andares[0].id;
  const vistos = async () => (await ver(ana.cookie)).tokens.map(token => token.id);
  assert.ok((await vistos()).includes(capanga), 'no mesmo andar, o Jax vê o capanga');
  certo(await m.op('token.andar', { token: capanga, andar: cima }));
  assert.ok(!(await vistos()).includes(capanga), 'em outro andar, não');
  // A parede do andar de cima não segura o Jax; a do andar dele, sim.
  certo(await m.op('parede.criar', { cena: ids.cena, andar: cima, paredes: [{ c: [400, 0, 400, 400] }] }));
  certo(await m.op('token.mover', { token: jax, x: 550, y: 150 }, ana.cookie));
  certo(await m.op('parede.criar', { cena: ids.cena, andar: rua, paredes: [{ c: [700, 0, 700, 400] }] }));
  recusado(await m.op('token.mover', { token: jax, x: 850, y: 150 }, ana.cookie), 409, /parede bloqueia/);
  // A névoa de cada andar: revelar tudo em cima não revela a rua.
  certo(await m.op('nevoa.ligar', { cena: ids.cena, ativa: true }));
  certo(await m.op('token.andar', { token: capanga, andar: rua }));
  certo(await m.op('nevoa.tudo', { cena: ids.cena, andar: cima }));
  assert.ok(!(await vistos()).includes(capanga), 'a rua segue coberta');
  certo(await m.op('nevoa.tudo', { cena: ids.cena, andar: rua }));
  assert.ok((await vistos()).includes(capanga), 'revelada a rua, aparece');
  const tracos = (await ver()).nevoa.tracos;
  assert.deepEqual(tracos.map(traco => traco.andar).sort(), [cima, rua].sort(), 'um revelar tudo por andar');
  certo(await m.op('nevoa.limpar', { cena: ids.cena, andar: rua }));
  assert.deepEqual((await ver()).nevoa.tracos.map(traco => traco.andar), [cima], 'cobrir a rua deixa o de cima');
  certo(await m.op('nevoa.traco', { cena: ids.cena, andar: cima, modo: 'revelar', r: 50, pontos: [{ x: 10, y: 10 }] }));
  assert.equal((await ver()).nevoa.tracos.at(-1).andar, cima);
  // O explorado é de cada andar.
  certo(await m.op('nevoa.ligar', { cena: ids.cena, ativa: false }));
  certo(await m.op('token.mover', { token: jax, x: 600, y: 300 }, ana.cookie));
  await m.mesa.tableApi.flush();
  const { explorados } = await ver(ana.cookie);
  assert.deepEqual(Object.keys(explorados).sort(), [cima, rua].sort());
  assert.ok(explorados[rua], 'a rua, que o Jax viu');
  assert.equal(explorados[cima], null, 'o andar de cima, que ninguém viu');
});

test('a escada leva o token ao outro andar, no meio dela; o teleporte vai à região de outro andar', async t => {
  const { m, ana, ver, jax, nyx, ...ids } = await predio(t);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  const rua = (await ver()).andares[0].id;
  const quadrado = (x, y) => [{ tipo: 'retangulo', x, y, w: 200, h: 200 }];
  recusado(await m.op('regiao.criar', { cena: ids.cena, andar: rua, regiao: { nome: 'Escada', formas: quadrado(400, 0), leva: 'nada' } }), 400, /escada leva a outro andar/);
  const subir = certo(await m.op('regiao.criar', { cena: ids.cena, andar: rua, regiao: { nome: 'Escada', formas: quadrado(400, 0), leva: cima } })).regiao;
  certo(await m.op('regiao.criar', { cena: ids.cena, andar: cima, regiao: { nome: 'Escada', formas: quadrado(400, 0), leva: rua } }));
  certo(await m.op('token.mover', { token: jax, x: 650, y: 150 }, ana.cookie));
  const depois = (await ver()).tokens.find(token => token.id === jax);
  assert.deepEqual([depois.andar, depois.x, depois.y], [cima, 550, 150], 'sobe e para no meio da escada');
  // Dentro da escada de cima, andar não desce de novo; sair e voltar desce.
  certo(await m.op('token.mover', { token: jax, x: 450, y: 50 }, ana.cookie));
  assert.equal((await ver()).tokens.find(token => token.id === jax).andar, cima);
  certo(await m.op('token.mover', { token: jax, x: 850, y: 150 }, ana.cookie));
  certo(await m.op('token.mover', { token: jax, x: 550, y: 150 }, ana.cookie));
  assert.equal((await ver()).tokens.find(token => token.id === jax).andar, rua, 'desceu');
  // Apagar a escada de baixo; o teleporte para a região de outro andar leva junto.
  certo(await m.op('regiao.apagar', { regiao: subir }));
  const chegada = certo(await m.op('regiao.criar', { cena: ids.cena, andar: cima, regiao: { nome: 'Heliponto', formas: quadrado(1000, 1000) } })).regiao;
  certo(await m.op('regiao.criar', { cena: ids.cena, andar: rua, regiao: { nome: 'Elevador', formas: quadrado(0, 400), teleporte: chegada } }));
  certo(await m.op('token.mover', { token: nyx, x: 150, y: 450 }));
  const nyxDepois = (await ver()).tokens.find(token => token.id === nyx);
  assert.deepEqual([nyxDepois.andar, nyxDepois.x, nyxDepois.y], [cima, 1150, 1150]);
  // A escada sem destino: tirar o leva.
  const outra = certo(await m.op('regiao.criar', { cena: ids.cena, andar: rua, regiao: { formas: quadrado(1400, 0), leva: cima } })).regiao;
  certo(await m.op('regiao.editar', { regiao: outra, mudancas: { leva: null } }));
  assert.equal('leva' in (await ver()).regioes.find(regiao => regiao.id === outra), false);
});

test('o ataque, a luta, a NET, os itens e o veículo valem só no mesmo andar', async t => {
  const { m, ana, ver, jax, nyx, capanga, ...ids } = await predio(t);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  certo(await m.op('token.andar', { token: nyx, andar: cima }));
  certo(await m.op('token.andar', { token: capanga, andar: cima }));
  recusado(await m.op('ataque', { atacante: capanga, arma: 'npc:1', modo: 'tiro', alvo: jax }), 400, /outro andar/);
  recusado(await m.op('luta.agarrar', { token: jax, alvo: nyx }), 400, /outro andar/);
  // A NET: o ponto de acesso do andar de cima.
  const arquitetura = certo(await m.op('arquitetura.salvar', { arquitetura: { nome: 'Teste', andares: [{ andar: 1, ramo: 'a', tipo: 'arquivo', dv: 6 }] } })).id;
  const ponto = certo(await m.op('net.ponto.criar', { cena: ids.cena, andar: cima, x: 150, y: 150, ponto: { nome: 'Terminal', arquitetura, exigeDeck: false } })).ponto;
  const conectar = await m.op('net.conectar', { ponto, token: jax }, ana.cookie);
  recusado(conectar, 400, /outro andar/);
  // O veículo do andar de cima.
  const ficha = certo(await m.op('npc.salvar', { npc: { nome: 'Yaiba', tipo: 'veiculo', hp: 35, assentos: 3, stats: { MOVE: 60 }, sp: { cabeca: 0, corpo: 0 } } })).id;
  const moto = certo(await m.op('token.criar', { cena: ids.cena, npc: ficha, x: 200, y: 150, andar: cima })).token;
  recusado(await m.op('veiculo.embarcar', { token: jax, veiculo: moto }, ana.cookie), 409, /outro andar/);
  assert.equal((await ver()).tokens.find(token => token.id === jax).dentro, undefined);
});

test('apagar um andar: os tokens descem ao primeiro e o resto sai; com um só, a cena volta a ser de um andar', async t => {
  const { m, ver, jax, ...ids } = await predio(t);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  const sotao = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Sótão' })).andar;
  const rua = (await ver()).andares[0].id;
  recusado(await m.op('andar.apagar', { cena: ids.cena, andar: rua }), 400, /primeiro andar/);
  certo(await m.op('andar.editar', { cena: ids.cena, andar: sotao, mudancas: { mover: -1 } }));
  assert.deepEqual((await ver()).andares.map(andar => andar.nome), ['Térreo', 'Sótão', 'Cobertura']);
  recusado(await m.op('andar.editar', { cena: ids.cena, andar: sotao, mudancas: { mover: -1 } }), 400, /fica embaixo/);
  certo(await m.op('token.andar', { token: jax, andar: cima }));
  certo(await m.op('parede.criar', { cena: ids.cena, andar: cima, paredes: [{ c: [0, 0, 100, 100] }] }));
  certo(await m.op('regiao.criar', { cena: ids.cena, andar: rua, regiao: { formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }], leva: cima } }));
  certo(await m.op('andar.editar', { cena: ids.cena, andar: sotao, mudancas: { ve: [cima], inicial: true } }));
  certo(await m.op('andar.editar', { cena: ids.cena, andar: cima, mudancas: { inicial: true } }));
  certo(await m.op('andar.apagar', { cena: ids.cena, andar: cima }));
  const depois = await ver();
  assert.deepEqual([depois.andares.length, depois.paredes.length, depois.tokens.find(token => token.id === jax).andar, depois.andares[1].ve, 'leva' in depois.regioes[0]], [2, 0, rua, [], false]);
  await m.mesa.tableApi.flush();
  const guardada = JSON.parse(fs.readFileSync(path.join(m.dados, 'mesa', 'morana', 'cenas', `${ids.cena}.json`), 'utf8'));
  assert.ok(!JSON.stringify(guardada).includes(cima), 'nada guardado aponta para o andar apagado: o token, o que aparece por baixo, o inicial');
  certo(await m.op('andar.apagar', { cena: ids.cena, andar: sotao }));
  const umSo = await ver();
  assert.equal(umSo.andares, undefined);
  assert.equal(umSo.andarInicial, undefined);
  assert.ok(umSo.tokens.every(token => !('andar' in token)) && umSo.regioes.every(regiao => !('andar' in regiao)));
});

test('a cena copiada leva os andares e os mapas deles; a importada traz os andares e o andar de cada coisa', async t => {
  const { m, ver, mapa, ...ids } = await predio(t);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura', imagem: mapa })).andar;
  const outra = (await m.pedir('/api/campanhas', { method: 'POST', body: { nome: 'Corpo e Alma' } })).json.campanha.id;
  certo(await m.op('cena.copiarPara', { cena: ids.cena, para: outra }));
  const copia = (await m.pedir(`/api/mesa/estado?campanha=${outra}`)).json.cena;
  assert.deepEqual(copia.andares.map(andar => andar.nome), ['Térreo', 'Cobertura']);
  assert.ok(copia.tokens.length && copia.tokens.every(token => token.andar === copia.andares[0].id));
  assert.ok(fs.existsSync(path.join(m.dados, 'mesa', outra, 'midia', mapa)), 'o mapa do andar na outra campanha');
  assert.ok(cima);
  // A importação: os andares vêm do Foundry, com o andar de cada coisa; o que vem sem andar fica no primeiro.
  const importada = certo(await m.op('cena.importar', { cena: {
    nome: 'Prédio', origem: { mundo: 'teste', id: 'p1' }, andarInicial: 'n2',
    andares: [{ id: 'n1', nome: 'Térreo' }, { id: 'n2', nome: 'Laje', imagem: mapa, ve: ['n1', 'zz'] }],
    paredes: [{ c: [0, 0, 100, 0], andar: 'n2' }, { c: [0, 0, 0, 100] }],
    luzes: [{ x: 10, y: 10, claro: 2, andar: 'n2' }], tokens: [{ nome: 'Drone', x: 100, y: 100, andar: 'n2' }],
    regioes: [{ nome: 'Escada', formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }], leva: 'n2', andar: 'n1' }, { nome: 'Fora', formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }], leva: 'zz', andar: 'n2' }],
    notas: [{ x: 5, y: 5, titulo: 'Bilhete', andar: 'n2' }]
  } })).cena;
  certo(await m.op('cena.ativar', { cena: importada }));
  const veio = await ver();
  assert.deepEqual([veio.andares.map(andar => [andar.id, andar.nome, andar.ve]), veio.andarInicial], [[['n1', 'Térreo', []], ['n2', 'Laje', ['n1']]], 'n2']);
  assert.ok(veio.andares[1].imagem.includes(mapa));
  assert.deepEqual([veio.paredes.map(parede => parede.andar), veio.luzes.map(luz => luz.andar), veio.tokens.map(token => token.andar), veio.notas.map(nota => nota.andar)], [['n2', 'n1'], ['n2'], ['n2'], ['n2']]);
  assert.deepEqual(veio.regioes.map(regiao => [regiao.nome, regiao.andar, regiao.leva]), [['Escada', 'n1', 'n2'], ['Fora', 'n2', undefined]]);
  await m.mesa.tableApi.flush();
  const guardada = JSON.parse(fs.readFileSync(path.join(m.dados, 'mesa', 'morana', 'cenas', `${importada}.json`), 'utf8'));
  assert.deepEqual(guardada.andares.map(andar => andar.ve), [[], ['n1']], 'guardado, o que aparece por baixo só com os andares que vieram');
});

test('cada um recebe o andar das coisas; a nota, o ponto de acesso e a porta de outro andar não aparecem nem abrem', async t => {
  const { m, ana, ver, jax, capanga, mapa, ...ids } = await predio(t);
  const daRua = (await m.pedir('/api/mesa/midia', { method: 'POST', body: Buffer.concat([PNG, Buffer.from('a rua')]), type: 'image/png' })).json.midia;
  certo(await m.op('cena.editar', { cena: ids.cena, visao: true, imagem: daRua }));
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura', imagem: mapa })).andar;
  const cena0 = await ver();
  const rua = cena0.andares[0].id;
  assert.deepEqual([cena0.andares[0].imagem.includes(daRua), cena0.andares[1].imagem.includes(mapa)], [true, true], 'o mapa do primeiro andar é o da cena');
  // A luz do token, a região e as paredes vão com o andar.
  certo(await m.op('token.editar', { token: capanga, luz: { claro: 2, penumbra: 4 } }));
  assert.equal((await ver()).luzes.find(luz => luz.token).andar, rua);
  certo(await m.op('regiao.criar', { cena: ids.cena, andar: rua, regiao: { nome: 'Pátio', visivel: true, formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 300, h: 300 }] } }));
  const porta = certo(await m.op('parede.criar', { cena: ids.cena, andar: cima, paredes: [{ c: [100, 300, 400, 300], porta: 1 }] })).paredes[0];
  certo(await m.op('parede.criar', { cena: ids.cena, andar: rua, paredes: [{ c: [100, 330, 400, 330] }] }));
  assert.deepEqual((await ver()).paredes.map(parede => parede.andar).sort(), [cima, rua].sort(), 'o mestre recebe o andar de cada parede');
  // A nota e o ponto de acesso à vista: só os do andar do Jax.
  certo(await m.op('nota.criar', { cena: ids.cena, andar: cima, x: 200, y: 200, titulo: 'Em cima', mostrar: 'vista' }));
  certo(await m.op('nota.criar', { cena: ids.cena, andar: rua, x: 250, y: 250, titulo: 'Na rua', mostrar: 'vista' }));
  const arquitetura = certo(await m.op('arquitetura.salvar', { arquitetura: { nome: 'Teste', andares: [{ andar: 1, ramo: 'a', tipo: 'arquivo', dv: 6 }] } })).id;
  certo(await m.op('net.ponto.criar', { cena: ids.cena, andar: cima, x: 200, y: 100, ponto: { nome: 'Terminal de cima', arquitetura } }));
  certo(await m.op('net.ponto.criar', { cena: ids.cena, andar: rua, x: 300, y: 100, ponto: { nome: 'Terminal da rua', arquitetura } }));
  const daAna = await ver(ana.cookie);
  assert.deepEqual(daAna.notas.map(nota => [nota.titulo, nota.andar]), [['Na rua', rua]]);
  assert.deepEqual(daAna.pontosNet.map(ponto => [ponto.nome, ponto.andar]), [['Terminal da rua', rua]]);
  assert.deepEqual(daAna.regioes.map(regiao => [regiao.nome, regiao.andar]), [['Pátio', rua]]);
  assert.deepEqual(daAna.paredes.map(parede => parede.andar).sort(), [cima, rua].sort(), 'as paredes de cada andar, com o andar');
  // A porta do andar de cima não abre para quem está embaixo; de cima, abre.
  recusado(await m.op('porta', { parede: porta }, ana.cookie), 403, /vê essa porta/);
  certo(await m.op('token.andar', { token: jax, andar: cima }));
  certo(await m.op('porta', { parede: porta }, ana.cookie));
  assert.deepEqual((await ver(ana.cookie)).notas.map(nota => nota.titulo), ['Em cima'], 'em cima, a nota de cima');
});

test('o explorado de cada andar conta as paredes dele, e o passo em cima marca o de cima', async t => {
  const { m, ana, ver, jax, ...ids } = await predio(t);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  const rua = (await ver()).andares[0].id;
  const EXP = require('./mesa-explorado');
  const vistas = guardado => EXP.quantas(EXP.abrir(guardado, 2000, 1500));
  // Uma caixa em volta do Jax (em 150, 150) só no térreo: ali ele vê pouco; no mesmo lugar, em cima, vê longe.
  const caixa = [[50, 50, 350, 50], [350, 50, 350, 350], [350, 350, 50, 350], [50, 350, 50, 50]].map(c => ({ c }));
  certo(await m.op('parede.criar', { cena: ids.cena, andar: rua, paredes: caixa }));
  certo(await m.op('cena.editar', { cena: ids.cena, visao: true }));
  certo(await m.op('token.andar', { token: jax, andar: cima }));
  certo(await m.op('token.mover', { token: jax, x: 150, y: 250 }, ana.cookie));
  await m.mesa.tableApi.flush();
  const { explorados } = await ver(ana.cookie);
  assert.ok(explorados[cima], 'o passo em cima marca o explorado de cima');
  assert.ok(vistas(explorados[cima]) > vistas(explorados[rua]) * 3, `em cima vê longe (${vistas(explorados[cima])}); na caixa do térreo, pouco (${vistas(explorados[rua])})`);
});

test('no escuro, a luz do térreo não clareia o explorado de cima', async t => {
  const { m, ana, ver, jax, ...ids } = await predio(t);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  const rua = (await ver()).andares[0].id;
  // O Jax vê 2 m no escuro; a luz de 20 m é do térreo. Ele fica em cima, debaixo dela, e a cena escurece.
  certo(await m.op('token.editar', { token: jax, alcance: 2 }));
  certo(await m.op('luz.criar', { cena: ids.cena, andar: rua, x: 1000, y: 750, claro: 20 }));
  const EXP = require('./mesa-explorado');
  const vistas = guardado => EXP.quantas(EXP.abrir(guardado, 2000, 1500));
  certo(await m.op('token.andar', { token: jax, andar: cima }));
  certo(await m.op('token.mover', { token: jax, x: 950, y: 750 }, ana.cookie));
  certo(await m.op('cena.editar', { cena: ids.cena, visao: true, luz: { global: false, escuridao: 1 } }));
  await m.mesa.tableApi.flush();
  const emCima = vistas((await ver(ana.cookie)).explorados[cima]);
  certo(await m.op('token.andar', { token: jax, andar: rua }));
  certo(await m.op('token.mover', { token: jax, x: 1050, y: 750 }, ana.cookie));
  await m.mesa.tableApi.flush();
  const naRua = vistas((await ver(ana.cookie)).explorados[rua]);
  assert.ok(naRua > (emCima + 1) * 10, `com a luz, a rua (${naRua}); no escuro de cima, quase nada (${emCima})`);
});

test('o veículo leva ao outro andar quem está dentro; quem está dentro não vai sozinho', async t => {
  const { m, ana, ver, jax, ...ids } = await predio(t);
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  const ficha = certo(await m.op('npc.salvar', { npc: { nome: 'Yaiba', tipo: 'veiculo', hp: 35, assentos: 3, stats: { MOVE: 60 }, sp: { cabeca: 0, corpo: 0 } } })).id;
  const moto = certo(await m.op('token.criar', { cena: ids.cena, npc: ficha, x: 200, y: 150 })).token;
  certo(await m.op('veiculo.embarcar', { token: jax, veiculo: moto }, ana.cookie));
  recusado(await m.op('token.andar', { token: jax, andar: cima }), 409, /Desça do veículo/);
  certo(await m.op('token.andar', { token: moto, andar: cima }));
  assert.equal((await ver()).tokens.find(token => token.id === jax).andar, cima, 'quem está dentro vai junto');
});

test('os itens no chão ficam no andar de quem largou: de outro andar não se vê nem se pega, e o andar com item de personagem não se apaga', async t => {
  const m = await montar(t);
  const linha = (uid, id, nome, extra = {}) => ({ uid, id, nome, qtd: 1, ...extra });
  const comItens = { ...fichaJax, resultado: { ...fichaJax.resultado, dinheiro: { saldo: 100 }, itens: [linha('b', 'core_gear:binoculars', 'Binóculos', { uso: 'carregando' }), linha('mp', 'core_ammo:heavy-pistol-basic', 'Munição', { qtd: 30 })] } };
  const ana = await m.jogador('Ana', comItens);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  certo(await m.op('cena.editar', { cena: ids.cena, visao: true }));
  const cima = certo(await m.op('andar.criar', { cena: ids.cena, nome: 'Cobertura' })).andar;
  const rua = (await m.pedir('/api/mesa/estado')).json.cena.andares[0].id;
  certo(await m.op('token.andar', { token: ids.nyx, andar: cima }));
  certo(await m.op('itens.largar', { token: ids.jax, item: 'b' }, ana.cookie));
  const chao = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json.itensNoChao;
  const [monte] = await chao();
  assert.equal(monte.andar, rua, 'no andar do Jax');
  assert.ok(monte.perto.includes(ids.jax) && !monte.perto.includes(ids.nyx), 'a Nyx, em cima, a 2 m, não está perto');
  assert.deepEqual(await chao(bruno.cookie), [], 'a Nyx, em cima, não o vê');
  // Sem a visão, o jogador vê o chão da cena toda; pegar de outro andar, não.
  certo(await m.op('cena.editar', { cena: ids.cena, visao: false }));
  recusado(await m.op('itens.pegar', { token: ids.nyx, monte: monte.id, item: monte.itens[0].id }, bruno.cookie), 409, /outro andar/);
  // O Jax sobe e larga a munição no mesmo ponto (o pedido não diz o andar: vale o do token): ela fica num monte de cima, e
  // o andar de cima não se apaga com ela lá.
  certo(await m.op('token.andar', { token: ids.jax, andar: cima }));
  certo(await m.op('itens.largar', { token: ids.jax, item: 'mp' }, ana.cookie));
  assert.deepEqual((await chao()).map(item => [item.andar, item.itens.length]).sort(), [[cima, 1], [rua, 1]].sort(), 'um monte em cada andar');
  recusado(await m.op('andar.apagar', { cena: ids.cena, andar: cima }), 409, /item de personagem/);
});

test('até 12 andares por cena', async t => {
  const { m, ...ids } = await predio(t);
  for (let i = 0; i < 11; i += 1) certo(await m.op('andar.criar', { cena: ids.cena, nome: `Andar ${i + 2}` }));
  recusado(await m.op('andar.criar', { cena: ids.cena, nome: 'Demais' }), 400, /Até 12 andares/);
});
