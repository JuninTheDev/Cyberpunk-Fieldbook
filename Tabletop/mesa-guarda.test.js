// A gravação da mesa (mesa-guarda.js): só o que mudou vai para o disco, um instante por vez, e um arquivo estragado não
// leva o resto.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const criarGuarda = require('./mesa-guarda');

function pastaDeTeste(t) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-guarda-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  return pasta;
}
const estadoDe = () => ({ formato: 1, cenaAtiva: 'a', cenas: [{ id: 'a', nome: 'Beco', tokens: [{ id: 't1', x: 1 }] }, { id: 'b', nome: 'Doca', tokens: [] }, { id: 'c', nome: 'Bar', tokens: [] }], registro: [] });
const lerJson = (...partes) => JSON.parse(fs.readFileSync(path.join(...partes), 'utf8'));
const calado = async fazer => { const antes = console.error; const ditos = []; console.error = (...dito) => ditos.push(dito.join(' ')); try { await fazer(); } finally { console.error = antes; } return ditos; };

test('a mesa nova não tem nada gravado, e o que grava volta igual', async t => {
  const pasta = pastaDeTeste(t);
  assert.equal(criarGuarda(pasta).ler(), null);
  const estado = estadoDe();
  assert.equal((await criarGuarda(pasta).gravar(estado, () => 1)).arquivos, 4, 'três cenas e o mesa.json');
  assert.deepEqual(criarGuarda(pasta).ler(), estado);
  assert.deepEqual(lerJson(pasta, 'mesa.json').cenas, ['a', 'b', 'c'], 'o mesa.json só tem a ordem das cenas');
});

test('um token que anda grava só a cena dele; sem mudança, nada', async t => {
  const pasta = pastaDeTeste(t);
  await criarGuarda(pasta).gravar(estadoDe(), () => 1);
  const guarda = criarGuarda(pasta);
  const estado = guarda.ler();
  assert.equal((await guarda.gravar(estado, () => 1)).arquivos, 0, 'recém-aberta, igual ao disco');
  estado.cenas[0].tokens[0].x = 50;
  const gravou = await guarda.gravar(estado, () => 2);
  assert.equal(gravou.arquivos, 1);
  assert.equal(gravou.bytes, fs.statSync(path.join(pasta, 'cenas', 'a.json')).size);
  assert.equal(lerJson(pasta, 'cenas', 'a.json').tokens[0].x, 50);
  estado.registro.push({ id: 'r1' });
  assert.equal((await guarda.gravar(estado, () => 3)).arquivos, 1, 'o chat grava só o mesa.json');
  assert.equal(lerJson(pasta, 'mesa.json').registro.length, 1);
});

test('a cena apagada sai do disco, e a ordem das cenas fica', async t => {
  const pasta = pastaDeTeste(t);
  const guarda = criarGuarda(pasta);
  const estado = estadoDe();
  await guarda.gravar(estado, () => 1);
  estado.cenas = [estado.cenas[2], estado.cenas[0]];
  await guarda.gravar(estado, () => 2);
  assert.deepEqual(fs.readdirSync(path.join(pasta, 'cenas')).sort(), ['a.json', 'c.json']);
  assert.deepEqual(criarGuarda(pasta).ler().cenas.map(cena => cena.id), ['c', 'a']);
});

test('o formato de antes, com as cenas dentro do mesa.json, abre e passa para o novo', async t => {
  const pasta = pastaDeTeste(t);
  fs.writeFileSync(path.join(pasta, 'mesa.json'), JSON.stringify(estadoDe(), null, 2));
  const guarda = criarGuarda(pasta);
  const estado = guarda.ler();
  assert.deepEqual(estado, estadoDe());
  await guarda.gravar(estado, () => 1);
  assert.deepEqual(lerJson(pasta, 'mesa.json').cenas, ['a', 'b', 'c']);
  assert.deepEqual(criarGuarda(pasta).ler(), estadoDe());
});

test('um arquivo estragado fica de lado e o resto da mesa abre', async t => {
  const pasta = pastaDeTeste(t);
  await criarGuarda(pasta).gravar(estadoDe(), () => 1);
  fs.writeFileSync(path.join(pasta, 'cenas', 'b.json'), '{"id":"b","nome":"Do');
  let estado;
  const ditos = await calado(() => { estado = criarGuarda(pasta).ler(); });
  assert.deepEqual(estado.cenas.map(cena => cena.id), ['a', 'c']);
  assert.match(ditos.join('\n'), /b\.json estava estragado/);
  assert.ok(fs.readdirSync(path.join(pasta, 'cenas')).some(nome => nome.startsWith('b.json.estragado-')), 'o que sobrou dele continua no disco');
  // O mesa.json estragado: as cenas da pasta voltam todas, e não uma mesa vazia.
  fs.writeFileSync(path.join(pasta, 'mesa.json'), '');
  await calado(() => { estado = criarGuarda(pasta).ler(); });
  assert.deepEqual(estado.cenas.map(cena => cena.id).sort(), ['a', 'c']);
});

test('uma mudança no meio da gravação: vai para o disco um instante só (o token que troca de cena não some nem dobra)', async t => {
  const pasta = pastaDeTeste(t);
  const guarda = criarGuarda(pasta);
  const estado = estadoDe();
  await guarda.gravar(estado, () => 0);
  let versao = 1;
  estado.cenas[0].nome = 'Beco escuro';
  // Depois de a primeira cena virar texto, o token passa da primeira para a última.
  setImmediate(() => { estado.cenas[2].tokens.push(estado.cenas[0].tokens.pop()); versao += 1; });
  await guarda.gravar(estado, () => versao);
  const onde = criarGuarda(pasta).ler().cenas.flatMap(cena => cena.tokens.map(token => `${cena.id}:${token.id}`));
  assert.deepEqual(onde, ['c:t1']);
});

test('com a mesa mudando sem parar, grava do mesmo jeito', async t => {
  const pasta = pastaDeTeste(t);
  let versao = 0;
  const gravou = await criarGuarda(pasta).gravar(estadoDe(), () => (versao += 1));
  assert.equal(gravou.arquivos, 4);
  assert.deepEqual(criarGuarda(pasta).ler(), estadoDe());
});

test('a gravação que falhou é tentada de novo na próxima, com tudo o que faltava', async t => {
  const pasta = pastaDeTeste(t);
  const guarda = criarGuarda(pasta);
  fs.writeFileSync(path.join(pasta, 'cenas'), 'um arquivo no lugar da pasta');
  await assert.rejects(guarda.gravar(estadoDe(), () => 1));
  fs.rmSync(path.join(pasta, 'cenas'));
  assert.equal((await guarda.gravar(estadoDe(), () => 1)).arquivos, 4);
});
