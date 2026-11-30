// O presente do mestre pela loja da wiki (o C118, do sistema do Foundry 14; o pedido do usuário de 2026-11-30: "adicione
// uma forma do mestre dar itens da loja da wiki para um jogador sem que ele pague nada"). O presente é um pedido da loja
// (api-personagens.js), marcado e já aprovado, com o total 0 e o valor do catálogo anotado: o Foundry do mundo da
// campanha entrega como qualquer pedido aprovado. Só o mestre dá; os pedidos do jogador esperando não seguram o presente;
// o Dar do catálogo do mestre (criador.js) só oferece quem já está em jogo (o emJogo do resumo).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

const ler = arquivo => fs.readFileSync(path.join(__dirname, '../..', arquivo), 'utf8');
const BIPE = [{ id: 'mods-armas:bipe', qtd: 1 }];

async function preparar(t, { emJogo = true } = {}) {
  const wiki = criarServidorIsolado(t);
  const mestre = await wiki.entrarComoMestre();
  const conta = await wiki.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome: 'Ana' } });
  assert.equal(conta.status, 201, conta.text);
  const login = await wiki.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.json.conta.codigo } });
  const jogador = wiki.cookieDe(login);
  const criado = await wiki.pedir('/api/personagens', { method: 'POST', cookie: jogador, body: { nome: 'Vex', role: 'solo' } });
  assert.equal(criado.status, 201, criado.text);
  const id = criado.json.personagem.id;
  const url = `/api/personagens/${id}`;
  if (emJogo) {
    // Em jogo: o Foundry importou o personagem, com 1000eb na mesa.
    assert.equal((await wiki.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator-vex', nomeAtor: 'Vex' } })).status, 200);
    assert.equal((await wiki.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: { ator: 'ator-vex', itens: [], dinheiro: 1000 } })).status, 200);
  }
  const pedir = (cookie, itens, extra = {}) => wiki.pedir(`${url}/pedidos`, { method: 'POST', cookie, body: { itens, ...extra } });
  return { wiki, mestre, jogador, id, url, pedir };
}

test('C118: com 5 pedidos do jogador esperando, o presente do mestre ainda entra (aprovado, sem cobrar); o pedido comum não', async t => {
  const ctx = await preparar(t);
  for (let i = 0; i < 5; i++) assert.equal((await ctx.pedir(ctx.jogador, BIPE)).status, 201);
  const sexto = await ctx.pedir(ctx.jogador, BIPE);
  assert.equal(sexto.status, 400);
  assert.match(sexto.json.erro, /5 pedidos esperando/);
  // O mestre sem o presente faz um pedido como os outros: também espera, e o limite vale.
  assert.equal((await ctx.pedir(ctx.mestre, BIPE)).status, 400);
  const presente = await ctx.pedir(ctx.mestre, BIPE, { presente: true, nota: 'Pelo trabalho no porto.' });
  assert.equal(presente.status, 201, presente.text);
  const { pedido } = presente.json;
  assert.deepEqual([pedido.status, pedido.presente, pedido.total, pedido.valor, pedido.por, pedido.nota], ['aprovado', true, 0, 100, 'mestre', 'Pelo trabalho no porto.']);
  // Na ficha: os 5 do jogador esperando e o presente a caminho do Foundry; o dinheiro da mesa não mudou.
  const ficha = (await ctx.wiki.pedir(ctx.url, { cookie: ctx.mestre })).json.personagem;
  assert.deepEqual(ficha.pedidos.map(item => item.status), ['pendente', 'pendente', 'pendente', 'pendente', 'pendente', 'aprovado']);
  assert.equal(ficha.mesa.dinheiro, 1000);
});

test('C118: o jogador não forja o presente: o presente: true dele espera o mestre, com o preço, e ele não se aprova', async t => {
  const ctx = await preparar(t);
  const forjado = await ctx.pedir(ctx.jogador, BIPE, { presente: true, total: 0, valor: 0, status: 'aprovado' });
  assert.equal(forjado.status, 201, forjado.text);
  const { pedido } = forjado.json;
  assert.deepEqual([pedido.status, pedido.presente, pedido.total, pedido.valor, pedido.por], ['pendente', undefined, 100, undefined, 'jogador']);
  for (const acao of ['aprovar', 'entregue']) {
    const tentou = await ctx.wiki.pedir(`${ctx.url}/pedidos/${pedido.id}/${acao}`, { method: 'POST', cookie: ctx.jogador, body: { ator: 'ator-vex' } });
    assert.equal(tentou.status, 403, `${acao}: ${tentou.text}`);
  }
  // Nem pela ficha: os pedidos são do servidor, e o salvar do jogador não os troca.
  const ficha = (await ctx.wiki.pedir(ctx.url, { cookie: ctx.jogador })).json.personagem;
  const salvo = await ctx.wiki.pedir(ctx.url, { method: 'PUT', cookie: ctx.jogador, body: { ...ficha, pedidos: [{ ...pedido, status: 'aprovado', presente: true, total: 0 }] } });
  assert.ok([200, 409].includes(salvo.status), salvo.text);
  const depois = (await ctx.wiki.pedir(ctx.url, { cookie: ctx.mestre })).json.personagem;
  assert.deepEqual(depois.pedidos.map(item => [item.status, item.presente, item.total]), [['pendente', undefined, 100]]);
});

test('C118: o resumo diz quem está em jogo; fora de jogo, nem o presente entra', async t => {
  const fora = await preparar(t, { emJogo: false });
  const lista = (await fora.wiki.pedir('/api/personagens', { cookie: fora.mestre })).json.personagens;
  assert.equal(lista.find(item => item.id === fora.id).emJogo, false);
  const presente = await fora.pedir(fora.mestre, BIPE, { presente: true });
  assert.equal(presente.status, 400);
  assert.match(presente.json.erro, /Antes de entrar em jogo/);
  const dentro = await preparar(t);
  const lista2 = (await dentro.wiki.pedir('/api/personagens', { cookie: dentro.mestre })).json.personagens;
  assert.equal(lista2.find(item => item.id === dentro.id).emJogo, true);
});

test('C118: o Dar do catálogo do mestre manda o presente pelo mesmo pedido da loja, só para quem está em jogo na campanha', () => {
  const criador = ler('criador.js');
  // O botão Dar em cada linha do catálogo do mestre.
  assert.match(criador, /data-shop-dar="\$\{item\.id\}"/);
  // A lista de quem recebe: os personagens da campanha em jogo.
  assert.match(criador, /const emJogo = list\.filter\(item => item\.emJogo\);/);
  // O mesmo POST da loja, com o presente.
  assert.match(criador, /api\(`api\/personagens\/\$\{escolha\.pc\}\/pedidos`, \{ method: 'POST', body: \{ itens: escolha\.itens, nota: escolha\.nota, presente: true \} \}\)/);
});
