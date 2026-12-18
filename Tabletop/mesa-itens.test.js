// Testes dos itens na mesa (mesa-itens.js): largar, pegar, dar, mostrar e o saque do mestre. Em todos, o que importa é que
// o item está na ficha ou no chão, nunca nos dois e nunca em nenhum; e que o jogador só recebe o que pode ver.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { montar, linhaDe, sleep } = require('./teste-ajuda');

const linha = (uid, id, nome, extra = {}) => ({ uid, id, nome, qtd: 1, ...extra });
const ficha = (nome, apelido, itens, saldo = 1000) => ({
  nome, apelido, role: 'solo', stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, EMP: 4 },
  resultado: { stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, EMP: 4 }, derivados: { hp: 45 }, pericias: [], dinheiro: { saldo }, itens }
});
const doJax = () => ficha('Jax Moreno', 'Jax', [
  linha('p', 'core_weapons:heavy-pistol', 'Pistola pesada', { uso: 'equipado', municao: 'mp' }), linha('mp', 'core_ammo:heavy-pistol-basic', 'Munição', { qtd: 30 }),
  linha('b', 'core_gear:binoculars', 'Binóculos', { uso: 'carregando' })
]);
// A cena de 100 px = 2 m: o Jax em (150, 150), a Nyx a 2 quadrados dele e o capanga longe.
async function sala(t, { paredes = [], visao = false } = {}) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', doJax());
  const bruno = await m.jogador('Bruno', ficha('Iris Tanaka', 'Nyx', [], 50));
  const cena = (await m.op('cena.importar', { cena: { nome: 'Galpão', largura: 2000, altura: 1000, grade: { tamanho: 100, metros: 2 }, visao, paredes, origem: { mundo: 'teste', id: 'galpao' } } })).json.resultado.cena;
  await m.op('cena.ativar', { cena });
  const por = async dados => (await m.op('token.criar', { cena, ...dados })).json.resultado.token;
  const jax = await por({ personagem: ana.personagem.id, x: 150, y: 150 });
  const nyx = await por({ personagem: bruno.personagem.id, x: 350, y: 150 });
  const capanga = await por({ npc: 'mooks:0', x: 1550, y: 750 });
  const chao = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json.itensNoChao;
  const doc = async quem => (await m.pedir(`/api/personagens/${quem.personagem.id}`)).json.personagem;
  const registro = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json.registro.map(entrada => entrada.texto || (entrada.item && `${entrada.quem} mostra ${entrada.item.nome}`));
  return { m, ana, bruno, cena, jax, nyx, capanga, chao, doc, registro };
}
// Quantas unidades de um item do catálogo há nas fichas e no chão juntos.
const contar = async (a, id) => {
  const fichas = (await Promise.all([a.doc(a.ana), a.doc(a.bruno)])).flatMap(doc => doc.mesa.itens);
  const chao = (await a.chao()).flatMap(monte => monte.itens);
  return [...fichas, ...chao].filter(item => item.catalogo === id).reduce((soma, item) => soma + item.qtd, 0);
};

test('largar e pegar: a arma cai com as balas do pente, some da ficha, e quem pega a tem igual', async t => {
  const a = await sala(t);
  const antes = linhaDe(await a.doc(a.ana), 'p');
  assert.equal(antes.pente.atual, 8);
  const vendo = await a.m.ouvir(a.bruno.cookie);
  const largou = await a.m.op('itens.largar', { token: a.jax, item: 'p' }, a.ana.cookie);
  assert.equal(largou.status, 200, largou.text);
  assert.equal(linhaDe(await a.doc(a.ana), 'p'), undefined, 'saiu da ficha');
  const [monte] = await a.chao(a.bruno.cookie);
  assert.deepEqual([monte.x, monte.y, monte.tipo, monte.eb, monte.itens.map(item => [item.nome, item.tipo, item.qtd])], [150, 150, 'chao', 0, [['Pistola pesada', 'weapon', 1]]]);
  assert.ok(await vendo.esperar(item => item.evento === 'itens' && item.data.itens.length === 1), 'o outro jogador vê cair, ao vivo');
  const armas = async () => (await a.m.pedir('/api/mesa/estado', { cookie: a.ana.cookie })).json.cena.tokens.find(token => token.id === a.jax).armas.map(arma => arma.nome);
  assert.ok(!(await armas()).includes('Pistola pesada'), 'e do ataque');

  // A Nyx está a 4 m: alcança.
  const pegou = await a.m.op('itens.pegar', { token: a.nyx, monte: monte.id, item: monte.itens[0].id }, a.bruno.cookie);
  assert.equal(pegou.status, 200, pegou.text);
  const agora = (await a.doc(a.bruno)).mesa.itens.find(item => item.catalogo === 'core_weapons:heavy-pistol');
  assert.deepEqual([agora.pente, agora.municao], [{ atual: 8, max: 8 }, antes.municao], 'com as 8 balas');
  assert.deepEqual(await a.chao(), [], 'o monte vazio some');
  assert.deepEqual((await a.registro(a.ana.cookie)).slice(-2), ['Jax Moreno largou Pistola pesada no chão.', 'Iris Tanaka pegou Pistola pesada.']);
});

test('a pilha e o dinheiro: largar uma parte, juntar no mesmo monte, pegar uma parte, e o que não fecha é recusado', async t => {
  const a = await sala(t);
  const total = await contar(a, 'core_ammo:heavy-pistol-basic');
  assert.equal((await a.m.op('itens.largar', { token: a.jax, item: 'mp', qtd: 10, eb: 200 }, a.ana.cookie)).status, 200);
  assert.equal((await a.m.op('itens.largar', { token: a.jax, item: 'b' }, a.ana.cookie)).status, 200);
  const [monte, ...outros] = await a.chao(a.ana.cookie);
  assert.deepEqual([outros.length, monte.eb, monte.itens.map(item => item.qtd)], [0, 200, [10, 1]], 'tudo no mesmo quadrado é um monte só');
  assert.equal((await a.doc(a.ana)).mesa.dinheiro, 800);
  const balas = monte.itens[0].id;
  for (const qtd of [0, 11, 2.5, -3, 'dez']) assert.equal((await a.m.op('itens.pegar', { token: a.nyx, monte: monte.id, item: balas, qtd }, a.bruno.cookie)).status, 400, String(qtd));
  assert.equal((await a.m.op('itens.pegar', { token: a.nyx, monte: monte.id, item: balas, qtd: 4 }, a.bruno.cookie)).status, 200);
  assert.deepEqual((await a.chao())[0].itens.map(item => item.qtd), [6, 1]);
  assert.equal(await contar(a, 'core_ammo:heavy-pistol-basic'), total, 'nenhuma bala sumiu nem dobrou');
  assert.equal((await a.m.op('itens.pegar', { token: a.nyx, monte: monte.id, tudo: true }, a.bruno.cookie)).status, 200);
  assert.deepEqual([await a.chao(), (await a.doc(a.bruno)).mesa.dinheiro], [[], 250]);
  assert.equal(await contar(a, 'core_ammo:heavy-pistol-basic'), total);
  // Mais dinheiro do que tem: nada muda, nem o item que ia junto.
  const semSaldo = await a.m.op('itens.largar', { token: a.jax, item: 'p', eb: 5000 }, a.ana.cookie);
  assert.equal(semSaldo.status, 400);
  assert.match(semSaldo.json.erro, /Só tem 800eb/);
  assert.equal((await a.doc(a.ana)).mesa.itens.filter(item => item.catalogo === 'core_weapons:heavy-pistol').length, 1, 'a pistola voltou');
  assert.deepEqual(await a.chao(), []);
});

test('dois pegam o mesmo item ao mesmo tempo: só um leva', async t => {
  const a = await sala(t);
  await a.m.op('token.mover', { token: a.nyx, x: 250, y: 150 });
  assert.equal((await a.m.op('itens.largar', { token: a.jax, item: 'b' }, a.ana.cookie)).status, 200);
  const [monte] = await a.chao();
  const respostas = await Promise.all([[a.nyx, a.bruno], [a.jax, a.ana], [a.nyx, a.bruno]].map(([token, quem]) => a.m.op('itens.pegar', { token, monte: monte.id, item: monte.itens[0].id }, quem.cookie)));
  assert.deepEqual(respostas.map(resposta => resposta.status).sort(), [200, 404, 404]);
  assert.equal(await contar(a, 'core_gear:binoculars'), 1);
});

test('dar: passa direto para quem está perto, com as balas; longe, atrás da parede ou para um NPC, não', async t => {
  const a = await sala(t, { paredes: [{ c: [450, 0, 450, 1000], visao: 0, movimento: 20, luz: 0 }] });
  const deu = await a.m.op('itens.dar', { token: a.jax, para: a.nyx, item: 'p', eb: 100 }, a.ana.cookie);
  assert.equal(deu.status, 200, deu.text);
  const [jax, nyx] = [await a.doc(a.ana), await a.doc(a.bruno)];
  assert.deepEqual([jax.mesa.dinheiro, nyx.mesa.dinheiro, linhaDe(jax, 'p')], [900, 150, undefined]);
  assert.equal(nyx.mesa.itens.find(item => item.catalogo === 'core_weapons:heavy-pistol').pente.atual, 8);
  assert.equal((await a.registro(a.bruno.cookie)).at(-1), 'Jax Moreno deu Pistola pesada e 100eb para Iris Tanaka.');
  const dar = (para, ...quem) => a.m.op('itens.dar', { token: a.jax, para, item: 'b' }, quem.length ? quem[0] : a.ana.cookie);
  assert.match((await dar(a.capanga)).json.erro, /não tem ficha/);
  assert.equal((await dar(a.nyx, a.bruno.cookie)).status, 403, 'só com o token dele');
  assert.equal((await dar(a.jax)).status, 400);
  await a.m.op('token.mover', { token: a.nyx, x: 550, y: 150 });
  assert.match((await dar(a.nyx)).json.erro, /Uma parede separa/);
  await a.m.op('token.mover', { token: a.nyx, x: 350, y: 950 });
  assert.match((await dar(a.nyx)).json.erro, /Longe demais: Iris Tanaka está a \d+ m \(alcance 4 m\)/);
  assert.equal((await dar(a.nyx, undefined)).status, 200, 'o mestre passa de qualquer lugar');
  assert.equal(await contar(a, 'core_gear:binoculars'), 1);
});

test('o recipiente: trancado ou longe, o jogador não sabe o que há dentro; aberto e perto, guarda e pega', async t => {
  const a = await sala(t);
  assert.equal((await a.m.op('itens.criar', { cena: a.cena, x: 150, y: 250, nome: 'Baú', recipiente: true }, a.ana.cookie)).status, 403);
  const criado = await a.m.op('itens.criar', { cena: a.cena, x: 150, y: 250, nome: 'Baú', recipiente: true, trancado: true, eb: 300, itens: [{ id: 'core_weapons:smg', qtd: 2 }, { id: 'core_ammo:medium-pistol-basic', qtd: 40 }] });
  assert.equal(criado.status, 200, criado.text);
  const { monte } = criado.json.resultado;
  assert.deepEqual((await a.chao()).map(bau => [bau.nome, bau.eb, bau.itens.map(item => [item.nome, item.qtd])]), [['Baú', 300, [['SMG', 1], ['SMG', 1], ['Munição de pistola média · básica', 30], ['Munição de pistola média · básica', 10]]]], 'o que não empilha, um por um, e a munição em pilhas de 30');
  const [fechado] = await a.chao(a.ana.cookie);
  assert.deepEqual(Object.keys(fechado).sort(), ['aberto', 'id', 'nome', 'perto', 'tipo', 'trancado', 'x', 'y'], 'trancado: nem o conteúdo nem o dinheiro saem do servidor');
  assert.match((await a.m.op('itens.pegar', { token: a.jax, monte, tudo: true }, a.ana.cookie)).json.erro, /trancado/);
  assert.equal((await a.m.op('itens.largar', { token: a.jax, item: 'b', monte }, a.ana.cookie)).status, 409);
  assert.equal((await a.m.op('itens.editar', { monte, trancado: false })).status, 200);
  assert.deepEqual([(await a.chao(a.ana.cookie))[0].eb, (await a.chao(a.ana.cookie))[0].perto], [300, [a.jax]]);
  await a.m.op('token.mover', { token: a.nyx, x: 1050, y: 150 });
  assert.equal((await a.chao(a.bruno.cookie))[0].itens, undefined, 'longe, só o baú');
  assert.equal((await a.m.op('itens.largar', { token: a.jax, item: 'b', monte }, a.ana.cookie)).status, 200);
  assert.equal((await a.m.op('itens.pegar', { token: a.jax, monte, tudo: true }, a.ana.cookie)).status, 200);
  assert.deepEqual((await a.chao()).map(bau => [bau.nome, bau.itens.length, bau.eb]), [['Baú', 0, 0]], 'o baú vazio fica');
});

test('o escondido e o que está atrás da parede não chegam ao jogador, nem para pegar', async t => {
  const a = await sala(t, { visao: true, paredes: [{ c: [450, 0, 450, 1000], visao: 20, movimento: 20, luz: 20 }] });
  const criar = dados => a.m.op('itens.criar', { cena: a.cena, itens: [{ id: 'core_gear:binoculars', qtd: 1 }], ...dados }).then(resposta => resposta.json.resultado.monte);
  const escondido = await criar({ x: 150, y: 150, escondido: true });
  const atras = await criar({ x: 550, y: 150 });
  assert.deepEqual(await a.chao(a.ana.cookie), []);
  assert.equal((await a.chao()).length, 2);
  for (const monte of [escondido, atras]) assert.equal((await a.m.op('itens.pegar', { token: a.jax, monte, tudo: true }, a.ana.cookie)).status, 404);
  const vendo = await a.m.ouvir(a.ana.cookie);
  await a.m.op('itens.editar', { monte: escondido, escondido: false });
  assert.ok(await vendo.esperar(item => item.evento === 'itens' && item.data.itens.some(monte => monte.id === escondido)), 'revelado, aparece na hora');
  // O token que anda para o outro lado passa a ver, e deixa de ver o de antes.
  await a.m.op('token.mover', { token: a.jax, x: 650, y: 150 });
  assert.ok(await vendo.esperar(item => item.evento === 'itens' && item.data.itens.length === 1 && item.data.itens[0].id === atras));
});

test('o saque do NPC, o cartão no chat, e apagar: o que era de um personagem pede certeza, e segura a cena', async t => {
  const a = await sala(t);
  const saque = await a.m.op('itens.saquear', { token: a.capanga });
  assert.equal(saque.status, 200, saque.text);
  assert.ok(saque.json.resultado.itens >= 1);
  assert.equal((await a.m.op('itens.saquear', { token: a.capanga })).status, 409, 'uma vez só');
  assert.equal((await a.m.op('itens.mostrar', { personagem: a.ana.personagem.id, item: 'b' }, a.bruno.cookie)).status, 403);
  assert.equal((await a.m.op('itens.mostrar', { personagem: a.ana.personagem.id, item: 'b' }, a.ana.cookie)).status, 200);
  const cartao = (await a.m.pedir('/api/mesa/estado', { cookie: a.bruno.cookie })).json.registro.at(-1);
  assert.deepEqual([cartao.tipo, cartao.quem, cartao.item.nome, cartao.item.catalogo], ['item', 'Jax', 'Binóculos', 'core_gear:binoculars']);
  assert.equal((await a.m.op('itens.largar', { token: a.jax, item: 'b' }, a.ana.cookie)).status, 200);
  const monte = (await a.chao()).find(item => item.itens.some(outro => outro.nome === 'Binóculos'));
  assert.match((await a.m.op('cena.apagar', { cena: a.cena })).json.erro, /um item de personagem no chão/);
  assert.match((await a.m.op('itens.apagar', { monte: monte.id })).json.erro, /Binóculos: era de um personagem/);
  assert.equal((await a.m.op('itens.apagar', { monte: monte.id, certeza: true })).status, 200);
  assert.equal((await a.chao()).length, 1, 'só o saque ficou');
  assert.equal((await a.m.op('cena.apagar', { cena: a.cena })).status, 200);
});

test('o servidor reinicia: o que estava no chão continua lá, e foi gravado antes de responder', async t => {
  const a = await sala(t);
  assert.equal((await a.m.op('itens.largar', { token: a.jax, item: 'p' }, a.ana.cookie)).status, 200);
  const arquivos = fs.readdirSync(a.m.dados, { recursive: true }).map(String).filter(nome => nome.endsWith(`${a.cena}.json`));
  assert.equal(arquivos.length, 1);
  const gravada = JSON.parse(fs.readFileSync(path.join(a.m.dados, arquivos[0]), 'utf8'));
  assert.deepEqual((gravada.cena || gravada).itens.map(monte => monte.itens.map(item => item.pacote.nome)), [['Heavy Pistol']]);
  await sleep(1);
});
