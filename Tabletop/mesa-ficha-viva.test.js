// A mesa e a ficha viva (a mesa nova, parte 2): com a mesa da campanha na wiki, o token numa cena põe o personagem em jogo,
// e o HP, o dinheiro, o uso e o cyberware mexidos na mesa são os da ficha e da grade (e o contrário). Com a mesa no Foundry,
// a cena só se prepara: nada marca nem grava na ficha. As fichas são inventadas (tests/lib/fichas-de-exemplo.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { sleep, montar } = require('./teste-ajuda');
const exemplos = require('../tests/lib/fichas-de-exemplo');

async function preparar(t, campanha) {
  const m = await montar(t, { chave: false, porUid: false });
  const { nome, role, resultado } = exemplos.daCriacao();
  const beto = await m.jogador('Beto', { nome, role, resultado });
  const id = beto.personagem.id;
  const arquivo = path.join(m.dados, 'personagens', `${id}.json`);
  const ler = () => JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const gravar = doc => fs.writeFileSync(arquivo, JSON.stringify(doc));
  const chave = async body => { const feito = await m.pedir('/api/campanhas/morana', { method: 'PUT', body }); assert.equal(feito.status, 200, feito.text); };
  if (campanha) await chave(campanha);
  const cena = (await m.op('cena.criar', { nome: 'Beco', largura: 2000, altura: 1500, grade: { tamanho: 100 } })).json.resultado.cena;
  await m.op('cena.ativar', { cena });
  const por = async () => { const feito = await m.op('token.criar', { cena, personagem: id, x: 150, y: 150 }); assert.equal(feito.status, 200, feito.text); return feito.json.resultado.token; };
  return { m, beto, id, ler, gravar, chave, cena, por };
}
const linha = (doc, uid) => doc.mesa.itens.find(item => item.uid === uid);

test('a mesa na wiki: pôr o token põe em jogo, e o que a mesa muda é o que a ficha mostra', async t => {
  const { m, beto, id, ler, por, cena } = await preparar(t, { mesa: 'wiki' });
  assert.equal(ler().mesa, undefined);
  const token = await por();
  assert.equal(ler().mesa.dona, 'wiki');
  assert.equal(ler().jogo, undefined);
  const ouvinte = await m.ouvir(beto.cookie);
  const cartao = ouvinte.estado.meus.find(item => item.id === id);
  assert.equal(cartao.jogo.mesa, true);
  assert.equal(cartao.jogo.dinheiro, 420);
  // As armas do token são as linhas da ficha viva.
  const noMapa = ouvinte.estado.cena.tokens.find(item => item.id === token);
  assert.equal(noMapa.armas[0].id, `foundry:${linha(ler(), 'i:pistola').id}`);
  // O HP, o dinheiro e o uso.
  assert.equal((await m.op('token.editar', { token, hp: { atual: 30 } }, beto.cookie)).status, 200);
  assert.equal(ler().mesa.hp.atual, 30);
  assert.equal((await m.op('personagem.ajustar', { personagem: id, campo: 'dinheiro', delta: 80, motivo: 'fixer' })).status, 200);
  assert.equal(ler().mesa.dinheiro, 500);
  assert.equal((await m.op('personagem.ajustar', { personagem: id, campo: 'ip', delta: 5 })).status, 200);
  assert.equal(ler().mesa.ip, 5);
  assert.equal((await m.op('item.uso', { personagem: id, item: noMapa.armas[0].id, uso: 'guardado' }, beto.cookie)).status, 200);
  assert.equal(linha(ler(), 'i:pistola').uso, 'owned');
  assert.equal(linha(ler(), 'i:pistola').grade.lugar, 'esconderijo');
  // O cyberware da loja chega sem instalar, e o mestre instala pela mesa.
  const presente = await m.pedir(`/api/personagens/${id}/pedidos`, { method: 'POST', body: { itens: [{ id: 'core_cyberware:cyberaudio-suite', qtd: 1 }], presente: true } });
  assert.equal(presente.json.pedido.status, 'entregue', presente.text);
  const uid = presente.json.pedido.itens[0].uid;
  assert.equal(linha(ler(), uid).instalado, false);
  const antes = ler().mesa.humanidade.atual;
  const instalou = await m.op('cyber.instalar', { personagem: id, item: `foundry:${linha(ler(), uid).id}`, lugar: 'clinic', cobrar: false, perda: 'fixa' });
  assert.equal(instalou.status, 200, instalou.text);
  assert.equal(linha(ler(), uid).instalado, true);
  assert.equal(ler().mesa.humanidade.atual, antes - instalou.json.resultado.perda);
  assert.ok(instalou.json.resultado.perda > 0);
  assert.ok(cena);
});

test('a ficha muda fora da mesa: a grade e a loja chegam ao token sem esperar', async t => {
  const { m, beto, id, ler, por } = await preparar(t, { mesa: 'wiki' });
  const token = await por();
  const ouvinte = await m.ouvir(beto.cookie);
  m.mesa.characterApi.aoMudar(() => m.mesa.tableApi.syncCharacters());
  const movida = await m.pedir(`/api/personagens/${id}/inventario/ops`, { method: 'POST', cookie: beto.cookie, body: { tipo: 'mover', item: linha(ler(), 'i:pistola').id, para: { lugar: 'esconderijo', x: 0, y: 0 } } });
  assert.equal(movida.status, 201, movida.text);
  // A conferência da mesa (a cada poucos segundos, ou no aoMudar) leva para o token: a arma guardada sai dele.
  const chegou = await ouvinte.esperar(item => item.evento === 'token' && item.data.id === token && !item.data.armas.length, 1500);
  assert.ok(chegou, 'a pistola guardada saiu do token');
});

test('a mesa no Foundry: pôr o token numa cena de preparação não marca nem grava na ficha', async t => {
  const { m, id, ler, por, chave } = await preparar(t, { mundo: 'mundo-de-teste' });
  const antes = ler();
  const token = await por();
  assert.deepEqual(ler(), antes);
  assert.equal((await m.op('token.editar', { token, hp: { atual: 3 } })).status, 200);
  assert.deepEqual(ler(), antes);
  const ajuste = await m.op('personagem.ajustar', { personagem: id, campo: 'dinheiro', delta: 80 });
  assert.equal(ajuste.status, 409);
  assert.match(ajuste.json.erro, /Foundry/);
  assert.deepEqual(ler(), antes);
  // A chave vira: quem já está numa cena entra em jogo na próxima conferência da mesa.
  await m.ouvir();
  await chave({ mesa: 'wiki' });
  for (let i = 0; i < 60 && !ler().mesa; i++) await sleep(100);
  assert.equal(ler().mesa.dona, 'wiki');
});

test('o personagem importado no Foundry também não é gravado pela preparação, mesmo sem o mundo na campanha', async t => {
  const { m, id, ler, gravar, por } = await preparar(t);
  const { foundry14, mesa } = exemplos.doFoundry14();
  gravar({ ...ler(), foundry14, mesa });
  const antes = ler();
  const token = await por();
  assert.equal((await m.op('token.editar', { token, hp: { atual: 3 } })).status, 200);
  assert.equal((await m.op('personagem.ajustar', { personagem: id, campo: 'dinheiro', delta: 80 })).status, 409);
  assert.deepEqual(ler(), antes);
});
