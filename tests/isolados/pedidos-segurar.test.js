// Segurar pedidos durante a sessão (a fase 6 da reestruturação de UX, 2026-12-05, aprovada pelo usuário): com a chave da
// campanha ligada (desligada por padrão), o pedido do jogador feito no horário de uma sessão dela na Agenda nasce
// pendente e "segurado", mesmo o que a aprovação automática aprovaria; fora do horário (antes, depois, sem sessão) a
// chave não faz nada. O mestre não é segurado. Servidor real em memória.
// No navegador: o cenário criador (a chave nas Regras da Loja, o aviso ao jogador e o selo na fila do mestre).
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
  const campanha = (await wiki.pedir(url, { cookie: mestre })).json.personagem.campanha;
  assert.ok(campanha);
  const pedir = (cookie, itens, extra = {}) => wiki.pedir(`${url}/pedidos`, { method: 'POST', cookie, body: { itens, ...extra } });
  const lerRegras = cookie => wiki.pedir(`/api/loja/regras?campanha=${encodeURIComponent(campanha)}`, { cookie });
  const regras = async mudar => {
    const atual = (await lerRegras(mestre)).json.regras;
    return wiki.pedir(`/api/loja/regras?campanha=${encodeURIComponent(campanha)}`, { method: 'PUT', cookie: mestre, body: { ...atual, ...mudar } });
  };
  // Uma sessão na Agenda, de minutos em relação a agora.
  const marcar = async (desde, duracao, alvo = campanha) => {
    const feita = await wiki.pedir('/api/agenda', { method: 'POST', cookie: mestre, body: { campanha: alvo, inicio: new Date(Date.now() + desde * 60000).toISOString(), duracao, titulo: 'Sessão' } });
    assert.equal(feita.status, 201, feita.text);
    return feita.json.sessao;
  };
  return { wiki, mestre, jogador, campanha, url, pedir, lerRegras, regras, marcar };
}

const bipe = [{ id: 'mods-armas:bipe', qtd: 1 }];

test('desligada por padrão; só true liga; ligada, segura só no horário de uma sessão da campanha na Agenda', async t => {
  const ctx = await preparar(t);
  const padrao = (await ctx.lerRegras(ctx.mestre)).json;
  assert.equal(padrao.regras.segurarNaSessao, false);
  assert.equal(padrao.segurando, null);
  assert.equal((await ctx.regras({ segurarNaSessao: 'sim' })).json.regras.segurarNaSessao, false);
  // Desligada: uma sessão agora não segura nada (a aprovação automática segue valendo).
  assert.equal((await ctx.regras({ autoAprovar: true })).status, 200);
  const agora = await ctx.marcar(-10, 60);
  assert.equal((await ctx.lerRegras(ctx.jogador)).json.segurando, null);
  const solto = (await ctx.pedir(ctx.jogador, bipe)).json.pedido;
  assert.deepEqual([solto.status, solto.automatico, solto.segurado], ['aprovado', true, undefined]);

  // Ligada, com a sessão em andamento: o jogador lê até quando, e o pedido espera o mestre, mesmo até Premium.
  assert.equal((await ctx.regras({ segurarNaSessao: true })).json.regras.segurarNaSessao, true);
  const lido = (await ctx.lerRegras(ctx.jogador)).json.segurando;
  assert.equal(lido && lido.ate, new Date(Date.parse(agora.inicio) + 60 * 60000).toISOString());
  const segurado = (await ctx.pedir(ctx.jogador, bipe)).json.pedido;
  assert.deepEqual([segurado.status, segurado.segurado, segurado.automatico, segurado.decidido], ['pendente', true, undefined, undefined]);
  // O mestre não é segurado: o pedido dele e o presente seguem como antes.
  const doMestre = (await ctx.pedir(ctx.mestre, bipe)).json.pedido;
  assert.equal(doMestre.segurado, undefined);
  const presente = (await ctx.pedir(ctx.mestre, bipe, { presente: true })).json.pedido;
  assert.deepEqual([presente.status, presente.segurado], ['aprovado', undefined]);
  // O mestre aprova o segurado depois, como qualquer pendente.
  const aprovado = await ctx.wiki.pedir(`${ctx.url}/pedidos/${segurado.id}/aprovar`, { method: 'POST', cookie: ctx.mestre, body: {} });
  assert.equal(aprovado.status, 200, aprovado.text);

  // Desligada de novo: volta a aprovar sozinho.
  await ctx.regras({ segurarNaSessao: false });
  assert.equal((await ctx.pedir(ctx.jogador, bipe)).json.pedido.status, 'aprovado');
});

test('fora do horário a chave ligada não segura: sessão que já acabou, que ainda vai começar, ou nenhuma', async t => {
  const ctx = await preparar(t);
  await ctx.regras({ segurarNaSessao: true });
  // Nenhuma sessão.
  assert.equal((await ctx.lerRegras(ctx.jogador)).json.segurando, null);
  assert.equal((await ctx.pedir(ctx.jogador, bipe)).json.pedido.segurado, undefined);
  // Acabou há 1 minuto (o fim conta como fora) e começa daqui a 1 minuto.
  await ctx.marcar(-61, 60);
  await ctx.marcar(1, 60);
  assert.equal((await ctx.lerRegras(ctx.mestre)).json.segurando, null);
  const pedido = (await ctx.pedir(ctx.jogador, bipe)).json.pedido;
  assert.deepEqual([pedido.status, pedido.segurado], ['pendente', undefined]);
});
