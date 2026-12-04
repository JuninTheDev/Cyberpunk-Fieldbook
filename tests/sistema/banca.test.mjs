import assert from 'node:assert/strict';
import test from 'node:test';
import * as banca from '../../foundry-sistema/scripts/trocas/regras-banca.mjs';
import { aplicarPlano, planoDaTroca, retratoDosBens } from '../../foundry-sistema/scripts/compartilhado/regras-troca.mjs';
import { DE_TRAMA, SO_COM_O_MESTRE } from '../../foundry-sistema/scripts/trocas/regras-balcao.mjs';

const { compraDoModelo, contaDoNegocio, negocioComoTroca, motivosDaBanca, fraseDoTotal, BANCA_COM_O_MESTRE, NADA, REVENDA, JEITO_PADRAO, MODELOS } = banca;
const S = 'cpr-fieldbook';
const TIPOS = ['arma', 'municao', 'armadura', 'cyberware', 'droga', 'equipamento', 'roupa', 'veiculo', 'cyberdeck', 'upgrade'];

// A banca da Wakako: a pistola (100eb) com a mira (50eb) instalada, as balas (10eb o lote de 10) e o dado da Arasaka
// (de trama). Compra armas a 50%, não compra drogas, e tem 40eb no caixa.
const daWakako = (mais = {}) => ({
  id: 'wakako', nome: 'Wakako', dinheiro: 40, permissoes: { vender: true },
  compra: { ...compraDoModelo('fixer'), droga: { compra: false, porcentagem: 50 } },
  itens: [
    { id: 'pistola', type: 'arma', name: 'Pistola', system: { preco: 100, instaladoEm: '', carregada: '', pente: { value: 0, max: 12 } }, flags: {} },
    { id: 'mira', type: 'upgrade', name: 'Mira', system: { preco: 50, instaladoEm: 'pistola' }, flags: {} },
    { id: 'balas', type: 'municao', name: 'Balas', system: { preco: 10, tipo: 'medPistol', quantidade: 50, instaladoEm: '' }, flags: {} },
    { id: 'dado', type: 'equipamento', name: 'Dado da Arasaka', system: { preco: 0, quantidade: 1, instaladoEm: '' }, flags: { [S]: { trama: true } } }
  ],
  ...mais
});
// Wren: 200eb, a faca (20eb), uma droga e o cyberbraço instalado.
const wren = (mais = {}) => ({
  id: 'wren', nome: 'Wren', dinheiro: 200,
  itens: [
    { id: 'faca', type: 'arma', name: 'Faca', system: { preco: 20, instaladoEm: '' }, flags: {} },
    { id: 'blue', type: 'droga', name: 'Blue Glass', system: { preco: 20, quantidade: 3, instaladoEm: '' }, flags: {} },
    { id: 'braco', type: 'cyberware', name: 'Cyberbraço', system: { preco: 500, instalado: true, instaladoEm: '' }, flags: {} }
  ],
  ...mais
});
const conta = (pedido, opcoes = {}) => contaDoNegocio(pedido, { loja: daWakako(opcoes.loja), comprador: wren(opcoes.comprador), nomeDoTipo: tipo => ({ droga: 'drogas' })[tipo] ?? tipo });

test('C124: os modelos da banca compram a 50% (a decisão 10); o padrão é "com o mestre" (a decisão 11)', () => {
  assert.equal(REVENDA, 50);
  assert.equal(JEITO_PADRAO, 'mestre');
  assert.deepEqual(Object.keys(MODELOS), ['fixer', 'ripperdoc', 'armeiro', 'manter']);
  const fixer = compraDoModelo('fixer');
  assert.deepEqual(Object.keys(fixer), TIPOS);
  assert.ok(Object.values(fixer).every(regra => regra.compra && regra.porcentagem === 50));
  const ripperdoc = compraDoModelo('ripperdoc');
  assert.deepEqual(TIPOS.filter(tipo => ripperdoc[tipo].compra), ['cyberware', 'droga']);
  assert.deepEqual(TIPOS.filter(tipo => compraDoModelo('armeiro')[tipo].compra), ['arma', 'municao', 'armadura', 'upgrade']);
  assert.equal(compraDoModelo('manter'), null);
  assert.equal(compraDoModelo('nenhum'), null);
});

test('C124: a conta soma o que leva (o preço do Comprar, a munição pelo lote) e tira o que dá (a porcentagem do Vender, para baixo)', () => {
  const c = conta({ leva: [{ id: 'pistola', quantidade: 1 }, { id: 'balas', quantidade: 25 }], da: [{ id: 'faca', quantidade: 1 }] });
  assert.deepEqual(c.motivos, []);
  assert.deepEqual(c.leva.map(l => [l.id, l.quantidade, l.valor]), [['pistola', 1, 100], ['balas', 25, 25]]);
  assert.deepEqual(c.da.map(l => [l.id, l.quantidade, l.valor]), [['faca', 1, 10]]);
  assert.equal(c.levado, 125);
  assert.equal(c.dado, 10);
  assert.equal(c.total, 115);
  assert.ok(c.leva.every(l => typeof l.assinatura === 'string' && l.assinatura.length));
  // Três balas: 3eb (2,5 para cima). A faca a 30%: 6eb.
  assert.equal(conta({ leva: [{ id: 'balas', quantidade: 3 }] }).total, 3);
  assert.equal(conta({ da: [{ id: 'faca', quantidade: 1 }] }, { loja: { compra: { ...compraDoModelo('fixer'), arma: { compra: true, porcentagem: 30 } } } }).total, -6);
});

test('C124: a conta recusa com o motivo o que a banca não compra, o cyberware instalado, o item que sumiu, o repetido e a quantidade fora da pilha', () => {
  assert.deepEqual(conta({ da: [{ id: 'blue', quantidade: 1 }] }).motivos, ['Wakako não compra drogas.']);
  assert.match(conta({ da: [{ id: 'braco', quantidade: 1 }] }).motivos[0], /cyberware instalado não se troca/);
  assert.deepEqual(conta({ da: [{ id: 'faca', quantidade: 1 }] }, { loja: { permissoes: { vender: false } } }).motivos, ['Wakako não compra dos jogadores.']);
  assert.deepEqual(conta({ leva: [{ id: 'sumiu', quantidade: 1, nome: 'Rifle' }] }).motivos, ['Rifle já não está com Wakako.']);
  assert.deepEqual(conta({ leva: [{ id: 'pistola', quantidade: 1 }, { id: 'pistola', quantidade: 1 }] }).motivos, ['Pistola está duas vezes no negócio.']);
  for (const quantidade of [0, -1, 1.5, 51, Number.NaN]) assert.deepEqual(conta({ leva: [{ id: 'balas', quantidade }] }).motivos, ['Balas: escolha uma quantidade entre 1 e 50.'], String(quantidade));
  assert.deepEqual(conta({ leva: [{ id: 'pistola', quantidade: 2 }] }).motivos, ['Pistola: escolha uma quantidade entre 1 e 1.']);
  assert.match(conta({ leva: [{ id: 'mira', quantidade: 1 }] }).motivos[0], /está instalado em Pistola/);
  assert.deepEqual(conta({}).motivos, [NADA]);
});

test('C124: o dinheiro não fica negativo: falta a quem compra, ou o caixa da banca não paga (a decisão 12)', () => {
  assert.deepEqual(conta({ leva: [{ id: 'pistola', quantidade: 1 }] }, { comprador: { dinheiro: 85 } }).motivos, ['Faltam 15eb: Wren tem 85eb.']);
  assert.deepEqual(conta({ leva: [{ id: 'pistola', quantidade: 1 }] }, { comprador: { dinheiro: 100 } }).motivos, []);
  // Wren dá a faca (10eb) e a banca só tem 5eb.
  assert.deepEqual(conta({ da: [{ id: 'faca', quantidade: 1 }] }, { loja: { dinheiro: 5 } }).motivos, ['Wakako só tem 5eb.']);
  assert.deepEqual(conta({ da: [{ id: 'faca', quantidade: 1 }] }, { loja: { dinheiro: 10 } }).motivos, []);
});

test('C124: a frase da diferença não tem sinal', () => {
  assert.equal(fraseDoTotal(575, { loja: 'Wakako' }), 'Você paga 575eb');
  assert.equal(fraseDoTotal(-120, { loja: 'Wakako' }), 'Wakako te paga 120eb');
  assert.equal(fraseDoTotal(0, { loja: 'Wakako' }), 'Sai elas por elas');
});

test('C124: o negócio vira uma troca pronta: Wren dá os itens e os eb que deve; a banca, o que foi levado (e os eb, se ela deve)', () => {
  const c = conta({ leva: [{ id: 'pistola', quantidade: 1 }, { id: 'balas', quantidade: 25 }], da: [{ id: 'faca', quantidade: 1 }] });
  const troca = negocioComoTroca(c, { id: 'n1', comprador: { id: 'wren', nome: 'Wren' }, loja: { id: 'wakako', nome: 'Wakako' }, jeito: 'aberto', vendedor: 'Wakako Okada' });
  assert.equal(troca.estado, 'pronta');
  assert.deepEqual(troca.loja, { jeito: 'aberto', vendedor: 'Wakako Okada', total: 115 });
  assert.deepEqual(troca.lados.a.oferta.itens.map(o => [o.id, o.quantidade]), [['faca', 1]]);
  assert.equal(troca.lados.a.oferta.eb, 115);
  assert.deepEqual(troca.lados.b.oferta.itens.map(o => [o.id, o.quantidade]), [['pistola', 1], ['balas', 25]]);
  assert.equal(troca.lados.b.oferta.eb, 0);
  const venda = negocioComoTroca(conta({ da: [{ id: 'faca', quantidade: 1 }] }), { id: 'n2', comprador: { id: 'wren', nome: 'Wren' }, loja: { id: 'wakako', nome: 'Wakako' }, jeito: 'outro' });
  assert.equal(venda.lados.a.oferta.eb, 0);
  assert.equal(venda.lados.b.oferta.eb, 10);
  assert.equal(venda.loja.jeito, 'mestre');
  // A troca feita: a conservação dos eb e dos itens (a pistola leva a mira).
  const estados = { wren: wren(), wakako: daWakako() };
  let n = 0;
  const feito = aplicarPlano(estados, planoDaTroca(troca, { a: estados.wren, b: estados.wakako }, () => `novo${++n}`));
  assert.equal(feito.ok, true);
  assert.deepEqual(retratoDosBens(feito.estados), retratoDosBens(estados));
  assert.equal(feito.estados.wren.dinheiro, 85);
  assert.equal(feito.estados.wakako.dinheiro, 155);
  assert.deepEqual(feito.estados.wren.itens.map(i => i.name).sort(), ['Balas', 'Blue Glass', 'Cyberbraço', 'Mira', 'Pistola']);
  assert.equal(feito.estados.wakako.itens.find(i => i.name === 'Balas').system.quantidade, 25);
});

test('C124: o estoque infinito dá sem perder (manter): a banca fica com o que vendeu, e o dinheiro anda igual', () => {
  const c = conta({ leva: [{ id: 'pistola', quantidade: 1 }, { id: 'balas', quantidade: 25 }] });
  const troca = negocioComoTroca(c, { id: 'n3', comprador: { id: 'wren', nome: 'Wren' }, loja: { id: 'wakako', nome: 'Wakako' } });
  const estados = { wren: wren(), wakako: daWakako() };
  let n = 0;
  const plano = planoDaTroca(troca, { a: estados.wren, b: estados.wakako }, () => `novo${++n}`, { manter: ['wakako'] });
  assert.ok(!plano.some(passo => passo.tipo === 'tirar' && passo.ator === 'wakako'));
  const feito = aplicarPlano(estados, plano);
  assert.equal(feito.ok, true);
  assert.deepEqual(feito.estados.wakako.itens.map(i => i.id), ['pistola', 'mira', 'balas', 'dado']);
  assert.equal(feito.estados.wakako.itens.find(i => i.id === 'balas').system.quantidade, 50);
  assert.equal(feito.estados.wren.dinheiro, 75);
  assert.equal(feito.estados.wakako.dinheiro, 165);
  assert.ok(feito.estados.wren.itens.some(i => i.name === 'Pistola') && feito.estados.wren.itens.some(i => i.name === 'Mira'));
  // Sem manter, sai da banca.
  const sem = aplicarPlano(estados, planoDaTroca(troca, { a: estados.wren, b: estados.wakako }, () => `outro${++n}`));
  assert.deepEqual(sem.estados.wakako.itens.map(i => i.id), ['balas', 'dado']);
});

test('C124: a fila do mestre na banca: "com o mestre" espera; o balcão aberto fecha sozinho, menos com item de trama ou com a chave "Só com o mestre"', () => {
  const atores = { a: wren(), b: daWakako() };
  const negocio = (pedido, jeito) => negocioComoTroca(conta(pedido), { id: 'n', comprador: { id: 'wren', nome: 'Wren' }, loja: { id: 'wakako', nome: 'Wakako' }, jeito });
  const pistola = { leva: [{ id: 'pistola', quantidade: 1 }] };
  assert.deepEqual(motivosDaBanca(negocio(pistola, 'mestre'), atores, { modo: 'livres', sistema: S }), [BANCA_COM_O_MESTRE]);
  assert.deepEqual(motivosDaBanca(negocio(pistola, 'aberto'), atores, { modo: 'livres', sistema: S }), []);
  assert.deepEqual(motivosDaBanca(negocio(pistola, 'aberto'), atores, { modo: 'mestre', sistema: S }), [SO_COM_O_MESTRE]);
  assert.deepEqual(motivosDaBanca(negocio({ leva: [{ id: 'dado', quantidade: 1 }] }, 'aberto'), atores, { modo: 'livres', sistema: S }), [DE_TRAMA]);
  assert.deepEqual(motivosDaBanca(negocio({ leva: [{ id: 'dado', quantidade: 1 }] }, 'mestre'), atores, { modo: 'livres', sistema: S }), [BANCA_COM_O_MESTRE, DE_TRAMA]);
  // O limite e o cyberware da troca entre jogadores não valem na banca: a pistola cara, no balcão aberto, fecha sozinha.
  const cara = { ...daWakako(), itens: [{ id: 'pistola', type: 'arma', name: 'Pistola', system: { preco: 5000, instaladoEm: '' }, flags: {} }] };
  const troca = negocioComoTroca(contaDoNegocio(pistola, { loja: cara, comprador: wren({ dinheiro: 9000 }) }), { id: 'n', comprador: { id: 'wren', nome: 'Wren' }, loja: { id: 'wakako', nome: 'Wakako' }, jeito: 'aberto' });
  assert.deepEqual(motivosDaBanca(troca, { a: wren(), b: cara }, { modo: 'livres', sistema: S }), []);
});
