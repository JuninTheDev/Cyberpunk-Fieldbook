// A troca pela wiki entre as sessões (o C126, api-trocas.js): o dono propõe, o outro muda o lado dele e aceita, a versão
// velha é recusada (409), cada um só vê as ofertas, o item oferecido fica reservado (noutra troca e na fila do
// inventário), o Foundry do mestre lê as prontas e responde, e a mesa aberta manda trocar pelo Foundry.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

const raiz = path.join(__dirname, '..', '..');
const catalogo = JSON.parse(fs.readFileSync(path.join(raiz, 'foundry-sistema', 'dados', 'catalogo.json'), 'utf8')).itens;
const regrasDaGrade = () => import(pathToFileURL(path.join(raiz, 'foundry-sistema', 'scripts', 'compartilhado', 'regras-grade.mjs')).href);

async function criarJogador(servidor, mestre, nome, campanhas) {
  const resposta = await servidor.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome, ...(campanhas ? { campanhas } : {}) } });
  assert.equal(resposta.status, 201);
  const login = await servidor.pedir('/api/entrar', { method: 'POST', body: { codigo: resposta.json.conta.codigo } });
  return { cookie: servidor.cookieDe(login), conta: resposta.json.conta };
}

// Um personagem do jogador na mesa do Foundry 14: o vínculo e a ficha da mesa com os itens (id, catálogo, quantidade) e o
// dinheiro. extras: as linhas sem a regra da grade (o cyberware instalado).
async function naMesa(servidor, mestre, jogador, nome, { itens, dinheiro, extras = [], campanha }) {
  const regras = await regrasDaGrade();
  const criado = await servidor.pedir('/api/personagens', { method: 'POST', cookie: jogador.cookie, body: { nome, ...(campanha ? { campanha } : {}) } });
  assert.equal(criado.status, 201, criado.text);
  const id = criado.json.personagem.id;
  assert.equal((await servidor.pedir(`/api/personagens/${id}/foundry`, { method: 'PUT', cookie: mestre, body: { ator: `ator-${id}`, nomeAtor: nome, geracao: 14 } })).status, 200);
  const linhas = itens.map(([idDoItem, cat, qtd = 1], i) => {
    const item = { catalogo: cat, ...catalogo[cat] };
    return { id: idDoItem, nome: item.name, qtd, grade: { lugar: 'mochila', x: i, y: 0, rev: 1 }, tamanho: regras.tamanhoDoItem(item), regra: regras.regraDoItem(item) };
  });
  const lugares = regras.lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'G' });
  const ficha = { ator: `ator-${id}`, geracao: 14, quando: new Date().toISOString(), stats: { BODY: 6 }, dinheiro, lugares, itens: [...linhas, ...extras] };
  assert.equal((await servidor.pedir(`/api/personagens/${id}/mesa`, { method: 'PUT', cookie: mestre, body: ficha })).status, 200);
  return id;
}

async function mesaDeTres(t, opcoes) {
  const servidor = criarServidorIsolado(t, opcoes);
  const mestre = await servidor.entrarComoMestre();
  const ana = await criarJogador(servidor, mestre, 'Ana');
  const bia = await criarJogador(servidor, mestre, 'Bia');
  const caio = await criarJogador(servidor, mestre, 'Caio');
  const ricky = await naMesa(servidor, mestre, ana, 'Ricky', {
    dinheiro: 100, itens: [['faca', 'core_weapons:light-melee'], ['agent', 'core_gear:agent'], ['balas', 'core_ammo:heavy-pistol-basic', 30]],
    extras: [{ id: 'braco', nome: 'Cyberarm', tipo: 'cyberware', qtd: 1, instalado: true }]
  });
  const kai = await naMesa(servidor, mestre, bia, 'Kai', { dinheiro: 40, itens: [['escopeta', 'core_weapons:shotgun'], ['pistola', 'core_weapons:heavy-pistol']] });
  const ze = await naMesa(servidor, mestre, caio, 'Zé', { dinheiro: 10, itens: [['agent-ze', 'core_gear:agent']] });
  const pedir = (url, cookie, method = 'GET', body) => servidor.pedir(url, { method, cookie, body });
  return { servidor, mestre, ana, bia, caio, ricky, kai, ze, pedir };
}

test('C126: a troca pela wiki: o dono propõe, o outro muda o lado dele e aceita (a versão velha, 409); cada um só vê as ofertas; o item fica reservado; o Foundry do mestre lê a pronta e responde', async t => {
  const { servidor, mestre, ana, bia, caio, ricky, kai, ze, pedir } = await mesaDeTres(t);
  // Ana propõe: a faca e 50eb, com o recado. Fica aceita do lado dela.
  let r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { itens: [{ id: 'faca', quantidade: 1 }], eb: 50 }, recado: 'Quero a escopeta.' });
  assert.equal(r.status, 201, r.text);
  const id = r.json.troca.id;
  assert.deepEqual([r.json.troca.estado, r.json.troca.versao, r.json.troca.meuLado, r.json.troca.lados.a.aceitou, r.json.troca.lados.b.aceitou], ['aberta', 0, 'a', true, false]);
  assert.deepEqual(r.json.troca.lados.a.oferta, { itens: [{ id: 'faca', nome: 'Light Melee', quantidade: 1 }], eb: 50 });
  assert.equal(r.json.troca.recado, 'Quero a escopeta.');
  // Bia vê a proposta pelo lado b, só com a oferta: nada do resto do inventário do Ricky, nem o dinheiro dele.
  r = await pedir('/api/trocas', bia.cookie);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.trocas.map(troca => [troca.id, troca.meuLado, troca.lados.a.nome, troca.lados.b.nome]), [[id, 'b', 'Ricky', 'Kai']]);
  assert.ok(!/Agent|Heavy Pistol \(Basic\)|Cyberarm|"dinheiro"/.test(r.text), r.text);
  // Caio não está na troca: não vê nem mexe; o visitante, nem isso.
  assert.deepEqual((await pedir('/api/trocas', caio.cookie)).json.trocas, []);
  for (const [url, method] of [[`/api/trocas/${id}`, 'GET'], [`/api/trocas/${id}/aceitar`, 'POST'], [`/api/trocas/${id}/cancelar`, 'POST']]) {
    assert.equal((await pedir(url, caio.cookie, method, method === 'POST' ? { versao: 0 } : undefined)).status, 404);
  }
  assert.equal((await pedir('/api/trocas')).status, 401);
  // Bia põe a escopeta no lado dela (com a versão que via): a versão sobe, o lado dela fica aceito e o da Ana, solto.
  r = await pedir(`/api/trocas/${id}`, bia.cookie, 'PUT', { oferta: { itens: [{ id: 'escopeta', quantidade: 1 }] }, versao: 0 });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.troca.versao, r.json.troca.lados.a.aceitou, r.json.troca.lados.b.aceitou, r.json.troca.lados.b.oferta.itens[0].nome], [1, false, true, 'Shotgun']);
  // A versão velha não vale: nem mudar, nem aceitar.
  r = await pedir(`/api/trocas/${id}`, bia.cookie, 'PUT', { oferta: { itens: [{ id: 'pistola', quantidade: 1 }] }, versao: 0 });
  assert.deepEqual([r.status, r.json.erro, r.json.troca.versao], [409, 'A troca mudou enquanto você mexia: confira de novo.', 1]);
  r = await pedir(`/api/trocas/${id}/aceitar`, ana.cookie, 'POST', { versao: 0 });
  assert.deepEqual([r.status, r.json.erro], [409, 'A troca mudou: confira de novo antes de aceitar.']);
  // Ana muda o lado de outra pessoa? Não: cada um mexe só no seu. O mestre não propõe.
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: kai, para: ze, oferta: { eb: 1 } });
  assert.deepEqual([r.status, r.json.erro], [403, 'Proponha do seu personagem.']);
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: ricky, oferta: { eb: 1 } });
  assert.equal(r.status, 404);
  assert.equal((await pedir('/api/trocas', mestre, 'POST', { de: ricky, para: kai, oferta: { eb: 1 } })).status, 403);
  // O item reservado: a faca não entra noutra troca, e a fila do inventário não a mexe; os eb prometidos contam.
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: ze, oferta: { itens: [{ id: 'faca', quantidade: 1 }] } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Light Melee já está noutra troca.']);
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: ze, oferta: { eb: 60 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Ricky tem 100eb, e 50eb já estão prometidos noutra troca.']);
  r = await pedir(`/api/personagens/${ricky}/inventario/ops`, ana.cookie, 'POST', { tipo: 'mover', item: 'faca', para: { lugar: 'mochila', x: 5, y: 5 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Light Melee está numa troca na wiki: ele fica como está até a troca acabar.']);
  // A conferência com a ficha da mesa: o item que não existe, a quantidade, o cyberware instalado, o dinheiro, nada.
  for (const [oferta, erro] of [
    [{ itens: [{ id: 'sumiu', quantidade: 1 }] }, 'Um item não está mais com Ricky.'],
    [{ itens: [{ id: 'balas', quantidade: 31 }] }, 'Heavy Pistol (Basic): escolha uma quantidade entre 1 e 30.'],
    [{ itens: [{ id: 'braco', quantidade: 1 }] }, 'Cyberarm: cyberware instalado não se troca. Peça ao ripperdoc para tirar antes.'],
    [{ eb: 101 }, 'Ricky tem 100eb; a oferta pede 101eb.'],
    [{ eb: -5 }, 'Os eurodólares precisam ser um número inteiro, sem sinal.']
  ]) {
    r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: ze, oferta });
    assert.deepEqual([r.status, r.json.erro], [409, erro]);
  }
  assert.equal((await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: ze, oferta: {} })).status, 400);
  // Ana aceita a versão de agora: a troca fica pronta e espera a mesa; ninguém muda mais.
  r = await pedir(`/api/trocas/${id}/aceitar`, ana.cookie, 'POST', { versao: 1 });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.troca.estado, r.json.troca.lados.a.aceitou, r.json.troca.lados.b.aceitou], ['pronta', true, true]);
  r = await pedir(`/api/trocas/${id}`, bia.cookie, 'PUT', { oferta: { itens: [] }, versao: 1 });
  assert.deepEqual([r.status, r.json.erro], [409, 'Os dois já aceitaram: a troca espera a mesa.']);
  // O Foundry do mestre: as prontas da campanha, com o vínculo dos dois; o jogador não lê.
  assert.equal((await pedir('/api/trocas/pendentes', bia.cookie)).status, 403);
  r = await pedir('/api/trocas/pendentes', mestre);
  assert.deepEqual(r.json.trocas.map(troca => [troca.id, troca.personagens.a.foundry14.ator, troca.personagens.b.foundry14.ator, troca.lados.a.oferta.eb]), [[id, `ator-${ricky}`, `ator-${kai}`, 50]]);
  assert.equal((await pedir('/api/trocas/pendentes?campanha=nao-existe', mestre)).status, 404);
  // A resposta: só o mestre; feita, com o recibo; a mesma de novo não muda nada; a outra, 409.
  assert.equal((await pedir(`/api/trocas/${id}/feita`, bia.cookie, 'POST', {})).status, 403);
  r = await pedir(`/api/trocas/${id}/feita`, mestre, 'POST', { recibo: 'ABC123' });
  assert.deepEqual([r.status, r.json.troca.estado, r.json.troca.recibo], [200, 'concluida', 'ABC123']);
  assert.equal((await pedir(`/api/trocas/${id}/feita`, mestre, 'POST', { recibo: 'ABC123' })).status, 200);
  assert.equal((await pedir(`/api/trocas/${id}/recusada`, mestre, 'POST', { motivo: 'x' })).status, 409);
  assert.deepEqual((await pedir('/api/trocas/pendentes', mestre)).json.trocas, []);
  // Feita, a faca está livre de novo (a ficha da mesa nova virá do Foundry).
  r = await pedir(`/api/personagens/${ricky}/inventario/ops`, ana.cookie, 'POST', { tipo: 'mover', item: 'faca', para: { lugar: 'mochila', x: 5, y: 5 } });
  assert.notEqual(r.status === 409 && /numa troca/.test(r.json.erro), true);
  assert.ok(servidor);
});

test('C126: recusar, retirar e o mestre cancelar (com a frase); a mesa recusa com o motivo; a proposta sem resposta sai em 7 dias', async t => {
  const { servidor, mestre, ana, bia, ricky, kai, ze, pedir } = await mesaDeTres(t);
  // Bia recusa, com a frase; depois não se aceita nem muda.
  let r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { eb: 10 } });
  const primeira = r.json.troca.id;
  r = await pedir(`/api/trocas/${primeira}/cancelar`, bia.cookie, 'POST', { motivo: 'Não, valeu.' });
  assert.deepEqual([r.status, r.json.troca.estado, r.json.troca.motivo], [200, 'cancelada', 'Kai recusou a proposta. Não, valeu.']);
  assert.deepEqual([(await pedir(`/api/trocas/${primeira}/aceitar`, bia.cookie, 'POST', { versao: 0 })).json.erro], ['A troca já terminou.']);
  assert.equal((await pedir(`/api/trocas/${primeira}/cancelar`, ana.cookie, 'POST', {})).status, 409);
  // Ana retira a dela; o mestre cancela outra (também a pronta, antes da mesa).
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { itens: [{ id: 'agent', quantidade: 1 }] } });
  r = await pedir(`/api/trocas/${r.json.troca.id}/cancelar`, ana.cookie, 'POST', {});
  assert.deepEqual([r.json.troca.estado, r.json.troca.motivo], ['cancelada', 'Ricky retirou a proposta.']);
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: ze, oferta: { itens: [{ id: 'agent', quantidade: 1 }] } });
  const paraZe = r.json.troca.id;
  r = await pedir(`/api/trocas/${paraZe}/cancelar`, mestre, 'POST', { motivo: 'Combinem na sessão.' });
  assert.deepEqual([r.json.troca.estado, r.json.troca.motivo, r.json.troca.meuLado], ['cancelada', 'O mestre cancelou a troca. Combinem na sessão.', null]);
  // A mesa recusa a pronta, com o motivo do Foundry.
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { eb: 5 } });
  const pronta = r.json.troca.id;
  r = await pedir(`/api/trocas/${pronta}/aceitar`, bia.cookie, 'POST', { versao: 0 });
  assert.equal(r.json.troca.estado, 'pronta');
  r = await pedir(`/api/trocas/${pronta}/recusada`, mestre, 'POST', { motivo: 'Ricky tem 0eb; a oferta pede 5eb.' });
  assert.deepEqual([r.json.troca.estado, r.json.troca.motivo], ['cancelada', 'A mesa recusou: Ricky tem 0eb; a oferta pede 5eb.']);
  // O mestre vê as da campanha; com ?personagem=, as de um.
  assert.equal((await pedir('/api/trocas', mestre)).json.trocas.length, 4);
  assert.equal((await pedir(`/api/trocas?personagem=${ze}`, mestre)).json.trocas.length, 1);
  // Sem resposta em 7 dias: a proposta sai (com o motivo), e o item reservado fica livre.
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { itens: [{ id: 'faca', quantidade: 1 }] } });
  const velha = r.json.troca.id;
  const arquivo = path.join(servidor.dados, 'personagens', 'trocas', 'trocas.json');
  const dados = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  dados.trocas.find(troca => troca.id === velha).atualizada = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  fs.writeFileSync(arquivo, JSON.stringify(dados));
  r = await pedir(`/api/trocas/${velha}`, bia.cookie);
  assert.deepEqual([r.json.troca.estado, r.json.troca.motivo], ['cancelada', 'Ninguém respondeu em 7 dias.']);
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: ze, oferta: { itens: [{ id: 'faca', quantidade: 1 }] } });
  assert.equal(r.status, 201, r.text);
});

test('C126: com a mesa da campanha aberta, a troca é no Foundry (propor, mudar e aceitar; desistir vale)', async t => {
  const { mestre, ana, bia, ricky, kai, pedir, servidor } = await mesaDeTres(t, { env: { FOUNDRY_STATUS: 'http://mesa.teste/api/status' }, fetch: async () => ({ json: async () => ({ active: true, world: 'mundo-teste', users: 2, version: '14' }) }) });
  // O mundo aberto não é de campanha nenhuma: na dúvida, trava (como o inventário).
  let r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { eb: 10 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'A mesa está aberta: troque pelo Foundry.']);
  // A proposta de antes da sessão: com a mesa aberta, não muda nem é aceita; desistir vale.
  const agora = new Date().toISOString();
  const lado = (ator, nome, eb, travou) => ({ ator, nome, oferta: { itens: [], eb }, travou, fechou: null });
  const antes = { id: 'deantes01', versao: 0, estado: 'aberta', criador: 'Ana', criada: agora, atualizada: agora, origem: 'wiki', recado: '', motivo: '', lados: { a: lado(ricky, 'Ricky', 10, 0), b: lado(kai, 'Kai', 0, null) } };
  antes.campanha = JSON.parse(fs.readFileSync(path.join(servidor.dados, 'personagens', `${ricky}.json`), 'utf8')).campanha;
  fs.mkdirSync(path.join(servidor.dados, 'personagens', 'trocas'), { recursive: true });
  fs.writeFileSync(path.join(servidor.dados, 'personagens', 'trocas', 'trocas.json'), JSON.stringify({ trocas: [antes] }));
  r = await pedir('/api/trocas/deantes01', bia.cookie, 'PUT', { oferta: { eb: 1 }, versao: 0 });
  assert.deepEqual([r.status, r.json.erro], [409, 'A mesa está aberta: troque pelo Foundry.']);
  r = await pedir('/api/trocas/deantes01/aceitar', bia.cookie, 'POST', { versao: 0 });
  assert.deepEqual([r.status, r.json.erro], [409, 'A mesa está aberta: troque pelo Foundry.']);
  r = await pedir('/api/trocas/deantes01/cancelar', bia.cookie, 'POST', {});
  assert.deepEqual([r.status, r.json.troca.estado], [200, 'cancelada']);
  // A pronta é do Foundry com a mesa aberta: nem o jogador nem o mestre a cancelam pela wiki.
  const pronta = { ...antes, id: 'pronta001', estado: 'pronta', lados: { a: lado(ricky, 'Ricky', 10, 0), b: lado(kai, 'Kai', 0, 0) } };
  fs.writeFileSync(path.join(servidor.dados, 'personagens', 'trocas', 'trocas.json'), JSON.stringify({ trocas: [pronta] }));
  for (const quem of [ana.cookie, mestre]) {
    r = await pedir('/api/trocas/pronta001/cancelar', quem, 'POST', {});
    assert.deepEqual([r.status, r.json.erro, r.json.troca.estado], [409, 'A mesa está aberta: o Foundry está fazendo esta troca (o mestre a recusa no Balcão).', 'pronta']);
  }
});

test('C126: quem troca pela wiki: o mestre não propõe; a proposta repetida muda a que existe; quem não está na mesa do 14 e o personagem de outra campanha ficam de fora; as pendentes são da campanha pedida', async t => {
  const { servidor, mestre, ana, bia, caio, ricky, kai, pedir } = await mesaDeTres(t);
  const base = (await pedir(`/api/personagens/${ricky}`, mestre)).json.personagem.campanha;
  const outra = (await pedir('/api/campanhas', mestre, 'POST', { nome: 'Outra mesa' })).json.campanha.id;
  let r = await pedir('/api/trocas', mestre, 'POST', { de: ricky, para: kai, oferta: { eb: 1 } });
  assert.deepEqual([r.status, r.json.erro], [403, 'Os jogadores propõem as trocas: o mestre vê e cancela.']);
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { eb: 1 } });
  assert.equal(r.status, 201, r.text);
  const id = r.json.troca.id;
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { eb: 2 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Você já tem uma proposta aberta para Kai: mude a que existe.']);
  // Quem ainda não foi importado no Foundry 14 não troca pela wiki.
  const novato = (await pedir('/api/personagens', caio.cookie, 'POST', { nome: 'Novato' })).json.personagem.id;
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: novato, oferta: { eb: 1 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Novato ainda não está na mesa do Foundry 14: a troca pela wiki vem depois da importação.']);
  // A outra campanha: a Duda joga nas duas; a Eva, só na outra.
  const duda = await criarJogador(servidor, mestre, 'Duda', [base, outra]);
  const eva = await criarJogador(servidor, mestre, 'Eva', [outra]);
  const dida = await naMesa(servidor, mestre, duda, 'Dida', { dinheiro: 10, itens: [], campanha: base });
  const evinha = await naMesa(servidor, mestre, eva, 'Evinha', { dinheiro: 10, itens: [] });
  assert.deepEqual([(await pedir(`/api/personagens/${dida}`, mestre)).json.personagem.campanha, (await pedir(`/api/personagens/${evinha}`, mestre)).json.personagem.campanha], [base, outra]);
  r = await pedir('/api/trocas', duda.cookie, 'POST', { de: dida, para: evinha, oferta: { eb: 1 } });
  assert.deepEqual([r.status, r.json.erro], [409, 'Os dois personagens precisam ser da mesma campanha.']);
  // Kai aceita: a pronta é da campanha de base, não da outra.
  r = await pedir(`/api/trocas/${id}/aceitar`, bia.cookie, 'POST', { versao: 0 });
  assert.deepEqual([r.status, r.json.troca.estado], [200, 'pronta']);
  assert.deepEqual((await pedir(`/api/trocas/pendentes?campanha=${base}`, mestre)).json.trocas.map(troca => troca.id), [id]);
  assert.deepEqual((await pedir(`/api/trocas/pendentes?campanha=${outra}`, mestre)).json.trocas, []);
});

// A ficha aberta (o SSE de /api/personagens/:id/eventos): os nomes dos avisos que chegam. fechar() solta a conexão.
function ouvirFicha(servidor, id, cookie) {
  const { EventEmitter } = require('node:events');
  const avisos = [];
  const request = Object.assign(new EventEmitter(), { url: `/api/personagens/${id}/eventos`, method: 'GET', headers: { cookie }, socket: { remoteAddress: '127.0.0.1' } });
  const response = {
    headersSent: false,
    writeHead(status) { this.status = status; this.headersSent = true; return this; },
    write(texto) { for (const [, nome] of String(texto).matchAll(/^event: (\w+)$/gm)) avisos.push(nome); return true; },
    end() {}
  };
  servidor.atender(request, response);
  assert.equal(response.status, 200);
  return { avisos, fechar: () => request.emit('close') };
}

test('C127: a aba Trocas: os colegas da campanha na mesa do 14 (só o nome); a ficha aberta dos dois lados ouve cada mudança da troca, e a de fora não', async t => {
  const { servidor, mestre, ana, bia, caio, ricky, kai, ze, pedir } = await mesaDeTres(t);
  // Os colegas do Ricky: os personagens dos outros jogadores da campanha que estão na mesa, em ordem de nome. Fica de fora o
  // que não foi importado, o outro personagem da própria Ana e o da outra campanha.
  await pedir('/api/personagens', caio.cookie, 'POST', { nome: 'Novato' });
  await naMesa(servidor, mestre, ana, 'Reserva', { dinheiro: 0, itens: [['agent-reserva', 'core_gear:agent']] });
  const outra = (await pedir('/api/campanhas', mestre, 'POST', { nome: 'Outra mesa' })).json.campanha.id;
  const eva = await criarJogador(servidor, mestre, 'Eva', [outra]);
  await naMesa(servidor, mestre, eva, 'Evinha', { dinheiro: 10, itens: [['agent-eva', 'core_gear:agent']] });
  let r = await pedir(`/api/trocas/colegas?personagem=${ricky}`, ana.cookie);
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { colegas: [{ id: kai, nome: 'Kai' }, { id: ze, nome: 'Zé' }], naMesa: true });
  assert.ok(!/dinheiro|itens|mesa"/.test(r.text), r.text);
  // O mestre vê os de qualquer personagem; o jogador, só os do dele; o visitante, nada.
  assert.deepEqual((await pedir(`/api/trocas/colegas?personagem=${kai}`, mestre)).json.colegas.map(colega => colega.nome), ['Reserva', 'Ricky', 'Zé']);
  assert.equal((await pedir(`/api/trocas/colegas?personagem=${ricky}`, bia.cookie)).status, 404);
  assert.equal((await pedir(`/api/trocas/colegas?personagem=../x`, ana.cookie)).status, 404);
  assert.equal((await pedir(`/api/trocas/colegas?personagem=${ricky}`)).status, 401);
  assert.equal((await pedir(`/api/trocas/colegas?personagem=${ricky}`, ana.cookie, 'POST', {})).status, 405);
  // O personagem que ainda não está na mesa: a lista vem, com naMesa falso (a aba avisa que a troca espera a importação).
  const solto = (await pedir('/api/personagens', ana.cookie, 'POST', { nome: 'Solto' })).json.personagem.id;
  assert.equal((await pedir(`/api/trocas/colegas?personagem=${solto}`, ana.cookie)).json.naMesa, false);

  // A ficha aberta: a de cada lado ouve a troca; a do Zé, não. O que falha (409) não avisa.
  const fichas = { ricky: ouvirFicha(servidor, ricky, ana.cookie), kai: ouvirFicha(servidor, kai, bia.cookie), ze: ouvirFicha(servidor, ze, caio.cookie) };
  t.after(() => Object.values(fichas).forEach(ficha => ficha.fechar()));
  const contar = () => Object.fromEntries(Object.entries(fichas).map(([nome, ficha]) => [nome, ficha.avisos.filter(aviso => aviso === 'troca').length]));
  r = await pedir('/api/trocas', ana.cookie, 'POST', { de: ricky, para: kai, oferta: { eb: 5 } });
  assert.equal(r.status, 201, r.text);
  const id = r.json.troca.id;
  assert.deepEqual(contar(), { ricky: 1, kai: 1, ze: 0 });
  assert.equal((await pedir(`/api/trocas/${id}`, bia.cookie, 'PUT', { oferta: { eb: 1 }, versao: 7 })).status, 409);
  assert.deepEqual(contar(), { ricky: 1, kai: 1, ze: 0 });
  assert.equal((await pedir(`/api/trocas/${id}`, bia.cookie, 'PUT', { oferta: { eb: 1 }, versao: 0 })).status, 200);
  assert.deepEqual(contar(), { ricky: 2, kai: 2, ze: 0 });
  assert.equal((await pedir(`/api/trocas/${id}/aceitar`, ana.cookie, 'POST', { versao: 1 })).status, 200);
  assert.deepEqual(contar(), { ricky: 3, kai: 3, ze: 0 });
  // A pronta: o Foundry do mestre responde, e as duas fichas ficam sabendo.
  assert.equal((await pedir(`/api/trocas/${id}/feita`, mestre, 'POST', { recibo: 'T-1' })).status, 200);
  assert.deepEqual(contar(), { ricky: 4, kai: 4, ze: 0 });
  // Recusar também avisa.
  r = await pedir('/api/trocas', caio.cookie, 'POST', { de: ze, para: kai, oferta: { eb: 1 } });
  assert.deepEqual(contar(), { ricky: 4, kai: 5, ze: 1 });
  assert.equal((await pedir(`/api/trocas/${r.json.troca.id}/cancelar`, bia.cookie, 'POST', { motivo: 'Agora não.' })).status, 200);
  assert.deepEqual(contar(), { ricky: 4, kai: 6, ze: 2 });
});
