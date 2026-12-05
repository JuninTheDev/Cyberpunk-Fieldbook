// A contraproposta do mestre e a aprovação automática até Premium (a fase 6 da reestruturação de UX, 2026-12-04, decisões
// do usuário): o mestre muda o preço de uma linha e o pedido espera o jogador; aceito, vira aprovado com o total novo (o
// Foundry cobra o total, como sempre); recusado, fica cancelado. Com a chave ligada (desligada por padrão), o pedido em
// que toda linha custa até 100eb e nenhuma é cyberware já nasce aprovado. Servidor real em memória.
const assert = require('node:assert/strict');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

async function preparar(t) {
  const wiki = criarServidorIsolado(t);
  const mestre = await wiki.entrarComoMestre();
  const conta = await wiki.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome: 'Ana' } });
  assert.equal(conta.status, 201, conta.text);
  const login = await wiki.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.json.conta.codigo } });
  const jogador = wiki.cookieDe(login);
  const criado = await wiki.pedir('/api/personagens', { method: 'POST', cookie: jogador, body: { nome: 'Vex', role: 'solo' } });
  assert.equal(criado.status, 201, criado.text);
  const url = `/api/personagens/${criado.json.personagem.id}`;
  // Em jogo: o Foundry importou o personagem (quem entrega é ele).
  assert.equal((await wiki.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator-vex', nomeAtor: 'Vex' } })).status, 200);
  assert.equal((await wiki.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: { ator: 'ator-vex', itens: [] } })).status, 200);
  const pedir = (cookie, itens) => wiki.pedir(`${url}/pedidos`, { method: 'POST', cookie, body: { itens } });
  const acao = (cookie, pid, nome, body = {}) => wiki.pedir(`${url}/pedidos/${pid}/${nome}`, { method: 'POST', cookie, body });
  const regras = async mudar => {
    const atual = (await wiki.pedir('/api/loja/regras', { cookie: mestre })).json.regras;
    return wiki.pedir('/api/loja/regras', { method: 'PUT', cookie: mestre, body: { ...atual, ...mudar } });
  };
  return { wiki, mestre, jogador, url, pedir, acao, regras };
}

test('a contraproposta: o mestre muda o preço, o jogador aceita e o pedido fica aprovado com o total novo', async t => {
  const ctx = await preparar(t);
  const feito = await ctx.pedir(ctx.jogador, [{ id: 'mods-armas:bipe', qtd: 2 }, { id: 'core_gear:agent', qtd: 1 }]);
  assert.equal(feito.status, 201, feito.text);
  const pedido = feito.json.pedido;
  const [bipe, agent] = pedido.itens;
  // Só o mestre ajusta; sem mudar nada, ou com preço inválido, não passa.
  assert.equal((await ctx.acao(ctx.jogador, pedido.id, 'ajustar', { precos: { [bipe.uid]: 1 } })).status, 403);
  assert.equal((await ctx.acao(ctx.mestre, pedido.id, 'ajustar', { precos: { [bipe.uid]: bipe.preco } })).status, 400);
  assert.equal((await ctx.acao(ctx.mestre, pedido.id, 'ajustar', { precos: { [bipe.uid]: -5 } })).status, 400);
  // A pechincha: o bipe sai a 80 a unidade (2 unidades) e o motivo vai junto.
  const ajustado = await ctx.acao(ctx.mestre, pedido.id, 'ajustar', { precos: { [bipe.uid]: 80, [agent.uid]: agent.preco, 'pedido:outro:0': 1 }, motivo: 'O Fixer conseguiu por menos' });
  assert.equal(ajustado.status, 200, ajustado.text);
  const oferta = ajustado.json.pedido;
  assert.equal(oferta.status, 'contraproposta');
  assert.deepEqual(oferta.ajuste.precos, { [bipe.uid]: 80 });
  assert.equal(oferta.ajuste.total, 160 + agent.preco);
  assert.equal(oferta.ajuste.motivo, 'O Fixer conseguiu por menos');
  // O total e os preços das linhas só mudam quando o jogador aceita.
  assert.equal(oferta.total, pedido.total);
  assert.equal(oferta.itens[0].preco, bipe.preco);
  // O mestre não aprova pelo preço velho por cima da contraproposta, e o jogador não aceita o que não é contraproposta.
  assert.equal((await ctx.acao(ctx.mestre, pedido.id, 'aprovar')).status, 400);
  const aceito = await ctx.acao(ctx.jogador, pedido.id, 'aceitar');
  assert.equal(aceito.status, 200, aceito.text);
  const final = aceito.json.pedido;
  assert.equal(final.status, 'aprovado');
  assert.equal(final.total, 160 + agent.preco);
  assert.deepEqual([final.itens[0].preco, final.itens[0].precoCatalogo, final.itens[1].preco, final.itens[1].precoCatalogo], [80, bipe.preco, agent.preco, undefined]);
  assert.equal((await ctx.acao(ctx.jogador, pedido.id, 'aceitar')).status, 400);
});

test('a contraproposta recusada fica cancelada; ela conta entre os 5 esperando; o mestre pode recusar ou refazer', async t => {
  const ctx = await preparar(t);
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push((await ctx.pedir(ctx.jogador, [{ id: 'mods-armas:bipe', qtd: 1 }])).json.pedido);
  const linha = ids[0].itens[0].uid;
  assert.equal((await ctx.acao(ctx.mestre, ids[0].id, 'ajustar', { precos: { [linha]: 50 } })).status, 200);
  // Cinco esperando (quatro com o mestre e uma com o jogador): o sexto não entra.
  assert.equal((await ctx.pedir(ctx.jogador, [{ id: 'mods-armas:bipe', qtd: 1 }])).status, 400);
  // O mestre refaz a contraproposta (vale a última).
  const refeita = await ctx.acao(ctx.mestre, ids[0].id, 'ajustar', { precos: { [linha]: 60 } });
  assert.equal(refeita.json.pedido.ajuste.total, 60);
  // O jogador recusa: cancelado.
  const recusada = await ctx.acao(ctx.jogador, ids[0].id, 'cancelar');
  assert.equal(recusada.json.pedido.status, 'cancelado');
  // O mestre recusa uma contraproposta que ainda espera.
  assert.equal((await ctx.acao(ctx.mestre, ids[1].id, 'ajustar', { precos: { [ids[1].itens[0].uid]: 70 } })).status, 200);
  const doMestre = await ctx.acao(ctx.mestre, ids[1].id, 'recusar', { motivo: 'Mudei de ideia' });
  assert.deepEqual([doMestre.json.pedido.status, doMestre.json.pedido.motivo], ['recusado', 'Mudei de ideia']);
  // O presente do mestre não tem o que ajustar.
  const presente = await ctx.wiki.pedir(`${ctx.url}/pedidos`, { method: 'POST', cookie: ctx.mestre, body: { itens: [{ id: 'mods-armas:bipe', qtd: 1 }], presente: true } });
  assert.equal((await ctx.acao(ctx.mestre, presente.json.pedido.id, 'ajustar', { precos: { [presente.json.pedido.itens[0].uid]: 1 } })).status, 400);
});

test('a aprovação automática até Premium: desligada por padrão; ligada, só o pedido barato e sem cyberware entra aprovado', async t => {
  const ctx = await preparar(t);
  assert.equal((await ctx.wiki.pedir('/api/loja/regras', { cookie: ctx.mestre })).json.regras.autoAprovar, false);
  const bipe = [{ id: 'mods-armas:bipe', qtd: 3 }];
  assert.equal((await ctx.pedir(ctx.jogador, bipe)).json.pedido.status, 'pendente');
  // Só true liga (um "sim" de texto não).
  assert.equal((await ctx.regras({ autoAprovar: 'sim' })).json.regras.autoAprovar, false);
  assert.equal((await ctx.regras({ autoAprovar: true })).json.regras.autoAprovar, true);
  const sozinho = (await ctx.pedir(ctx.jogador, bipe)).json.pedido;
  assert.deepEqual([sozinho.status, sozinho.automatico, Boolean(sozinho.decidido)], ['aprovado', true, true]);
  // Uma linha acima de 100eb segura o pedido inteiro; o cyberware também, mesmo barato.
  assert.equal((await ctx.pedir(ctx.jogador, [...bipe, { id: 'mods-armas:supressor', qtd: 1 }])).status, 400); // a Cara, fora do Night Market
  assert.equal((await ctx.pedir(ctx.jogador, [...bipe, { id: 'core_gear:medscanner', qtd: 1 }])).json.pedido.status, 'pendente');
  // Premium (100eb) ainda entra sozinho.
  assert.equal((await ctx.pedir(ctx.jogador, [{ id: 'core_gear:agent', qtd: 1 }])).json.pedido.status, 'aprovado');
  const cyber = (await ctx.pedir(ctx.jogador, [{ id: 'core_cyberware:tool-hand', qtd: 1 }])).json.pedido;
  assert.equal(cyber.status, 'pendente');
  // O do mestre continua como antes (não é "automático").
  assert.equal((await ctx.pedir(ctx.mestre, bipe)).json.pedido.automatico, undefined);
});
