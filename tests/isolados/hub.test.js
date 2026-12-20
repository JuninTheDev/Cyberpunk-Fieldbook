// O hub das campanhas e o das mesas (hub.js, pedido de 2026-12-20) pela API: o /api/hub, o /api/mesa/resumo e o
// /api/mesa/sair, com o server.js de verdade. O que cada um vê: o jogador só as campanhas dele, pelo id público e pelo
// nome para os jogadores (o Protocolo Morana aparece como "Night City, 2077"), e só a mesa com a chave na wiki; o mestre,
// todas, sem os códigos. Sair da mesa fecha as abas de quem saiu, e só o mestre tira outra pessoa.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { criarServidorIsolado } = require('../lib/servidor-isolado');

const publico = id => crypto.createHash('sha1').update(`fieldbook-campanha:${id}`).digest('hex').slice(0, 12);
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

async function montar(t) {
  const s = criarServidorIsolado(t);
  const mestre = await s.entrarComoMestre();
  const nova = await s.pedir('/api/campanhas', { method: 'POST', cookie: mestre, body: { nome: 'Escória', nomeJogadores: '', cor: '#ff3864' } });
  assert.equal(nova.status, 201, nova.text);
  const escoria = nova.json.campanha.id;
  const jogador = async (nome, campanhas) => {
    const { conta } = (await s.pedir('/api/contas', { method: 'POST', cookie: mestre, body: { nome, campanhas } })).json;
    const cookie = s.cookieDe(await s.pedir('/api/entrar', { method: 'POST', body: { codigo: conta.codigo }, headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' } }));
    return { id: conta.id, codigo: conta.codigo, cookie };
  };
  const ana = await jogador('Ana', ['morana', escoria]);
  const bia = await jogador('Bia', [escoria]);
  const caio = await jogador('Caio', ['morana']);
  const conexoes = [];
  t.after(() => conexoes.forEach(conexao => conexao.fechar()));
  const ouvir = (campanha, cookie) => { const conexao = s.ouvir(`/api/mesa/eventos?campanha=${campanha}`, { cookie }); conexoes.push(conexao); return conexao; };
  return { ...s, mestre, escoria, ana, bia, caio, ouvir };
}

test('/api/hub: o jogador vê só as campanhas dele, pelo id público e pelo nome para os jogadores, com o grupo e a conta', async t => {
  const s = await montar(t);
  assert.equal((await s.pedir('/api/hub')).status, 401, 'o visitante não tem hub');
  assert.equal((await s.pedir('/api/hub', { method: 'POST', cookie: s.ana.cookie, body: {} })).status, 405);
  const criado = await s.pedir('/api/personagens', { method: 'POST', cookie: s.mestre, body: { nome: 'Rook', dono: s.ana.id, campanha: s.escoria } });
  assert.equal(criado.status, 201, criado.text);

  const daAna = await s.pedir('/api/hub', { cookie: s.ana.cookie });
  assert.equal(daAna.status, 200, daAna.text);
  assert.doesNotMatch(daAna.text, /morana/i, 'nem o id nem o nome do Protocolo Morana chegam ao jogador');
  assert.doesNotMatch(daAna.text, /NC-[A-Z0-9]{4}/, 'nenhum código');
  const { campanhas, conta } = daAna.json;
  assert.deepEqual(campanhas.map(item => item.id).sort(), [publico('morana'), publico(s.escoria)].sort());
  const night = campanhas.find(item => item.id === publico('morana'));
  const esc = campanhas.find(item => item.id === publico(s.escoria));
  assert.equal(night.nome, 'Night City, 2077');
  assert.equal(esc.nome, 'Escória');
  assert.deepEqual(night.grupo, [{ nome: 'Ana', eu: true }, { nome: 'Caio', eu: false }]);
  assert.deepEqual(esc.grupo, [{ nome: 'Ana', eu: true }, { nome: 'Bia', eu: false }]);
  assert.equal(esc.meus, 1);
  assert.equal(night.meus, 0);
  assert.equal(esc.mesa, 'foundry');
  assert.ok(!('mundo' in esc) && !('jogadores' in esc) && !('personagens' in esc), 'o mundo e as contagens são do mestre');
  assert.equal(conta.nome, 'Ana');
  assert.equal(conta.aparelhos.length, 1);
  assert.equal(conta.esteAparelho, 'Windows · Chrome');

  const daBia = await s.pedir('/api/hub', { cookie: s.bia.cookie });
  assert.deepEqual(daBia.json.campanhas.map(item => item.id), [publico(s.escoria)], 'a Bia não fica sabendo da outra campanha');
  assert.doesNotMatch(daBia.text, /Caio|Night City, 2077/);
});

test('/api/hub do mestre: todas as campanhas, com os jogadores e as contas (sem os códigos)', async t => {
  const s = await montar(t);
  const { json, text } = await s.pedir('/api/hub', { cookie: s.mestre });
  assert.equal(json.papel, 'mestre');
  assert.doesNotMatch(text, /NC-[A-Z0-9]{4}/, 'o hub não mostra os códigos (ficam em Personagens e códigos)');
  assert.deepEqual(json.campanhas.map(item => item.id), ['morana', s.escoria]);
  const morana = json.campanhas[0];
  assert.equal(morana.nome, 'Protocolo Morana');
  assert.equal(morana.nomeJogadores, 'Night City, 2077');
  assert.deepEqual(morana.jogadores.map(item => item.nome), ['Ana', 'Caio']);
  assert.deepEqual(json.campanhas[1].jogadores.map(item => item.nome), ['Ana', 'Bia']);
  assert.deepEqual(json.contas.map(item => [item.nome, item.campanhas]), [['Ana', ['morana', s.escoria]], ['Bia', [s.escoria]], ['Caio', ['morana']]]);
  // Pôr a Caio na Escória pelo hub (o PUT das contas de sempre) aparece no hub dela.
  assert.equal((await s.pedir(`/api/contas/${s.caio.id}`, { method: 'PUT', cookie: s.mestre, body: { campanhas: ['morana', s.escoria] } })).status, 200);
  const daCaio = await s.pedir('/api/hub', { cookie: s.caio.cookie });
  assert.equal(daCaio.json.campanhas.length, 2);
});

test('/api/mesa/resumo: quem está, a cena e as cenas só para o mestre; o jogador só vê a mesa com a chave na wiki', async t => {
  const s = await montar(t);
  assert.equal((await s.pedir(`/api/campanhas/${s.escoria}`, { method: 'PUT', cookie: s.mestre, body: { mesa: 'wiki' } })).status, 200);
  s.ouvir(publico(s.escoria), s.ana.cookie);
  s.ouvir(s.escoria, s.mestre);
  // O mestre prepara a mesa do Protocolo Morana, que ainda é no Foundry.
  s.ouvir('morana', s.mestre);
  await esperar(50);

  const daAna = await s.pedir(`/api/mesa/resumo?campanha=${publico(s.escoria)}`, { cookie: s.ana.cookie });
  assert.equal(daAna.status, 200, daAna.text);
  assert.equal(daAna.json.ligada, true);
  assert.deepEqual(daAna.json.pessoas.map(pessoa => [pessoa.nome, pessoa.eu]), [['Ana', true], ['Mestre', false]]);
  assert.ok(daAna.json.pessoas.every(pessoa => !('conta' in pessoa)), 'o jogador não recebe o id da conta dos outros');
  assert.ok(!('cenas' in daAna.json), 'a lista das cenas é do mestre');
  assert.equal((await s.pedir(`/api/mesa/resumo?campanha=${publico(s.escoria)}`, { cookie: s.caio.cookie })).status, 404, 'de campanha que não é sua, não encontrada');

  const naFoundry = await s.pedir(`/api/mesa/resumo?campanha=${publico('morana')}`, { cookie: s.caio.cookie });
  assert.deepEqual(naFoundry.json, { ligada: false, pessoas: [], cena: null, combate: null }, 'o mestre preparando a mesa do Foundry não aparece');

  const doMestre = await s.pedir(`/api/mesa/resumo?campanha=${s.escoria}`, { cookie: s.mestre });
  assert.deepEqual(doMestre.json.cenas, []);
  assert.equal(doMestre.json.pessoas.find(pessoa => pessoa.nome === 'Ana').conta, s.ana.id);
});

test('/api/mesa/sair: sair fecha as abas de quem saiu, e só o mestre tira outra pessoa', async t => {
  const s = await montar(t);
  await s.pedir(`/api/campanhas/${s.escoria}`, { method: 'PUT', cookie: s.mestre, body: { mesa: 'wiki' } });
  const sala = `/api/mesa/sair?campanha=${publico(s.escoria)}`;
  const daAna = s.ouvir(publico(s.escoria), s.ana.cookie);
  const daBia = s.ouvir(publico(s.escoria), s.bia.cookie);
  await esperar(50);

  const recusado = await s.pedir(sala, { method: 'POST', cookie: s.bia.cookie, body: { conta: s.ana.id } });
  assert.equal(recusado.status, 403, 'o jogador não tira outra pessoa');
  assert.doesNotMatch(daAna.texto(), /event: saida/);

  const saiu = await s.pedir(sala, { method: 'POST', cookie: s.ana.cookie, body: {} });
  assert.deepEqual(saiu.json, { ok: true, abas: 1 });
  assert.match(daAna.texto(), /event: saida\ndata: \{"porMestre":false\}/);
  assert.ok(daAna.response.writableEnded, 'a aba da Ana fechou');
  const resumo = await s.pedir(`/api/mesa/resumo?campanha=${publico(s.escoria)}`, { cookie: s.bia.cookie });
  assert.deepEqual(resumo.json.pessoas.map(pessoa => pessoa.nome), ['Bia']);
  assert.deepEqual((await s.pedir(sala, { method: 'POST', cookie: s.ana.cookie, body: {} })).json, { ok: true, abas: 0 }, 'sair de novo não quebra');

  const tirou = await s.pedir(`/api/mesa/sair?campanha=${s.escoria}`, { method: 'POST', cookie: s.mestre, body: { conta: s.bia.id } });
  assert.deepEqual(tirou.json, { ok: true, abas: 1 });
  assert.match(daBia.texto(), /event: saida\ndata: \{"porMestre":true\}/);
  assert.equal((await s.pedir(sala, { method: 'POST', cookie: s.caio.cookie, body: {} })).status, 404, 'de outra campanha, não encontrada');
});
