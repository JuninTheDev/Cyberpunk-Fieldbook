// O quadro de prontidão do inventário (o C133; foundry-sistema/scripts/compartilhado/prontidao.mjs): as armas à mão com o
// pente e a munição compatível à mão e guardada, as recargas e os avisos; e o compatDoItem, que diz o que a arma aceita e o
// que a munição é (a mesma conta do municaoCompativel do documento).
import assert from 'node:assert/strict';
import test from 'node:test';
import { estaAMao, htmlDaProntidao, municaoServe, prontidaoDoInventario } from '../../foundry-sistema/scripts/compartilhado/prontidao.mjs';
import { compatDoItem, estaComOPersonagem } from '../../foundry-sistema/scripts/regras-grade-ator.mjs';

const em = (lugar, x = 0, y = 0) => ({ lugar, x, y, girado: false });
const LUGARES = [
  { id: 'corpo:maoPrincipal', nome: 'Mão principal' }, { id: 'corpo:maoSecundaria', nome: 'Mão secundária' }, { id: 'coldre', nome: 'Coldre' },
  { id: 'costas', nome: 'Costas' }, { id: 'mochila', nome: 'Mochila' }, { id: 'esconderijo', nome: 'Esconderijo' }
];
const arma = (id, lugar, pente, aceita = [], extra = {}) => ({ id, name: id, type: 'arma', qtd: 1, grade: em(lugar), detalhe: { pente, municao: extra.municao ?? '' }, compat: pente ? { aceita, soSmart: Boolean(extra.soSmart) } : null });
const balas = (id, lugar, qtd, calibre, smart = false) => ({ id, name: id, type: 'municao', qtd, grade: em(lugar), compat: { calibre, smart } });

test('C133: à mão é o que vai junto (o corpo, o coldre, as costas, os bolsos, o cinto, a mochila); o esconderijo, o porta-malas e "Para organizar" não', () => {
  assert.deepEqual(['corpo:maoPrincipal', 'corpo:emUso', 'coldre', 'costas', 'bolsos', 'cinto', 'mochila'].map(estaAMao), [true, true, true, true, true, true, true]);
  assert.deepEqual(['esconderijo', 'veiculo:abc', 'organizar', '', null, undefined].map(estaAMao), [false, false, false, false, false, false]);
});

test('C133: a munição serve pelo tipo que a arma aceita (nenhum: qualquer um) e, na que só aceita a Smart melhorada, só essa', () => {
  assert.equal(municaoServe({ aceita: ['heavyPistol'] }, { calibre: 'heavyPistol' }), true);
  assert.equal(municaoServe({ aceita: ['heavyPistol'] }, { calibre: 'rifle' }), false);
  assert.equal(municaoServe({ aceita: [] }, { calibre: 'rifle' }), true);
  assert.equal(municaoServe({ aceita: ['rifle'], soSmart: true }, { calibre: 'rifle', smart: false }), false);
  assert.equal(municaoServe({ aceita: ['rifle'], soSmart: true }, { calibre: 'rifle', smart: true }), true);
  assert.equal(municaoServe(null, { calibre: 'rifle' }), false);
  assert.equal(municaoServe({ aceita: [] }, null), false);
});

test('C133: o resumo: as mãos, o coldre e as costas primeiro; a reserva à mão e a guardada; as recargas; os avisos; a corpo a corpo sem pente; o que fica fora', () => {
  const itens = [
    arma('Na mochila', 'mochila', { atual: 2, max: 10 }, ['rifle']),
    arma('Sem nada', 'coldre', { atual: 0, max: 8 }, ['heavyPistol']),
    balas('Rifle na mochila', 'mochila', 25, 'rifle'),
    arma('Pistola', 'corpo:maoPrincipal', { atual: 6, max: 8 }, ['mediumPistol'], { municao: 'Basic' }),
    balas('Média no cinto', 'cinto', 17, 'mediumPistol'),
    balas('Média em casa', 'esconderijo', 30, 'mediumPistol'),
    balas('Média a organizar', 'organizar', 5, 'mediumPistol'),
    balas('Média vazia', 'mochila', 0, 'mediumPistol'),
    { id: 'faca', name: 'Faca', type: 'arma', qtd: 1, grade: em('costas'), detalhe: { pente: null }, compat: null },
    arma('Guardada', 'esconderijo', { atual: 0, max: 30 }, ['rifle']),
    arma('Só o pente', 'corpo:maoSecundaria', { atual: 3, max: 6 }, ['shotgun']),
    { id: 'kit', name: 'Kit', type: 'equipamento', qtd: 1, grade: em('organizar') },
    arma('Sem lugar', null, { atual: 1, max: 1 })
  ].map(item => (item.id === 'Sem lugar' ? { ...item, grade: null } : item));
  const { armas, paraOrganizar } = prontidaoDoInventario(itens, LUGARES);
  assert.deepEqual(armas.map(a => [a.nome, a.lugar]), [['Pistola', 'Mão principal'], ['Só o pente', 'Mão secundária'], ['Sem nada', 'Coldre'], ['Faca', 'Costas'], ['Na mochila', 'Mochila']]);
  const por = nome => armas.find(a => a.nome === nome);
  assert.deepEqual(por('Pistola'), { id: 'Pistola', nome: 'Pistola', lugar: 'Mão principal', pente: { atual: 6, max: 8 }, municao: 'Basic', aMao: 17, guardada: 35, recargas: 2, aviso: null,
    porTipo: [{ nome: 'Média no cinto', qtd: 17 }],
    servem: [{ id: 'Média no cinto', qtd: 17, lugar: 'cinto' }, { id: 'Média em casa', qtd: 30, lugar: 'Esconderijo' }, { id: 'Média a organizar', qtd: 5, lugar: 'organizar' }] });
  assert.deepEqual([por('Só o pente').aMao, por('Só o pente').recargas, por('Só o pente').aviso], [0, 0, 'sem-reserva']);
  assert.deepEqual([por('Sem nada').aMao, por('Sem nada').guardada, por('Sem nada').aviso], [0, 0, 'vazia']);
  assert.deepEqual(por('Faca'), { id: 'faca', nome: 'Faca', lugar: 'Costas', pente: null, municao: '', aMao: 0, guardada: 0, recargas: 0, aviso: null, porTipo: [], servem: [] });
  assert.deepEqual([por('Na mochila').aMao, por('Na mochila').recargas, por('Na mochila').aviso], [25, 2, null]);
  assert.equal(paraOrganizar, 2);
  // O lugar sem nome no modelo fica pelo id.
  assert.equal(prontidaoDoInventario([arma('X', 'bolsos', { atual: 1, max: 1 })], []).armas[0].lugar, 'bolsos');
  assert.deepEqual(prontidaoDoInventario(), { armas: [], consumiveis: [], paraOrganizar: 0 });
});

test('C133: o HTML do quadro: uma linha por arma, com o pente, a carregada, a reserva, a guardada e o aviso; nada vazio; o nome escapado', () => {
  const html = htmlDaProntidao({
    armas: [
      { id: 'p', nome: 'Pistola <A>', lugar: 'Mão principal', pente: { atual: 6, max: 8 }, municao: 'Basic', aMao: 17, guardada: 1, recargas: 2, aviso: null },
      { id: 'v', nome: 'Vazia', lugar: 'Coldre', pente: { atual: 0, max: 8 }, municao: '', aMao: 0, guardada: 30, recargas: 0, aviso: 'vazia' },
      { id: 's', nome: 'Só', lugar: 'Costas', pente: { atual: 3, max: 6 }, municao: '', aMao: 0, guardada: 0, recargas: 0, aviso: 'sem-reserva' },
      { id: 'f', nome: 'Faca', lugar: 'Costas', pente: null, municao: '', aMao: 0, guardada: 0, recargas: 0, aviso: null }
    ],
    paraOrganizar: 1
  });
  assert.match(html, /PRONTIDÃO<span>4 ARMAS À MÃO<\/span>/);
  assert.match(html, /<li class="grade-pronta" data-item-id="p"><b class="nome">Pistola &lt;A&gt;<\/b><span class="onde">Mão principal<\/span><span class="pente" aria-label="Pente: 6 de 8">6\/8<\/span><span class="carregada">Basic<\/span><span class="reserva">17 à mão · 2 recargas<\/span><span class="guardada">\+1 guardada<\/span><\/li>/);
  assert.match(html, /<li class="grade-pronta vazia" data-item-id="v">.*<span class="guardada">\+30 guardadas<\/span><span class="aviso">Sem munição: o pente vazio e nada à mão<\/span><\/li>/);
  assert.match(html, /<li class="grade-pronta sem-reserva" data-item-id="s">.*<span class="aviso">Sem recarga à mão: só o que está no pente<\/span><\/li>/);
  assert.match(html, /<li class="grade-pronta corpo-a-corpo" data-item-id="f"><b class="nome">Faca<\/b><span class="onde">Costas<\/span><span class="reserva">Sem pente<\/span><\/li>/);
  assert.doesNotMatch(html, /data-item-id="v">[^]*?carregada/);
  assert.match(html, /<p class="grade-prontidao-organizar">1 item para organizar<\/p>/);
  const vazio = htmlDaProntidao();
  assert.match(vazio, /0 ARMAS À MÃO/);
  assert.match(vazio, /<p class="grade-prontidao-vazio">Nenhuma arma à mão\.<\/p>/);
  assert.doesNotMatch(vazio, /organizar/);
  assert.match(htmlDaProntidao({ armas: [{ id: 'u', nome: 'U', lugar: 'L', pente: { atual: 1, max: 1 }, municao: '', aMao: 1, guardada: 0, recargas: 1, aviso: null }] }), /1 ARMA À MÃO.*1 à mão · 1 recarga</);
});

test('C133: o compatDoItem: a arma com pente diz o que aceita e se só a Smart melhorada; a munição, o tipo e se é Smart; o resto, null', () => {
  assert.deepEqual(compatDoItem({ type: 'arma', system: { aDistancia: true, pente: { value: 3, max: 8 }, municoes: ['heavyPistol'] } }), { aceita: ['heavyPistol'], soSmart: false });
  assert.deepEqual(compatDoItem({ type: 'arma', system: { aDistancia: true, pente: { value: 0, max: 30 } } }), { aceita: [], soSmart: false });
  // Do documento: o perfil de 2077 que só aceita a Smart melhorada.
  assert.deepEqual(compatDoItem({ type: 'arma', _source: {}, system: { aDistancia: true, pente: { value: 0, max: 5 }, municoes: ['rifle'] }, perfil2077: { soSmartMelhorada: true } }), { aceita: ['rifle'], soSmart: true });
  assert.equal(compatDoItem({ type: 'arma', system: { aDistancia: false, pente: { value: 0, max: 0 } } }), null);
  assert.equal(compatDoItem({ type: 'arma', system: { aDistancia: true, pente: { value: 0, max: 0 } } }), null);
  assert.deepEqual(compatDoItem({ type: 'municao', system: { tipo: 'heavyPistol' } }), { calibre: 'heavyPistol', smart: false });
  assert.deepEqual(compatDoItem({ type: 'municao', system: { tipo: 'rifle' }, flags: { 'cpr-fieldbook': { arma2077: { smartMelhorada: true } } } }), { calibre: 'rifle', smart: true });
  assert.deepEqual(compatDoItem({ type: 'municao', _source: { flags: { 'cpr-fieldbook': { arma2077: { smartMelhorada: true } } } }, system: { tipo: 'rifle' } }), { calibre: 'rifle', smart: true });
  assert.equal(compatDoItem({ type: 'equipamento', system: {} }), null);
  assert.equal(compatDoItem(null), null);
});

test('C135: a munição que o recarregar usa é a que está com o personagem, a mesma do quadro: o corpo, o coldre, as costas, os bolsos, o cinto e a mochila; não o esconderijo, o porta-malas nem "Para organizar"; o item sem lugar (o NPC), sim', () => {
  const municao = lugar => ({ _id: 'm', name: 'Balas', type: 'municao', system: { tipo: 'heavyPistol', quantidade: 10 }, flags: lugar === undefined ? {} : { 'cpr-fieldbook': { grade: { lugar, x: 0, y: 0 } } } });
  for (const lugar of ['corpo:maoPrincipal', 'coldre', 'costas', 'bolsos', 'cinto', 'mochila']) assert.equal(estaComOPersonagem(municao(lugar)), true, lugar);
  for (const lugar of ['esconderijo', 'veiculo:carro', 'organizar']) assert.equal(estaComOPersonagem(municao(lugar)), false, lugar);
  assert.equal(estaComOPersonagem(municao()), true);
  // A mesma conta do quadro: o que ele soma "à mão" é o que o recarregar pode usar.
  for (const lugar of ['cinto', 'esconderijo', 'organizar', 'veiculo:carro']) assert.equal(estaComOPersonagem(municao(lugar)), estaAMao(lugar), lugar);
});

test('C139 a C142: o quadro: a munição à mão por tipo (o nome curto); onde está a que serve (à mão e guardada, com o lugar); as drogas e as granadas à mão; o ↻ só com o pente incompleto e munição à mão, e só quando pedido; o ⌖ só com munição que serve', async () => {
  const { rotuloDaMunicao } = await import('../../foundry-sistema/scripts/compartilhado/prontidao.mjs');
  assert.deepEqual(['Heavy Pistol (Armor-Piercing)', 'Heavy Pistol (Basic) ', 'Balas', '', null].map(rotuloDaMunicao), ['Armor-Piercing', 'Basic', 'Balas', '', '']);
  const itens = [
    arma('Pistola', 'corpo:maoPrincipal', { atual: 3, max: 8 }, ['heavyPistol']),
    balas('Heavy Pistol (Basic)', 'cinto', 18, 'heavyPistol'),
    { ...balas('Heavy Pistol (Armor-Piercing)', 'bolsos', 12, 'heavyPistol'), id: 'ap' },
    { ...balas('Heavy Pistol (Basic)', 'esconderijo', 60, 'heavyPistol'), id: 'casa' },
    { ...balas('Heavy Pistol (Basic)', 'mochila', 2, 'heavyPistol'), id: 'mais' },
    arma('Cheia', 'coldre', { atual: 8, max: 8 }, ['heavyPistol']),
    arma('Rifle', 'costas', { atual: 0, max: 25 }, ['rifle']),
    { id: 'speed1', name: 'Speedheal', type: 'droga', qtd: 2, grade: em('bolsos') },
    { id: 'speed2', name: 'Speedheal', tipo: 'droga', qtd: 1, grade: em('cinto') },
    { ...balas('Grenade (Flashbang)', 'cinto', 2, 'grenade'), id: 'flash' },
    { id: 'emcasa', name: 'Stim', type: 'droga', qtd: 4, grade: em('esconderijo') },
    { id: 'kit', name: 'Medtech Bag', type: 'equipamento', qtd: 1, grade: em('mochila') }
  ];
  const quadro = prontidaoDoInventario(itens, LUGARES);
  const pistola = quadro.armas.find(a => a.nome === 'Pistola');
  // 18 + 2 Basic (somados pelo nome curto) e 12 AP à mão; as 60 de casa só na lista de onde está.
  assert.deepEqual(pistola.porTipo, [{ nome: 'Basic', qtd: 20 }, { nome: 'Armor-Piercing', qtd: 12 }]);
  assert.deepEqual(pistola.servem.map(m => [m.id, m.qtd, m.lugar]), [['Heavy Pistol (Basic)', 18, 'cinto'], ['ap', 12, 'bolsos'], ['casa', 60, 'Esconderijo'], ['mais', 2, 'Mochila']]);
  assert.deepEqual(quadro.armas.find(a => a.nome === 'Rifle').servem, []);
  // As drogas somadas pelo nome e as granadas; a droga do esconderijo e o kit não.
  assert.deepEqual(quadro.consumiveis, [{ nome: 'Speedheal', qtd: 3 }, { nome: 'Grenade (Flashbang)', qtd: 2 }]);
  const html = htmlDaProntidao(quadro, { recarregar: true });
  const linha = nome => new RegExp(`<li [^>]*data-item-id="${nome}"[^]*?</li>`).exec(html)?.[0] ?? '';
  assert.match(linha('Pistola'), /<span class="tipos">20 Basic · 12 Armor-Piercing<\/span>/);
  assert.match(linha('Pistola'), /data-servem="Heavy Pistol \(Basic\) ap casa mais"/);
  assert.match(linha('Pistola'), /<span class="servem" hidden>Munição que serve: 18 em cinto · 12 em bolsos · 60 em Esconderijo · 2 em Mochila<\/span>/);
  assert.match(linha('Pistola'), /<span class="botoes"><button type="button" class="acender" data-acender aria-pressed="false" aria-label="Mostrar na grade a munição de Pistola" title="Onde está a munição">⌖<\/button><button type="button" class="recarregar" data-action="recarregar" aria-label="Recarregar Pistola" data-tooltip="Recarregar">↻<\/button><\/span><\/li>/);
  // A cheia: ⌖ sim, ↻ não; o rifle sem munição: nenhum dos dois, e sem o tipo.
  assert.match(linha('Cheia'), /class="acender"/);
  assert.doesNotMatch(linha('Cheia'), /recarregar/);
  assert.doesNotMatch(linha('Rifle'), /botoes|data-servem|tipos/);
  // Com um tipo só, sem a linha dos tipos.
  assert.doesNotMatch(htmlDaProntidao(prontidaoDoInventario(itens.filter(i => i.id !== 'ap'), LUGARES)), /class="tipos"/);
  // Sem o recarregar (a wiki), nenhum ↻.
  assert.doesNotMatch(htmlDaProntidao(quadro), /data-action="recarregar"/);
  assert.match(html, /<p class="grade-prontidao-consumiveis"><b>À mão:<\/b> 3 Speedheal · 2 Grenade \(Flashbang\)<\/p>/);
  assert.doesNotMatch(htmlDaProntidao(prontidaoDoInventario([arma('X', 'coldre', { atual: 1, max: 8 })], LUGARES)), /consumiveis/);
});

test('C140: o ⌖ acende na grade a munição que serve (o data-serve) e mostra os lugares; de novo, apaga; outra arma troca', async () => {
  const { ligarProntidao } = await import('../../foundry-sistema/scripts/compartilhado/prontidao.mjs');
  // Um DOM de mentira, com o que o ligarProntidao usa.
  const elemento = (atributos = {}, filhos = []) => {
    const el = { atributos: { ...atributos }, filhos, dataset: {},
      getAttribute: nome => (nome in el.atributos ? el.atributos[nome] : null), setAttribute: (nome, valor) => { el.atributos[nome] = String(valor); }, removeAttribute: nome => { delete el.atributos[nome]; },
      todos: () => [el, ...filhos.flatMap(f => f.todos())],
      querySelectorAll: sel => el.todos().slice(1).filter(f => f.casa(sel)), querySelector: sel => el.querySelectorAll(sel)[0] ?? null,
      closest: sel => { for (let x = el; x; x = x.pai) if (x.casa(sel)) return x; return null; },
      casa: sel => sel.split(',').some(parte => parte.trim().split(/(?=\[)|(?=\.)/).every(p => (p.startsWith('.') ? (el.atributos.class ?? '').split(' ').includes(p.slice(1)) : p.startsWith('[') ? (([n, v]) => (v === undefined ? n in el.atributos : el.atributos[n] === v.replace(/"/g, '')))(p.slice(1, -1).split('=')) : p === el.atributos.tag)))
    };
    for (const f of filhos) f.pai = el;
    return el;
  };
  const item = id => { const el = elemento({ tag: 'button', class: 'grade-item', 'data-item-id': id }); el.dataset.itemId = id; return el; };
  const grade = elemento({ tag: 'div' }, [item('a'), item('b'), item('c')]);
  const linhaDe = (ids, id) => {
    const botao = elemento({ tag: 'button', 'data-acender': '', 'aria-pressed': 'false' });
    const servem = elemento({ tag: 'span', class: 'servem', hidden: '' });
    const li = elemento({ tag: 'li', 'data-servem': ids, 'data-item-id': id }, [servem, botao]);
    li.dataset.servem = ids;
    return { li, botao, servem };
  };
  const um = linhaDe('a b', 'p1'), dois = linhaDe('c', 'p2');
  const quadro = elemento({ tag: 'div' }, [um.li, dois.li]);
  ligarProntidao(quadro, grade);
  const acesos = () => grade.querySelectorAll('.grade-item').filter(el => 'data-serve' in el.atributos).map(el => el.dataset.itemId);
  quadro.onclick({ target: um.botao });
  assert.deepEqual([acesos(), um.botao.getAttribute('aria-pressed'), 'hidden' in um.servem.atributos], [['a', 'b'], 'true', false]);
  quadro.onclick({ target: dois.botao });
  assert.deepEqual([acesos(), um.botao.getAttribute('aria-pressed'), 'hidden' in um.servem.atributos, dois.botao.getAttribute('aria-pressed')], [['c'], 'false', true, 'true']);
  quadro.onclick({ target: dois.botao });
  assert.deepEqual([acesos(), dois.botao.getAttribute('aria-pressed'), 'hidden' in dois.servem.atributos], [[], 'false', true]);
  // Um clique fora de um ⌖ não muda nada.
  quadro.onclick({ target: um.li });
  assert.deepEqual(acesos(), []);
  ligarProntidao(null, grade);
});
