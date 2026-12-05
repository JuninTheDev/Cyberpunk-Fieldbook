// Os balcões de Night City (a fase 6c da reestruturação de UX, 2026-12-05): cada categoria da loja tem quem atende (a
// esquina, o ripperdoc, o armeiro, o fixer); o mestre diz quem é e a frase, nas regras da loja. E o pedido aprovado chega
// como mensagem do NetWire, do balcão do primeiro item, num canal só do dono ("Entregas"). Servidor real em memória.
const assert = require('node:assert/strict');
const test = require('node:test');
const SV = require('../../loja-vitrine');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

test('os balcões: cada categoria da loja num balcão; o que o mestre grava (só os quatro, só os preenchidos, curto)', () => {
  assert.deepEqual(SV.BALCOES.map(balcao => balcao.id), ['esquina', 'ripperdoc', 'armeiro', 'fixer']);
  const categorias = ['armas', 'municao', 'armaduras', 'acessorios', 'modificacoes', 'equipamento', 'netrunning', 'cyberware', 'moda', 'drogas'];
  assert.deepEqual(categorias.map(categoria => SV.balcaoDe(categoria).id), ['armeiro', 'armeiro', 'armeiro', 'armeiro', 'armeiro', 'fixer', 'fixer', 'ripperdoc', 'esquina', 'esquina']);
  // Uma categoria nova (ou nenhuma) cai no fixer.
  assert.equal(SV.balcaoDe('nova').id, 'fixer');
  assert.equal(SV.balcaoDe(undefined).id, 'fixer');
  assert.deepEqual(SV.limparBalcoes({
    armeiro: { quem: '  Cassius\n Ryder ', frase: 'x'.repeat(200) }, ripperdoc: { quem: '', frase: '' }, esquina: { frase: 'Paga antes.' }, outro: { quem: 'Ninguém' }
  }), { armeiro: { quem: 'Cassius Ryder', frase: 'x'.repeat(120) }, esquina: { frase: 'Paga antes.' } });
  assert.equal(SV.limparBalcoes({ fixer: { quem: 'y'.repeat(60) } }).fixer.quem.length, 40);
  assert.deepEqual(SV.limparBalcoes(null), {});
  assert.deepEqual(SV.limparBalcoes('lixo'), {});
  // Na campanha: o que o mestre disse por cima do padrão; sem nada, o título e a frase padrão, sem ninguém.
  const regras = { balcoes: { armeiro: { quem: 'Cassius' }, esquina: { frase: 'Paga antes.' } } };
  assert.deepEqual(SV.balcaoNaCampanha('armas', regras), { id: 'armeiro', titulo: 'O armeiro', icone: 'arma', quem: 'Cassius', frase: SV.BALCOES[2].frase });
  assert.deepEqual(SV.balcaoNaCampanha('drogas', regras), { id: 'esquina', titulo: 'A esquina', icone: 'droga', quem: '', frase: 'Paga antes.' });
  assert.deepEqual(SV.balcaoNaCampanha('cyberware', {}), { id: 'ripperdoc', titulo: 'O ripperdoc', icone: 'cyberware', quem: '', frase: SV.BALCOES[1].frase });
});

async function preparar(t) {
  const wiki = criarServidorIsolado(t);
  const mestre = await wiki.entrarComoMestre();
  const jogadores = [];
  for (const nome of ['Ana', 'Bia']) {
    const conta = await wiki.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome } });
    assert.equal(conta.status, 201, conta.text);
    const login = await wiki.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.json.conta.codigo } });
    jogadores.push({ cookie: wiki.cookieDe(login), conta: conta.json.conta.id });
  }
  const [ana, bia] = jogadores;
  const criado = await wiki.pedir('/api/personagens', { method: 'POST', cookie: ana.cookie, body: { nome: 'Vex', role: 'solo' } });
  assert.equal(criado.status, 201, criado.text);
  const pc = criado.json.personagem;
  const url = `/api/personagens/${pc.id}`;
  // Em jogo: o Foundry importou o personagem (quem entrega é ele).
  assert.equal((await wiki.pedir(`${url}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: 'ator-vex', nomeAtor: 'Vex' } })).status, 200);
  assert.equal((await wiki.pedir(`${url}/mesa`, { method: 'PUT', cookie: mestre, body: { ator: 'ator-vex', itens: [] } })).status, 200);
  const pedir = (cookie, itens, extra = {}) => wiki.pedir(`${url}/pedidos`, { method: 'POST', cookie, body: { itens, ...extra } });
  const acao = (cookie, pid, nome, body = {}) => wiki.pedir(`${url}/pedidos/${pid}/${nome}`, { method: 'POST', cookie, body });
  const regras = async mudar => {
    const atual = (await wiki.pedir('/api/loja/regras', { cookie: mestre })).json.regras;
    return wiki.pedir('/api/loja/regras', { method: 'PUT', cookie: mestre, body: { ...atual, ...mudar } });
  };
  // O NetWire de quem lê: os canais e as mensagens do canal de entregas da Ana.
  const entregas = async cookie => {
    const lido = await wiki.pedir(`/api/netwire?campanha=${pc.campanha}`, { cookie });
    assert.equal(lido.status, 200, lido.text);
    const canal = (lido.json.canais || []).find(item => item.id === `entregas-${ana.conta}`);
    return { canal, mensagens: (lido.json.mensagens || []).filter(item => canal && item.canal === canal.id) };
  };
  return { wiki, mestre, ana, bia, pc, pedir, acao, regras, entregas };
}

test('as regras dos balcões: o padrão avisa pelo NetWire e não tem ninguém; o mestre grava quem atende e a frase', async t => {
  const ctx = await preparar(t);
  const padrao = (await ctx.wiki.pedir('/api/loja/regras', { cookie: ctx.ana.cookie })).json.regras;
  assert.deepEqual([padrao.balcoes, padrao.avisarNetwire], [{}, true]);
  const gravada = await ctx.regras({ balcoes: { armeiro: { quem: 'Cassius', frase: ' Testa lá no fundo. ' }, fantasma: { quem: 'x' } } });
  assert.equal(gravada.status, 200, gravada.text);
  assert.deepEqual(gravada.json.regras.balcoes, { armeiro: { quem: 'Cassius', frase: 'Testa lá no fundo.' } });
  // O jogador lê (a loja desenha o balcão), mas não muda.
  assert.deepEqual((await ctx.wiki.pedir('/api/loja/regras', { cookie: ctx.ana.cookie })).json.regras.balcoes, { armeiro: { quem: 'Cassius', frase: 'Testa lá no fundo.' } });
  assert.equal((await ctx.wiki.pedir('/api/loja/regras', { method: 'PUT', cookie: ctx.ana.cookie, body: { ...padrao, balcoes: {} } })).status, 403);
  // Só o false desliga o aviso (a regra velha, sem a chave, avisa).
  assert.equal((await ctx.regras({ avisarNetwire: false })).json.regras.avisarNetwire, false);
  assert.equal((await ctx.regras({ avisarNetwire: undefined })).json.regras.avisarNetwire, true);
});

test('o pedido aprovado chega pelo NetWire: do balcão do primeiro item, só para o dono, uma vez; a recusa, o presente e o aviso desligado, não', async t => {
  const ctx = await preparar(t);
  await ctx.regras({ balcoes: { armeiro: { quem: 'Cassius' } } });
  // Antes de qualquer aprovação, o canal não existe.
  assert.equal((await ctx.entregas(ctx.ana.cookie)).canal, undefined);
  const feito = await ctx.pedir(ctx.ana.cookie, [{ id: 'core_weapons:very-heavy-pistol', qtd: 1 }, { id: 'core_gear:agent', qtd: 2 }]);
  assert.equal(feito.status, 201, feito.text);
  const pedido = feito.json.pedido;
  // Pendente: nada ainda.
  assert.equal((await ctx.entregas(ctx.ana.cookie)).canal, undefined);
  assert.equal((await ctx.acao(ctx.mestre, pedido.id, 'aprovar')).status, 200);
  const lido = await ctx.entregas(ctx.ana.cookie);
  assert.deepEqual([lido.canal.tipo, lido.canal.aceitaResposta, lido.canal.contato.nome], ['direto', false, 'Entregas']);
  assert.equal(lido.mensagens.length, 1);
  const [mensagem] = lido.mensagens;
  // O balcão do primeiro item (a pistola: o armeiro), com quem o mestre disse; o texto diz o que é, quanto e onde está.
  assert.equal(mensagem.autor.nome, 'Cassius');
  assert.match(mensagem.texto, /^Vex, seu pedido saiu: Pistola muito pesada, Agent ×2 \(\d+eb\)\. Está no armário \d{2} da estação [A-Za-z ]+ do NCART\. Entra na ficha na próxima vez que você estiver na mesa\.$/);
  assert.ok(mensagem.texto.includes(`(${pedido.total}eb)`));
  // A Bia não vê o canal da Ana; o mestre vê (com a nota de qual pedido foi).
  assert.equal((await ctx.wiki.pedir(`/api/netwire?campanha=${ctx.pc.campanha}`, { cookie: ctx.bia.cookie })).json.canais.some(canal => canal.id.startsWith('entregas-')), false);
  const doMestre = await ctx.entregas(ctx.mestre);
  assert.equal(doMestre.mensagens.length, 1);
  assert.equal(doMestre.mensagens[0].nota, `Pedido ${pedido.id} aprovado na Loja (Vex).`);
  // Aprovar de novo o que deu erro na mesa não avisa outra vez.
  assert.equal((await ctx.acao(ctx.mestre, pedido.id, 'erro', { ator: 'ator-vex', erro: 'Dinheiro insuficiente' })).status, 200);
  assert.equal((await ctx.acao(ctx.mestre, pedido.id, 'aprovar')).status, 200);
  assert.equal((await ctx.entregas(ctx.ana.cookie)).mensagens.length, 1);
  // A recusa não avisa.
  const outro = (await ctx.pedir(ctx.ana.cookie, [{ id: 'core_gear:agent', qtd: 1 }])).json.pedido;
  assert.equal((await ctx.acao(ctx.mestre, outro.id, 'recusar', { motivo: 'Não agora' })).status, 200);
  assert.equal((await ctx.entregas(ctx.ana.cookie)).mensagens.length, 1);
  // A contraproposta aceita avisa, pelo balcão do primeiro item (o Agent: o fixer, sem ninguém dito).
  const terceiro = (await ctx.pedir(ctx.ana.cookie, [{ id: 'core_gear:agent', qtd: 1 }])).json.pedido;
  assert.equal((await ctx.acao(ctx.mestre, terceiro.id, 'ajustar', { precos: { [terceiro.itens[0].uid]: 1 } })).status, 200);
  assert.equal((await ctx.acao(ctx.ana.cookie, terceiro.id, 'aceitar')).status, 200);
  const depois = await ctx.entregas(ctx.ana.cookie);
  assert.equal(depois.mensagens.length, 2);
  assert.equal(depois.mensagens[1].autor.nome, 'O fixer');
  assert.match(depois.mensagens[1].texto, /seu pedido saiu: Agent \(1eb\)/);
  // O presente do mestre não avisa (o mestre já sabe que deu).
  assert.equal((await ctx.pedir(ctx.mestre, [{ id: 'core_gear:agent', qtd: 1 }], { presente: true })).status, 201);
  assert.equal((await ctx.entregas(ctx.ana.cookie)).mensagens.length, 2);
  // O aprovado sozinho (até Premium) avisa.
  await ctx.regras({ autoAprovar: true });
  const sozinho = await ctx.pedir(ctx.ana.cookie, [{ id: 'mods-armas:bipe', qtd: 1 }]);
  assert.equal(sozinho.json.pedido.status, 'aprovado');
  const comAuto = await ctx.entregas(ctx.ana.cookie);
  assert.equal(comAuto.mensagens.length, 3);
  assert.equal(comAuto.mensagens[2].autor.nome, 'Cassius');
  // Com o aviso desligado, nada.
  await ctx.regras({ avisarNetwire: false });
  const quieto = (await ctx.pedir(ctx.ana.cookie, [{ id: 'core_gear:medscanner', qtd: 1 }])).json.pedido;
  assert.equal((await ctx.acao(ctx.mestre, quieto.id, 'aprovar')).status, 200);
  assert.equal((await ctx.entregas(ctx.ana.cookie)).mensagens.length, 3);
});
