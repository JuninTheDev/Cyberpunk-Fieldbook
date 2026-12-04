import assert from 'node:assert/strict';
import test from 'node:test';
import * as balcao from '../../foundry-sistema/scripts/trocas/regras-balcao.mjs';
import { novaTroca, mudarOferta } from '../../foundry-sistema/scripts/compartilhado/regras-troca.mjs';

const { valorDaOferta, motivosDoBalcao, linhaDoRegistro, estornoComoTroca, podarRegistro, MODOS, LIMITE, REGISTRO_MAXIMO, SO_COM_O_MESTRE, DE_TRAMA, CYBERWARE } = balcao;
const S = 'cpr-fieldbook';

// Vex (a): a pistola (100eb) com a mira (50eb) instalada, as balas (10eb o lote de 10), um cyberbraço solto e o
// documento da trama. Kai (b): a faca (20eb).
const itensDeVex = () => [
  { id: 'pistola', type: 'arma', name: 'Pistola', system: { preco: 100, instaladoEm: '' }, flags: {} },
  { id: 'mira', type: 'upgrade', name: 'Mira', system: { preco: 50, instaladoEm: 'pistola' }, flags: {} },
  { id: 'balas', type: 'municao', name: 'Balas', system: { preco: 10, tipo: 'medPistol', quantidade: 30, instaladoEm: '' }, flags: {} },
  { id: 'braco', type: 'cyberware', name: 'Cyberbraço', system: { preco: 500, instalado: false, instaladoEm: '' }, flags: {} },
  { id: 'chip', type: 'equipamento', name: 'Chip da Arasaka', system: { preco: 10, quantidade: 1, instaladoEm: '' }, flags: { [S]: { trama: true } } }
];
const itensDeKai = () => [{ id: 'faca', type: 'arma', name: 'Faca', system: { preco: 20, instaladoEm: '' }, flags: {} }];
const atores = () => ({ a: { id: 'vex', itens: itensDeVex() }, b: { id: 'kai', itens: itensDeKai() } });
const comOfertas = (a, b = { itens: [], eb: 0 }) => {
  let t = novaTroca({ id: 't1', a: { id: 'vex', nome: 'Vex' }, b: { id: 'kai', nome: 'Kai' } });
  t = mudarOferta(t, 'a', a).troca;
  return mudarOferta(t, 'b', b).troca;
};

test('C123: o valor da oferta soma os eb, o item na quantidade oferecida (a munição pelo lote) e o que está instalado nele', () => {
  assert.equal(valorDaOferta({ itens: [], eb: 120 }, itensDeVex()), 120);
  assert.equal(valorDaOferta({ itens: [{ id: 'pistola', quantidade: 1 }], eb: 0 }, itensDeVex()), 150);
  assert.equal(valorDaOferta({ itens: [{ id: 'balas', quantidade: 20 }], eb: 5 }, itensDeVex()), 25);
  assert.equal(valorDaOferta({ itens: [{ id: 'sumiu', quantidade: 1 }], eb: -10 }, itensDeVex()), 0);
});

test('C123: livres, a troca vai à fila só acima de 500eb num dos lados, com cyberware ou com um item de trama', () => {
  assert.equal(LIMITE, 500);
  assert.deepEqual(Object.keys(MODOS), ['livres', 'mestre', 'travadas']);
  const opcoes = { modo: 'livres', sistema: S };
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [{ id: 'pistola', quantidade: 1 }], eb: 350 }), atores(), opcoes), []);
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [{ id: 'pistola', quantidade: 1 }], eb: 351 }), atores(), opcoes), ['Passa de 500eb.']);
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [], eb: 0 }, { itens: [], eb: 501 }), atores(), opcoes), ['Passa de 500eb.']);
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [{ id: 'braco', quantidade: 1 }], eb: 0 }), atores(), opcoes), [CYBERWARE]);
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [{ id: 'chip', quantidade: 1 }], eb: 0 }), atores(), opcoes), [DE_TRAMA]);
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [{ id: 'chip', quantidade: 1 }, { id: 'braco', quantidade: 1 }], eb: 1 }), atores(), opcoes), ['Passa de 500eb.', CYBERWARE, DE_TRAMA]);
  // A marca de trama é a do sistema: a de outro módulo não conta. O limite muda pela opção.
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [{ id: 'chip', quantidade: 1 }], eb: 0 }), atores(), { modo: 'livres', sistema: 'outro' }), []);
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [], eb: 100 }), atores(), { ...opcoes, limite: 99 }), ['Passa de 99eb.']);
  // O cyberware instalado num item oferecido também conta (a árvore do item).
  const comCyber = atores();
  comCyber.a.itens.push({ id: 'chipware', type: 'cyberware', name: 'Chipware', system: { preco: 10, instaladoEm: 'pistola' }, flags: {} });
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [{ id: 'pistola', quantidade: 1 }], eb: 0 }), comCyber, opcoes), [CYBERWARE]);
});

test('C123: "Só com o mestre" manda todas as trocas à fila, até a de 1eb', () => {
  assert.deepEqual(motivosDoBalcao(comOfertas({ itens: [], eb: 1 }), atores(), { modo: 'mestre', sistema: S }), [SO_COM_O_MESTRE]);
});

test('C123: a linha do registro guarda quem deu o quê, os eb e o que chegou; o estorno devolve o que chegou a cada lado', () => {
  const troca = { ...comOfertas({ itens: [{ id: 'balas', quantidade: 10 }], eb: 60 }, { itens: [{ id: 'faca', quantidade: 1 }], eb: 0 }), balcao: { motivos: [SO_COM_O_MESTRE] } };
  const linha = linhaDoRegistro(troca, { numero: 'T1', quando: 5, criados: [{ ator: 'kai', id: 'balasNovas', quantidade: 10, extra: 1 }, { ator: 'vex', id: 'facaNova', quantidade: 1 }], descrever: lado => `${lado.nome}!` });
  assert.deepEqual(linha, {
    id: 't1', numero: 'T1', quando: 5, aprovada: true, a: { ator: 'vex', nome: 'Vex', deu: 'Vex!', eb: 60 }, b: { ator: 'kai', nome: 'Kai', deu: 'Kai!', eb: 0 },
    criados: [{ ator: 'kai', id: 'balasNovas', quantidade: 10 }, { ator: 'vex', id: 'facaNova', quantidade: 1 }], estornada: 0
  });
  assert.equal(linhaDoRegistro({ ...troca, balcao: undefined }, { numero: 'T1', quando: 5, descrever: () => '' }).aprovada, false);
  const estorno = estornoComoTroca(linha, { id: 'e1' });
  assert.equal(estorno.estado, 'pronta');
  assert.deepEqual([estorno.lados.a.ator, estorno.lados.b.ator], ['vex', 'kai']);
  // Vex devolve a faca que chegou e os 0eb que Kai deu; Kai devolve as 10 balas e os 60eb de Vex.
  assert.deepEqual(estorno.lados.a.oferta, { itens: [{ id: 'facaNova', quantidade: 1 }], eb: 0 });
  assert.deepEqual(estorno.lados.b.oferta, { itens: [{ id: 'balasNovas', quantidade: 10 }], eb: 60 });
  assert.deepEqual([estorno.lados.a.travou, estorno.lados.b.fechou], [0, 0]);
});

test('C123: o registro guarda as últimas 200 trocas', () => {
  assert.equal(REGISTRO_MAXIMO, 200);
  const longo = Array.from({ length: 205 }, (_, i) => ({ id: `t${i}` }));
  const podado = podarRegistro(longo);
  assert.equal(podado.length, 200);
  assert.deepEqual([podado[0].id, podado.at(-1).id], ['t5', 't204']);
});
