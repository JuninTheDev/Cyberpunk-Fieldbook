// A grade antes da importação (o C113, parte 2): o personagem no criador da wiki já tem a grade, montada como a importação
// criaria os itens e arrumada com a regra do Foundry; o que o jogador mexeu vale enquanto couber, e o lugar muda o uso.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { gradeDaCriacao, itensDaGradeDaCriacao, porNoLugar } from '../../foundry-sistema/scripts/grade-da-criacao.mjs';
import { arrumarDadosDoAtor, itemNaRegra, lugaresDoAtor } from '../../foundry-sistema/scripts/regras-grade-ator.mjs';
import { conferirLugar, tamanhoDoItem } from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';

const catalogo = JSON.parse(fs.readFileSync(new URL('../../foundry-sistema/dados/catalogo.json', import.meta.url), 'utf8')).itens;
// Um resultado da criação: o rifle equipado, 50 balas, o Agent, o Carryall nas costas, o deck com um programa dentro, o
// Neural Link, o computador guardado e o carro da família; mora numa quitinete.
const resultado = () => ({
  stats: { BODY: 6 }, moradia: { moradia: 'Quitinete', aluguel: 1500 },
  itens: [
    { uid: 'rifle', id: 'core_weapons:assault-rifle', qtd: 1, uso: 'equipado' },
    { uid: 'balas', id: 'core_ammo:rifle-basic', qtd: 50 },
    { uid: 'agent', id: 'core_gear:agent', qtd: 1, uso: 'carregando' },
    { uid: 'mochila', id: 'core_gear:carryall', qtd: 1, uso: 'equipado' },
    { uid: 'deck', id: 'core_gear:cyberdeck', qtd: 1, uso: 'carregando' },
    { uid: 'prog', id: 'core_programs:armor', qtd: 1, em: 'deck' },
    { uid: 'neural', id: 'core_cyberware:neural-link', qtd: 1 },
    { uid: 'pc', id: 'core_gear:computer', qtd: 1, uso: 'guardado' },
    { uid: 'sumiu', id: 'nao:existe', qtd: 1 }
  ],
  veiculos: [{ uid: 'carro', nome: 'Compact Groundcar', foundry: { nome: 'Compact Groundcar' } }]
});
const lugarDe = dados => Object.fromEntries(dados.items.map(item => [item._id, item.flags['cpr-fieldbook'].grade ? [item.flags['cpr-fieldbook'].grade.lugar, item.flags['cpr-fieldbook'].grade.x, item.flags['cpr-fieldbook'].grade.y] : null]));

test('C113 (parte 2): a grade da criação: os itens como a importação os cria, arrumados pela regra do Foundry (a mochila do Carryall, o porta-malas do carro pelo uid, o programa no deck e o cyberware sem lugar)', () => {
  const { dados, lugares, body } = gradeDaCriacao(resultado(), catalogo);
  assert.equal(body, 6);
  const ids = lugares.map(lugar => lugar.id);
  assert.ok(ids.includes('mochila') && ids.includes('esconderijo') && ids.includes('veiculo:carro'), ids.join());
  const lugar = lugarDe(dados);
  assert.deepEqual([lugar.rifle[0], lugar.mochila[0], lugar.prog, lugar.neural, lugar.carro, lugar.sumiu], ['corpo:maoPrincipal', 'corpo:mochila', null, null, null, undefined]);
  assert.equal(lugar.pc[0], 'esconderijo');
  // O mesmo que o Foundry faria com os mesmos dados sem lugar (a migração 11 e o ator criado com os itens).
  const semLugar = structuredClone(dados);
  for (const item of semLugar.items) delete item.flags['cpr-fieldbook'].grade;
  arrumarDadosDoAtor(semLugar);
  assert.deepEqual(lugarDe(semLugar), lugar);
  // Nada por cima de nada, e a grade da wiki só com o que ocupa lugar (o id é o uid).
  const itens = itensDaGradeDaCriacao(dados);
  const estado = itens.map(item => ({ item, grade: item.grade }));
  for (const item of itens) assert.equal(conferirLugar(lugares, estado, item, item.grade, { body }), null, item.id);
  assert.deepEqual(itens.map(item => item.id).sort(), ['agent', 'balas', 'deck', 'mochila', 'pc', 'rifle']);
  assert.equal(itens.find(item => item.id === 'balas').qtd, 50);
  // Sempre igual.
  assert.deepEqual(lugarDe(gradeDaCriacao(resultado(), catalogo).dados), lugar);
});

test('C113 (parte 2): o que o jogador mexeu fica, com o uso do lugar (o rifle no porta-malas guardado, o Agent no esconderijo); o que não cabe mais volta a ser arrumado', () => {
  const salvos = { rifle: { lugar: 'veiculo:carro', x: 0, y: 0, girado: false }, agent: { lugar: 'esconderijo', x: 5, y: 3, girado: false } };
  const { dados } = gradeDaCriacao(resultado(), catalogo, salvos);
  const lugar = lugarDe(dados);
  assert.deepEqual([lugar.rifle, lugar.agent], [['veiculo:carro', 0, 0], ['esconderijo', 5, 3]]);
  const item = id => dados.items.find(outro => outro._id === id);
  assert.deepEqual([item('rifle').system.equipada, item('agent').system.uso], [false, 'guardado']);
  // A mochila saiu da criação: o salvo nela não vale mais; o salvo por cima de outro salvo, o mexido por último fica.
  const semMochila = resultado();
  semMochila.itens = semMochila.itens.filter(entrada => entrada.uid !== 'mochila');
  const naMochila = gradeDaCriacao(semMochila, catalogo, { agent: { lugar: 'mochila', x: 0, y: 0 } });
  const agent = lugarDe(naMochila.dados).agent;
  assert.notEqual(agent[0], 'mochila');
  assert.equal(conferirLugar(naMochila.lugares, [], itemNaRegra(naMochila.dados.items.find(outro => outro._id === 'agent')), { lugar: agent[0], x: agent[1], y: agent[2] }), null);
  // A segunda cópia de um item (duas facas: o uid e o uid#1) guarda o lugar dela.
  const facas = resultado();
  facas.itens.push({ uid: 'faca', id: 'core_weapons:light-melee', qtd: 2, uso: 'carregando' });
  const duas = lugarDe(gradeDaCriacao(facas, catalogo, { 'faca#1': { lugar: 'esconderijo', x: 6, y: 0 } }).dados);
  assert.deepEqual(duas['faca#1'], ['esconderijo', 6, 0]);
  assert.notDeepEqual(duas.faca, ['esconderijo', 6, 0]);
  // O lugar que não existe e o item que não ocupa lugar (o cyberware instalado) não guardam nada.
  const estranhos = gradeDaCriacao(resultado(), catalogo, { pc: { lugar: 'veiculo:outro', x: 0, y: 0 }, neural: { lugar: 'bolsos', x: 0, y: 0 } });
  assert.deepEqual([lugarDe(estranhos.dados).pc[0], lugarDe(estranhos.dados).neural], ['esconderijo', null]);
  assert.ok(lugaresDoAtor(estranhos.dados, estranhos.dados.items.map(itemNaRegra)).length > 0);
});

test('C113 (parte 2): pôr no lugar muda o uso como no Foundry (o corpo equipa; o esconderijo guarda; "Para organizar" fica com o uso dele)', () => {
  const rifle = structuredClone({ _id: 'r', name: 'Assault Rifle', type: 'arma', system: { ...catalogo['core_weapons:assault-rifle'].system, equipada: false }, flags: { 'cpr-fieldbook': { catalogo: 'core_weapons:assault-rifle' } } });
  assert.equal(porNoLugar(rifle, { lugar: 'corpo:maoPrincipal', x: 0, y: 0 }).system.equipada, true);
  assert.equal(porNoLugar(rifle, { lugar: 'esconderijo', x: 0, y: 0 }).system.equipada, false);
  const agent = { _id: 'a', name: 'Agent', type: 'equipamento', system: { ...catalogo['core_gear:agent'].system, uso: 'carregando' }, flags: {} };
  porNoLugar(agent, { lugar: 'organizar' });
  assert.deepEqual([agent.system.uso, agent.flags['cpr-fieldbook'].grade], ['carregando', { lugar: 'organizar', x: 0, y: 0, girado: false, uso: 'carregando', rev: 1 }]);
  assert.ok(tamanhoDoItem(itemNaRegra(agent)));
});
