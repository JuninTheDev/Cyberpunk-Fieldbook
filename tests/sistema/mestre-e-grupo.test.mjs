// As ferramentas do mestre para o grupo (o C152 a C156; as escolhas 14B, 20B, 19A, 15B e 16B do usuário, 2026-12-15): o saque
// da cena, as travas dos remédios, a revista, a divisão dos eddies e o que mudou entre as sessões.
import assert from 'node:assert/strict';
import test from 'node:test';
import { listaDasMudancas, mudancasDoGrupo, retratoDoGrupo } from '../../.claude/skills/fechar-sessao/mudancas.mjs';
import { ehAirhypo, travasDoUso } from '../../foundry-sistema/scripts/regras-remedios.mjs';
import { grupoNaRevista, revistar } from '../../foundry-sistema/scripts/regras-revista.mjs';
import { alturaQueCabe, despojos, dividirEddies, planoDeMudanca, saiDoCorpo } from '../../foundry-sistema/scripts/regras-saque.mjs';

const S = 'cpr-fieldbook';
const doc = (_id, type, system = {}, flags = {}) => ({ _id, name: _id, type, system, flags: { [S]: flags } });
const em = lugar => ({ grade: { lugar, x: 1, y: 2, girado: false } });
let n = 0;
const novoId = () => `novo${++n}`;
const nomes = itens => itens.map(item => item.name);

// O capanga do teste: a pistola carregada, com a mira e o pente; o braço, com a lâmina dentro.
const CAPANGA = [
  doc('pistola', 'arma', { tipo: 'heavyPistol', equipada: true, carregada: 'balas', pente: { value: 5, max: 8 } }, { ...em('corpo:maoPrincipal'), catalogo: 'core_weapons:heavy' }),
  doc('mira', 'upgrade', { instaladoEm: 'pistola' }),
  doc('balas', 'municao', { tipo: 'heavyPistol', variante: 'basic', quantidade: 0 }, em('bolsos')),
  doc('braço', 'cyberware', { instalado: true, instaladoEm: '' }),
  doc('lâmina', 'cyberware', { instalado: true, instaladoEm: 'braço' }),
  doc('implante solto', 'cyberware', { instalado: false, instaladoEm: '' }),
  doc('punhos', 'arma', { tipo: 'unarmed', pente: { value: 0, max: 0 } }),
  doc('lesão', 'lesao', {}),
  doc('moto', 'veiculo', {}),
  doc('kit', 'equipamento', { quantidade: 1, uso: 'equipado' }, em('cinto')),
  doc('tv', 'equipamento', { quantidade: 1, uso: 'guardado' }, em('esconderijo')),
  doc('colete', 'armadura', { equipada: true }, em('corpo:tronco'))
];

test('C152: o que o derrotado deixa: sem o cyberware instalado, as mãos nuas, a lesão, o veículo, o que está em casa e a pilha vazia; o acessório vai com a arma', () => {
  assert.deepEqual(despojos(CAPANGA).map(item => [item.id, item.dentro]), [['pistola', ['mira']], ['implante solto', []], ['kit', []], ['colete', []]]);
  assert.equal(saiDoCorpo(CAPANGA[0], CAPANGA), true);
  assert.equal(saiDoCorpo(CAPANGA[1], CAPANGA), false);
  // A arma que sai do cyberware, mesmo sem ele na ficha, não se pega.
  assert.equal(saiDoCorpo(doc('garras', 'arma', { tipo: 'mediumMelee' }, { armaDoCyberware: 'sumiu' }), []), false);
  // Sem a grade gravada (o ator que nunca foi arrumado), o item está com ele.
  assert.equal(saiDoCorpo(doc('x', 'equipamento', { quantidade: 1 }), []), true);
});

test('C152: o plano: ids novos, com o acessório e a munição do pente ligados; chega guardado e sem o lugar de antes; dois tokens iguais não se misturam', () => {
  const { novos, tirar } = planoDeMudanca([{ id: 'A', itens: CAPANGA, escolhidos: ['pistola'] }, { id: 'B', itens: CAPANGA, escolhidos: ['pistola', 'kit'] }], { novoId });
  assert.deepEqual(tirar, { A: ['pistola', 'mira', 'balas'], B: ['pistola', 'mira', 'kit', 'balas'] });
  assert.equal(new Set(novos.map(item => item._id)).size, 7);
  const [pistola, mira, balas] = novos;
  assert.equal(mira.system.instaladoEm, pistola._id);
  assert.equal(pistola.system.carregada, balas._id);
  assert.notEqual(novos[3]._id, pistola._id);
  assert.equal(novos[4].system.instaladoEm, novos[3]._id);
  assert.equal(pistola.system.equipada, false);
  assert.deepEqual(pistola.flags[S], { catalogo: 'core_weapons:heavy' });
  assert.equal(novos.find(item => item.name === 'kit').system.uso, 'guardado');
  // Os de antes não mudam.
  assert.equal(CAPANGA[0].system.equipada, true);
  assert.equal(CAPANGA[0].flags[S].grade.lugar, 'corpo:maoPrincipal');
  // A munição com balas que o mestre não escolheu fica; a arma chega sem ela.
  const cheia = CAPANGA.map(item => (item._id === 'balas' ? { ...item, system: { ...item.system, quantidade: 9 } } : item));
  const sem = planoDeMudanca([{ id: 'A', itens: cheia, escolhidos: ['pistola'] }], { novoId });
  assert.deepEqual(nomes(sem.novos), ['pistola', 'mira']);
  assert.equal(sem.novos[0].system.carregada, '');
});

test('C152: o fuzil com o lança-granadas sob o cano: a arma do acessório vai junto, ligada ao acessório novo, com a granada do pente', () => {
  const itens = [doc('fuzil', 'arma', { tipo: 'assaultRifle', pente: { value: 0, max: 25 } }), doc('lança', 'upgrade', { instaladoEm: 'fuzil' }),
    doc('arma do lança', 'arma', { tipo: 'grenadeLauncher', instaladoEm: 'lança', carregada: 'granada', pente: { value: 1, max: 1 } }, { armaDoUpgrade: 'lança' }), doc('granada', 'municao', { tipo: 'grenade', quantidade: 0 })];
  assert.deepEqual(despojos(itens).map(item => [item.id, item.dentro]), [['fuzil', ['lança', 'arma do lança']]]);
  const { novos } = planoDeMudanca([{ id: 'A', itens, escolhidos: ['fuzil'] }], { novoId });
  const [, lanca, arma, granada] = novos;
  assert.deepEqual([arma.system.instaladoEm, arma.flags[S].armaDoUpgrade, arma.system.carregada], [lanca._id, lanca._id, granada._id]);
});

test('C152: as pilhas iguais viram uma, e a arma carregada acha a que ficou', () => {
  const balas = (id, quantidade) => ({ ...doc(id, 'municao', { tipo: 'heavyPistol', variante: 'basic', quantidade }), name: 'Balas' });
  const arma = municao => doc('pistola', 'arma', { tipo: 'heavyPistol', carregada: municao, pente: { value: 3, max: 8 } });
  const { novos } = planoDeMudanca([{ id: 'A', itens: [arma('b1'), balas('b1', 10)], escolhidos: ['pistola', 'b1'] }, { id: 'B', itens: [arma('b2'), balas('b2', 7)], escolhidos: ['pistola', 'b2'] }], { novoId, juntar: true });
  const pilhas = novos.filter(item => item.type === 'municao');
  assert.deepEqual(pilhas.map(item => item.system.quantidade), [17]);
  assert.deepEqual(novos.filter(item => item.type === 'arma').map(item => item.system.carregada), [pilhas[0]._id, pilhas[0]._id]);
});

test('C152: a grade do saque cresce até caber', () => {
  assert.equal(alturaQueCabe([doc('kit', 'equipamento', { quantidade: 1 })]), 8);
  const rifles = Array.from({ length: 24 }, (_, i) => doc(`rifle${i}`, 'arma', { tipo: 'assaultRifle', pente: { value: 0, max: 25 } }));
  const alta = alturaQueCabe(rifles);
  assert.ok(alta > 8 && alta <= 20, String(alta));
});

test('C154: a devolução: o apreendido guarda como estava, e volta igual', () => {
  const { novos: presos } = planoDeMudanca([{ id: 'A', itens: CAPANGA, escolhidos: ['pistola', 'kit', 'colete'] }], { novoId, voltar: true });
  const pistola = presos.find(item => item.name === 'pistola');
  assert.equal(pistola.system.equipada, false);
  assert.equal(pistola.flags[S].grade, undefined);
  assert.equal(presos.find(item => item.name === 'mira').flags[S].apreensao, undefined);
  const { novos: voltam } = planoDeMudanca([{ id: 'C', itens: presos, escolhidos: presos.filter(item => item.type !== 'upgrade').map(item => item._id) }], { novoId, devolver: true });
  const por = nome => voltam.find(item => item.name === nome);
  assert.deepEqual([por('pistola').system.equipada, por('pistola').flags[S].grade, por('pistola').flags[S].apreensao], [true, CAPANGA[0].flags[S].grade, undefined]);
  assert.equal(por('kit').system.uso, 'equipado');
  assert.equal(por('colete').system.equipada, true);
  assert.equal(por('mira').system.instaladoEm, por('pistola')._id);
  assert.equal(por('pistola').system.carregada, por('balas')._id);
});

test('C155: os eddies divididos por igual, sem perder nenhum: a sobra vai 1eb para os primeiros', () => {
  assert.deepEqual(dividirEddies(1000, 3), [334, 333, 333]);
  assert.deepEqual(dividirEddies(1001, 3), [334, 334, 333]);
  assert.deepEqual(dividirEddies(2, 4), [1, 1, 0, 0]);
  assert.deepEqual([dividirEddies(0, 3), dividirEddies(10.5, 2), dividirEddies(-5, 2), dividirEddies(100, 0)], [[], [], [], []]);
});

test('C154: a revista: as mãos, as costas e o que está vestido à vista; o coldre, os bolsos e o cinto escondem só o que é ocultável; a mochila esconde tudo', () => {
  const regra = (id, type, lugar, system = {}, resto = {}) => ({ id, name: id, type, system, grade: lugar ? { lugar } : null, ...resto });
  const itens = [
    regra('faca na mão', 'arma', 'corpo:maoPrincipal', { ocultavel: true }), regra('rifle', 'arma', 'costas', { ocultavel: false }), regra('colete', 'armadura', 'corpo:tronco'),
    regra('pistola', 'arma', 'coldre', { ocultavel: true }), regra('escopeta', 'arma', 'coldre', { ocultavel: false }), regra('balas', 'municao', 'bolsos'), regra('agente', 'equipamento', 'cinto', { ocultavel: true }),
    regra('capacete de obra', 'equipamento', 'cinto', { ocultavel: false }), regra('rifle desmontado', 'arma', 'mochila', { ocultavel: false }), regra('mochila', 'equipamento', 'corpo:mochila'),
    regra('tv', 'equipamento', 'esconderijo'), regra('caixa', 'equipamento', 'veiculo:m1'), regra('avulso', 'equipamento', 'organizar'), regra('mira', 'upgrade', null),
    regra('Popup Shotgun', 'cyberware', null, { instalado: true }, { aberta: false }), regra('Mantis Blade', 'cyberware', null, { instalado: true }, { aberta: true }), regra('Cybereye', 'cyberware', null, { instalado: true })
  ].map(item => ({ ...item, catalogo: { 'Popup Shotgun': '', 'Mantis Blade': '' }[item.name] ?? '' }));
  const grupos = Object.fromEntries(revistar(itens).map(grupo => [grupo.id, grupo.itens.map(item => item.id)]));
  assert.deepEqual(grupos.escondido, ['pistola', 'balas', 'agente']);
  assert.deepEqual(grupos.mochila, ['rifle desmontado']);
  assert.deepEqual(grupos.organizar, ['avulso']);
  assert.deepEqual(grupos.cyberware, ['Popup Shotgun']);
  assert.ok(['faca na mão', 'rifle', 'colete', 'escopeta', 'capacete de obra', 'mochila', 'Mantis Blade'].every(id => grupos.vista.includes(id)), JSON.stringify(grupos));
  assert.equal(grupoNaRevista(itens.find(item => item.id === 'Cybereye')), null);
  assert.equal(grupoNaRevista(itens.find(item => item.id === 'tv')), null);
  assert.equal(grupoNaRevista(itens.find(item => item.id === 'caixa')), null);
});

test('C153: as travas: o Airhypo, o Medtech, o limite de cada remédio e o Mortalmente Ferido', () => {
  const DIA = 86400, pode = { airhypo: true, medtech: true, hp: 10, agora: 10 * DIA };
  const droga = (id, name = '') => ({ catalogo: `core_drugs:${id}`, name });
  assert.deepEqual(travasDoUso(droga('speedheal'), pode), []);
  assert.deepEqual(travasDoUso(droga('black-lace'), { ...pode, medtech: false }), []);
  assert.deepEqual(travasDoUso(droga('black-lace'), { ...pode, airhypo: false }), ['falta um Airhypo com o personagem']);
  assert.deepEqual(travasDoUso(droga('stim'), { ...pode, airhypo: false, medtech: false }), ['falta um Airhypo com o personagem', 'só um Medtech sabe aplicar']);
  // 1 por dia: 23 h depois ainda trava; 24 h depois, não. O relógio que voltou atrás não trava.
  assert.deepEqual(travasDoUso(droga('speedheal'), { ...pode, usos: { speedheal: 10 * DIA - 82800 } }), ['só 1 por dia (falta 1 h)']);
  assert.deepEqual(travasDoUso(droga('speedheal'), { ...pode, usos: { speedheal: 9 * DIA } }), []);
  assert.deepEqual(travasDoUso(droga('speedheal'), { ...pode, usos: { speedheal: 11 * DIA } }), []);
  assert.deepEqual(travasDoUso(droga('surge'), { ...pode, usos: { surge: 5 * DIA } }), ['só 1 por semana (falta 2 dias)']);
  assert.deepEqual(travasDoUso(droga('antibiotic'), { ...pode, usos: { antibiotic: 3 * DIA } }), []);
  assert.equal(travasDoUso(droga('antibiotic'), { ...pode, usos: { antibiotic: 4 * DIA } }).length, 1);
  // O limite de um remédio não trava o outro; o Rapidetox não tem limite.
  assert.deepEqual(travasDoUso(droga('stim'), { ...pode, usos: { speedheal: 10 * DIA } }), []);
  assert.deepEqual(travasDoUso(droga('rapidetox'), { ...pode, usos: { rapidetox: 10 * DIA } }), []);
  assert.deepEqual(travasDoUso(droga('speedheal'), { ...pode, hp: 0 }), ['não funciona em quem está Mortalmente Ferido']);
  assert.deepEqual(travasDoUso(droga('stim'), { ...pode, hp: 0 }), []);
  // O Airhypo: o do catálogo, o feito à mão pelo nome, o Cyberdedo instalado.
  assert.ok(ehAirhypo({ type: 'equipamento', catalogo: 'core_gear:airhypo' }) && ehAirhypo({ type: 'equipamento', name: 'Airhypo' }));
  assert.ok(!ehAirhypo({ type: 'equipamento', catalogo: 'core_gear:airhypo', quantidade: 0 }) && !ehAirhypo({ type: 'equipamento', catalogo: 'core_gear:agent', name: 'Airhypo' }));
  const dedo = { type: 'cyberware', catalogo: 'black-chrome_cyberware:airhypo-cyberfinger' };
  assert.ok(ehAirhypo({ ...dedo, instalado: true }) && !ehAirhypo(dedo));
});

test('C156: o que mudou entre as sessões: os eddies, a loja, a troca, o gasto e o guardado', () => {
  const item = (nome, qtd, lugar) => ({ nome, qtd, grade: { lugar } });
  const ana = (dinheiro, itens, pedidos = []) => ({ id: 'a', nome: 'Ana', mesa: { quando: 'x', dinheiro, itens }, pedidos });
  const antes = retratoDoGrupo([ana(1000, [item('Balas', 50, 'bolsos'), item('Rifle', 1, 'costas')]), { id: 'b', nome: 'Beto', mesa: { dinheiro: 5, itens: [] } }, { id: 'c', nome: 'Cid' }], '2026-12-01T00:00:00Z');
  assert.deepEqual(antes.personagens.map(p => p.nome), ['Ana', 'Beto']);
  const pedido = (criado, status, nome) => ({ criado, status, total: 100, itens: [{ nome, qtd: 2 }] });
  const depois = [ana(700, [item('Balas', 10, 'bolsos'), item('Balas', 20, 'cinto'), item('Rifle', 1, 'esconderijo'), item('Stim', 2, 'bolsos')], [pedido('2026-11-20T00:00:00Z', 'entregue', 'Velho'), pedido('2026-12-05T00:00:00Z', 'entregue', 'Stim')]),
    { id: 'b', nome: 'Beto', mesa: { dinheiro: 5, itens: [] } }, { id: 'd', nome: 'Duda', mesa: { dinheiro: 9, itens: [item('Faca', 1, 'cinto')] } }];
  const trocas = [['concluida', '2026-12-06'], ['cancelada', '2026-12-06'], ['concluida', '2026-11-01']].map(([estado, atualizada]) => ({ estado, atualizada, lados: { a: { ator: 'a', nome: 'Ana', oferta: { itens: [{ nome: 'Faca', qtd: 1 }], eb: 0 } }, b: { ator: 'd', nome: 'Duda', oferta: { itens: [], eb: 50 } } } }));
  const [a, b, d] = mudancasDoGrupo(antes, depois, trocas);
  assert.deepEqual(a.dinheiro, { antes: 1000, agora: 700 });
  assert.deepEqual([a.ganhou, a.perdeu, a.guardou, a.pegou], [[{ nome: 'Stim', qtd: 2 }], [{ nome: 'Balas', qtd: 20 }], [{ nome: 'Rifle', qtd: 1 }], []]);
  assert.deepEqual(a.pedidos.map(p => p.itens[0].nome), ['Stim']);
  assert.deepEqual(a.trocas, [{ com: 'Duda', deu: 'Faca', recebeu: '50eb' }]);
  assert.deepEqual([b.novo, b.ganhou, d.novo, d.ganhou], [false, [], true, []]);
  const texto = listaDasMudancas([a, b, d], antes.quando);
  assert.match(texto, /## Ana\n\n- \*\*Eddies:\*\* 1\.000eb → 700eb \(-300eb\)/);
  assert.match(texto, /Sem mudança: Beto\./);
  assert.ok(!texto.includes('Velho'));
  // De volta para o corpo.
  assert.deepEqual(mudancasDoGrupo(retratoDoGrupo([depois[0]], ''), [ana(700, [item('Balas', 30, 'bolsos'), item('Rifle', 1, 'costas'), item('Stim', 2, 'bolsos')])])[0].pegou, [{ nome: 'Rifle', qtd: 1 }]);
});
