// Provar antes de comprar (as ideias do relatório de UX de 2026-12-04, aprovadas pelo usuário): a Loja pergunta ao
// servidor onde as linhas do pedido em montagem devem cair na grade do personagem, pela regra da entrega do Foundry 14
// (wiki.mjs, entregarUmPedido, e o aoCriar do inventario-grade.mjs): o uso "carregando", o primeiro lugar livre (o coldre
// e as costas, depois os bolsos, o cinto e a mochila), cada item novo ocupando o lugar dele para o seguinte, a pilha acima
// do teto dividida, o acessório montado sem lugar, o que não cabe em "Para organizar". Servidor real em memória.
// No navegador: o cenário criador (a lista e a grade no pedido, e a SP da armadura).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

async function criarJogador(servidor, mestre, nome) {
  const conta = await servidor.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome } });
  assert.equal(conta.status, 201, conta.text);
  const login = await servidor.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.json.conta.codigo } });
  return servidor.cookieDe(login);
}

test('provar antes de comprar: onde cada linha do pedido deve cair na grade da mesa do Foundry 14', async t => {
  const regras = await import(pathToFileURL(path.join(__dirname, '..', '..', 'foundry-sistema', 'scripts', 'compartilhado', 'regras-grade.mjs')).href);
  const catalogo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'foundry-sistema', 'dados', 'catalogo.json'), 'utf8')).itens;
  const servidor = criarServidorIsolado(t);
  const mestre = await servidor.entrarComoMestre();
  const ana = await criarJogador(servidor, mestre, 'Ana');
  const bia = await criarJogador(servidor, mestre, 'Bia');
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: ana, body: { nome: 'Ricky' } });
  const url = `/api/personagens/${criado.json.personagem.id}`;
  const provar = (itens, cookie = ana) => servidor.pedir(`${url}/inventario/prova`, { method: 'POST', cookie, body: { itens } });
  const lugarDe = r => Object.fromEntries(r.json.grade.novos.map(novo => [novo.id, novo.grade && novo.grade.lugar]));
  // Fora da mesa do Foundry 14 (e sem a ficha da criação), não há grade: a Loja não mostra nada.
  let r = await provar([{ id: 'core_weapons:heavy-pistol', qtd: 1 }]);
  assert.deepEqual([r.status, r.json.grade], [200, null]);
  // A ficha da mesa do Foundry 14: a pistola já no coldre, o computador na mochila P (4×4).
  assert.equal((await servidor.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator14', nomeAtor: 'Ricky', geracao: 14 } })).status, 200);
  const linha = (id, cat, grade, qtd = 1) => {
    const item = { catalogo: cat, ...catalogo[cat] };
    return { id, nome: item.name, qtd, grade: { ...grade, rev: 1 }, tamanho: regras.tamanhoDoItem(item), regra: regras.regraDoItem(item) };
  };
  const lugares = regras.lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P' });
  const itens = [linha('pistola', 'core_weapons:heavy-pistol', { lugar: 'coldre', x: 0, y: 0 }), linha('pc', 'core_gear:computer', { lugar: 'mochila', x: 0, y: 0 })];
  assert.equal((await servidor.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: { ator: 'ator14', geracao: 14, quando: new Date().toISOString(), stats: { BODY: 6 }, lugares, itens } })).status, 200);
  // Outro jogador não prova no personagem de Ana; o visitante também não; só POST.
  assert.equal((await provar([], bia)).status, 403);
  assert.notEqual((await provar([], '')).status, 200);
  assert.equal((await servidor.pedir(`${url}/inventario/prova`, { cookie: ana })).status, 405);
  // O que já está pedido na fila da wiki conta (o estado projetado): o computador saindo da mochila para o esconderijo.
  assert.equal((await servidor.pedir(`${url}/inventario/ops`, { method: 'POST', cookie: ana, body: { tipo: 'mover', item: 'pc', para: { lugar: 'esconderijo', x: 0, y: 0 } } })).status, 201);
  r = await provar([
    { id: 'core_weapons:heavy-pistol', qtd: 2 }, // não empilha: duas pistolas (2×2), e o coldre já está ocupado
    { id: 'core_weapons:assault-rifle', qtd: 1 }, // nas costas
    { id: 'core_weapons:sniper-rifle', qtd: 1 }, // as costas já ficaram com o fuzil, e nada mais tem 6×2: para organizar
    { id: 'core_ammo:heavy-pistol-basic', qtd: 92 }, // acima do teto de 30: quatro pilhas, a primeira com as outras linhas
    { id: 'core_upgrades:smartgun-link', qtd: 1, em: 'pistola' }, // vai montado na arma: sem lugar
    { id: 'core_gear:computer', qtd: 1 }, // a mochila ficou livre pela fila: no canto dela
    { id: 'core_cyberware:cybereye', qtd: 1 }, // chega sem instalar: ocupa lugar
    { id: 'nao-existe', qtd: 1 }
  ]);
  assert.equal(r.status, 200, r.text);
  const { grade } = r.json;
  assert.deepEqual([grade.body, grade.lugares.map(lugar => lugar.id)], [6, lugares.map(lugar => lugar.id)]);
  assert.deepEqual(grade.itens.map(item => [item.id, item.grade.lugar]), [['pistola', 'coldre'], ['pc', 'esconderijo']]);
  assert.deepEqual(grade.novos.map(novo => [novo.linha, novo.id, novo.name, novo.qtd, novo.grade.lugar, novo.grade.x, novo.grade.y]), [
    [0, '#0:0', 'Heavy Pistol', 1, 'bolsos', 0, 0],
    [0, '#0:1', 'Heavy Pistol', 1, 'bolsos', 2, 0],
    [1, '#1:0', 'Assault Rifle', 1, 'costas', 0, 0],
    [2, '#2:0', 'Sniper Rifle', 1, 'organizar', 0, 0],
    [3, '#3:0', 'Heavy Pistol (Basic)', 30, 'cinto', 0, 0],
    [5, '#5:0', 'Computer', 1, 'mochila', 0, 0],
    [6, '#6:0', 'Cybereye', 1, 'cinto', 1, 0],
    [3, '#3:1', 'Heavy Pistol (Basic)', 30, 'cinto', 2, 0],
    [3, '#3:2', 'Heavy Pistol (Basic)', 30, 'cinto', 3, 0],
    [3, '#3:3', 'Heavy Pistol (Basic)', 2, 'cinto', 4, 0]
  ]);
  // Só lê: nada muda na ficha nem na fila (a mudança pedida antes continua a única).
  assert.equal((await servidor.pedir(`${url}/inventario/ops`, { cookie: ana })).json.ops.length, 1);
  // O mestre também prova; sem linha nenhuma, nada novo.
  r = await provar([], mestre);
  assert.deepEqual([r.status, r.json.grade.novos], [200, []]);
});
