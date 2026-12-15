// O painel Grupo do mestre (o C151; foundry-sistema/scripts/compartilhado/grupo.mjs): o resumo de cada personagem e a mesma
// conta com a ficha que a mesa mandou para a wiki.
import assert from 'node:assert/strict';
import test from 'node:test';
import { htmlDoGrupo, itensDaMesa, remedioDoItem, resumoDaWiki, resumoDoPersonagem } from '../../foundry-sistema/scripts/compartilhado/grupo.mjs';

const em = lugar => ({ lugar, x: 0, y: 0, girado: false });
const ITENS = [
  { id: 'p', name: 'Pistola', type: 'arma', qtd: 1, grade: em('corpo:maoPrincipal'), detalhe: { pente: { atual: 6, max: 8 } }, compat: { aceita: ['heavyPistol'] } },
  { id: 'r', name: 'Rifle', type: 'arma', qtd: 1, grade: em('costas'), detalhe: { pente: { atual: 0, max: 25 } }, compat: { aceita: ['rifle'] } },
  { id: 'b', name: 'Balas', type: 'municao', qtd: 17, grade: em('cinto'), compat: { calibre: 'heavyPistol' } },
  { id: 'g1', name: 'Grenade (Flashbang)', type: 'municao', qtd: 2, grade: em('bolsos'), compat: { calibre: 'grenade' } },
  { id: 'g2', name: 'Grenade (EMP)', type: 'municao', qtd: 5, grade: em('esconderijo'), compat: { calibre: 'grenade' } },
  { id: 's1', name: 'Speedheal', type: 'droga', qtd: 1, catalogo: 'core_drugs:speedheal', grade: em('bolsos') },
  { id: 's2', name: 'Speedheal', type: 'droga', qtd: 2, catalogo: 'core_drugs:speedheal', grade: em('mochila') },
  { id: 's3', name: 'Stim', type: 'droga', qtd: 4, catalogo: 'core_drugs:stim', grade: em('esconderijo') },
  { id: 'bl', name: 'Black Lace', type: 'droga', qtd: 1, catalogo: 'core_drugs:black-lace', grade: em('bolsos') },
  { id: 'k', name: 'Kit', type: 'equipamento', qtd: 1, grade: em('organizar') }
];

test('C151: o resumo: a arma na mão com o pente e as recargas, só o que está com o personagem, a cura separada da droga de rua, e os avisos', () => {
  const r = resumoDoPersonagem({ id: 'a', nome: 'Ana', hp: { atual: 17, max: 35 }, dinheiro: 1200, itens: ITENS, lesoes: ['Braço quebrado'] });
  assert.deepEqual(r.maos, [{ nome: 'Pistola', pente: { atual: 6, max: 8 }, recargas: 2, aviso: null, aberta: false }]);
  assert.equal(r.outras, 1);
  assert.deepEqual(r.curas, [{ nome: 'Speedheal', qtd: 3 }]);
  assert.deepEqual(r.granadas, [{ nome: 'Flashbang', qtd: 2 }]);
  assert.deepEqual(r.avisos, [{ tom: 'ruim', texto: 'Gravemente ferido' }, { tom: 'ruim', texto: 'Lesões: Braço quebrado' }, { tom: 'ruim', texto: 'Rifle: sem munição' }, { tom: 'fraco', texto: '1 para organizar' }]);
});

test('C151: o ferimento pela regra (abaixo da metade, arredondada para cima; abaixo de 1); sem arma e sem cura avisa; a arma do braço aberta conta na mão', () => {
  const avisos = hp => resumoDoPersonagem({ hp: { atual: hp, max: 35 }, itens: ITENS }).avisos.map(aviso => aviso.texto).filter(texto => /ferido/.test(texto));
  assert.deepEqual([18, 17, 1, 0].map(avisos), [[], ['Gravemente ferido'], ['Gravemente ferido'], ['Mortalmente ferido']]);
  assert.deepEqual(resumoDoPersonagem({}).avisos.map(aviso => aviso.texto), ['Nenhuma arma à mão', 'Sem cura à mão']);
  const aberta = resumoDoPersonagem({ lugares: [{ id: 'corpo:maoPrincipal', aberta: { id: 'm', nome: 'Mantis Blade' } }] });
  assert.deepEqual([aberta.maos, aberta.outras, aberta.avisos.map(aviso => aviso.texto)], [[{ nome: 'Mantis Blade', pente: null, recargas: 0, aviso: null, aberta: true }], 0, ['Sem cura à mão']]);
});

test('C151: o remédio é o do catálogo (ou, sem ele, o do nome); a droga de rua não é', () => {
  assert.deepEqual([{ catalogo: 'core_drugs:surge' }, { catalogo: 'core_drugs:boost' }, { name: ' speedheal ' }, { name: 'Boost' }, { catalogo: 'core_drugs:boost', name: 'Stim' }].map(remedioDoItem), ['surge', null, 'speedheal', null, null]);
});

test('C151: na wiki, a ficha que a mesa mandou dá o mesmo resumo; sem ela, nada', () => {
  const mesa = { hp: { atual: 35, max: 35 }, dinheiro: 50, lesoes: [], lugares: [], itens: [
    { id: 'p', nome: 'Pistola', tipo: 'weapon', qtd: 1, grade: em('corpo:maoPrincipal'), pente: { atual: 1, max: 8 }, compat: { aceita: ['heavyPistol'] } },
    { id: 's', nome: 'Speedheal', tipo: 'drug', qtd: 1, grade: em('bolsos') }] };
  const r = resumoDaWiki({ id: 'x1', nome: 'Ana', mesa }, 'ontem');
  assert.deepEqual([r.id, r.nome, r.dinheiro, r.rodape, r.curas, r.avisos], ['x1', 'Ana', 50, 'ontem', [{ nome: 'Speedheal', qtd: 1 }], [{ tom: 'ruim', texto: 'Pistola: sem recarga' }]]);
  assert.equal(itensDaMesa(mesa.itens)[0].tipo, 'arma');
  assert.deepEqual([resumoDaWiki({ id: 'x2', nome: 'Beto' }), resumoDaWiki(null)], [null, null]);
});

test('C151: a marcação: uma ficha por personagem, com o texto escapado e os botões de cada um', () => {
  const html = htmlDoGrupo([resumoDoPersonagem({ id: 'a"1', nome: '<b>Ana</b>', hp: { atual: 10, max: 40 }, dinheiro: 1200 }), resumoDoPersonagem({ id: 'b', nome: 'Beto' })], { botoes: r => `<i>${r.nome.length}</i>` });
  assert.equal(html.split('<article').length - 1, 2);
  assert.ok(html.includes('&lt;b&gt;Ana&lt;/b&gt;') && html.includes('data-grupo-abrir="a&quot;1"') && html.includes('--hp: 25%') && html.includes('1.200eb') && html.includes('<i>4</i>'));
  assert.equal((html.match(/grupo-ficha ferido/g) ?? []).length, 1);
  assert.match(htmlDoGrupo([]), /Nenhum personagem/);
});
