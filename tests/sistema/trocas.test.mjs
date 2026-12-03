import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as troca from '../../foundry-sistema/scripts/compartilhado/regras-troca.mjs';
import { EMPILHAVEIS } from '../../foundry-sistema/scripts/regras.mjs';

const {
  novaTroca, mudarOferta, travar, destravar, fechar, cancelar, reabrir, comecarExecucao, terminarExecucao, ladoDoAtor,
  assinaturaDoItem, motivoDoItem, conferirOferta, conferirTroca, itensPresos, saldoDaTroca, entregaComoTroca,
  planoDaTroca, aplicarPlano, retratoDosBens, arvoreDoItem, MOTIVO_DO_COMBATE
} = troca;

// Os personagens de teste: Vex (a) e Kai (b), com itens como o toObject do Foundry.
const pistola = (extra = {}) => ({ id: 'pistola', type: 'arma', name: 'Pistola Média', system: { tipo: 'medPistol', equipada: true, pente: { value: 9, max: 12 }, carregada: 'balas', instaladoEm: '', ...extra } });
const balas = (quantidade = 30) => ({ id: 'balas', type: 'municao', name: 'Munição de pistola', system: { tipo: 'medPistol', quantidade } });
const mira = () => ({ id: 'mira', type: 'upgrade', name: 'Mira telescópica', system: { instaladoEm: 'pistola' } });
const deck = () => ({ id: 'deck', type: 'cyberdeck', name: 'Cyberdeck Básico', system: { uso: 'carregando', instaladoEm: '' } });
const programa = () => ({ id: 'sword', type: 'programa', name: 'Sword', system: { instaladoEm: 'deck' } });
const vex = () => ({ id: 'vex', nome: 'Vex', dinheiro: 850, itens: [pistola(), balas(), mira(), deck(), programa()] });
const kai = () => ({ id: 'kai', nome: 'Kai', dinheiro: 100, itens: [{ id: 'escopeta', type: 'arma', name: 'Escopeta', system: { tipo: 'shotgun', equipada: false, pente: { value: 0, max: 4 }, carregada: '', instaladoEm: '' } }, { id: 'fumaca', type: 'equipamento', name: 'Granada de fumaça', system: { quantidade: 3 } }] });
const contador = () => { let n = 0; return () => `novo${++n}`; };

test('C119: o EMPILHAVEIS da troca é o mesmo do sistema (a troca reaproveita o da grade)', () => {
  assert.equal(troca.quantidadeDoItem(balas(17)), 17);
  for (const tipo of EMPILHAVEIS) assert.equal(troca.quantidadeDoItem({ type: tipo, system: { quantidade: 4 } }), 4, tipo);
  assert.equal(troca.quantidadeDoItem({ type: 'arma', system: { quantidade: 4 } }), 1);
});

test('C119: mudar a oferta sobe a versão e solta as duas travas; a mesma oferta não muda nada', () => {
  let t = novaTroca({ id: 't1', a: vex(), b: kai() });
  assert.equal(t.versao, 0);
  assert.equal(ladoDoAtor(t, 'kai'), 'b');
  assert.equal(ladoDoAtor(t, 'outro'), null);
  ({ troca: t } = mudarOferta(t, 'a', { itens: [{ id: 'pistola', quantidade: 1 }], eb: 50 }));
  assert.equal(t.versao, 1);
  ({ troca: t } = travar(t, 'a', 1));
  ({ troca: t } = travar(t, 'b', 1));
  assert.ok(troca.osDoisTravaram(t));
  const antes = structuredClone(t);
  const igual = mudarOferta(t, 'a', { itens: [{ id: 'pistola', quantidade: 1 }], eb: 50 });
  assert.equal(igual.motivo, '');
  assert.deepEqual(igual.troca, antes, 'a mesma oferta não solta as travas');
  const mudou = mudarOferta(t, 'b', { itens: [], eb: 1 });
  assert.equal(mudou.troca.versao, 2);
  assert.equal(mudou.troca.lados.a.travou, null);
  assert.equal(mudou.troca.lados.b.travou, null);
  assert.deepEqual(t, antes, 'a função não muda a entrada');
});

test('C119: a trava e o fechar valem só para a versão de agora; com os dois fechados, a troca fica pronta', () => {
  let t = novaTroca({ id: 't1', a: vex(), b: kai() });
  ({ troca: t } = mudarOferta(t, 'a', { itens: [{ id: 'balas', quantidade: 10 }], eb: 0 }));
  assert.match(travar(t, 'a', 0).motivo, /mudou/);
  assert.match(fechar(t, 'a', 1).motivo, /Os dois lados precisam travar/);
  ({ troca: t } = travar(t, 'a', 1));
  assert.match(fechar(t, 'a', 1).motivo, /Os dois lados precisam travar/);
  ({ troca: t } = travar(t, 'b', 1));
  assert.match(fechar(t, 'b', 0).motivo, /mudou/, 'a versão velha não fecha');
  ({ troca: t } = fechar(t, 'a', 1));
  assert.equal(t.estado, 'aberta');
  // O outro muda a oferta depois do primeiro fechar: tudo sai, e o fechar de antes não vale.
  const mudou = mudarOferta(t, 'b', { itens: [], eb: 5 }).troca;
  assert.equal(mudou.lados.a.fechou, null);
  assert.match(fechar(mudou, 'b', 1).motivo, /mudou/);
  ({ troca: t } = fechar(t, 'b', 1));
  assert.equal(t.estado, 'pronta');
  assert.match(mudarOferta(t, 'a', { itens: [], eb: 0 }).motivo, /não está aberta/, 'a pronta não muda mais');
  assert.match(mudarOferta(novaTroca({ id: 'x', a: vex(), b: kai() }), 'a', { eb: 1 }, { versao: 3 }).motivo, /mudou/, 'o pedido sobre uma versão velha');
});

test('C119: destravar tira o fechar dos dois; travar de novo não muda nada', () => {
  let t = mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { eb: 10 }).troca;
  t = travar(travar(t, 'a', 1).troca, 'b', 1).troca;
  t = fechar(t, 'a', 1).troca;
  assert.deepEqual(travar(t, 'a', 1).troca, t);
  const solto = destravar(t, 'b').troca;
  assert.equal(solto.lados.b.travou, null);
  assert.equal(solto.lados.a.fechou, null);
  assert.equal(solto.lados.a.travou, 1);
});

test('C119: o ciclo de vida: cancelar, reabrir com o motivo, executar e terminar', () => {
  let t = mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { eb: 10 }).troca;
  assert.equal(cancelar(t, 'Kai saiu da troca.').troca.estado, 'cancelada');
  assert.match(comecarExecucao(t).motivo, /não está pronta/);
  t = fechar(fechar(travar(travar(t, 'a', 1).troca, 'b', 1).troca, 'a', 1).troca, 'b', 1).troca;
  const reaberta = reabrir(t, 'A pistola mudou.').troca;
  assert.equal(reaberta.estado, 'aberta');
  assert.equal(reaberta.versao, 2);
  assert.equal(reaberta.motivo, 'A pistola mudou.');
  assert.equal(reaberta.lados.a.travou, null);
  const executando = comecarExecucao(t).troca;
  assert.match(cancelar(executando).motivo, /sendo feita/);
  assert.equal(terminarExecucao(executando, { ok: true }).troca.estado, 'concluida');
  assert.equal(terminarExecucao(executando, { ok: false, motivo: 'x' }).troca.estado, 'falhou');
  assert.match(reabrir(terminarExecucao(executando, { ok: true }).troca, 'y').motivo, /terminou/);
});

test('C119: o que não entra numa troca, com o motivo', () => {
  const v = vex();
  assert.match(motivoDoItem({ type: 'cyberware', name: 'Kiroshi', system: { instalado: true } }), /cyberware instalado não se troca/);
  assert.equal(motivoDoItem({ type: 'cyberware', name: 'Kiroshi', system: { instalado: false } }), '');
  assert.match(motivoDoItem({ type: 'lesao', name: 'Braço quebrado', system: {} }), /lesão/);
  assert.match(motivoDoItem({ type: 'arma', name: 'Soco', system: { tipo: 'unarmed' } }), /parte do corpo/);
  assert.match(motivoDoItem({ type: 'arma', name: 'Artes marciais', system: { tipo: 'martialArts' } }), /parte do corpo/);
  assert.match(motivoDoItem({ type: 'veiculo', name: 'Moto', system: {} }), /veículo/);
  assert.match(motivoDoItem({ type: 'arquitetura', name: 'Rede', system: {} }), /mestre/);
  assert.match(motivoDoItem(mira(), v.itens), /instalado em Pistola Média e vai junto/);
  assert.equal(motivoDoItem(pistola(), v.itens), '');
});

test('C119: a conferência da oferta recusa a quantidade inválida, o item repetido, o que não está na ficha e o dinheiro que falta', () => {
  const v = vex();
  const motivos = oferta => conferirOferta(v, oferta);
  assert.deepEqual(motivos({ itens: [{ id: 'balas', quantidade: 30 }], eb: 850 }), []);
  for (const quantidade of [0, -1, 1.5, NaN, '1e3', 31]) assert.equal(motivos({ itens: [{ id: 'balas', quantidade }], eb: 0 }).length, 1, `quantidade ${quantidade}`);
  assert.equal(motivos({ itens: [{ id: 'pistola', quantidade: 2 }], eb: 0 }).length, 1, 'o que não empilha vai inteiro');
  assert.match(motivos({ itens: [{ id: 'balas', quantidade: 1 }, { id: 'balas', quantidade: 1 }], eb: 0 })[0], /duas vezes/);
  assert.match(motivos({ itens: [{ id: 'escopeta', quantidade: 1, nome: 'Escopeta' }], eb: 0 })[0], /Escopeta não está mais com Vex/);
  assert.match(motivos({ itens: [], eb: 851 })[0], /Vex tem 850eb; a oferta pede 851eb/);
  for (const eb of [-1, 1.5, NaN, '10']) assert.equal(motivos({ itens: [], eb }).length, 1, `eb ${eb}`);
  assert.match(motivos({ itens: [{ id: 'mira', quantidade: 1 }], eb: 0 })[0], /vai junto/);
  assert.deepEqual(conferirOferta(v, { itens: [{ id: 'balas', quantidade: 1 }], eb: 0 }, { emCombate: true }), [MOTIVO_DO_COMBATE]);
  assert.deepEqual(conferirOferta(v, { itens: [], eb: 0 }, { emCombate: true }), [], 'o lado vazio não trava pelo combate');
});

test('C119: a assinatura muda com a bala atirada e o upgrade tirado, não com o lugar na grade', () => {
  const v = vex();
  const assinatura = assinaturaDoItem(v.itens[0], v.itens);
  const atirou = structuredClone(v);
  atirou.itens[0].system.pente.value = 8;
  assert.notEqual(assinaturaDoItem(atirou.itens[0], atirou.itens), assinatura);
  const semMira = { ...v, itens: v.itens.filter(item => item.id !== 'mira') };
  assert.notEqual(assinaturaDoItem(semMira.itens[0], semMira.itens), assinatura);
  const mexeu = structuredClone(v);
  mexeu.itens[0].flags = { grade: { x: 3, y: 1 } };
  assert.equal(assinaturaDoItem(mexeu.itens[0], mexeu.itens), assinatura);
  assert.match(conferirOferta(atirou, { itens: [{ id: 'pistola', quantidade: 1, assinatura }], eb: 0 })[0], /mudou na mesa/);
  assert.deepEqual(conferirOferta(v, { itens: [{ id: 'pistola', quantidade: 1, assinatura }], eb: 0 }), []);
});

test('C119: a troca inteira: os atores dos lados, diferentes, e algo muda de mão', () => {
  const t = mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { itens: [{ id: 'deck', quantidade: 1 }], eb: 0 }).troca;
  assert.deepEqual(conferirTroca(t, { a: vex(), b: kai() }), []);
  assert.match(conferirTroca(t, { a: kai(), b: vex() })[0], /não são estes/);
  assert.match(conferirTroca(novaTroca({ id: 'v', a: vex(), b: kai() }), { a: vex(), b: kai() })[0], /Nada na troca/);
  const mesmo = novaTroca({ id: 'm', a: vex(), b: vex() });
  mesmo.lados.a.oferta.eb = 1;
  assert.match(conferirTroca(mesmo, { a: vex(), b: vex() })[0], /consigo mesmo/);
  // O item de Vex listado no lado de Kai.
  const errado = mudarOferta(t, 'b', { itens: [{ id: 'deck', quantidade: 1, nome: 'Cyberdeck Básico' }], eb: 0 }).troca;
  assert.match(conferirTroca(errado, { a: vex(), b: kai() }).join(' '), /não está mais com Kai/);
});

test('C119: os itens presos: os das trocas travadas pelos dois, das prontas e das que estão sendo feitas', () => {
  const aberta = mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { itens: [{ id: 'deck', quantidade: 1 }], eb: 0 }).troca;
  assert.equal(itensPresos([aberta]).size, 0);
  assert.equal(itensPresos([travar(aberta, 'a', 1).troca]).size, 0, 'um lado só não prende');
  const travada = travar(travar(aberta, 'a', 1).troca, 'b', 1).troca;
  assert.deepEqual([...itensPresos([travada])], ['vex.deck']);
  const pronta = fechar(fechar(travada, 'a', 1).troca, 'b', 1).troca;
  assert.equal(pronta.estado, 'pronta');
  assert.deepEqual([...itensPresos([pronta])], ['vex.deck']);
  assert.equal(itensPresos([{ ...travada, estado: 'cancelada' }]).size, 0);
  assert.equal(itensPresos([{ ...pronta, estado: 'concluida' }]).size, 0);
  assert.equal(itensPresos([{ ...aberta, estado: 'executando' }]).size, 1);
});

test('C119: o saldo e o Entregar como troca já pronta', () => {
  const t = mudarOferta(mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { eb: 200 }).troca, 'b', { eb: 50 }).troca;
  assert.deepEqual(saldoDaTroca(t), { a: -150, b: 150 });
  const entrega = entregaComoTroca({ id: 'e', de: vex(), para: kai(), itens: [{ id: 'balas', quantidade: 15 }] });
  assert.equal(entrega.estado, 'pronta');
  assert.deepEqual(entrega.lados.b.oferta, { itens: [], eb: 0 });
  assert.deepEqual(conferirTroca(entrega, { a: vex(), b: kai() }), []);
  const pagamento = entregaComoTroca({ id: 'p', de: vex(), para: kai(), eb: 100 });
  assert.deepEqual(saldoDaTroca(pagamento), { a: -100, b: 100 });
});

test('C119: a árvore do item leva o que está instalado nele, nos andares de baixo', () => {
  const itens = [...vex().itens, { id: 'lente', type: 'upgrade', name: 'Lente', system: { instaladoEm: 'mira' } }];
  assert.deepEqual(arvoreDoItem(itens[0], itens).map(item => item.id), ['pistola', 'mira', 'lente']);
  assert.deepEqual(arvoreDoItem(itens[3], itens).map(item => item.id), ['deck', 'sword']);
});

test('C119: o plano descarrega, cria, acerta o dinheiro e só então tira; as cópias vão guardadas e com ids novos', () => {
  let t = mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { itens: [{ id: 'pistola', quantidade: 1 }, { id: 'balas', quantidade: 10 }], eb: 200 }).troca;
  t = mudarOferta(t, 'b', { itens: [{ id: 'fumaca', quantidade: 2 }], eb: 0 }).troca;
  const plano = planoDaTroca(t, { a: vex(), b: kai() }, contador());
  assert.deepEqual(plano.map(passo => passo.tipo), ['descarregar', 'criar', 'criar', 'criar', 'dinheiro', 'dinheiro', 'tirar', 'tirar', 'tirar']);
  assert.deepEqual(plano[0], { tipo: 'descarregar', ator: 'vex', arma: 'pistola', municao: 'balas', balas: 9 });
  const [arma, upgrade] = plano[1].itens;
  assert.equal(plano[1].ator, 'kai');
  assert.equal(arma._id, 'novo1');
  assert.equal(upgrade.system.instaladoEm, 'novo1', 'a mira aponta para a pistola nova');
  assert.equal(arma.system.equipada, false);
  assert.equal(arma.system.carregada, '');
  assert.equal(arma.system.pente.value, 0);
  assert.equal(plano[2].itens[0].system.quantidade, 10);
  assert.deepEqual(plano[6], { tipo: 'tirar', ator: 'vex', item: 'pistola', apagar: ['pistola', 'mira'] });
  assert.deepEqual(plano[7], { tipo: 'tirar', ator: 'vex', item: 'balas', quantidade: 10 });
  assert.deepEqual(plano[8], { tipo: 'tirar', ator: 'kai', item: 'fumaca', quantidade: 2 });
});

const estados = () => ({ vex: vex(), kai: kai() });
const executar = (t, inicio = estados()) => aplicarPlano(inicio, planoDaTroca(t, { a: inicio.vex, b: inicio.kai }, contador()));

test('C119: aplicado, o plano conserva os eb e cada item, e cada coisa muda de mão', () => {
  let t = mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { itens: [{ id: 'pistola', quantidade: 1 }, { id: 'balas', quantidade: 10 }, { id: 'deck', quantidade: 1 }], eb: 200 }).troca;
  t = mudarOferta(t, 'b', { itens: [{ id: 'escopeta', quantidade: 1 }, { id: 'fumaca', quantidade: 3 }], eb: 50 }).troca;
  const inicio = estados();
  const { estados: fim, ok } = executar(t, inicio);
  assert.ok(ok);
  assert.deepEqual(retratoDosBens(fim), retratoDosBens(inicio));
  assert.equal(fim.vex.dinheiro, 700);
  assert.equal(fim.kai.dinheiro, 250);
  const nomes = ator => ator.itens.map(item => `${item.name}${troca.quantidadeDoItem(item) > 1 ? ` ×${troca.quantidadeDoItem(item)}` : ''}`).sort();
  assert.deepEqual(nomes(fim.vex), ['Escopeta', 'Granada de fumaça ×3', 'Munição de pistola ×29']);
  assert.deepEqual(nomes(fim.kai), ['Cyberdeck Básico', 'Mira telescópica', 'Munição de pistola ×10', 'Pistola Média', 'Sword']);
  const ids = new Set(fim.vex.itens.map(item => item.id));
  assert.ok(fim.kai.itens.every(item => !ids.has(item.id)), 'nenhum id nos dois');
  assert.deepEqual(inicio, estados(), 'a entrada não muda');
});

test('C119: a pilha inteira vai com o id novo e sai da origem; a parte só diminui a origem', () => {
  const entrega = entregaComoTroca({ id: 'e', de: vex(), para: kai(), itens: [{ id: 'balas', quantidade: 30 }] });
  const { estados: fim } = executar(entrega);
  assert.ok(!fim.vex.itens.some(item => item.id === 'balas'));
  assert.equal(fim.kai.itens.find(item => item.name === 'Munição de pistola').system.quantidade, 30);
  // A pistola continua carregada com 9: sem a munição na ficha, o retrato perde o pente, então só os eb e a pilha contam.
  assert.equal(fim.vex.itens.find(item => item.id === 'pistola').system.pente.value, 9);
});

test('C119: o tudo ou nada: o passo que falha desfaz os anteriores e devolve o estado de antes', () => {
  // Kai oferece 101eb e tem 100: o dinheiro falha depois de criar as cópias.
  let t = mudarOferta(novaTroca({ id: 't', a: vex(), b: kai() }), 'a', { itens: [{ id: 'pistola', quantidade: 1 }], eb: 0 }).troca;
  t = mudarOferta(t, 'b', { itens: [], eb: 101 }).troca;
  const inicio = estados();
  const resultado = executar(t, inicio);
  assert.equal(resultado.ok, false);
  assert.match(resultado.motivo, /não basta/);
  assert.deepEqual(resultado.estados, inicio);
  // O item que sumiu antes de tirar (a outra troca levou): desfaz as cópias, o dinheiro, o descarregar e a parte da pilha
  // que já tinha saído (as balas saem antes do deck).
  const t2 = mudarOferta(novaTroca({ id: 't2', a: vex(), b: kai() }), 'a', { itens: [{ id: 'balas', quantidade: 10 }, { id: 'pistola', quantidade: 1 }, { id: 'deck', quantidade: 1 }], eb: 100 }).troca;
  const plano = planoDaTroca(t2, { a: inicio.vex, b: inicio.kai }, contador());
  const semDeck = estados();
  semDeck.vex.itens = semDeck.vex.itens.filter(item => item.id !== 'deck');
  const falhou = aplicarPlano(semDeck, plano);
  assert.equal(falhou.ok, false);
  assert.deepEqual(falhou.estados, semDeck);
});

test('C119: criar de novo o que já foi criado não duplica (o passo repetido)', () => {
  const entrega = entregaComoTroca({ id: 'e', de: vex(), para: kai(), itens: [{ id: 'deck', quantidade: 1 }] });
  const plano = planoDaTroca(entrega, { a: vex(), b: kai() }, contador());
  const criar = plano.find(passo => passo.tipo === 'criar');
  const { estados: fim } = aplicarPlano(estados(), [criar, criar]);
  assert.equal(fim.kai.itens.filter(item => item.name === 'Cyberdeck Básico').length, 1);
});

test('C119: a conservação vale para a pilha de cada item empilhável do catálogo', () => {
  const catalogo = JSON.parse(fs.readFileSync(new URL('../../foundry-sistema/dados/catalogo.json', import.meta.url), 'utf8')).itens;
  let conferidos = 0;
  for (const [id, item] of Object.entries(catalogo)) {
    if (!EMPILHAVEIS.includes(item.type)) continue;
    const pilha = { id: 'p', type: item.type, name: item.name, system: { ...structuredClone(item.system), quantidade: 7 } };
    const a = { id: 'a', nome: 'A', dinheiro: 0, itens: [pilha] }, b = { id: 'b', nome: 'B', dinheiro: 0, itens: [] };
    const entrega = entregaComoTroca({ id: 'e', de: a, para: b, itens: [{ id: 'p', quantidade: 3 }] });
    assert.deepEqual(conferirTroca(entrega, { a, b }), [], id);
    const { estados: fim, ok } = aplicarPlano({ a, b }, planoDaTroca(entrega, { a, b }, contador()));
    assert.ok(ok, id);
    assert.deepEqual(retratoDosBens(fim), retratoDosBens({ a, b }), id);
    assert.equal(fim.a.itens[0].system.quantidade, 4, id);
    conferidos++;
  }
  assert.ok(conferidos > 50, `conferiu ${conferidos}`);
});
