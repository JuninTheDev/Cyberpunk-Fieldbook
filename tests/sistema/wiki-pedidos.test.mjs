// Referência: a entrega dos pedidos da wiki (foundry-sistema/scripts/wiki.mjs, entregarPedido e entregarPedidos) e a rota
// "entregue" de api-personagens.js, que recusa marcar de novo um pedido ("Este pedido já foi resolvido."). O registro do
// ciclo 186 (MIGRATION_STATUS) achou a corrida: a entrega de cada minuto e a do mestre pegavam o mesmo pedido juntas.
// Sem Foundry nem navegador: a entrega é uma função de mentira que só termina quando o teste deixa.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { avisoDaEntrega, cobrancaDoPedido, umaEntregaPorVez } from '../../foundry-sistema/scripts/wiki-pedidos.mjs';

function entregaDeMentira() {
  const chamadas = [];
  const soltar = [];
  const entregar = (ator, wikiId, pedido) => new Promise((resolver, rejeitar) => {
    chamadas.push([ator, wikiId, pedido.id]);
    soltar.push({ resolver, rejeitar });
  });
  return { chamadas, soltar, entregar };
}
const pedido = { id: 'p1', status: 'aprovado' };
// O limite de cada teste: sem a trava, a segunda entrega fica esperando uma resposta que não vem (vira falha, não trava).

test('Pedidos da wiki: duas entregas do mesmo pedido ao mesmo tempo viram uma, e as duas recebem o mesmo resultado', { timeout: 2000 }, async () => {
  const { chamadas, soltar, entregar } = entregaDeMentira();
  const porVez = umaEntregaPorVez(entregar);
  const primeira = porVez('ator', 'ficha', pedido);
  const segunda = porVez('ator', 'ficha', { ...pedido });
  await Promise.resolve();
  assert.equal(chamadas.length, 1, 'a segunda espera a primeira, sem chegar à ficha nem à wiki');
  assert.equal(porVez.ocupado('ficha', pedido), true);
  soltar[0].resolver({ ok: true, notas: [] });
  assert.deepEqual(await primeira, { ok: true, notas: [] });
  assert.equal(await segunda, await primeira);
});

test('Pedidos da wiki: pedidos diferentes, ou do mesmo id em outro personagem, não esperam um pelo outro', { timeout: 2000 }, async () => {
  const { chamadas, soltar, entregar } = entregaDeMentira();
  const porVez = umaEntregaPorVez(entregar);
  const entregas = [porVez('a', 'ficha', pedido), porVez('a', 'ficha', { id: 'p2' }), porVez('b', 'outra', pedido)];
  await Promise.resolve();
  assert.deepEqual(chamadas.map(c => c.join(':')), ['a:ficha:p1', 'a:ficha:p2', 'b:outra:p1']);
  for (const { resolver } of soltar) resolver({ ok: true, notas: [] });
  await Promise.all(entregas);
});

test('Pedidos da wiki: entregue aqui, a entrega de cada minuto pula; entregar de novo à mão ainda chega à wiki', { timeout: 2000 }, async () => {
  const { chamadas, soltar, entregar } = entregaDeMentira();
  const porVez = umaEntregaPorVez(entregar);
  const feita = porVez('ator', 'ficha', pedido);
  await Promise.resolve();
  soltar[0].resolver({ ok: true, notas: [] });
  await feita;
  assert.equal(porVez.ocupado('ficha', pedido), true, 'a lista que a entrega de cada minuto leu antes ainda o tem como aprovado');
  const deNovo = porVez('ator', 'ficha', pedido);
  await Promise.resolve();
  assert.equal(chamadas.length, 2, 'à mão, chega à wiki, que recusa sem nada em dobro');
  soltar[1].rejeitar(new Error('Este pedido já foi resolvido.'));
  await assert.rejects(deNovo, /já foi resolvido/);
});

test('Pedidos da wiki: a entrega que falha (sem dinheiro ou com erro) não fica como entregue e pode ser tentada de novo', { timeout: 2000 }, async () => {
  const { chamadas, soltar, entregar } = entregaDeMentira();
  const porVez = umaEntregaPorVez(entregar);
  const semDinheiro = porVez('ator', 'ficha', pedido);
  const junto = porVez('ator', 'ficha', pedido);
  await Promise.resolve();
  soltar[0].resolver({ ok: false, notas: ['Dinheiro insuficiente na mesa: 10eb de 110eb.'] });
  assert.equal((await semDinheiro).ok, false);
  assert.equal(await junto, await semDinheiro);
  assert.equal(porVez.ocupado('ficha', pedido), false);
  const caiu = porVez('ator', 'ficha', pedido);
  const caiuJunto = porVez('ator', 'ficha', pedido);
  await Promise.resolve();
  soltar[1].rejeitar(new Error('A wiki não respondeu.'));
  await assert.rejects(caiu, /não respondeu/);
  await assert.rejects(caiuJunto, /não respondeu/);
  assert.equal(porVez.ocupado('ficha', pedido), false);
  const outra = porVez('ator', 'ficha', pedido);
  await Promise.resolve();
  assert.equal(chamadas.length, 3);
  soltar[2].resolver({ ok: true, notas: [] });
  assert.equal((await outra).ok, true);
});

// O presente do mestre (o C72 e o C118; o pedido do usuário de 2026-11-30: "dar itens da loja da wiki para um jogador sem
// que ele pague nada"). A wiki marca o presente (presente: true, total 0, o valor do catálogo anotado) só quando quem dá é
// o mestre; a entrega aqui não cobra, nem com um total no pedido, e o extrato diz "Recompensa do mestre".
const itens = [{ nome: 'Bipe', qtd: 1 }, { nome: 'Munição de Rifle', qtd: 10 }];

test('Pedidos da wiki (C118): o presente do mestre não cobra, nem com um total no pedido, e entra como "Recompensa do mestre"', () => {
  assert.deepEqual(cobrancaDoPedido({ presente: true, total: 0, valor: 110, itens }), { presente: true, valor: 0, motivo: 'Recompensa do mestre: Bipe, Munição de Rifle' });
  assert.deepEqual(cobrancaDoPedido({ presente: true, total: 110, itens }), { presente: true, valor: 0, motivo: 'Recompensa do mestre: Bipe, Munição de Rifle' });
  // A compra cobra o total, como antes.
  assert.deepEqual(cobrancaDoPedido({ total: 110, itens }), { presente: false, valor: 110, motivo: 'Compra na wiki: Bipe, Munição de Rifle' });
  // Só o true da wiki é presente.
  assert.equal(cobrancaDoPedido({ presente: 'sim', total: 110, itens }).valor, 110);
  assert.deepEqual(cobrancaDoPedido({}), { presente: false, valor: 0, motivo: 'Compra na wiki: ' });
});

test('Pedidos da wiki (C118): o aviso da entrega diz que é presente do mestre', () => {
  assert.equal(avisoDaEntrega('Vex', { presente: true }), 'Wiki: presente do mestre para Vex entregue na ficha.');
  assert.equal(avisoDaEntrega('Vex', { presente: true }, ['Cyberware: instale pela ficha.']), 'Wiki: presente do mestre para Vex entregue na ficha. Cyberware: instale pela ficha.');
  assert.equal(avisoDaEntrega('Vex', { total: 110 }), 'Wiki: pedido de Vex entregue na ficha.');
});

test('Pedidos da wiki (C118): a entrega confere o dinheiro e escreve o extrato pela mesma conta, e avisa pelo aviso do presente', () => {
  const wiki = readFileSync(new URL('../../foundry-sistema/scripts/wiki.mjs', import.meta.url), 'utf8');
  assert.match(wiki, /const cobranca = cobrancaDoPedido\(pedido\);/);
  assert.match(wiki, /if \(ator\.system\.dinheiro < cobranca\.valor\) \{/);
  assert.match(wiki, /mudarComExtrato\('dinheiro', \{ acao: 'subtrair', valor: cobranca\.valor, motivo: cobranca\.motivo \}\)/);
  assert.match(wiki, /ui\.notifications\.info\(avisoDaEntrega\(ator\.name, pedido, resultado\.notas\)\)/);
  assert.doesNotMatch(wiki, /pedido\.total/);
});
