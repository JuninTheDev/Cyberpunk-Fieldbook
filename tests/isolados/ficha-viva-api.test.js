// A ficha viva pela API (a mesa nova, parte 2): com a mesa da campanha na wiki, a wiki é a dona da ficha. A chave adota e
// solta, a compra, a grade e a troca acontecem no mesmo pedido, o Foundry não grava mais (409) e cada um só mexe no que é
// seu. A regra pura está em ficha-viva.test.js; as fichas são inventadas (tests/lib/fichas-de-exemplo.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');
const exemplos = require('../lib/fichas-de-exemplo');

const raiz = path.join(__dirname, '..', '..');
const MORANA = 'morana';
const PISTOLA = { id: 'core_weapons:heavy-pistol', qtd: 1 };
const AGENTE = { id: 'core_gear:agent', qtd: 1 };
const clone = valor => JSON.parse(JSON.stringify(valor));

async function criarJogador(wiki, mestre, nome) {
  const conta = await wiki.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome } });
  assert.equal(conta.status, 201, conta.text);
  const login = await wiki.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.json.conta.codigo } });
  return { cookie: wiki.cookieDe(login), id: conta.json.conta.id };
}

// A mesa de três: Ana (a ficha do Foundry 14), Beto (só a criação, em jogo pela mesa da wiki antiga) e Caio (a do Foundry
// 12), cada um de uma conta.
async function preparar(t, { naWiki = true } = {}) {
  const wiki = criarServidorIsolado(t);
  const mestre = await wiki.entrarComoMestre();
  const [ana, beto, caio] = [await criarJogador(wiki, mestre, 'Ana'), await criarJogador(wiki, mestre, 'Beto'), await criarJogador(wiki, mestre, 'Caio')];
  const pasta = path.join(wiki.dados, 'personagens');
  fs.mkdirSync(pasta, { recursive: true });
  const arquivo = id => path.join(pasta, `${id}.json`);
  const gravar = doc => { fs.writeFileSync(arquivo(doc.id), JSON.stringify(doc)); return doc.id; };
  const ler = id => JSON.parse(fs.readFileSync(arquivo(id), 'utf8'));
  const base = { campanha: MORANA, criado: '2026-12-01T00:00:00.000Z', atualizado: '2026-12-01T00:00:00.000Z' };
  ana.ficha = gravar({ ...exemplos.doFoundry14(), ...base, id: 'anateste', dono: ana.id });
  beto.ficha = gravar({ ...exemplos.daCriacao(), ...base, id: 'betoteste', dono: beto.id });
  caio.ficha = gravar({ ...exemplos.doFoundry12(), ...base, id: 'caioteste', dono: caio.id });
  const chave = async mesa => {
    const resposta = await wiki.pedir(`/api/campanhas/${MORANA}`, { method: 'PUT', cookie: mestre, body: { mesa } });
    assert.equal(resposta.status, 200, resposta.text);
  };
  if (naWiki) await chave('wiki');
  const em = quem => `/api/personagens/${quem.ficha}`;
  const post = (url, cookie, body = {}) => wiki.pedir(url, { method: 'POST', cookie, body });
  return {
    wiki, mestre, ana, beto, caio, ler, gravar, chave, em, post,
    pedir: (quem, cookie, itens, extra = {}) => post(`${em(quem)}/pedidos`, cookie, { itens, ...extra }),
    op: (quem, body, cookie = quem.cookie) => post(`${em(quem)}/inventario/ops`, cookie, body),
    desfazer: (quem, op, cookie = quem.cookie) => post(`${em(quem)}/inventario/ops/${op}/cancelada`, cookie),
    copias: () => { try { return fs.readdirSync(path.join(pasta, 'antes-da-mesa')); } catch { return []; } }
  };
}
const linha = (doc, id) => doc.mesa.itens.find(item => item.id === id);
// Tudo o que existe numa lista de fichas: a quantidade de cada item, as balas (as das caixas e as dos pentes) e o dinheiro.
// É o que nenhuma troca muda.
const bens = docs => {
  const soma = { eb: 0, balas: 0 };
  for (const doc of docs) {
    soma.eb += doc.mesa.dinheiro;
    for (const item of doc.mesa.itens) {
      if (item.pente) soma.balas += item.pente.atual;
      const chave = item.tipo === 'ammo' ? 'balas' : item.catalogo || item.nome;
      soma[chave] = (soma[chave] || 0) + item.qtd;
    }
  }
  return soma;
};

test('a chave: adota quem está em jogo, com a cópia de antes; duas vezes não muda nada; quem ainda cria fica no criador', async t => {
  const ctx = await preparar(t, { naWiki: false });
  const antes = clone(ctx.ler(ctx.ana.ficha));
  // Com a chave no Foundry, ler e gravar a ficha não a marca.
  assert.equal((await ctx.wiki.pedir(ctx.em(ctx.ana), { cookie: ctx.ana.cookie })).json.personagem.mesaNaWiki, false);
  assert.deepEqual(ctx.ler(ctx.ana.ficha), antes);
  await ctx.chave('wiki');
  const ana = ctx.ler(ctx.ana.ficha);
  assert.equal(ana.mesa.dona, 'wiki');
  assert.equal(ana.mesa.itens.length, antes.mesa.itens.length);
  assert.deepEqual([ana.mesa.hp, ana.mesa.dinheiro, ana.mesa.ip], [antes.mesa.hp, antes.mesa.dinheiro, antes.mesa.ip]);
  assert.equal(ctx.ler(ctx.caio.ficha).mesa.dona, 'wiki');
  // Beto só tem a criação: continua no criador até o mestre pôr em jogo.
  assert.equal(ctx.ler(ctx.beto.ficha).mesa, undefined);
  const copias = ctx.copias();
  assert.equal(copias.length, 2);
  const copia = JSON.parse(fs.readFileSync(path.join(ctx.wiki.dados, 'personagens', 'antes-da-mesa', copias.find(nome => nome.startsWith(ctx.ana.ficha))), 'utf8'));
  assert.deepEqual(copia, antes);
  // De novo: nem outra cópia, nem outra ficha.
  await ctx.chave('wiki');
  assert.deepEqual(ctx.ler(ctx.ana.ficha), ana);
  assert.equal(ctx.copias().length, 2);
  const visto = (await ctx.wiki.pedir(ctx.em(ctx.ana), { cookie: ctx.ana.cookie })).json.personagem;
  assert.equal(visto.mesaNaWiki, true);
  assert.equal(visto.mesa.dona, 'wiki');
});

test('pôr em jogo: só o mestre, só com a mesa na wiki e só com a ficha pronta', async t => {
  const ctx = await preparar(t);
  assert.equal((await ctx.post(`${ctx.em(ctx.beto)}/jogar`, ctx.beto.cookie)).status, 403);
  assert.equal((await ctx.post(`${ctx.em(ctx.beto)}/jogar`, ctx.mestre)).status, 200);
  const beto = ctx.ler(ctx.beto.ficha);
  assert.equal(beto.mesa.dona, 'wiki');
  assert.equal(beto.mesa.dinheiro, 420);
  // O jogador não muda mais os itens pelo criador.
  const salvo = await ctx.wiki.pedir(ctx.em(ctx.beto), { method: 'PUT', cookie: ctx.beto.cookie, body: { ...beto, itens: [{ uid: 'x1', id: 'core_weapons:heavy-pistol', qtd: 1 }], mesa: { dinheiro: 99999 } } });
  assert.equal(salvo.status, 200, salvo.text);
  assert.equal(ctx.ler(ctx.beto.ficha).mesa.dinheiro, 420);
  const vazio = await ctx.wiki.pedir('/api/personagens', { method: 'POST', cookie: ctx.beto.cookie, body: { nome: 'Sem ficha', campanha: MORANA } });
  const semFicha = await ctx.post(`/api/personagens/${vazio.json.personagem.id}/jogar`, ctx.mestre);
  assert.equal(semFicha.status, 409);
  assert.match(semFicha.json.erro, /ficha pronta/);
  await ctx.chave('foundry');
  assert.equal((await ctx.post(`${ctx.em(ctx.caio)}/jogar`, ctx.mestre)).status, 409);
});

test('a compra na hora: aprovar entrega, com o dinheiro, o lugar e o extrato; sem dinheiro, o motivo e outra tentativa', async t => {
  const ctx = await preparar(t);
  const { pedido } = (await ctx.pedir(ctx.ana, ctx.ana.cookie, [AGENTE])).json;
  assert.equal(pedido.status, 'pendente');
  assert.equal((await ctx.post(`${ctx.em(ctx.ana)}/pedidos/${pedido.id}/aprovar`, ctx.ana.cookie)).status, 403);
  const aprovado = await ctx.post(`${ctx.em(ctx.ana)}/pedidos/${pedido.id}/aprovar`, ctx.mestre);
  assert.equal(aprovado.json.pedido.status, 'entregue', aprovado.text);
  let ana = ctx.ler(ctx.ana.ficha);
  const novo = ana.mesa.itens.find(item => item.uid === `pedido:${pedido.id}:0`);
  assert.equal(novo.nome, 'Agent');
  assert.ok(novo.regra && novo.grade && novo.grade.lugar !== 'organizar', JSON.stringify(novo));
  assert.equal(ana.mesa.dinheiro, 1000 - pedido.total);
  assert.deepEqual([ana.mesa.extrato.at(-1).antes, ana.mesa.extrato.at(-1).depois], [1000, 1000 - pedido.total]);
  // Aprovar de novo não entrega de novo.
  assert.equal((await ctx.post(`${ctx.em(ctx.ana)}/pedidos/${pedido.id}/aprovar`, ctx.mestre)).status, 400);
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.itens.length, ana.mesa.itens.length);
  // Sem dinheiro: fica aprovado com o motivo, sem mexer na ficha; com o dinheiro na conta, o mestre tenta de novo.
  ana = ctx.ler(ctx.ana.ficha);
  ana.mesa.dinheiro = 10;
  ctx.gravar(ana);
  const caro = (await ctx.pedir(ctx.ana, ctx.ana.cookie, [PISTOLA])).json.pedido;
  const negado = (await ctx.post(`${ctx.em(ctx.ana)}/pedidos/${caro.id}/aprovar`, ctx.mestre)).json.pedido;
  assert.equal(negado.status, 'aprovado');
  assert.match(negado.erro, /[Dd]inheiro/);
  assert.deepEqual(ctx.ler(ctx.ana.ficha).mesa.itens, ana.mesa.itens);
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.dinheiro, 10);
  ana = ctx.ler(ctx.ana.ficha);
  ana.mesa.dinheiro = 500;
  ctx.gravar(ana);
  assert.equal((await ctx.post(`${ctx.em(ctx.ana)}/pedidos/${caro.id}/aprovar`, ctx.mestre)).json.pedido.status, 'entregue');
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.dinheiro, 500 - caro.total);
});

test('o presente e o aprovado sozinho entregam no mesmo pedido', async t => {
  const ctx = await preparar(t);
  const presente = await ctx.pedir(ctx.ana, ctx.mestre, [PISTOLA], { presente: true });
  assert.equal(presente.json.pedido.status, 'entregue', presente.text);
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.dinheiro, 1000);
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.itens.filter(item => item.nome === 'Heavy Pistol').length, 2);
  assert.equal((await ctx.wiki.pedir('/api/loja/regras', { method: 'PUT', cookie: ctx.mestre, body: { campanha: MORANA, autoAprovar: true } })).status, 200);
  const sozinho = await ctx.pedir(ctx.ana, ctx.ana.cookie, [AGENTE]);
  assert.equal(sozinho.json.pedido.status, 'entregue', sozinho.text);
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.dinheiro, 1000 - sozinho.json.pedido.total);
  // O presente forjado pelo jogador continua a ser um pedido comum.
  const forjado = await ctx.pedir(ctx.ana, ctx.ana.cookie, [{ id: 'core_cyberware:cyberarm', qtd: 1 }], { presente: true });
  assert.equal(forjado.json.pedido.status, 'pendente');
});

test('a chave vira com um pedido aprovado e a grade na fila: o que esperava o Foundry entra agora', async t => {
  const ctx = await preparar(t, { naWiki: false });
  const { pedido } = (await ctx.pedir(ctx.ana, ctx.ana.cookie, [AGENTE])).json;
  assert.equal((await ctx.post(`${ctx.em(ctx.ana)}/pedidos/${pedido.id}/aprovar`, ctx.mestre)).json.pedido.status, 'aprovado');
  const fila = await ctx.op(ctx.ana, { tipo: 'mover', item: 'agente', para: { lugar: 'bolsos', x: 3, y: 1 } });
  assert.equal(fila.json.op.estado, 'pendente', fila.text);
  await ctx.chave('wiki');
  const ana = ctx.ler(ctx.ana.ficha);
  assert.equal(ana.pedidos[0].status, 'entregue');
  assert.equal(ana.mesa.dinheiro, 1000 - pedido.total);
  assert.deepEqual([linha(ana, 'agente').grade.lugar, linha(ana, 'agente').grade.x], ['bolsos', 3]);
  assert.deepEqual((await ctx.wiki.pedir(`${ctx.em(ctx.ana)}/inventario/ops`, { cookie: ctx.ana.cookie })).json.ops, []);
});

test('a grade na hora: a resposta traz o estado novo, nada fica na fila, e o Desfazer volta o último', async t => {
  const ctx = await preparar(t);
  const movida = await ctx.op(ctx.ana, { tipo: 'mover', item: 'agente', para: { lugar: 'bolsos', x: 3, y: 1 } });
  assert.equal(movida.status, 201, movida.text);
  assert.equal(movida.json.op.estado, 'aplicada');
  assert.deepEqual(movida.json.ops, []);
  assert.equal(linha(ctx.ler(ctx.ana.ficha), 'agente').grade.lugar, 'bolsos');
  assert.equal(movida.json.desfazer.id, movida.json.op.id);
  // O que não cabe volta com o motivo, e a ficha não muda.
  const antes = ctx.ler(ctx.ana.ficha);
  const recusada = await ctx.op(ctx.ana, { tipo: 'mover', item: 'kevlar', para: { lugar: 'bolsos', x: 0, y: 0 } });
  assert.equal(recusada.status, 409);
  assert.ok(recusada.json.erro);
  assert.deepEqual(ctx.ler(ctx.ana.ficha), antes);
  const desfeita = await ctx.desfazer(ctx.ana, movida.json.op.id);
  assert.equal(desfeita.status, 200, desfeita.text);
  assert.equal(linha(ctx.ler(ctx.ana.ficha), 'agente').grade.lugar, 'mochila');
  assert.equal(desfeita.json.desfazer, null);
  assert.equal((await ctx.desfazer(ctx.ana, movida.json.op.id)).status, 409);
  // Dividir a munição.
  const dividida = await ctx.op(ctx.ana, { tipo: 'dividir', item: 'caixa', qtd: 5, para: { lugar: 'bolsos', x: 1, y: 0 } });
  assert.equal(dividida.status, 201, dividida.text);
  const caixas = ctx.ler(ctx.ana.ficha).mesa.itens.filter(item => item.tipo === 'ammo');
  assert.deepEqual(caixas.map(item => item.qtd).sort((a, b) => a - b), [5, 15]);
  // O mestre também mexe; outro jogador, não.
  assert.equal((await ctx.op(ctx.ana, { tipo: 'mover', item: 'agente', para: { lugar: 'bolsos', x: 3, y: 1 } }, ctx.mestre)).status, 201);
  assert.equal((await ctx.op(ctx.ana, { tipo: 'mover', item: 'agente', para: { lugar: 'mochila', x: 0, y: 0 } }, ctx.beto.cookie)).status, 403);
  assert.equal((await ctx.desfazer(ctx.ana, 'qualquer', ctx.beto.cookie)).status, 403);
  assert.equal(linha(ctx.ler(ctx.ana.ficha), 'agente').grade.lugar, 'bolsos');
});

const propor = (ctx, de, para, oferta, cookie = de.cookie) => ctx.post('/api/trocas', cookie, { de: de.ficha, para: para.ficha, oferta });
const contrapor = (ctx, quem, troca, oferta) => ctx.wiki.pedir(`/api/trocas/${troca.id}`, { method: 'PUT', cookie: quem.cookie, body: { versao: troca.versao, oferta } });
const aceitar = (ctx, quem, troca) => ctx.post(`/api/trocas/${troca.id}/aceitar`, quem.cookie, { versao: troca.versao });

test('a troca na hora: o segundo aceite já passa os itens e o dinheiro, sem dobrar nem perder', async t => {
  const ctx = await preparar(t);
  const antes = bens([ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)]);
  const proposta = await propor(ctx, ctx.ana, ctx.caio, { itens: [{ id: 'agente', quantidade: 1 }], eb: 100 });
  assert.equal(proposta.status, 201, proposta.text);
  // Reservado: a grade não mexe no que está numa troca.
  assert.equal((await ctx.op(ctx.ana, { tipo: 'mover', item: 'agente', para: { lugar: 'bolsos', x: 3, y: 1 } })).status, 409);
  // Quem não é da troca não aceita.
  assert.ok([403, 404].includes((await aceitar(ctx, ctx.beto, proposta.json.troca)).status));
  // Duas vezes ao mesmo tempo: a troca acontece uma vez só.
  const [um, dois] = await Promise.all([aceitar(ctx, ctx.caio, proposta.json.troca), aceitar(ctx, ctx.caio, proposta.json.troca)]);
  assert.deepEqual([um.status, dois.status].sort(), [200, 409], `${um.text} ${dois.text}`);
  assert.equal((um.status === 200 ? um : dois).json.troca.estado, 'concluida');
  const [ana, caio] = [ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)];
  assert.deepEqual(bens([ana, caio]), antes);
  assert.equal(ana.mesa.dinheiro, 900);
  assert.equal(caio.mesa.dinheiro, 333);
  assert.equal(linha(ana, 'agente'), undefined);
  assert.equal(caio.mesa.itens.filter(item => item.catalogo === 'core_gear:agent').length, 2);
});

test('a troca: o que falta na hora de fechar segura os dois lados; duas trocas cruzadas ao mesmo tempo não se prendem', async t => {
  const ctx = await preparar(t);
  const proposta = (await propor(ctx, ctx.ana, ctx.caio, { itens: [], eb: 900 })).json.troca;
  const ana = ctx.ler(ctx.ana.ficha);
  ana.mesa.dinheiro = 50;
  ctx.gravar(ana);
  const negada = await aceitar(ctx, ctx.caio, proposta);
  assert.equal(negada.status, 409, negada.text);
  assert.equal(ctx.ler(ctx.caio.ficha).mesa.dinheiro, 233);
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.dinheiro, 50);
  assert.equal((await ctx.post(`/api/trocas/${proposta.id}/cancelar`, ctx.ana.cookie)).status, 200);
  // Ana oferece o agente a Caio, e Caio oferece dinheiro a Ana; os dois aceitam junto, com uma compra no meio.
  const antes = bens([ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)]);
  const ida = (await propor(ctx, ctx.ana, ctx.caio, { itens: [{ id: 'agente', quantidade: 1 }], eb: 0 })).json.troca;
  const volta = (await propor(ctx, ctx.caio, ctx.ana, { itens: [], eb: 33 })).json.troca;
  const respostas = await Promise.all([aceitar(ctx, ctx.caio, ida), aceitar(ctx, ctx.ana, volta), ctx.pedir(ctx.ana, ctx.mestre, [AGENTE], { presente: true })]);
  assert.deepEqual(respostas.map(resposta => resposta.status), [200, 200, 201], respostas.map(resposta => resposta.text).join(' '));
  const [a, c] = [ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)];
  antes['core_gear:agent'] += 1; // o presente
  assert.deepEqual(bens([a, c]), antes);
  assert.deepEqual([a.mesa.dinheiro, c.mesa.dinheiro], [83, 200]);
});

test('a troca: a contraproposta do outro lado também fecha na hora, com os itens dos dois', async t => {
  const ctx = await preparar(t);
  const antes = bens([ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)]);
  const proposta = (await propor(ctx, ctx.ana, ctx.caio, { itens: [{ id: 'caixa', quantidade: 8 }], eb: 0 })).json.troca;
  const contra = await contrapor(ctx, ctx.caio, proposta, { itens: [], eb: 10 });
  assert.equal(contra.status, 200, contra.text);
  const fechada = await aceitar(ctx, ctx.ana, contra.json.troca);
  assert.equal(fechada.json.troca.estado, 'concluida', fechada.text);
  const [ana, caio] = [ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)];
  assert.deepEqual(bens([ana, caio]), antes);
  assert.equal(linha(ana, 'caixa').qtd, 12);
  // O mestre não fecha a troca pela rota do Foundry.
  const outra = (await propor(ctx, ctx.ana, ctx.caio, { itens: [], eb: 5 })).json.troca;
  assert.equal((await ctx.post(`/api/trocas/${outra.id}/feita`, ctx.mestre, { recibo: 'x' })).status, 409);
});

test('a troca que não dá para fazer continua aberta, com o motivo, e ninguém muda', async t => {
  const ctx = await preparar(t);
  const proposta = (await propor(ctx, ctx.ana, ctx.caio, { itens: [{ id: 'agente', quantidade: 1 }], eb: 0 })).json.troca;
  // Caio saiu de jogo no meio (a ficha dele não é mais da wiki).
  const caio = ctx.ler(ctx.caio.ficha);
  delete caio.foundry;
  delete caio.mesa.dona;
  delete caio.mesa.adotada;
  ctx.gravar(caio);
  const ana = ctx.ler(ctx.ana.ficha);
  const negada = await aceitar(ctx, ctx.caio, proposta);
  assert.equal(negada.status, 409, negada.text);
  assert.match(negada.json.erro, /não está em jogo/);
  assert.equal(negada.json.troca.estado, 'aberta');
  assert.deepEqual(ctx.ler(ctx.ana.ficha), ana);
  assert.deepEqual(ctx.ler(ctx.caio.ficha), caio);
});

test('a troca que os dois aceitaram antes da chave acontece quando a mesa passa para a wiki', async t => {
  const ctx = await preparar(t, { naWiki: false });
  // Com a mesa no Foundry, só quem está no 14 troca: Caio também está.
  const caio = ctx.ler(ctx.caio.ficha);
  ctx.gravar({ ...caio, foundry: undefined, foundry14: { ...caio.foundry, geracao: 14 }, mesa: { ...exemplos.doFoundry14().mesa, ator: 'ator-caio', dinheiro: 233 } });
  const proposta = await propor(ctx, ctx.ana, ctx.caio, { itens: [{ id: 'agente', quantidade: 1 }], eb: 0 });
  assert.equal(proposta.status, 201, proposta.text);
  assert.equal((await aceitar(ctx, ctx.caio, proposta.json.troca)).json.troca.estado, 'pronta');
  const antes = bens([ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)]);
  await ctx.chave('wiki');
  const trocas = (await ctx.wiki.pedir('/api/trocas', { cookie: ctx.ana.cookie })).json.trocas;
  assert.equal(trocas[0].estado, 'concluida');
  assert.equal(linha(ctx.ler(ctx.ana.ficha), 'agente'), undefined);
  assert.equal(ctx.ler(ctx.caio.ficha).mesa.itens.filter(item => item.catalogo === 'core_gear:agent').length, 2);
  assert.deepEqual(bens([ctx.ler(ctx.ana.ficha), ctx.ler(ctx.caio.ficha)]), antes);
});

test('o Foundry não grava mais com a mesa na wiki, e volta a gravar com a chave no Foundry', async t => {
  const ctx = await preparar(t);
  const { pedido } = (await ctx.pedir(ctx.ana, ctx.ana.cookie, [AGENTE])).json;
  const antes = ctx.ler(ctx.ana.ficha);
  const url = ctx.em(ctx.ana);
  const tentativas = [
    ['PUT', `${url}/mesa`, { ator: 'ator-ana', geracao: 14, itens: [], dinheiro: 5 }],
    ['PUT', `${url}/inventario/estado`, { ator: 'ator-ana', geracao: 14, itens: [], lugares: [] }],
    ['PUT', `${url}/foundry`, { ator: 'outro', nomeAtor: 'Ana', geracao: 14 }],
    ['POST', `${url}/inventario/ops/abc/aplicada`, { ator: 'ator-ana' }],
    ['POST', `${url}/inventario/ops/abc/recusada`, { ator: 'ator-ana' }],
    ['POST', `${url}/pedidos/${pedido.id}/entregue`, { ator: 'ator-ana' }],
    ['POST', `${url}/pedidos/${pedido.id}/erro`, { ator: 'ator-ana', erro: 'x' }]
  ];
  for (const [method, rota, body] of tentativas) {
    const resposta = await ctx.wiki.pedir(rota, { method, cookie: ctx.mestre, body });
    assert.equal(resposta.status, 409, `${method} ${rota}: ${resposta.text}`);
    assert.match(resposta.json.erro, /mesa desta campanha é na wiki/i, rota);
  }
  assert.deepEqual(ctx.ler(ctx.ana.ficha), antes);
  // A leitura continua.
  assert.equal((await ctx.wiki.pedir(url, { cookie: ctx.mestre })).status, 200);
  // De volta ao Foundry: a ficha fica como estava, sem a marca, e o Foundry manda de novo.
  await ctx.chave('foundry');
  const solta = ctx.ler(ctx.ana.ficha);
  assert.equal(solta.mesa.dona, undefined);
  assert.equal(solta.mesa.itens.length, antes.mesa.itens.length);
  const gravou = await ctx.wiki.pedir(`${url}/mesa`, { method: 'PUT', cookie: ctx.mestre, body: { ...solta.mesa, dinheiro: 777 } });
  assert.equal(gravou.status, 200, gravou.text);
  // E a wiki outra vez: adota a que o Foundry mandou.
  await ctx.chave('wiki');
  assert.deepEqual([ctx.ler(ctx.ana.ficha).mesa.dona, ctx.ler(ctx.ana.ficha).mesa.dinheiro], ['wiki', 777]);
});

test('os Pontos de Melhoria que o mestre dá entram na ficha viva', async t => {
  const ctx = await preparar(t);
  assert.equal((await ctx.post(`${ctx.em(ctx.ana)}/ip`, ctx.mestre, { qtd: 40, motivo: 'Sessão 3' })).status, 200);
  assert.equal(ctx.ler(ctx.ana.ficha).mesa.ip, 60);
  assert.equal((await ctx.post(`${ctx.em(ctx.ana)}/ip`, ctx.ana.cookie, { qtd: 40 })).status, 403);
});

// As funções que a mesa usa (characterApi), direto, com a pasta de dados própria.
async function apiDireta(t) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'fieldbook-ficha-viva-'));
  t.after(() => fs.rmSync(dados, { recursive: true, force: true }));
  const pasta = path.join(dados, 'personagens');
  fs.mkdirSync(pasta, { recursive: true });
  const base = { campanha: MORANA, dono: '' };
  const gravar = doc => fs.writeFileSync(path.join(pasta, `${doc.id}.json`), JSON.stringify(doc));
  gravar({ ...exemplos.doFoundry14(), ...base, id: 'anateste' });
  gravar({ ...exemplos.daCriacao(), ...base, id: 'betoteste' });
  gravar({ ...exemplos.doFoundry12(), ...base, id: 'caioteste' });
  const api = require('../../api-personagens')({
    dataDir: dados, isGameMaster: () => true, send() {}, sameSecret: () => false, catalogFile: path.join(raiz, 'loja-catalogo.js'),
    writeJsonAtomic: async (arquivo, valor) => { fs.mkdirSync(path.dirname(arquivo), { recursive: true }); fs.writeFileSync(`${arquivo}.novo`, JSON.stringify(valor)); fs.renameSync(`${arquivo}.novo`, arquivo); }
  });
  await api.campaigns.update(MORANA, { mesa: 'wiki' });
  await api.acertarCampanha(MORANA);
  return { api, pasta, ler: id => JSON.parse(fs.readFileSync(path.join(pasta, `${id}.json`), 'utf8')) };
}

test('characterApi.itens: tirar com o que está dentro, pôr, passar tudo ou nada, usar e criar do catálogo', async t => {
  const { api, ler } = await apiDireta(t);
  const avisos = [];
  const parar = api.aoMudar(aviso => avisos.push(aviso));
  assert.equal((await api.porEmJogo('betoteste')).doc.mesa.dona, 'wiki');
  const antes = bens([ler('anateste'), ler('betoteste')]);
  const tirado = await api.itens.tirar('anateste', 'foundry:mochila1');
  assert.deepEqual(tirado.pacote.linhas.map(item => item.nome), ['Carryall', 'Agent']);
  assert.equal(linha(ler('anateste'), 'agente'), undefined);
  const posto = await api.itens.por('betoteste', tirado.pacote);
  assert.ok(posto.item.id && posto.item.lugar, JSON.stringify(posto.status && posto.data));
  assert.deepEqual(bens([ler('anateste'), ler('betoteste')]), antes);
  // Passar: o que não existe não muda nenhum dos dois.
  const [a, b] = [ler('anateste'), ler('betoteste')];
  const falhou = await api.itens.passar('anateste', 'betoteste', { itens: [{ id: 'faca' }, { id: 'nao-existe' }] });
  assert.equal(falhou.status, 409);
  assert.ok(falhou.data.erro);
  assert.deepEqual([ler('anateste'), ler('betoteste')], [a, b]);
  const passou = await api.itens.passar('anateste', 'betoteste', { itens: [{ id: 'faca' }], eb: 10 });
  assert.equal(passou.status, undefined, JSON.stringify(passou.data));
  assert.equal(ler('betoteste').mesa.itens.filter(item => item.catalogo === 'core_weapons:combat-knife').length, 1);
  assert.deepEqual(bens([ler('anateste'), ler('betoteste')]), antes);
  // Usar: guardar a pistola tira da mão.
  const usou = await api.itens.usar('anateste', 'pistola', 'carregando');
  assert.equal(usou.status, undefined, JSON.stringify(usou.data));
  assert.equal(linha(ler('anateste'), 'pistola').uso, 'carried');
  assert.notEqual(linha(ler('anateste'), 'pistola').grade.lugar, 'corpo:maoPrincipal');
  const doCatalogo = await api.itens.doCatalogo('core_gear:agent', { qtd: 1 });
  assert.equal(doCatalogo.pacote.linhas[0].catalogo, 'core_gear:agent');
  assert.equal((await api.itens.doCatalogo('nada:disso')).status, 409);
  assert.equal((await api.itens.por('naoexiste', doCatalogo.pacote)).status, 404);
  // O aviso: um por gravação, com o id e a campanha; depois de parar, nenhum.
  assert.ok(avisos.some(aviso => aviso.id === 'anateste' && aviso.campanha === MORANA) && avisos.some(aviso => aviso.id === 'betoteste'));
  parar();
  const quantos = avisos.length;
  await api.itens.por('betoteste', doCatalogo.pacote);
  assert.equal(avisos.length, quantos);
});

test('characterApi.itens.passar: dois pedidos cruzados ao mesmo tempo terminam os dois; o item de uma troca não sai', async t => {
  const { api, ler, pasta } = await apiDireta(t);
  const antes = bens([ler('anateste'), ler('caioteste')]);
  const pistola = ler('caioteste').mesa.itens.find(item => item.nome === 'Heavy Pistol').id;
  const prazo = new Promise(resolve => setTimeout(() => resolve('preso'), 3000).unref());
  const cruzados = Promise.all([
    api.itens.passar('anateste', 'caioteste', { itens: [{ id: 'faca' }], eb: 10 }),
    api.itens.passar('caioteste', 'anateste', { itens: [{ id: pistola }], eb: 3 })
  ]);
  const feitos = await Promise.race([cruzados, prazo]);
  assert.notEqual(feitos, 'preso');
  assert.deepEqual(feitos.map(feito => feito.status), [undefined, undefined], JSON.stringify(feitos.map(feito => feito.data)));
  assert.deepEqual(bens([ler('anateste'), ler('caioteste')]), antes);
  assert.deepEqual([ler('anateste').mesa.dinheiro, ler('caioteste').mesa.dinheiro], [993, 240]);
  // O agente prometido numa troca fica até ela acabar.
  fs.mkdirSync(path.join(pasta, 'trocas'), { recursive: true });
  const lado = (ator, itens) => ({ ator, nome: ator, oferta: { itens, eb: 0 }, travou: null });
  fs.writeFileSync(path.join(pasta, 'trocas', 'trocas.json'), JSON.stringify({ trocas: [{ id: 'troca1', campanha: MORANA, estado: 'aberta', versao: 1, atualizada: new Date().toISOString(), lados: { a: lado('anateste', [{ id: 'agente', quantidade: 1, nome: 'Agent' }]), b: lado('caioteste', []) } }] }));
  for (const tentou of [await api.itens.passar('anateste', 'caioteste', { itens: [{ id: 'agente' }] }), await api.itens.tirar('anateste', 'agente')]) {
    assert.equal(tentou.status, 409);
    assert.match(tentou.data.erro, /numa troca/);
  }
  assert.ok(linha(ler('anateste'), 'agente'));
});

test('characterApi.emCombate: a mesa trava o que o combate trava, e solta depois', async t => {
  const { api, ler } = await apiDireta(t);
  await api.emCombate('anateste', true);
  assert.equal(ler('anateste').mesa.emCombate, true);
  assert.equal((await api.itens.passar('anateste', 'caioteste', { itens: [{ id: 'faca' }] })).status === 409, true);
  await api.emCombate('anateste', false);
  assert.equal(ler('anateste').mesa.emCombate, false);
  assert.equal((await api.itens.passar('anateste', 'caioteste', { itens: [{ id: 'faca' }] })).status, undefined);
});
