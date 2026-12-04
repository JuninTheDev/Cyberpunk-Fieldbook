import assert from 'node:assert/strict';
import test from 'node:test';
import * as R from '../../foundry-sistema/scripts/compartilhado/regras-troca.mjs';

// A troca pela wiki (o C126): o servidor confere com a ficha da mesa (o doc.mesa que o Foundry 14 mandou), e o Foundry
// faz a troca pronta com os atores ligados.
const linha = (id, nome, tipo, extra = {}) => ({ id, nome, tipo, qtd: 1, ...extra });
const mesa = () => ({
  dinheiro: 120.9,
  itens: [
    linha('pistola', 'Pistola Média', 'weapon', { regra: { type: 'arma', system: { tipo: 'medPistol' } } }),
    linha('balas', 'Munição de pistola', 'ammo', { qtd: 30 }),
    linha('mira', 'Mira telescópica', 'itemUpgrade', { instaladoEm: 'pistola' }),
    linha('braco', 'Cyberbraço', 'cyberware', { regra: { type: 'cyberware', system: { instalado: true } } }),
    linha('soco', 'Punhos', 'weapon', { regra: { type: 'arma', system: { tipo: 'unarmed' } } }),
    { nome: 'sem id' }
  ]
});

test('C126: a ficha da mesa como ator da troca: o tipo do Foundry (pela regra ou pelo tipo da wiki), a quantidade, o instalado e os eb inteiros', () => {
  const ator = R.atorDaFichaDaMesa(mesa(), { id: 'ricky', nome: 'Ricky' });
  assert.deepEqual([ator.id, ator.nome, ator.dinheiro, ator.itens.length], ['ricky', 'Ricky', 120, 5]);
  assert.deepEqual(ator.itens.map(item => item.type), ['arma', 'municao', 'upgrade', 'cyberware', 'arma']);
  assert.equal(R.quantidadeDoItem(ator.itens[1]), 30);
  assert.equal(ator.itens[2].system.instaladoEm, 'pistola');
  assert.equal(ator.itens[3].system.instalado, true);
  assert.equal(ator.itens[0].system.tipo, 'medPistol');
  assert.deepEqual(R.atorDaFichaDaMesa({ dinheiro: -5 }), { id: '', nome: '', dinheiro: 0, itens: [] });
  assert.deepEqual(R.atorDaFichaDaMesa(null).itens, []);
});

test('C126: a oferta da wiki conferida com a ficha da mesa: o que vale e cada recusa (o instalado, o cyberware no corpo, a parte do corpo, a pilha, os eb)', () => {
  const ator = R.atorDaFichaDaMesa(mesa(), { id: 'ricky', nome: 'Ricky' });
  assert.deepEqual(R.conferirOferta(ator, { itens: [{ id: 'pistola', quantidade: 1 }, { id: 'balas', quantidade: 30 }], eb: 120 }), []);
  const motivos = R.conferirOferta(ator, { itens: [{ id: 'balas', quantidade: 31 }, { id: 'mira', quantidade: 1 }, { id: 'braco', quantidade: 1 }, { id: 'soco', quantidade: 1 }, { id: 'sumiu', quantidade: 1, nome: 'Faca' }], eb: 121 });
  assert.deepEqual(motivos, [
    'Ricky tem 120eb; a oferta pede 121eb.',
    'Munição de pistola: escolha uma quantidade entre 1 e 30.',
    'Mira telescópica: está instalado em Pistola Média e vai junto com ele.',
    'Cyberbraço: cyberware instalado não se troca. Peça ao ripperdoc para tirar antes.',
    'Punhos: é parte do corpo.',
    'Faca não está mais com Ricky.'
  ]);
});

const daWiki = (id, estado, a, b) => {
  const troca = R.novaTroca({ id, a: { id: a.ator, nome: a.ator }, b: { id: b.ator, nome: b.ator } });
  troca.estado = estado;
  troca.lados.a.oferta = a.oferta;
  troca.lados.b.oferta = b.oferta;
  return troca;
};

test('C126: os eb prometidos e os itens reservados nas outras trocas da wiki (as finais e a própria não contam)', () => {
  const trocas = [
    daWiki('t1', 'aberta', { ator: 'ricky', oferta: { itens: [{ id: 'pistola', quantidade: 1 }], eb: 50 } }, { ator: 'kai', oferta: { itens: [{ id: 'escopeta', quantidade: 1 }], eb: 5 } }),
    daWiki('t2', 'pronta', { ator: 'ze', oferta: { itens: [], eb: 7 } }, { ator: 'ricky', oferta: { itens: [{ id: 'balas', quantidade: 10 }], eb: 20 } }),
    daWiki('t3', 'cancelada', { ator: 'ricky', oferta: { itens: [{ id: 'mira', quantidade: 1 }], eb: 900 } }, { ator: 'kai', oferta: { itens: [], eb: 0 } }),
    daWiki('t4', 'concluida', { ator: 'ricky', oferta: { itens: [{ id: 'faca', quantidade: 1 }], eb: 900 } }, { ator: 'kai', oferta: { itens: [], eb: 0 } })
  ];
  assert.equal(R.ebPrometidos(trocas, 'ricky'), 70);
  assert.equal(R.ebPrometidos(trocas, 'ricky', { menos: 't1' }), 20);
  assert.equal(R.ebPrometidos(trocas, 'kai'), 5);
  assert.equal(R.ebPrometidos(trocas, 'ninguem'), 0);
  assert.deepEqual([...R.itensReservados(trocas, 'ricky')].sort(), ['balas', 'pistola']);
  assert.deepEqual([...R.itensReservados(trocas, 'ricky', { menos: 't2' })], ['pistola']);
  assert.deepEqual([...R.itensReservados(trocas, 'kai')], ['escopeta']);
});

test('C126: a troca da wiki no Foundry: o mesmo id, os atores ligados, as ofertas limpas, pronta, de origem wiki, sem as travas a conferir', () => {
  const vista = {
    id: 'wikitroca1', estado: 'pronta', versao: 3, recado: 'fechado?',
    lados: {
      a: { personagem: 'ricky', nome: 'Ricky (wiki)', oferta: { itens: [{ id: 'pistola', nome: 'Pistola Média', quantidade: '1' }], eb: 10 }, aceitou: true },
      b: { personagem: 'kai', nome: 'Kai', oferta: { itens: [], eb: 40 }, aceitou: true }
    }
  };
  const troca = R.trocaDaWikiNoFoundry(vista, { a: { id: 'atorRicky', nome: 'Ricky' }, b: { id: 'atorKai', nome: 'Kai' }, criador: 'mestre', agora: 5 });
  assert.deepEqual([troca.id, troca.estado, troca.origem, troca.versao, troca.criador, troca.criada], ['wikitroca1', 'pronta', 'wiki', 0, 'mestre', 5]);
  assert.deepEqual([troca.lados.a.ator, troca.lados.a.nome, troca.lados.b.ator], ['atorRicky', 'Ricky', 'atorKai']);
  assert.deepEqual(troca.lados.a.oferta, { itens: [{ id: 'pistola', quantidade: 1, nome: 'Pistola Média' }], eb: 10 });
  assert.deepEqual(troca.lados.b.oferta, { itens: [], eb: 40 });
  assert.deepEqual(R.LADOS.map(lado => [troca.lados[lado].travou, troca.lados[lado].fechou]), [[0, 0], [0, 0]]);
  // O executor a aceita (pronta) e a conferência é a do C119, com os itens de verdade.
  assert.equal(R.comecarExecucao(troca).motivo, '');
  const atores = {
    a: { id: 'atorRicky', nome: 'Ricky', dinheiro: 10, itens: [{ id: 'pistola', type: 'arma', name: 'Pistola Média', system: { tipo: 'medPistol', instaladoEm: '' } }] },
    b: { id: 'atorKai', nome: 'Kai', dinheiro: 39, itens: [] }
  };
  assert.deepEqual(R.conferirTroca(troca, atores), ['Kai tem 39eb; a oferta pede 40eb.']);
  // A original não muda.
  assert.equal(vista.lados.a.oferta.itens[0].quantidade, '1');
});
