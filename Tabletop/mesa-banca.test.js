// Testes do NPC vendedor (mesa-banca.js): a prateleira, o negócio aberto e o que passa pelo mestre. Em todos, o dinheiro e
// os itens saem de um lado e entram no outro, uma vez só.
// Rodar: node --test Tabletop/
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const criarBanca = require('./mesa-banca');
const { montar, linhaDe } = require('./teste-ajuda');

// O catálogo da loja (o mesmo que a mesa lê).
const arquivoDoCatalogo = fs.readFileSync(path.join(__dirname, '..', 'loja-catalogo.js'), 'utf8');
const CATALOGO = JSON.parse(arquivoDoCatalogo.slice(arquivoDoCatalogo.indexOf('{'), arquivoDoCatalogo.lastIndexOf('}') + 1)).itens;

const linha = (uid, id, nome, extra = {}) => ({ uid, id, nome, qtd: 1, ...extra });
const ficha = (nome, itens, saldo) => ({ nome, role: 'solo', stats: { REF: 8, BODY: 7, WILL: 6, MOVE: 6 },
  resultado: { stats: { REF: 8, BODY: 7, WILL: 6, MOVE: 6 }, derivados: { hp: 45 }, pericias: [], dinheiro: { saldo }, itens } });
const PISTOLA = 'core_weapons:heavy-pistol'; // 100eb
const BALAS = 'core_ammo:heavy-pistol-basic'; // 10eb por 10
const BINOCULO = 'core_gear:binoculars'; // 50eb

// 100 px = 2 m: o Jax a 4 m do vendedor, a Nyx a 20 m.
async function feira(t, muda = {}, { paredes = [] } = {}) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', ficha('Jax', [linha('p', PISTOLA, 'Pistola pesada', { uso: 'equipado', municao: 'mp' }), linha('mp', BALAS, 'Munição', { qtd: 30 }), linha('b', BINOCULO, 'Binóculos')], 500));
  const bruno = await m.jogador('Bruno', ficha('Nyx', [], 50));
  const cena = (await m.op('cena.importar', { cena: { nome: 'Feira', largura: 2000, altura: 1000, grade: { tamanho: 100, metros: 2 }, paredes, origem: { mundo: 'teste', id: 'feira' } } })).json.resultado.cena;
  await m.op('cena.ativar', { cena });
  const por = async dados => (await m.op('token.criar', { cena, ...dados })).json.resultado.token;
  const jax = await por({ personagem: ana.personagem.id, x: 150, y: 150 });
  const nyx = await por({ personagem: bruno.personagem.id, x: 1350, y: 150 });
  const npc = await por({ npc: 'mooks:0', x: 350, y: 150 });
  const editar = async dados => { const feita = await m.op('banca.editar', { token: npc, ...dados }); assert.equal(feita.status, 200, feita.text); };
  await editar({ jeito: 'aberto', compra: 'fixer', eb: 1000, fala: 'Bom e barato.', por: [{ catalogo: PISTOLA, qtd: 1 }, { catalogo: BALAS }], ...muda });
  const banca = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json.bancas[0];
  const doc = async quem => (await m.pedir(`/api/personagens/${quem.personagem.id}`)).json.personagem;
  const tem = async (quem, id) => (await doc(quem)).mesa.itens.filter(item => item.catalogo === id).reduce((soma, item) => soma + item.qtd, 0);
  const saldo = async quem => (await doc(quem)).mesa.dinheiro;
  const item = async id => (await banca()).estoque.find(outro => outro.catalogo === id);
  const negociar = async (leva, da, total, quem = ana, token = jax) => m.op('banca.negociar', { token, vendedor: npc, total, leva: await Promise.all(leva.map(async ([id, qtd]) => ({ id: (await item(id)).id, qtd }))), da: da.map(([uid, qtd]) => ({ item: uid, qtd })) }, quem.cookie);
  const ultimo = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json.registro.at(-1).texto;
  return { m, ana, bruno, cena, jax, nyx, npc, editar, banca, doc, tem, saldo, item, negociar, ultimo };
}
const recusa = (feita, status, padrao) => { assert.equal(feita.status, status, feita.text); assert.match(feita.json.erro, padrao); };

test('quem vê a banca: perto, a prateleira com o preço; longe, só que ela existe; o dinheiro dele, só o mestre', async t => {
  const a = await feira(t);
  const perto = await a.banca(a.ana.cookie);
  assert.deepEqual([perto.perto, perto.fala, perto.estoque.map(item => [item.nome, item.preco, item.qtd, item.lote])], [[a.jax], 'Bom e barato.', [['Pistola pesada', 100, 1, 1], ['Munição de pistola pesada · básica', 10, null, 10]]]);
  assert.equal('eb' in perto, false);
  const longe = await a.banca(a.bruno.cookie);
  assert.deepEqual([longe.perto, longe.nome === perto.nome, 'estoque' in longe], [[], true, false]);
  assert.equal((await a.banca()).eb, 1000);
  // Andar até lá abre, ao vivo.
  const visao = await a.m.ouvir(a.bruno.cookie);
  await a.m.op('token.mover', { token: a.nyx, x: 350, y: 350 });
  assert.ok(await visao.esperar(item => item.evento === 'bancas' && item.data.bancas[0].estoque));
  // Fechada, escondida ou com o vendedor morto: some para o jogador, e o mestre continua com ela.
  await a.editar({ aberta: false });
  assert.deepEqual([await a.banca(a.ana.cookie), (await a.banca()).aberta], [undefined, false]);
  recusa(await a.negociar([[PISTOLA, 1]], [], 100), 404, /banca aberta/);
  await a.editar({ aberta: true });
  await a.m.op('token.editar', { token: a.npc, escondido: true });
  assert.equal(await a.banca(a.ana.cookie), undefined);
  recusa(await a.negociar([[PISTOLA, 1]], [], 100), 404, /banca aberta/);
  await a.m.op('token.editar', { token: a.npc, escondido: false });
  assert.equal((await a.banca(a.ana.cookie)).aberta, true);
  assert.equal((await a.m.op('token.estado', { token: a.npc, morto: true })).status, 200);
  assert.equal(await a.banca(a.ana.cookie), undefined, 'morto não vende');
});

test('balcão aberto: comprar, vender e as duas coisas juntas; o estoque, o dinheiro e o registro', async t => {
  const a = await feira(t);
  const compra = await a.negociar([[PISTOLA, 1], [BALAS, 3]], [], 130);
  assert.equal(compra.status, 200, compra.text);
  assert.equal(compra.json.resultado.fechou, true);
  assert.deepEqual([await a.saldo(a.ana), await a.tem(a.ana, PISTOLA), await a.tem(a.ana, BALAS), (await a.banca()).eb], [370, 2, 52, 1130]);
  assert.equal(await a.item(PISTOLA), undefined, 'a última saiu da prateleira');
  assert.equal((await a.item(BALAS)).qtd, null, 'a que não acaba continua');
  assert.equal(await a.ultimo(a.ana.cookie), `Jax comprou Pistola pesada e Munição de pistola pesada · básica ×30 com ${(await a.banca()).nome}. Pagou 130eb.`);
  // Vende o binóculo: metade dos 50, e ele vai para a prateleira.
  assert.equal((await a.negociar([], [['b', 1]], -25)).status, 200);
  assert.deepEqual([await a.saldo(a.ana), await a.tem(a.ana, BINOCULO), (await a.banca()).eb, (await a.item(BINOCULO)).qtd], [395, 0, 1105, 1]);
  assert.match(await a.ultimo(a.ana.cookie), /vendeu Binóculos com .*Recebeu 25eb\.$/);
  // A pistola equipada (50) paga o binóculo de volta (50): elas por elas. As balas do pente voltam para a caixa.
  assert.equal((await a.negociar([[BINOCULO, 1]], [['p', 1]], 0)).status, 200);
  assert.deepEqual([await a.saldo(a.ana), linhaDe(await a.doc(a.ana), 'p'), await a.tem(a.ana, BINOCULO)], [395, undefined, 1]);
  // A prateleira soma o que já tinha: mais um binóculo com quantidade.
  await a.editar({ por: [{ catalogo: BINOCULO, qtd: 3 }] });
  const comprado = (await a.m.op('banca.ficha', { token: a.jax, vendedor: a.npc }, a.ana.cookie)).json.resultado.vende.find(item => item.catalogo === BINOCULO).item;
  assert.equal((await a.negociar([], [[comprado, 1]], -25)).status, 200);
  assert.deepEqual([(await a.item(BINOCULO)).qtd, await a.saldo(a.ana)], [4, 420]);
  // Parte da pilha: 7 balas valem 3 (para baixo); não fecham um lote.
  const antes = await a.tem(a.ana, BALAS);
  assert.equal(antes, 60, 'as 8 do pente voltaram');
  assert.equal((await a.negociar([], [['mp', 7]], -3)).status, 200);
  assert.deepEqual([await a.tem(a.ana, BALAS), await a.saldo(a.ana)], [antes - 7, 423]);
});

test('o que não fecha não muda nada: o total velho, sem dinheiro, longe, atrás da parede, quantidade errada', async t => {
  const a = await feira(t, { eb: 10 });
  recusa(await a.negociar([[PISTOLA, 1]], [], 90), 409, /preço mudou/);
  recusa(await a.negociar([[PISTOLA, 2]], [], 200), 409, /só vende 1/);
  recusa(await a.negociar([[BALAS, 51]], [], 510), 409, /Faltam 10eb/);
  recusa(await a.negociar([], [['b', 1]], -25), 409, /só tem 10eb/);
  recusa(await a.negociar([], [['mp', 23]], -11), 400, /só tem 22/);
  recusa(await a.negociar([], [], 0), 400, /Ponha algo/);
  recusa(await a.negociar([[BALAS, 1], [BALAS, 1]], [], 20), 400, /duas vezes/);
  for (const qtd of [0, -1, 1.5, 'x']) recusa(await a.negociar([[BALAS, qtd]], [], 10), 400, /quantidade inteira/);
  recusa(await a.negociar([[BALAS, 1]], [], 10, a.bruno, a.nyx), 409, /Longe demais/);
  recusa(await a.negociar([[BALAS, 1]], [], 10, a.bruno, a.jax), 403, /não é seu/);
  assert.deepEqual([await a.saldo(a.ana), await a.saldo(a.bruno), (await a.banca()).eb, (await a.item(PISTOLA)).qtd, await a.tem(a.ana, BALAS)], [500, 50, 10, 1, 22]);
  const b = await feira(t, {}, { paredes: [{ c: [250, 0, 250, 1000], visao: 0, movimento: 20, luz: 0 }] });
  assert.equal('estoque' in (await b.banca(b.ana.cookie)), false);
  recusa(await b.negociar([[BALAS, 1]], [], 10), 409, /parede/);
});

test('dois levam a última peça ao mesmo tempo: só um paga e só um leva', async t => {
  const a = await feira(t);
  const feitas = await Promise.all([a.negociar([[PISTOLA, 1]], [], 100), a.negociar([[PISTOLA, 1]], [], 100)]);
  assert.deepEqual(feitas.map(feita => feita.status).sort(), [200, 409]);
  assert.deepEqual([await a.saldo(a.ana), await a.tem(a.ana, PISTOLA), (await a.banca()).eb], [400, 2, 1100]);
});

test('a ficha falha em qualquer passo: tudo volta, do último para o primeiro, e a proposta continua', async () => {
  const ITENS = { pistola: { id: 'pistola', nome: 'Pistola', cat: 'armas', preco: 100 }, faca: { id: 'faca', nome: 'Faca', cat: 'armas', preco: 50 } };
  for (const quebra of ['dinheiro', 'tirar', 'por']) {
    const passos = [];
    const doc = { mesa: { dinheiro: 500, itens: [{ id: 'f1', nome: 'Faca', catalogo: 'faca', qtd: 1, tipo: 'weapon' }, { id: 'f2', nome: 'Faca', catalogo: 'faca', qtd: 1, tipo: 'weapon' }] } };
    let falhou = false; // uma vez só: a volta não falha
    const falhar = (nome, vez) => { if (!falhou && quebra === nome && passos.filter(passo => passo.startsWith(nome)).length === vez) { falhou = true; throw new Error(`falhou: ${nome}`); } };
    const token = { id: 'jax', nome: 'Jax', personagem: 'pj' };
    const proposta = { id: 'pr', conta: 'ana', token: 'jax', personagem: 'pj', nome: 'Jax', leva: [{ id: 'e1', qtd: 2 }], da: [{ item: 'f1', qtd: 1 }, { item: 'f2', qtd: 1 }], total: 150, estado: 'espera' };
    const vendedor = { id: 'npc', nome: 'Marlene', tipo: 'npc', banca: { aberta: true, jeito: 'mestre', compra: 'fixer', eb: 1000, estoque: [{ id: 'e1', catalogo: 'pistola', qtd: 5, preco: null }], propostas: [proposta] } };
    const scene = { tokens: [token, vendedor] };
    const { operations } = criarBanca({
      fail: (status, erro) => Object.assign(new Error(erro), { status }), isGm: () => true, tokenArg: () => ({ scene, token: vendedor }), readCharacter: () => doc,
      catalog: () => ({ item: id => ITENS[id] || null, porNome: () => null })
    }, {
      linhaDaFicha: (dele, id) => dele.mesa.itens.find(item => item.id === id), eb: valor => `${valor}eb`,
      doCatalogo: async pedidos => pedidos.flatMap(pedido => Array.from({ length: pedido.qtd }, (_, i) => ({ nome: `${pedido.id}${i}`, qtd: 1 }))),
      mexerNoDinheiro: async (campanha, quem, delta) => { falhar('dinheiro', 0); passos.push(`dinheiro ${delta}`); },
      tirarDaFicha: async (campanha, quem, item) => { falhar('tirar', 1); passos.push(`tirar ${item}`); return { pacote: { nome: item, qtd: 1 } }; },
      porNaFicha: async (campanha, quem, pacote) => { falhar('por', 1); passos.push(`por ${pacote.nome}`); return { item: { id: `novo-${pacote.nome}` } }; }
    });
    await assert.rejects(operations['banca.responder'].run({ state: {}, viewer: {}, body: { vendedor: 'npc', proposta: 'pr', resposta: 'fechar' }, campaignId: 'morana' }), { message: `falhou: ${quebra}` });
    assert.deepEqual(passos, {
      dinheiro: [],
      tirar: ['dinheiro -100', 'tirar f1', 'por f1', 'dinheiro 100'].map(passo => passo.replace('100', '150')),
      por: ['dinheiro -150', 'tirar f1', 'tirar f2', 'por pistola0', 'tirar novo-pistola0', 'por f2', 'por f1', 'dinheiro 150']
    }[quebra], quebra);
    assert.deepEqual([vendedor.banca.eb, vendedor.banca.estoque[0].qtd, vendedor.banca.propostas], [1000, 5, [proposta]], quebra);
  }
});

test('o mesmo item em dois negócios ao mesmo tempo: só um fecha', async t => {
  const a = await feira(t, { por: [{ catalogo: PISTOLA, qtd: 2 }] });
  const feitas = await Promise.all([a.negociar([[PISTOLA, 1]], [['mp', 10], ['b', 1]], 70), a.negociar([[PISTOLA, 1]], [['mp', 10], ['b', 1]], 70)]);
  assert.deepEqual(feitas.map(feita => feita.status).sort(), [200, 409]);
  assert.deepEqual([await a.saldo(a.ana), await a.tem(a.ana, PISTOLA), await a.tem(a.ana, BALAS), await a.tem(a.ana, BINOCULO)], [430, 2, 12, 0]);
  assert.deepEqual([(await a.banca()).eb, (await a.item(PISTOLA)).qtd, (await a.item(BINOCULO)).qtd], [1070, 1, 1]);
});

test('o que ele compra: nada, o ramo dele e só o que o catálogo conhece', async t => {
  const a = await feira(t, { compra: 'armeiro' });
  const vende = async () => (await a.m.op('banca.ficha', { token: a.jax, vendedor: a.npc }, a.ana.cookie)).json.resultado;
  const achados = await vende();
  assert.equal(achados.saldo, 500);
  assert.deepEqual(achados.vende.map(item => [item.nome, item.qtd, item.valor]), [['Pistola pesada', 1, 50], ['Munição de pistola pesada · básica', 22, 11]]);
  recusa(await a.negociar([], [['b', 1]], -25), 409, /só compra armas/);
  await a.editar({ compra: 'ripperdoc' });
  recusa(await a.negociar([], [['p', 1]], -50), 409, /só compra cyberware/);
  await a.editar({ compra: '' });
  assert.deepEqual((await vende()).vende, []);
  recusa(await a.negociar([], [['b', 1]], -25), 409, /não compra nada/);
  recusa(await a.m.op('banca.ficha', { token: a.nyx, vendedor: a.npc }, a.bruno.cookie), 409, /Longe demais/);
});

test('com o mestre: a proposta espera; ele fecha, ou recusa com a fala; uma por personagem, e só o dono vê', async t => {
  const a = await feira(t, { jeito: 'mestre' });
  assert.equal((await a.negociar([[BALAS, 1]], [], 10)).json.resultado.fechou, false);
  assert.equal((await a.negociar([[PISTOLA, 1]], [['b', 1]], 75)).status, 200);
  assert.equal(await a.saldo(a.ana), 500, 'nada mudou ainda');
  const [proposta, ...outras] = (await a.banca()).propostas;
  assert.deepEqual([outras.length, proposta.total, proposta.estado, proposta.leva[0].nome, proposta.da[0].nome, 'conta' in proposta], [0, 75, 'espera', 'Pistola pesada', 'Binóculos', false]);
  await a.m.op('token.mover', { token: a.nyx, x: 350, y: 350 });
  assert.deepEqual([(await a.banca(a.ana.cookie)).propostas.length, (await a.banca(a.bruno.cookie)).propostas], [1, []]);
  const responder = (dados, cookie) => a.m.op('banca.responder', { vendedor: a.npc, proposta: proposta.id, ...dados }, cookie);
  assert.equal((await responder({ resposta: 'fechar' }, a.ana.cookie)).status, 403);
  recusa(await a.m.op('banca.aceitar', { vendedor: a.npc, proposta: proposta.id }, a.ana.cookie), 409, /ainda não respondeu/);
  recusa(await a.m.op('banca.desistir', { vendedor: a.npc, proposta: proposta.id }, a.bruno.cookie), 404, /não está mais/);
  assert.equal((await responder({ resposta: 'fechar' })).status, 200);
  assert.deepEqual([await a.saldo(a.ana), await a.tem(a.ana, PISTOLA), await a.tem(a.ana, BINOCULO), (await a.banca()).propostas], [425, 2, 0, []]);
  await a.negociar([[BALAS, 1]], [], 10);
  const outra = (await a.banca()).propostas[0].id;
  await a.m.op('banca.responder', { vendedor: a.npc, proposta: outra, resposta: 'recusar', fala: 'Hoje não.' });
  const [recusada] = (await a.banca(a.ana.cookie)).propostas;
  assert.deepEqual([recusada.estado, recusada.fala], ['recusada', 'Hoje não.']);
  assert.equal((await a.m.op('banca.desistir', { vendedor: a.npc, proposta: outra }, a.ana.cookie)).status, 200);
  assert.deepEqual([(await a.banca()).propostas, await a.saldo(a.ana)], [[], 425]);
});

test('o outro preço: o jogador aceita pelo combinado; o que não dá mais para fechar fica esperando', async t => {
  const a = await feira(t, { jeito: 'mestre' });
  await a.negociar([[PISTOLA, 1]], [], 100);
  const { id } = (await a.banca()).propostas[0];
  const contra = total => a.m.op('banca.responder', { vendedor: a.npc, proposta: id, resposta: 'contra', total, fala: 'Para você, 80.' });
  for (const total of [null, 'x', 1.5, 1e9]) recusa(await contra(total), 400, /preço/);
  assert.equal((await contra(80)).status, 200);
  const { id: daBanca } = await a.item(PISTOLA);
  const depoisDe = async item => { await a.editar({ item: { id: daBanca, ...item } }); const { qtd, preco } = await a.item(PISTOLA); return [qtd, preco]; };
  assert.deepEqual(await depoisDe({ preco: 300 }), [1, 300], 'só o preço');
  assert.deepEqual(await depoisDe({ qtd: 4 }), [4, 300], 'só a quantidade');
  assert.deepEqual(await depoisDe({ qtd: null, preco: null }), [null, 100], 'não acaba, pelo preço do catálogo');
  const aceitar = () => a.m.op('banca.aceitar', { vendedor: a.npc, proposta: id }, a.ana.cookie);
  const pistola = (await a.item(PISTOLA)).id;
  await a.editar({ tirar: pistola });
  recusa(await aceitar(), 409, /não tem mais/);
  assert.equal((await a.banca()).propostas.length, 1, 'continua ali');
  await a.m.op('banca.desistir', { vendedor: a.npc, proposta: id }, a.ana.cookie);
  await a.editar({ por: [{ catalogo: PISTOLA, qtd: 2 }] });
  await a.negociar([[PISTOLA, 1]], [], 100);
  const nova = (await a.banca()).propostas[0].id;
  await a.m.op('banca.responder', { vendedor: a.npc, proposta: nova, resposta: 'contra', total: 80 });
  assert.equal((await a.m.op('banca.aceitar', { vendedor: a.npc, proposta: nova }, a.ana.cookie)).status, 200);
  assert.deepEqual([await a.saldo(a.ana), (await a.item(PISTOLA)).qtd, (await a.banca()).eb], [420, 1, 1080]);
});

test('o cyberware instalado e o que tem coisas dentro não se vendem', async t => {
  const a = await feira(t, { por: [{ catalogo: 'core_cyberware:cyberaudio-suite', qtd: 1, preco: 0 }] });
  assert.equal((await a.negociar([['core_cyberware:cyberaudio-suite', 1]], [], 0)).status, 200);
  const vende = async () => (await a.m.op('banca.ficha', { token: a.jax, vendedor: a.npc }, a.ana.cookie)).json.resultado.vende.map(item => item.nome).sort();
  assert.equal((await vende()).length, 4, 'a pistola, a munição, o binóculo e o cyberware na caixa');
  // Direto no arquivo da ficha: o binóculo preso na pistola e o cyberware instalado.
  const arquivo = path.join(a.m.dados, 'personagens', `${a.ana.personagem.id}.json`);
  const doc = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const pistola = doc.mesa.itens.find(item => item.catalogo === PISTOLA);
  doc.mesa.itens.find(item => item.catalogo === BINOCULO).instaladoEm = pistola.id;
  doc.mesa.itens.find(item => item.tipo === 'cyberware').instalado = true;
  fs.writeFileSync(arquivo, JSON.stringify(doc));
  assert.deepEqual(await vende(), ['Munição de pistola pesada · básica']);
  recusa(await a.negociar([], [['p', 1]], -50), 409, /tire o que está dentro/);
  recusa(await a.negociar([], [['b', 1]], -25), 409, /está instalado/);
});

test('a prateleira cheia (100) não recebe mais; a cena copiada leva a banca sem as propostas', async t => {
  const a = await feira(t, { jeito: 'mestre' });
  await a.negociar([[BALAS, 1]], [], 10);
  const outra = (await a.m.pedir('/api/campanhas', { method: 'POST', body: { nome: 'Corpo e Alma' } })).json.campanha.id;
  assert.equal((await a.m.op('cena.copiarPara', { cena: a.cena, para: outra })).status, 200);
  const la = async () => (await a.m.pedir(`/api/mesa/estado?campanha=${outra}`)).json;
  const cena = (await la()).cenas.find(item => item.nome.startsWith('Feira')).id;
  await a.m.pedir(`/api/mesa/op?campanha=${outra}`, { method: 'POST', body: { tipo: 'cena.ativar', cena } });
  const [copia] = (await la()).bancas;
  assert.deepEqual([copia.estoque.length, copia.propostas], [2, []]);
  assert.equal((await a.banca()).propostas.length, 1, 'a de origem continua com a dela');
  const novos = CATALOGO.filter(item => ![PISTOLA, BALAS, BINOCULO].includes(item.id)).slice(0, 99).map(item => ({ catalogo: item.id }));
  recusa(await a.m.op('banca.editar', { token: a.npc, por: novos }), 400, /Até 100/);
  await a.editar({ jeito: 'aberto', por: novos.slice(0, 98) });
  assert.equal((await a.negociar([], [['b', 1]], -25)).status, 200);
  assert.deepEqual([(await a.banca()).estoque.length, await a.item(BINOCULO)], [100, undefined]);
});

test('montar: só o mestre, só NPC, só o que o catálogo conhece; o preço do mestre vale', async t => {
  const a = await feira(t);
  assert.equal((await a.m.op('banca.editar', { token: a.npc, eb: 5 }, a.ana.cookie)).status, 403);
  recusa(await a.m.op('banca.editar', { token: a.jax }), 400, /Só um NPC/);
  recusa(await a.m.op('banca.editar', { token: a.npc, por: [{ catalogo: BINOCULO }, { catalogo: 'nada:disso' }] }), 400, /catálogo/);
  assert.equal(await a.item(BINOCULO), undefined, 'nem o que era bom entrou');
  await a.editar({ por: [{ catalogo: BINOCULO, preco: 35, qtd: 4 }, { catalogo: BINOCULO, preco: 30, qtd: 4 }] });
  assert.deepEqual([(await a.item(BINOCULO)).preco, (await a.item(BINOCULO)).qtd, (await a.banca()).estoque.length], [30, 4, 3]);
  assert.equal((await a.negociar([[BINOCULO, 2]], [], 60)).status, 200);
  assert.deepEqual([await a.saldo(a.ana), (await a.item(BINOCULO)).qtd], [440, 2]);
  // O mestre negocia por alguém: fecha na hora, de qualquer distância.
  await a.editar({ jeito: 'mestre' });
  const feita = await a.negociar([[BALAS, 1]], [], 10, { cookie: undefined }, a.nyx);
  assert.equal(feita.json.resultado.fechou, true);
  assert.deepEqual([await a.saldo(a.bruno), await a.tem(a.bruno, BALAS)], [40, 10]);
});
