// Os planos que mexem em vários itens (o C147 e o C149): empunhar trocando com o que está na mão e o kit de missão.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { kitDoInventario, planoDeEmpunhar, planoDoKit } from '../../foundry-sistema/scripts/compartilhado/planos-da-grade.mjs';
import { conferirLugar, lugaresDoPersonagem, tamanhoDoItem } from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';

const { itens: CATALOGO } = JSON.parse(readFileSync(new URL('../../foundry-sistema/dados/catalogo.json', import.meta.url), 'utf8'));
const item = (id, catalogo, lugar, x = 0, y = 0, mais = {}) => {
  const base = structuredClone(CATALOGO[catalogo]);
  const uso = String(lugar).startsWith('corpo:') ? 'equipado' : lugar === 'esconderijo' ? 'guardado' : 'carregando';
  const system = { ...base.system, ...(['arma', 'armadura'].includes(base.type) ? { equipada: uso === 'equipado' } : 'uso' in base.system ? { uso } : {}) };
  return { id, catalogo, name: base.name, type: base.type, system, qtd: 1, grade: { lugar, x, y, girado: false, rev: 3 }, ...mais };
};
const lugaresDe = mochila => itens => lugaresDoPersonagem({ moradia: { descricao: 'Apartamento' }, mochila: mochila ?? (itens.some(i => i.grade?.lugar === 'corpo:mochila') ? 'M' : null) });
const LUGARES = lugaresDe('M')([]);
const RIFLE = 'core_weapons:assault-rifle', PISTOLA = 'core_weapons:heavy-pistol', BALAS = 'core_ammo:heavy-pistol-basic', MOCHILA = 'core_gear:carryall', SMG = 'core_weapons:smg', PC = 'core_gear:computer';
// O estado depois do plano: cada item no lugar dele, sem dois no mesmo.
const aplicar = (itens, grades) => itens.map(i => (grades[i.id] ? { ...i, grade: grades[i.id] } : i));
const semColisao = (itens, lugares) => {
  const estado = itens.filter(i => i.grade && tamanhoDoItem(i)).map(i => ({ item: i, grade: i.grade }));
  return estado.map(({ item: i, grade }) => conferirLugar(lugares, estado, i, grade)).filter(Boolean);
};

test('C147: empunhar: na mão livre vai direto; com as mãos ocupadas, troca com o que está nelas', () => {
  const [pistola, smg, rifle] = [item('p', PISTOLA, 'coldre'), item('s', SMG, 'corpo:maoPrincipal'), item('r', RIFLE, 'costas')];
  assert.deepEqual(planoDeEmpunhar(pistola, [pistola], LUGARES), { grades: { p: { lugar: 'corpo:maoPrincipal', x: 0, y: 0, girado: false } }, sai: [] });
  assert.deepEqual(planoDeEmpunhar(pistola, [pistola, smg], LUGARES).grades, { p: { lugar: 'corpo:maoSecundaria', x: 0, y: 0, girado: false } });
  // O rifle pede as duas mãos: a SMG sai. Ela não vai nas costas; vai ao coldre.
  const troca = planoDeEmpunhar(rifle, [smg, rifle], LUGARES);
  assert.deepEqual([troca.grades.r.lugar, troca.grades.s.lugar, troca.sai], ['corpo:maoPrincipal', 'coldre', [smg.name]]);
  // A pistola do coldre no lugar do rifle da mão: o rifle não serve no coldre e vai às costas.
  const naMao = item('r', RIFLE, 'corpo:maoPrincipal');
  const volta = planoDeEmpunhar(pistola, [pistola, naMao], LUGARES);
  assert.deepEqual([volta.grades.p.lugar, volta.grades.r.lugar], ['corpo:maoPrincipal', 'costas']);
  assert.deepEqual(semColisao(aplicar([pistola, naMao], volta.grades), LUGARES), []);
  // O que sai da mão vai para o lugar de onde a arma veio, se serve ali, mesmo com o coldre livre.
  const daMochila = item('p', PISTOLA, 'mochila', 2, 1);
  const ocupadas = [daMochila, smg, item('s2', SMG, 'corpo:maoSecundaria')];
  assert.deepEqual(planoDeEmpunhar(daMochila, ocupadas, LUGARES), { grades: { p: { lugar: 'corpo:maoPrincipal', x: 0, y: 0, girado: false }, s: { lugar: 'mochila', x: 2, y: 1, girado: false } }, sai: [smg.name] });
});

test('C147: empunhar sem onde guardar o que está na mão, o que já está nela e o que não é arma dizem o motivo', () => {
  const semNada = LUGARES.filter(l => !['coldre', 'costas', 'bolsos', 'cinto', 'mochila'].includes(l.id));
  const [pistola, rifle] = [item('p', PISTOLA, 'esconderijo'), item('r', RIFLE, 'corpo:maoPrincipal')];
  const semCasa = semNada.filter(l => l.id !== 'esconderijo');
  assert.equal(planoDeEmpunhar({ ...pistola, grade: { lugar: 'organizar' } }, [rifle], semCasa).motivo, `Sem lugar para guardar ${rifle.name}: libere o coldre, as costas ou a mochila.`);
  assert.equal(planoDeEmpunhar(rifle, [rifle], LUGARES).motivo, `${rifle.name} já está na mão.`);
  const pc = item('c', PC, 'mochila');
  assert.equal(planoDeEmpunhar(pc, [pc], LUGARES).motivo, `${pc.name} não vai na mão.`);
});

test('C149: o kit guarda o que está com o personagem, com o lugar; o guardado e o "Para organizar" ficam fora', () => {
  const itens = [item('p', PISTOLA, 'coldre'), item('b', BALAS, 'cinto', 2, 0, { qtd: 24 }), item('r', RIFLE, 'esconderijo'), item('c', PC, 'organizar')];
  assert.deepEqual(kitDoInventario(itens), [
    { item: 'p', catalogo: PISTOLA, nome: 'Heavy Pistol', tipo: 'arma', qtd: 1, grade: { lugar: 'coldre', x: 0, y: 0, girado: false } },
    { item: 'b', catalogo: BALAS, nome: CATALOGO[BALAS].name, tipo: 'municao', qtd: 24, grade: { lugar: 'cinto', x: 2, y: 0, girado: false } }
  ]);
});

test('C149: aplicar: o do kit volta ao lugar dele, com a mochila que faz lugar; o resto vai para o esconderijo', () => {
  const antes = [item('m', MOCHILA, 'corpo:mochila'), item('c', PC, 'mochila', 1, 1), item('p', PISTOLA, 'coldre'), item('r', RIFLE, 'esconderijo')];
  const kit = kitDoInventario(antes);
  const agora = [item('m', MOCHILA, 'esconderijo', 0, 0), item('c', PC, 'esconderijo', 4, 0), item('p', PISTOLA, 'esconderijo', 6, 0), item('r', RIFLE, 'corpo:maoPrincipal'), item('s', SMG, 'coldre')];
  const plano = planoDoKit(kit, agora, lugaresDe());
  assert.deepEqual([plano.grades.m, plano.grades.c, plano.grades.p], [{ lugar: 'corpo:mochila', x: 0, y: 0, girado: false }, { lugar: 'mochila', x: 1, y: 1, girado: false }, { lugar: 'coldre', x: 0, y: 0, girado: false }]);
  assert.deepEqual([plano.grades.r.lugar, plano.grades.s.lugar], ['esconderijo', 'esconderijo']);
  assert.deepEqual(plano.vao.map(v => v.para).sort(), ['Coldre', 'Mochila', 'Mochila nas costas']);
  assert.deepEqual([plano.guardam.length, plano.naoCabem, plano.faltam], [2, [], []]);
  const depois = aplicar(agora, plano.grades);
  assert.deepEqual(semColisao(depois, lugaresDe()(depois)), []);
  // De novo, com tudo no lugar: nada muda.
  assert.deepEqual(planoDoKit(kit, depois.map(i => (i.grade.lugar === 'esconderijo' ? { ...i, system: { ...i.system, equipada: false } } : i)), lugaresDe()).grades, {});
});

test('C149: o que falta: o item que não existe mais e a munição a menos; outro igual vale no lugar do que se foi', () => {
  const kit = kitDoInventario([item('p', PISTOLA, 'coldre'), item('b', BALAS, 'cinto', 0, 0, { qtd: 24 })]);
  const plano = planoDoKit(kit, [item('novas', BALAS, 'esconderijo', 0, 0, { qtd: 10 })], lugaresDe());
  assert.deepEqual(plano.faltam, [{ nome: 'Heavy Pistol', qtd: 1 }, { nome: CATALOGO[BALAS].name, qtd: 14 }]);
  assert.deepEqual(plano.grades, { novas: { lugar: 'cinto', x: 0, y: 0, girado: false } });
  // O do próprio id tem a vez, mesmo com uma pilha maior igual a ele.
  const dois = planoDoKit(kit, [item('outra', BALAS, 'esconderijo', 0, 0, { qtd: 90 }), item('b', BALAS, 'esconderijo', 1, 0, { qtd: 24 })], lugaresDe());
  assert.deepEqual(Object.keys(dois.grades), ['b']);
  // Sem o do próprio id, vai a maior das pilhas iguais.
  const maior = planoDoKit(kit, [item('pouca', BALAS, 'esconderijo', 0, 0, { qtd: 3 }), item('muita', BALAS, 'esconderijo', 1, 0, { qtd: 30 })], lugaresDe());
  assert.deepEqual([Object.keys(maior.grades), maior.faltam], [['muita'], [{ nome: 'Heavy Pistol', qtd: 1 }]]);
});

test('C149: o item do kit cujo lugar não existe mais (a mochila que se foi) vai para outro lugar com o personagem', () => {
  const kit = kitDoInventario([item('c', PC, 'mochila', 1, 1)]);
  const plano = planoDoKit(kit, [item('c', PC, 'esconderijo', 4, 0)], lugaresDe());
  assert.deepEqual([plano.grades.c, plano.vao, plano.naoCabem], [{ lugar: 'bolsos', x: 0, y: 0, girado: false }, [{ nome: 'Computer', para: 'Bolsos' }], []]);
});

test('C149: o que não cabe fica onde está ou em "Para organizar", e a conta diz', () => {
  const semCasa = itens => lugaresDe(null)(itens).filter(l => l.id !== 'esconderijo');
  const kit = kitDoInventario([item('p', PISTOLA, 'coldre')]);
  const [outra, pistola, pc] = [item('s', SMG, 'coldre'), item('p', PISTOLA, 'corpo:maoPrincipal'), item('a', 'core_gear:agent', 'bolsos', 0, 0)];
  const plano = planoDoKit(kit, [outra, pistola, pc], semCasa);
  // A SMG perdeu o coldre e não tem para onde ir; o agent continua no bolso.
  assert.deepEqual(plano.grades, { p: { lugar: 'coldre', x: 0, y: 0, girado: false }, s: { lugar: 'organizar', x: 0, y: 0, girado: false, uso: 'carregando' } });
  assert.deepEqual(plano.naoCabem.map(n => n.nome).sort(), ['Agent', 'SMG']);
  assert.match(plano.naoCabem[0].motivo, /não há espaço no esconderijo nem no porta-malas/);
});

test('C148: a droga e o item de uso só funcionam com o personagem, e desligar funciona em qualquer lugar', () => {
  const ler = nome => readFileSync(new URL(`../../foundry-sistema/scripts/${nome}`, import.meta.url), 'utf8');
  const tomar = /async function tomar\(droga\) \{[\s\S]*?\n\}/.exec(ler('drogas.mjs').replace(/\r\n/g, '\n'))[0];
  assert.ok(tomar.indexOf('if (!estaComOPersonagem(droga))') < tomar.indexOf("'system.quantidade'") && tomar.includes('if (!estaComOPersonagem(droga))'));
  assert.match(ler('documentos.mjs'), /if \(!desligar && this\.actor\?\.type === 'personagem' && !estaComOPersonagem\(this\)\)/);
});
