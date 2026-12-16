// O menu de contexto do inventário (o C158): a ordem das ações, as gavetas, o teclado, a posição e a marcação. O que abre,
// fecha e age na tela está no G4 (v14.js) e no cenário da wiki (inventario.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { acharAcao, andarNoMenu, htmlDoMenu, LINHAS_A_VISTA, montarMenu, posicaoDoMenu } from '../../foundry-sistema/scripts/compartilhado/menu-da-grade.mjs';
import { destinosDoItem } from '../../foundry-sistema/scripts/compartilhado/grade-ui.mjs';
import { lugaresDoPersonagem, conferirLugar } from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';

const acoes = (...ids) => Object.fromEntries(ids.map(id => [id, { texto: id, fazer: () => id }]));
const ids = ({ grupos, mais }) => [grupos.map(grupo => grupo.map(acao => acao.id).join(' ')), mais.map(acao => acao.id).join(' ')];
const RARAS = ['favoritar', 'segredo', 'apagar'];

test('C158: cada tipo tem a ordem dele, em grupos; o que não vale não aparece, e o raro fica no Mais, com o Apagar por último', () => {
  assert.deepEqual(ids(montarMenu('naMao', acoes('abrir', 'mover', 'lugar', 'trocarMunicao', 'atacar', 'recarregar', 'apagar', 'bancada', 'entregar', 'descarregar', 'favoritar', 'segredo'))),
    [['recarregar atacar trocarMunicao', 'lugar mover', 'abrir'], 'entregar bancada descarregar favoritar segredo apagar']);
  assert.deepEqual(ids(montarMenu('arma', acoes('lugar', 'recarregar', 'mover', 'entregar', 'abrir', ...RARAS))), [['lugar recarregar', 'mover', 'entregar abrir'], 'favoritar segredo apagar']);
  assert.deepEqual(ids(montarMenu('municao', acoes('carregar', 'dividir', 'mover', 'entregar', 'abrir', ...RARAS))), [['carregar dividir', 'mover', 'entregar abrir'], 'favoritar segredo apagar']);
  assert.deepEqual(ids(montarMenu('droga', acoes('usar', 'acabou', 'mover', 'abrir', ...RARAS))), [['usar acabou', 'mover', 'abrir'], 'favoritar segredo apagar']);
  // O tipo sem ordem própria (a armadura, o deck) usa a comum; o null some.
  assert.deepEqual(ids(montarMenu('armadura', { ...acoes('lugar', 'mover', 'girar', 'abrir', ...RARAS), girar: null })), [['lugar', 'mover', 'abrir'], 'favoritar segredo apagar']);
  // O pedido que espera a mesa (a wiki) desfaz-se na primeira linha.
  assert.deepEqual(ids(montarMenu('arma', acoes('lugar', 'mover', 'desfazer'))), [['desfazer', 'lugar', 'mover'], '']);
  assert.deepEqual(ids(montarMenu('arma', {})), [[], '']);
});

test('C158: no máximo sete linhas à vista, com a do Mais: as que cedem vão para ele; uma ação rara sozinha fica à vista, e o que sobra do tipo entra antes do Abrir', () => {
  const cheio = montarMenu('municao', acoes('carregar', 'lugar', 'pegar', 'juntar', 'dividir', 'mover', 'entregar', 'abrir', ...RARAS));
  assert.equal(cheio.grupos.flat().length + 1, LINHAS_A_VISTA);
  assert.deepEqual(ids(cheio), [['carregar lugar pegar', 'mover', 'entregar abrir'], 'juntar dividir favoritar segredo apagar']);
  assert.deepEqual(ids(montarMenu('arma', acoes('lugar', 'abrir', 'apagar'))), [['lugar', 'abrir', 'apagar'], '']);
  assert.deepEqual(ids(montarMenu('armadura', acoes('lugar', 'consertar', 'abrir', 'apagar'))), [['lugar', 'abrir'], 'consertar apagar']);
  assert.deepEqual(ids(montarMenu('equipamento', acoes('usar', 'mover', 'girar', 'abrir'))), [['usar', 'mover', 'girar abrir'], '']);
});

test('C158: achar a ação pelas gavetas: o Mais não conta no caminho (a linha pode entrar ou sair dele entre um desenho e outro)', () => {
  const modelo = montarMenu('arma', { ...acoes('lugar', 'abrir', ...RARAS), mover: { texto: 'Mover para', filhos: [{ id: 'mover:cinto', texto: 'Cinto' }] } });
  assert.equal(acharAcao(modelo, [], 'lugar').texto, 'lugar');
  assert.equal(acharAcao(modelo, ['mover'], 'mover:cinto').texto, 'Cinto');
  assert.equal(acharAcao(modelo, ['mais'], 'apagar').texto, 'apagar');
  assert.equal(acharAcao(modelo, [], 'apagar').texto, 'apagar');
  assert.equal(acharAcao(modelo, [], 'mais').filhos.length, 3);
  assert.equal(acharAcao(modelo, ['mover'], 'apagar'), null);
  assert.equal(acharAcao(modelo, [], 'mover:cinto'), null);
  assert.equal(acharAcao(montarMenu('arma', acoes('lugar')), [], 'mais'), null);
});

test('C158: o teclado: as setas dão a volta, Home e End vão às pontas, e a letra vai à próxima linha que começa com ela, sem acento', () => {
  const textos = ['Empunhar', 'Mover para', 'Órbita', 'Entregar…', 'Mais'];
  assert.equal(andarNoMenu(textos, 0, 'ArrowDown'), 1);
  assert.equal(andarNoMenu(textos, 4, 'ArrowDown'), 0);
  assert.equal(andarNoMenu(textos, 0, 'ArrowUp'), 4);
  assert.equal(andarNoMenu(textos, 2, 'Home'), 0);
  assert.equal(andarNoMenu(textos, 2, 'End'), 4);
  assert.equal(andarNoMenu(textos, 0, 'm'), 1);
  assert.equal(andarNoMenu(textos, 1, 'M'), 4);
  assert.equal(andarNoMenu(textos, 0, 'o'), 2);
  assert.equal(andarNoMenu(textos, 0, 'e'), 3);
  assert.equal(andarNoMenu(textos, 0, 'z'), null);
  assert.equal(andarNoMenu(textos, 0, 'F5'), null);
  assert.equal(andarNoMenu(textos, 0, ' '), null);
  assert.equal(andarNoMenu([], -1, 'ArrowDown'), null);
});

test('C158: o menu fica no ponteiro e desliza para dentro da tela, com a folga, nos quatro cantos', () => {
  const menu = { l: 240, a: 300 }, tela = { l: 1000, a: 700 };
  assert.deepEqual(posicaoDoMenu({ x: 100, y: 100 }, menu, tela), { x: 100, y: 100 });
  assert.deepEqual(posicaoDoMenu({ x: 990, y: 690 }, menu, tela), { x: 752, y: 392 });
  assert.deepEqual(posicaoDoMenu({ x: 2, y: 3 }, menu, tela), { x: 8, y: 8 });
  // Mais alto que a tela: começa no alto, e rola por dentro.
  assert.deepEqual(posicaoDoMenu({ x: 100, y: 400 }, { l: 240, a: 900 }, tela), { x: 100, y: 8 });
});

test('C158: a marcação: o topo diz o que é, a primeira linha se destaca, a apagada diz por quê, a gaveta tem o Voltar, e o nome do item não vira HTML', () => {
  const topo = { nome: 'Faca <b>boa</b>', tipo: 'Arma', lugar: 'Cinto', dado: '0/8', vazio: true };
  const modelo = montarMenu('arma', { ...acoes('lugar', ...RARAS), recarregar: { texto: 'Recarregar', motivo: 'O pente está cheio.' }, apagar: { texto: 'Apagar…', perigo: true }, mover: { texto: 'Mover para', filhos: [{ id: 'mover:cinto', texto: 'Cinto' }] } });
  const html = htmlDoMenu({ topo, modelo });
  assert.match(html, /<b>Faca &lt;b&gt;boa&lt;\/b&gt;<\/b><span class="sub"><i>Arma<\/i> · Cinto<\/span><span class="dado sem-municao">0\/8<\/span>/);
  assert.match(html, /data-menu="lugar" class="opcao principal"/);
  assert.equal(html.split('principal').length, 2);
  assert.match(html, /data-menu="recarregar" class="opcao" aria-disabled="true">.*<span class="motivo">O pente está cheio\.<\/span>/);
  assert.match(html, /data-menu="mover" class="opcao" aria-haspopup="menu"/);
  assert.doesNotMatch(html, /data-menu="(voltar|apagar|mover:cinto)"/);
  const gaveta = htmlDoMenu({ topo, modelo, caminho: ['mais'] });
  assert.match(gaveta, /data-menu="voltar" class="opcao">.*<span>Mais<\/span>/);
  assert.match(gaveta, /data-menu="apagar" class="opcao perigo"/);
  assert.doesNotMatch(gaveta, /data-menu="lugar"/);
  // O nome do item também entra nas linhas, no motivo e no atalho.
  const comNome = htmlDoMenu({ topo, modelo: montarMenu('municao', { carregar: { texto: 'Carregar em <i>X</i>', motivo: '<u>Y</u>' }, mover: { texto: 'Mover', atalho: '<s>Z</s>' } }) });
  assert.doesNotMatch(comNome, /<i>X|<u>Y|<s>Z/);
  assert.match(comNome, /Carregar em &lt;i&gt;X/);
  // A primeira linha apagada, ou a que abre a ficha, não se destaca.
  assert.doesNotMatch(htmlDoMenu({ topo, modelo: montarMenu('naMao', { recarregar: { texto: 'Recarregar', motivo: 'Cheio.' } }) }), /principal/);
  assert.doesNotMatch(htmlDoMenu({ topo, modelo: montarMenu('outros', acoes('abrir')) }), /principal/);
});

test('C158: a mochila vestida não se oferece para ir dentro dela mesma', () => {
  const lugares = lugaresDoPersonagem({ mochila: 'M' });
  const mochila = { id: 'm', name: 'Carryall', type: 'equipamento', system: {}, grade: { lugar: 'corpo:mochila', x: 0, y: 0 } };
  const destinos = destinosDoItem(mochila, lugares, (item, destino) => (lugares.find(lugar => lugar.id === destino.lugar).tipo === 'grade' ? null : conferirLugar(lugares, [], item, destino))).map(d => d.id);
  assert.ok(!destinos.includes('mochila'));
  assert.ok(destinos.includes('cinto'));
});
