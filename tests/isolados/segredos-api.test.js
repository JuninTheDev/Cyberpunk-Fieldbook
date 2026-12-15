// O nome real dos itens com segredo (o C157 do sistema do Foundry 14) no servidor da wiki: só o mestre lê e grava, num
// arquivo da campanha à parte. A chave é a marca do item, um código sem sentido.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

test('C157: o segredo do item fica no servidor, só para o mestre, e revelado some', async t => {
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const rota = '/api/campanhas/morana/segredos', chave = 'Ab3dEf6hIj9lMn2p';
  const por = (body, resto = {}) => servidor.pedir(rota, { method: 'PUT', cookie: mestre, body, ...resto });
  assert.deepEqual((await servidor.pedir(rota, { cookie: mestre })).json, { segredos: {}, atualizado: null });
  assert.equal((await por({ chave, segredo: { nome: ' Engrama ', descricao: 'x'.repeat(2000), item: 'Caixa preta', ator: 'Vex', sabem: ['Ana', 'Beto'], extra: 1 } })).status, 200);
  const lido = (await servidor.pedir(rota, { cookie: mestre })).json.segredos[chave];
  assert.deepEqual(Object.keys(lido), ['nome', 'descricao', 'item', 'ator', 'sabem', 'quando']);
  assert.deepEqual([lido.nome, lido.descricao.length, lido.sabem], ['Engrama', 1000, ['Ana', 'Beto']]);
  assert.ok(fs.existsSync(path.join(servidor.dados, 'campanhas', 'morana', 'segredos.json')));
  // Fora do mesa.json, que o NetWire manda para a IA, e fora das outras rotas da campanha.
  assert.ok(!JSON.stringify((await servidor.pedir('/api/campanhas/morana/mesa', { cookie: mestre })).json).includes('Engrama'));
  // O que está fora do formato não grava.
  for (const body of [{ chave: '../mesa', segredo: { nome: 'x' } }, { chave: '__proto__', segredo: { nome: 'x' } }, { chave, segredo: { nome: '  ' } }, { chave, segredo: 'x' }]) assert.equal((await por(body)).status, 400, JSON.stringify(body));
  assert.equal((await servidor.pedir(rota, { method: 'DELETE', cookie: mestre })).status, 405);
  // O jogador e o visitante não leem nem gravam.
  const conta = (await servidor.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome: 'Ana' } })).json.conta;
  const jogador = servidor.cookieDe(await servidor.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.codigo } }));
  for (const cookie of [jogador, undefined]) {
    assert.equal((await servidor.pedir(rota, { cookie })).status, 403);
    assert.equal((await por({ chave, segredo: null }, { cookie })).status, 403);
  }
  // O Foundry do mestre fala de outra origem: com o CORS, na leitura e na recusa.
  const headers = { origin: 'http://localhost:30000' };
  assert.equal((await servidor.pedir(rota, { cookie: mestre, headers })).headers['access-control-allow-origin'], 'http://localhost:30000');
  assert.equal((await por({ chave: 'x', segredo: null }, { headers })).headers['access-control-allow-origin'], 'http://localhost:30000');
  // Revelado, o mestre apaga.
  assert.equal((await por({ chave, segredo: null })).status, 200);
  assert.deepEqual((await servidor.pedir(rota, { cookie: mestre })).json.segredos, {});
});
