// A mochila (o C160 e o C161; a decisão do usuário, 2026-12-16): criar e mudar o tamanho pelo Foundry, e o que está dentro
// continua dentro quando ela sai das costas e quando muda de mãos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import * as G from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';
import * as A from '../../foundry-sistema/scripts/regras-grade-ator.mjs';
import * as T from '../../foundry-sistema/scripts/compartilhado/regras-troca.mjs';
import { planoDoKit, kitDoInventario } from '../../foundry-sistema/scripts/compartilhado/planos-da-grade.mjs';
import { acaoPrincipal, destinosDoItem } from '../../foundry-sistema/scripts/compartilhado/grade-ui.mjs';
import { familiaDoItem } from '../../foundry-sistema/scripts/compartilhado/imagens-dos-itens.mjs';
import { campoDaMochila, dadosDoItemNovo, mudancaDaMochila } from '../../foundry-sistema/scripts/regras-mochila.mjs';
import { arvoreDosDados, despojos, planoDeMudanca } from '../../foundry-sistema/scripts/regras-saque.mjs';
import { revistar } from '../../foundry-sistema/scripts/regras-revista.mjs';
import { motivoDaCompra } from '../../foundry-sistema/scripts/trocas/regras-banca.mjs';
import { valorDaOferta } from '../../foundry-sistema/scripts/trocas/regras-balcao.mjs';
import { gradeDaCriacao, itensDaGradeDaCriacao } from '../../foundry-sistema/scripts/grade-da-criacao.mjs';
import { idsDosPacks } from '../../foundry-sistema/build/compendios.mjs';
import { retratoDoPersonagem } from '../../.claude/skills/fechar-sessao/mudancas.mjs';

const { itens: catalogo } = JSON.parse(fs.readFileSync(new URL('../../foundry-sistema/dados/catalogo.json', import.meta.url), 'utf8'));
const S = 'cpr-fieldbook';
// Os dados de um item, como o toObject: do catálogo, com o id, o lugar e o que o teste muda no system.
const dados = (id, _id, grade = null, system = {}, flags = {}) => {
  const d = structuredClone(catalogo[id]);
  return { ...d, _id, system: { ...d.system, ...system }, flags: { [S]: { ...d.flags?.[S], catalogo: id, ...flags, ...(grade ? { grade: { x: 0, y: 0, girado: false, ...grade } } : {}) } } };
};
const regra = item => A.itemNaRegra(item);
const ator = (items, moradia = {}) => ({ type: 'personagem', system: { moradia, atributos: { body: { valor: 6 } } }, items });
const lugares = items => A.lugaresDoAtor(ator(items), items.map(regra));
const contador = (prefixo = 'n') => { let i = 0; return () => `${prefixo}${++i}`; };
const onde = item => G.gradeDoItem(item)?.lugar;

const MOCHILA = 'casa:carryall-media', PC = 'core_gear:computer', PISTOLA = 'core_weapons:heavy-pistol', BALAS = 'core_ammo:heavy-pistol-basic', FACA = 'core_weapons:combat-knife';

test('C160: o tamanho da mochila: P, M, G ou o próprio ("5x7", até 6×10); qualquer equipamento com o tamanho é mochila', () => {
  assert.deepEqual(['P', 'M', 'G', '5x7', '6x10', '1x1'].map(G.medidaDoTamanho), [{ l: 4, a: 4 }, { l: 5, a: 5 }, { l: 6, a: 6 }, { l: 5, a: 7 }, { l: 6, a: 10 }, { l: 1, a: 1 }]);
  assert.deepEqual(['7x2', '2x11', '0x3', '3x0', '', null, undefined, 'x', 'toString', '5x7x2'].map(G.medidaDoTamanho), Array(10).fill(null));
  const couro = { id: 'c', name: 'Mochila de couro', type: 'equipamento', mochila: '3x8', system: {} };
  assert.ok(G.ehCarryall(couro));
  assert.ok(!G.ehCarryall({ ...couro, mochila: null }) && !G.ehCarryall({ ...couro, mochila: '9x9' }));
  assert.deepEqual(G.encaixesDoItem(couro, 'corpo:mochila'), ['corpo:mochila']);
  // Fora das costas, pelo espaço que tem dentro.
  assert.deepEqual(['2x2', 'P', '3x8', 'M', 'G', '6x10'].map(mochila => G.tamanhoDoItem({ ...couro, mochila })).map(({ l, a }) => [l, a]), [[1, 1], [2, 2], [2, 3], [2, 3], [3, 3], [3, 3]]);
  // O tamanho gravado vale mais que o do catálogo.
  assert.equal(G.tamanhoDaMochila({ catalogo: 'core_gear:carryall', mochila: 'G' }), 'G');
  const nasCostas = G.lugaresDoPersonagem({ mochila: '3x8' }).find(lugar => lugar.id === 'mochila');
  assert.deepEqual([nasCostas.l, nasCostas.a], [3, 8]);
});

test('C160: o campo Mochila da ficha: as opções, o escolhido, o tamanho próprio e o que está dentro; só o equipamento tem', () => {
  const item = { id: 'c', name: 'Estojo', type: 'equipamento', system: {}, catalogo: '', mochila: null };
  const comum = campoDaMochila(item);
  assert.deepEqual([Object.keys(comum.opcoes), comum.escolhido, comum.propria, comum.medida, comum.dentro], [['', 'P', 'M', 'G', 'propria'], '', null, null, []]);
  assert.equal(comum.opcoes.M, 'Média (5×5)');
  const propria = campoDaMochila({ ...item, mochila: '3x8' }, [{ id: 'x', name: 'Balas', qtd: 30, grade: { lugar: 'mochila:c' } }, { id: 'y', name: 'PC', grade: { lugar: 'mochila:c' } }, { id: 'z', name: 'Fora', grade: { lugar: 'bolsos' } }]);
  assert.deepEqual([propria.escolhido, propria.propria, propria.dentro], ['propria', { l: 3, a: 8 }, ['30× Balas', 'PC']]);
  // O Carryall é mochila pelo catálogo: não deixa de ser.
  const carryall = campoDaMochila({ ...item, name: 'Carryall', catalogo: 'core_gear:carryall' });
  assert.deepEqual([Object.keys(carryall.opcoes), carryall.escolhido], [['P', 'M', 'G', 'propria'], 'P']);
  assert.equal(campoDaMochila({ ...item, type: 'roupa' }), null);
});

test('C160: o que a ficha grava: só quando muda; o próprio dentro do limite, a partir do tamanho de agora; vazio deixa de ser mochila', () => {
  const item = { id: 'c', name: 'Estojo', type: 'equipamento', system: {}, mochila: null };
  assert.equal(mudancaDaMochila(item, undefined), undefined);
  assert.equal(mudancaDaMochila(item, { tamanho: '' }), undefined);
  assert.equal(mudancaDaMochila(item, { tamanho: 'G' }), 'G');
  assert.equal(mudancaDaMochila(item, { tamanho: 'XX' }), undefined);
  assert.equal(mudancaDaMochila(item, { tamanho: 'propria' }), '4x4');
  assert.equal(mudancaDaMochila({ ...item, mochila: 'M' }, { tamanho: 'propria' }), '5x5');
  assert.equal(mudancaDaMochila({ ...item, mochila: '5x5' }, { tamanho: 'propria', l: '3', a: '8' }), '3x8');
  assert.equal(mudancaDaMochila({ ...item, mochila: '5x5' }, { tamanho: 'propria', l: 99, a: -3 }), '6x1');
  assert.equal(mudancaDaMochila({ ...item, mochila: '5x5' }, { tamanho: 'propria', l: 5, a: 5 }), undefined);
  assert.equal(mudancaDaMochila({ ...item, mochila: 'M' }, { tamanho: 'M' }), undefined);
  assert.equal(mudancaDaMochila({ ...item, mochila: 'M' }, { tamanho: '' }), null);
  // O Carryall do CORE sem mudança não ganha a flag.
  assert.equal(mudancaDaMochila({ ...item, catalogo: 'core_gear:carryall' }, { tamanho: 'P' }), undefined);
});

test('C160: o "Criar item > Mochila" é um equipamento com o tamanho; os outros tipos, como antes', () => {
  assert.deepEqual(dadosDoItemNovo('mochila'), { name: 'Mochila nova', type: 'equipamento', flags: { [S]: { mochila: 'P' } } });
  assert.deepEqual(dadosDoItemNovo('arma', 'Arma'), { name: 'Arma nova', type: 'arma' });
});

test('C160: a figura: o equipamento com o tamanho de mochila tem a da mochila; sem ele, a de antes', () => {
  assert.equal(familiaDoItem({ type: 'equipamento', mochila: '3x8' }), 'mochila');
  assert.equal(familiaDoItem({ type: 'equipamento', catalogo: 'core_gear:agent', mochila: 'M' }), 'mochila');
  assert.equal(familiaDoItem({ type: 'equipamento', mochila: null }), 'bolsa');
});

test('C160: a média e a grande estão no compêndio Equipamento, com o Carryall, e em nenhum outro', () => {
  const packs = idsDosPacks();
  for (const id of ['core_gear:carryall', MOCHILA, 'casa:carryall-grande']) assert.deepEqual(Object.keys(packs).filter(nome => packs[nome].includes(id)), ['equipamento'], id);
});

test('C161: a mochila fora das costas é um lugar, com tudo guardado; nas costas, "mochila", com o personagem; dobrada, nenhum', () => {
  const em = lugar => lugares([dados(MOCHILA, 'm', lugar)]).filter(outro => outro.id.startsWith('mochila'));
  assert.deepEqual(em({ lugar: 'corpo:mochila' }).map(({ id, l, a, uso }) => [id, l, a, uso]), [['mochila', 5, 5, 'carregando']]);
  for (const lugar of ['esconderijo', 'organizar', 'veiculo:v']) assert.deepEqual(em({ lugar }).map(({ id, nome, l, a, uso }) => [id, nome, l, a, uso]), [['mochila:m', 'Dentro de Carryall (média)', 5, 5, 'guardado']], lugar);
  for (const lugar of ['bolsos', 'cinto', 'mochila', 'mochila:outra']) assert.deepEqual(em({ lugar }), [], lugar);
  // Sem lugar ainda: só se já traz coisas dentro.
  assert.deepEqual(em(null), []);
  assert.equal(lugares([dados(MOCHILA, 'm'), dados(PC, 'pc', { lugar: 'mochila:m' })]).some(lugar => lugar.id === 'mochila:m'), true);
  // No contêiner também.
  const conteiner = { type: 'conteiner', system: { tipo: 'saque' } };
  assert.deepEqual(A.lugaresDoAtor(conteiner, [regra(dados(MOCHILA, 'm', { lugar: 'conteudo' }))]).map(lugar => lugar.id), ['conteudo', 'mochila:m', 'organizar']);
  assert.equal(G.usoDoLugar('mochila:m'), 'guardado');
  assert.equal(G.usoDoLugar('mochila'), 'carregando');
});

test('C161: a mochila com coisas não se dobra (bolso, cinto, outra mochila); vazia, sim; e nunca vai dentro dela mesma', () => {
  const conferir = (items, id, destino) => { const naRegra = items.map(regra); return G.conferirLugar(A.lugaresDoAtor(ator(items), naRegra), A.estadoDe(naRegra, id), naRegra.find(item => item.id === id), { x: 0, y: 0, girado: false, ...destino }); };
  const P = 'core_gear:carryall';
  const cheia = [dados(P, 'm', { lugar: 'esconderijo' }), dados(PC, 'pc', { lugar: 'mochila:m' })];
  const vazia = [dados(P, 'm', { lugar: 'esconderijo' })];
  assert.match(conferir(cheia, 'm', { lugar: 'bolsos' }), /tem coisas dentro/);
  assert.equal(conferir(vazia, 'm', { lugar: 'bolsos' }), null);
  assert.equal(conferir(cheia, 'm', { lugar: 'corpo:mochila' }), null);
  assert.equal(conferir(cheia, 'm', { lugar: 'esconderijo', x: 4 }), null);
  assert.match(conferir(vazia, 'm', { lugar: 'mochila:m' }), /não vai dentro dela mesma/);
  const vestida = [dados(P, 'm', { lugar: 'corpo:mochila' }, { uso: 'equipado' }), dados(PC, 'pc', { lugar: 'mochila' })];
  assert.match(conferir(vestida, 'm', { lugar: 'mochila', x: 2 }), /não vai dentro dela mesma/);
  assert.match(conferir(vestida, 'm', { lugar: 'bolsos' }), /tem coisas dentro/);
  // Outra mochila: com coisas, não; vazia, dobrada, sim.
  const duas = [...vestida, dados(P, 'o', { lugar: 'esconderijo' })];
  assert.equal(conferir(duas, 'o', { lugar: 'mochila', x: 2 }), null);
  assert.match(conferir([...duas, dados(FACA, 'f', { lugar: 'mochila:o' })], 'o', { lugar: 'mochila', x: 2 }), /tem coisas dentro/);
});

test('C161: ao sair das costas ou ir para elas, o conteúdo vai junto no mesmo quadrado; trocar uma pela outra leva os dois', () => {
  const itens = [
    { id: 'a', grade: { lugar: 'esconderijo' } }, { id: 'b', grade: { lugar: 'corpo:mochila' } },
    { id: 'x', grade: { lugar: 'mochila', x: 2, y: 1, girado: true, rev: 4 } }, { id: 'y', grade: { lugar: 'mochila:b', x: 1, y: 3 } }, { id: 'z', grade: { lugar: 'bolsos', x: 0, y: 0 } }, { id: 's' }
  ];
  assert.deepEqual(G.levarOConteudo(itens, 'a', 'b'), { x: { lugar: 'mochila:a', x: 2, y: 1, girado: true }, y: { lugar: 'mochila', x: 1, y: 3, girado: false } });
  assert.deepEqual(G.levarOConteudo(itens, 'a', null), { x: { lugar: 'mochila:a', x: 2, y: 1, girado: true } });
  assert.deepEqual(G.levarOConteudo(itens, null, 'b'), { y: { lugar: 'mochila', x: 1, y: 3, girado: false } });
  assert.deepEqual(G.levarOConteudo(itens, 'b', 'b'), {});
  // A que foi apagada não leva ninguém.
  assert.deepEqual(G.levarOConteudo(itens, 'sumiu', null), {});
});

test('C161: o que estava na mochila apagada, ou que encolheu, vai para "Para organizar"', () => {
  const items = [dados(MOCHILA, 'm', { lugar: 'esconderijo' }), dados(PC, 'pc', { lugar: 'mochila:m', x: 3, y: 3 }, { uso: 'guardado' }), dados(FACA, 'f', { lugar: 'mochila:m' })];
  const reconciliar = lista => G.reconciliar(lista.map(regra), lugares(lista));
  assert.deepEqual(reconciliar(items), {});
  assert.deepEqual(Object.keys(reconciliar(items.slice(1))).sort(), ['f', 'pc']);
  assert.equal(reconciliar(items.slice(1)).pc.uso, 'guardado');
  const menor = structuredClone(items);
  menor[0].flags[S].mochila = 'P';
  assert.deepEqual(Object.keys(reconciliar(menor)), ['pc']);
});

test('C161: o ator que nasce com a mochila cheia e sem lugar: ela vai para um que não a dobra, e o que está dentro fica nela', () => {
  const dono = { type: 'conteiner', system: { tipo: 'saque', grade: { l: 10, a: 8 } }, items: [dados(MOCHILA, 'm', null, { uso: 'guardado' }), dados(PC, 'pc', { lugar: 'mochila:m', x: 1 }, { uso: 'guardado' })] };
  assert.ok(A.arrumarDadosDoAtor(dono));
  assert.deepEqual(dono.items.map(onde), ['conteudo', 'mochila:m']);
  // Nas costas, o lugar do que está dentro é "mochila".
  const vestido = ator([dados(MOCHILA, 'm', null, { uso: 'equipado' }), dados(PC, 'pc', { lugar: 'mochila:m', x: 1 }, { uso: 'guardado' })]);
  assert.ok(A.arrumarDadosDoAtor(vestido));
  assert.deepEqual(vestido.items.map(item => [onde(item), item.system.uso]), [['corpo:mochila', 'equipado'], ['mochila', 'carregando']]);
});

const mesa = (id, itens) => ({ id, nome: id, dinheiro: 100, itens: itens.map(item => ({ ...item, id: item._id })) });
const trocaDe = (a, b, itens) => T.entregaComoTroca({ id: 't', de: a, para: b, itens });
const cheia = () => [
  dados(MOCHILA, 'm', { lugar: 'corpo:mochila' }, { uso: 'equipado' }), dados(PC, 'pc', { lugar: 'mochila', x: 3, y: 2 }, { uso: 'carregando' }),
  dados(PISTOLA, 'p', { lugar: 'mochila', x: 0, y: 0 }, { pente: { value: 5, max: 8 }, carregada: 'b' }), dados(BALAS, 'b', { lugar: 'mochila', x: 2, y: 0 }, { quantidade: 20 }),
  dados(FACA, 'f', { lugar: 'cinto' })
];

test('C161: a troca leva a mochila com tudo: os ids novos, os mesmos quadrados, a arma com a munição que veio junto; nada fica para trás', () => {
  const a = mesa('ana', cheia()), b = mesa('beto', []);
  const troca = trocaDe(a, b, [{ id: 'm', quantidade: 1 }]);
  assert.deepEqual(T.conferirTroca(troca, { a, b }), []);
  const plano = T.planoDaTroca(troca, { a, b }, contador());
  // A munição da arma vai na mesma mochila: ninguém descarrega nada.
  assert.deepEqual(plano.map(passo => passo.tipo), ['criar', 'tirar']);
  const { itens } = plano[0];
  assert.deepEqual(itens.map(item => [item.name, onde(item), item.flags[S].grade.x, item.flags[S].grade.y]), [
    ['Carryall (média)', 'corpo:mochila', 0, 0], ['Computer', 'mochila:n1', 3, 2], ['Heavy Pistol', 'mochila:n1', 0, 0], [catalogo[BALAS].name, 'mochila:n1', 2, 0]]);
  assert.deepEqual(itens.map(item => item.system.uso), ['equipado', 'guardado', undefined, undefined]);
  assert.deepEqual([itens[2].system.carregada, itens[2].system.pente.value], ['n4', 5]);
  const { estados, ok } = T.aplicarPlano({ ana: a, beto: b }, plano);
  assert.ok(ok);
  assert.deepEqual([estados.ana.itens.map(item => item._id), estados.beto.itens.length], [['f'], 4]);
  assert.deepEqual(T.retratoDosBens(estados), T.retratoDosBens({ ana: a, beto: b }));
});

test('C161: quem já tem uma mochila nas costas recebe a cheia em "Para organizar"; duas cheias, só uma vai para as costas', () => {
  const a = mesa('ana', [...cheia(), dados(MOCHILA, 'm2', { lugar: 'esconderijo' }), dados(FACA, 'f2', { lugar: 'mochila:m2' })]);
  const chega = (b, itens) => T.planoDaTroca(trocaDe(a, b, itens), { a, b }, contador()).filter(passo => passo.tipo === 'criar').map(passo => [onde(passo.itens[0]), passo.itens[0].system.uso]);
  const livre = mesa('beto', []), ocupado = mesa('beto', [dados(MOCHILA, 'x', { lugar: 'corpo:mochila' })]);
  assert.deepEqual(chega(ocupado, [{ id: 'm', quantidade: 1 }]), [['organizar', 'carregando']]);
  assert.deepEqual(chega(livre, [{ id: 'm', quantidade: 1 }, { id: 'm2', quantidade: 1 }]), [['corpo:mochila', 'equipado'], ['organizar', 'carregando']]);
});

test('C161: a arma da mochila com a munição fora dela vai descarregada, e as balas voltam para quem deu', () => {
  const itens = cheia();
  itens[3].flags[S].grade.lugar = 'bolsos';
  const a = mesa('ana', itens), b = mesa('beto', []);
  const plano = T.planoDaTroca(trocaDe(a, b, [{ id: 'm', quantidade: 1 }]), { a, b }, contador());
  assert.deepEqual(plano[0], { tipo: 'descarregar', ator: 'ana', arma: 'p', municao: 'b', balas: 5 });
  const pistola = plano[1].itens.find(item => item.name === 'Heavy Pistol');
  assert.deepEqual([pistola.system.pente.value, pistola.system.carregada], [0, '']);
  const { estados } = T.aplicarPlano({ ana: a, beto: b }, plano);
  assert.equal(estados.ana.itens.find(item => item._id === 'b').system.quantidade, 25);
});

test('C161: a oferta: o item que já vai dentro da mochila não entra de novo; mexer no conteúdo muda a assinatura', () => {
  const a = mesa('ana', cheia()), b = mesa('beto', []);
  assert.match(T.conferirTroca(trocaDe(a, b, [{ id: 'm', quantidade: 1 }, { id: 'pc', quantidade: 1 }]), { a, b }).join(), /Computer já vai dentro de Carryall \(média\)/);
  assert.deepEqual(T.conferirTroca(trocaDe(a, b, [{ id: 'pc', quantidade: 1 }, { id: 'f', quantidade: 1 }]), { a, b }), []);
  const antes = T.assinaturaDoItem(a.itens[0], a.itens);
  const menos = structuredClone(a.itens);
  menos[3].system.quantidade = 19;
  assert.notEqual(T.assinaturaDoItem(menos[0], menos), antes);
  assert.notEqual(T.assinaturaDoItem(a.itens[0], a.itens.slice(0, 3)), antes);
  // A linha da wiki leva o lugar: a árvore é a mesma.
  const daWiki = T.atorDaFichaDaMesa({ itens: a.itens.map(item => ({ id: item.id, nome: item.name, regra: { type: item.type }, grade: item.flags[S].grade })) });
  assert.equal(T.arvoreDoItem(daWiki.itens[0], daWiki.itens).length, 4);
  // O limite do mestre no Balcão conta o que está dentro.
  assert.equal(valorDaOferta({ itens: [{ id: 'm', quantidade: 1 }] }, a.itens) > catalogo[MOCHILA].system.preco + catalogo[PC].system.preco, true);
});

test('C161: a banca não compra a mochila com coisas dentro', () => {
  const banca = { nome: 'Kiosk', permissoes: { vender: true }, compra: { equipamento: { compra: true, porcentagem: 50 } } };
  assert.match(motivoDaCompra(mesa('a', cheia()).itens[0], mesa('a', cheia()).itens, banca), /tem coisas dentro/);
  assert.equal(motivoDaCompra(mesa('a', cheia().slice(0, 1)).itens[0], mesa('a', cheia().slice(0, 1)).itens, banca), '');
});

test('C161: o saque do derrotado: a mochila é uma linha, com o que está dentro; o plano a leva cheia, sem juntar as pilhas dela com as de fora', () => {
  const itens = [...cheia(), dados(BALAS, 'b2', { lugar: 'bolsos' }, { quantidade: 7 })];
  assert.deepEqual(despojos(itens).map(item => item.id), ['m', 'f', 'b2']);
  assert.deepEqual(despojos(itens)[0].dentro, ['Computer', 'Heavy Pistol', catalogo[BALAS].name]);
  assert.equal(arvoreDosDados(itens[0], itens).length, 4);
  const { novos, tirar } = planoDeMudanca([{ id: 'npc', itens, escolhidos: ['m', 'f', 'b2'] }], { novoId: contador(), juntar: true });
  assert.deepEqual([...tirar.npc].sort(), ['b', 'b2', 'f', 'm', 'p', 'pc']);
  const mochila = novos.find(item => item.name === 'Carryall (média)');
  assert.equal(onde(mochila), undefined);
  const dentro = novos.filter(item => onde(item) === `mochila:${mochila._id}`);
  assert.deepEqual(dentro.map(item => [item.name, item.flags[S].grade.x, item.flags[S].grade.y]), [['Computer', 3, 2], ['Heavy Pistol', 0, 0], [catalogo[BALAS].name, 2, 0]]);
  assert.deepEqual(novos.filter(item => item.type === 'municao').map(item => item.system.quantidade).sort(), [20, 7]);
  assert.equal(dentro[1].system.carregada, dentro[2]._id);
  // As de fora primeiro: as da mochila também não se juntam a elas.
  const aoContrario = planoDeMudanca([{ id: 'npc', itens, escolhidos: ['b2', 'm'] }], { novoId: contador(), juntar: true }).novos;
  assert.deepEqual(aoContrario.filter(item => item.type === 'municao').map(item => item.system.quantidade).sort(), [20, 7]);
});

test('C161: a mochila do NPC que ficou em casa não entra no saque, nem o que está nela', () => {
  const itens = [dados(MOCHILA, 'm', { lugar: 'esconderijo' }), dados(PC, 'pc', { lugar: 'mochila:m' }), dados(MOCHILA, 'o', { lugar: 'organizar' }), dados(FACA, 'f', { lugar: 'mochila:o' })];
  assert.deepEqual(despojos(itens).map(item => [item.id, item.dentro]), [['o', ['Combat Knife']]]);
});

test('C161: a revista: apreender a mochila leva o que está nela, e a devolução põe tudo de volta; a que está com ele fora das costas também se revista', () => {
  const itens = cheia();
  const { novos } = planoDeMudanca([{ id: 'ana', itens, escolhidos: ['m', 'pc'] }], { novoId: contador(), voltar: true });
  assert.equal(novos.length, 4);
  assert.deepEqual(novos.map(item => Boolean(item.flags[S].apreensao)), [true, false, false, false]);
  const volta = planoDeMudanca([{ id: 'cofre', itens: novos, escolhidos: [novos[0]._id] }], { novoId: contador('v'), devolver: true }).novos;
  assert.deepEqual(volta.map(item => [onde(item), item.flags[S].grade.x]), [['corpo:mochila', 0], ['mochila:v1', 3], ['mochila:v1', 0], ['mochila:v1', 2]]);
  assert.equal(volta[0].system.uso, 'equipado');
  // Só um item de dentro: ele volta ao quadrado da mochila.
  const um = planoDeMudanca([{ id: 'ana', itens, escolhidos: ['pc'] }], { novoId: contador(), voltar: true }).novos;
  assert.deepEqual([um.length, um[0].flags[S].apreensao.grade.lugar, onde(um[0])], [1, 'mochila', undefined]);
  const grupos = lista => Object.fromEntries(revistar(lista.map(regra)).map(grupo => [grupo.id, grupo.itens.map(item => item.id)]));
  const comEle = [dados(MOCHILA, 'm', { lugar: 'organizar' }), dados(PC, 'pc', { lugar: 'mochila:m' })];
  assert.deepEqual(grupos(comEle), { mochila: ['pc'], organizar: ['m'] });
  assert.deepEqual(grupos([dados(MOCHILA, 'm', { lugar: 'esconderijo' }), dados(PC, 'pc', { lugar: 'mochila:m' })]), {});
});

test('C161: o kit: a mochila que sai das costas guarda o que está nela; a que volta traz só o que é do kit', () => {
  const G2 = 'casa:carryall-grande';
  const aplicar = (items, kit) => {
    const naRegra = items.map(item => ({ ...regra(item), qtd: item.system.quantidade ?? 1 }));
    const plano = planoDoKit(kit, naRegra, itens => A.lugaresDoAtor(ator(items), itens), { body: 6 });
    return { plano, depois: Object.fromEntries(naRegra.map(item => [item.id, (plano.grades[item.id] ?? item.grade).lugar])) };
  };
  // O kit da noite: a grande nas costas, com a faca. Agora, a média nas costas, com o computador e a faca.
  const noite = kitDoInventario([dados(G2, 'g', { lugar: 'corpo:mochila' }, { uso: 'equipado' }), dados(FACA, 'f', { lugar: 'mochila', x: 5 })].map(item => ({ ...regra(item), qtd: 1 })));
  const agora = [dados(MOCHILA, 'm', { lugar: 'corpo:mochila' }, { uso: 'equipado' }), dados(PC, 'pc', { lugar: 'mochila', x: 1, y: 1 }, { uso: 'carregando' }), dados(FACA, 'f', { lugar: 'mochila', x: 4 }),
    dados(G2, 'g', { lugar: 'esconderijo', x: 5 }, { uso: 'guardado' }), dados(PISTOLA, 'p', { lugar: 'mochila:g', x: 5 })];
  const { plano, depois } = aplicar(agora, noite);
  assert.deepEqual(depois, { m: 'esconderijo', pc: 'mochila:m', f: 'mochila', g: 'corpo:mochila', p: 'esconderijo' });
  assert.deepEqual([plano.grades.pc.x, plano.grades.pc.y, plano.grades.f.x], [1, 1, 5]);
  assert.deepEqual(plano.naoCabem, []);
  // Em casa só há lugar para um: a mochila cheia vai, e o fuzil, maior, é o que não cabe.
  const apertado = [dados(MOCHILA, 'm', { lugar: 'corpo:mochila' }, { uso: 'equipado' }), dados(PC, 'pc', { lugar: 'mochila' }), dados('core_weapons:assault-rifle', 'r', { lugar: 'costas' }), dados(FACA, 'f', { lugar: 'cinto' })].map(item => ({ ...regra(item), qtd: 1 }));
  const soAFaca = kitDoInventario([{ ...apertado[3] }]);
  const casa = planoDoKit(soAFaca, apertado, itens => A.lugaresDoAtor(ator([]), itens).map(lugar => (lugar.id === 'esconderijo' ? { ...lugar, l: 5, a: 3 } : lugar)), { body: 6 });
  assert.deepEqual([casa.grades.m?.lugar, casa.grades.pc?.lugar, casa.naoCabem.map(item => item.nome)], ['esconderijo', 'mochila:m', ['Assault Rifle']]);
  // Sem lugar em casa para a mochila (na rua), nada some e o que está nela não fica num lugar que não existe.
  const rua = planoDoKit(noite, agora.filter(item => item._id !== 'g' && item._id !== 'p').map(item => ({ ...regra(item), qtd: 1 })), itens => A.lugaresDoAtor(ator([], { descricao: 'Na rua ou num veículo' }), itens), { body: 6 });
  assert.ok(!Object.values(rua.grades).some(grade => grade.lugar.startsWith('mochila:')));
});

test('C161: a tela: a mochila se põe nas costas; o que está na que ficou em casa se pega; ela não se oferece para ir dentro dela', () => {
  const items = [dados('core_gear:carryall', 'm', { lugar: 'organizar' }, { uso: 'carregando' }), dados(PC, 'pc', { lugar: 'mochila:m' }, { uso: 'guardado' })];
  const naRegra = items.map(regra), todos = lugares(items);
  const destinos = id => { const item = naRegra.find(outro => outro.id === id); return destinosDoItem(item, todos, (um, destino) => G.conferirLugar(todos, A.estadoDe(naRegra, id), um, destino, { body: 6 })); };
  assert.deepEqual(acaoPrincipal(naRegra[0], destinos('m')), { texto: 'Pôr nas costas', destino: { lugar: 'corpo:mochila', x: 0, y: 0, girado: false } });
  assert.deepEqual(destinos('m').map(destino => destino.id), ['corpo:mochila', 'esconderijo']);
  assert.equal(acaoPrincipal(naRegra[1], destinos('pc')).texto, 'Pegar');
  // Nem se a conferência deixasse.
  assert.ok(!destinosDoItem(naRegra[0], todos, () => null).some(destino => destino.id.startsWith('mochila')));
  assert.ok(destinosDoItem(naRegra[1], [...todos, { id: 'mochila:o', nome: 'Outra', tipo: 'grade', l: 4, a: 4 }], () => null).some(destino => destino.id === 'mochila:o'));
});

test('C161: as travas da wiki: com a mesa aberta, a mochila fora das costas é na mesa; em combate, tirar dela é mudar o uso', () => {
  const items = [dados(MOCHILA, 'm', { lugar: 'esconderijo' }), dados(PC, 'pc', { lugar: 'mochila:m' }, { uso: 'guardado' })];
  const op = { tipo: 'mover', item: 'pc', para: { lugar: 'bolsos', x: 0, y: 0 } };
  const conferir = opcoes => G.conferirOperacao(items.map(regra), lugares(items), op, opcoes);
  assert.equal(conferir({}), null);
  assert.equal(conferir({ mesaAberta: true }), G.MOTIVO_DA_SESSAO);
  assert.equal(conferir({ emCombate: true }), G.MOTIVO_DO_COMBATE);
  // O tamanho gravado vai na linha da wiki: o servidor confere com a mesma mochila.
  const couro = regra({ ...dados('core_gear:agent', 'c'), name: 'Mochila de couro', flags: { [S]: { mochila: '3x8' } } });
  assert.ok(G.ehCarryall(G.regraDoItem(couro)));
  assert.equal('mochila' in G.regraDoItem(regra(dados(PC, 'pc'))), false);
});

test('C161: a grade da criação: o que o jogador deixou na mochila guardada fica nela até a importação', () => {
  const resultado = { itens: [{ id: MOCHILA, uid: 'u1', qtd: 1, uso: 'guardado' }, { id: PC, uid: 'u2', qtd: 1, uso: 'guardado' }], moradia: { custo: 1000 }, stats: { BODY: 6 } };
  const { dados: ficha, lugares: dela } = gradeDaCriacao(resultado, catalogo, { u1: { lugar: 'esconderijo', x: 0, y: 0 }, u2: { lugar: 'mochila:u1', x: 2, y: 2 } });
  assert.ok(dela.some(lugar => lugar.id === 'mochila:u1'));
  assert.deepEqual(itensDaGradeDaCriacao(ficha).map(item => item.grade.lugar), ['esconderijo', 'mochila:u1']);
});

test('C161: a lista do fim da sessão: o que está na mochila que ficou em casa está em casa', () => {
  const item = (id, nome, lugar) => ({ id, nome, qtd: 1, grade: { lugar } });
  const retrato = retratoDoPersonagem({ id: 'x', mesa: { itens: [item('m', 'Mochila', 'esconderijo'), item('a', 'Agent', 'mochila:m'), item('o', 'Outra', 'organizar'), item('b', 'Faca', 'mochila:o')] } });
  assert.deepEqual(retrato.itens, { Mochila: { casa: 1 }, Agent: { casa: 1 }, Outra: { 'com ele': 1 }, Faca: { 'com ele': 1 } });
});
