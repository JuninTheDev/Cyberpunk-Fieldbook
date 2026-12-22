// Testes do Neuroport (M13, fase 5; a onda 4 do bloco 2): as regras puras (mesa-net.js) e, pela API, o Jack In (com o
// firewall de fábrica), o Breach dos Passwalls, os quickhacks e os efeitos simples, um por alvo por rodada, as Ações NET
// fora da arquitetura e o Jack Out (o seguro e o inseguro, com os 60 minutos sem voltar).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const N = require('./mesa-net');
const K = require('./mesa-2077');
const { montar } = require('./teste-ajuda');

// ---------------- As regras puras ----------------
test('os quickhacks são os da wiki, com a DV e o Rank; o que não alerta, também', () => {
  const fonte = fs.readFileSync(path.join(__dirname, '..', 'system-net.js'), 'utf8');
  for (const quickhack of N.QUICKHACKS) {
    const linha = quickhack.fa ? `fanHack\\(\\{ name: '${quickhack.nome}', dv: ${quickhack.dv}\\b${quickhack.alerta ? '(?![^\\n]*alerta: false)' : '[^\\n]*alerta: false'}` : `kitHack\\('${quickhack.nome}', ${quickhack.dv}\\b`;
    assert.match(fonte, new RegExp(linha), `${quickhack.nome} DV${quickhack.dv} na wiki`);
    assert.equal(quickhack.rank, { 6: 1, 8: 2, 10: 3, 12: 4 }[quickhack.dv], quickhack.nome);
  }
  assert.equal(N.QUICKHACKS.length, 16);
  assert.equal(N.QUICKHACKS.filter(item => !item.fa).length, 11, 'os 11 do Kit');
  assert.deepEqual(N.QUICKHACKS.filter(item => !item.alerta).map(item => item.nome), ['Lure', 'Request Backup', 'Memory Wipe']);
  assert.deepEqual(N.quickhackDe('synapse-burnout').efeito, { dano: '3d6' });
  assert.deepEqual(N.quickhackDe('overheat').efeito, { fogo: 4 });
  assert.deepEqual(N.quickhackDe('impair-movement').efeito, { move: '1' });
  assert.deepEqual(N.quickhackDe('slow').efeito, { move: '1d6' });
  assert.deepEqual(N.quickhackDe('system-reset').efeito, { reset: true });
  assert.equal(N.quickhackDe('puppet').efeito, undefined, 'o Puppet, o mestre aplica');
  assert.equal(N.quickhackDe('nada'), null);
  assert.deepEqual(N.quickhacksDoRank(1).map(item => item.chave), ['impair-movement', 'sonic-shock', 'reboot-optics']);
  assert.equal(N.quickhacksDoRank(4).length, 16);
  assert.equal(N.quickhacksDoRank(0).length, 0);
  assert.equal(N.fazOQuickhack(3, N.quickhackDe('puppet')), false);
  assert.equal(N.fazOQuickhack(4, N.quickhackDe('puppet')), true);
  assert.equal(N.fazOQuickhack(4, null), false);
});

test('o Jack In, o firewall, os Passwalls, o quickhack por rodada e as Ações NET', () => {
  // O alcance: 6 m, 8 m com o Range Upgrade.
  assert.equal(N.alcanceDoJackIn({}), 6);
  assert.equal(N.alcanceDoJackIn({ rangeUpgrade: true }), 8);
  assert.equal(N.alcanceDoJackIn(null), 6);
  // O empate é do alvo: percebe.
  assert.equal(N.percebeuOJackIn(11, 10), false);
  assert.equal(N.percebeuOJackIn(10, 10), true);
  assert.equal(N.percebeuOJackIn(9, 10), true);
  assert.deepEqual([N.sabeDoJackIn(0), N.sabeDoJackIn(1), N.sabeDoJackIn(undefined)], [false, true, false]);
  // O firewall de fábrica: só no Rank 1 e 2, contra DV6 (o 6 não passa).
  assert.deepEqual([0, 1, 2, 3, 4].map(N.pedeOFirewall), [true, true, true, false, false]);
  assert.deepEqual([N.passouOFirewall(6), N.passouOFirewall(7)], [false, true]);
  // Os Passwalls: um por Self-ICE, até 3.
  assert.deepEqual(N.passwallsDoAlvo(0), { quantos: 0, dv: null });
  assert.deepEqual(N.passwallsDoAlvo(1), { quantos: 1, dv: 6 });
  assert.deepEqual(N.passwallsDoAlvo(2), { quantos: 2, dv: 8 });
  assert.deepEqual(N.passwallsDoAlvo(3), { quantos: 3, dv: 10 });
  assert.deepEqual(N.passwallsDoAlvo(5), { quantos: 3, dv: 10 });
  assert.deepEqual(N.passwallsDoAlvo('x'), { quantos: 0, dv: null });
  assert.deepEqual([N.passouOPasswall(8, 8), N.passouOPasswall(9, 8)], [false, true]);
  assert.deepEqual([N.passwallsPassados({ passados: 2 }, 3), N.passwallsPassados({ passados: 5 }, 2), N.passwallsPassados(null, 2)], [2, 2, 0]);
  assert.deepEqual([N.passouOQuickhack(10, 10), N.passouOQuickhack(11, 10)], [false, true]);
  // Um quickhack por alvo por rodada de combate; fora do combate, sem limite.
  const agora = { combate: 'c1', rodada: 3 };
  assert.equal(N.jaFezOQuickhack({ combate: 'c1', rodada: 3 }, agora), true);
  assert.equal(N.jaFezOQuickhack({ combate: 'c1', rodada: 2 }, agora), false);
  assert.equal(N.jaFezOQuickhack({ combate: 'c0', rodada: 3 }, agora), false, 'o de outro combate não conta');
  assert.equal(N.jaFezOQuickhack({ combate: 'c1', rodada: 3 }, null), false);
  assert.equal(N.jaFezOQuickhack(undefined, agora), false);
  // As Ações NET da rodada.
  assert.equal(N.acoesNetNaRodada({ combate: 'c1', rodada: 3, usadas: 2 }, agora), 2);
  assert.equal(N.acoesNetNaRodada({ combate: 'c1', rodada: 2, usadas: 2 }, agora), 0, 'a rodada nova zera');
  assert.equal(N.acoesNetNaRodada({ combate: 'c1', rodada: 3, usadas: 2 }, null), 0);
  assert.equal(N.semAcaoNet({ combate: 'c1', rodada: 3, usadas: 3 }, agora, 3), true);
  assert.equal(N.semAcaoNet({ combate: 'c1', rodada: 3, usadas: 2 }, agora, 3), false);
  assert.equal(N.semAcaoNet({ combate: 'c1', rodada: 3, usadas: 9 }, null, 3), false, 'fora do combate, sem limite');
  // Os andares do Neuroport, só para ver.
  assert.deepEqual(N.andaresDoNeuroport({ blackIce: ['Hellhound'], selfIce: 2 }), ['Black ICE: Hellhound (do deck)', 'Passwall (DV8)', 'Passwall (DV8)', 'Nó de controle: Holophone (DV10)']);
  assert.deepEqual(N.andaresDoNeuroport(), ['Nó de controle: Holophone (DV10)']);
  assert.equal(N.JACK_OUT_INSEGURO, 3600000);
  assert.equal(N.RODADAS_DO_QUICKHACK, 20);
});

test('o cromo da ficha diz o Neuroport e quantos Self-ICE', () => {
  assert.deepEqual(K.cromoDe([{ nome: 'Neuroport' }, { nome: 'Self-ICE' }, { nome: 'Self-ICE' }]), { conexaoSmart: true, coprocessador: false, bracoForte: false, neuroport: true, selfIce: 2 });
  assert.equal(K.cromoDe([{ nome: 'Self ICE' }]).neuroport, undefined, 'sem o Neuroport');
  assert.equal(K.cromoDe([{ nome: 'Self ICE' }]).selfIce, 1);
  assert.equal(K.cromoDe([{ nome: 'Cybereye' }]).selfIce, undefined);
});

// ---------------- Pela API ----------------
const deck = { uid: 'd1', id: 'core_gear:cyberdeck', nome: 'Cyberdeck', uso: 'equipado' };
const fichaDaNyx = {
  nome: 'Iris "Nyx" Tanaka', role: 'netrunner', rankRole: 6, stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, LUCK: 4 },
  resultado: { stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, LUCK: 4 }, derivados: { hp: 40 }, pericias: [], itens: [deck, { uid: 'n', id: 'cyberware-2077:neuroport', nome: 'Neuroport' }] }
};
const fichaDaCarla = {
  nome: 'Carla', role: 'netrunner', rankRole: 2, stats: { REF: 6, INT: 6, MOVE: 5 },
  resultado: { stats: { REF: 6, INT: 6, MOVE: 5 }, derivados: { hp: 35 }, pericias: [], itens: [deck] }
};
// O Jax: o Neuroport e dois Self-ICE (dois Passwalls de DV8).
const fichaDoJax = {
  nome: 'Jax', role: 'solo', stats: { REF: 8, WILL: 6, MOVE: 6 },
  resultado: { stats: { REF: 8, WILL: 6, MOVE: 6 }, derivados: { hp: 45 }, pericias: [], itens: [
    { uid: 'n', id: 'cyberware-2077:neuroport', nome: 'Neuroport' }, { uid: 's1', id: 'cyberware-2077:self-ice', nome: 'Self-ICE' }, { uid: 's2', id: 'cyberware-2077:self-ice', nome: 'Self-ICE' }
  ] }
};

async function mesa(t) {
  const m = await montar(t, {});
  const bruno = await m.jogador('Bruno', fichaDaNyx);
  const ana = await m.jogador('Ana', fichaDoJax);
  const cena = (await m.op('cena.criar', { nome: 'Rua', largura: 3000, altura: 1000, grade: { tamanho: 100 } })).json.resultado.cena;
  const nyx = (await m.op('token.criar', { cena, personagem: bruno.personagem.id, x: 150, y: 150 })).json.resultado.token;
  const jax = (await m.op('token.criar', { cena, personagem: ana.personagem.id, x: 250, y: 150 })).json.resultado.token;
  await m.op('cena.ativar', { cena });
  // O guarda: NPC com WILL 4; o mestre marca o Neuroport dele.
  const npc = (await m.op('npc.salvar', { npc: { nome: 'Guarda', hp: 30, stats: { REF: 5, WILL: 4 } } })).json.resultado.id;
  const guarda = (await m.op('token.criar', { cena, npc, x: 150, y: 350 })).json.resultado.token;
  const estado = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json;
  const tokenDe = async (id, cookie) => (await estado(cookie)).cena.tokens.find(item => item.id === id);
  const neuroport = async (cookie = bruno.cookie) => (await estado(cookie)).cena.neuroport;
  const acao = (tipo, corpo = {}, cookie = bruno.cookie) => m.op(tipo, { token: nyx, alvo: jax, ...corpo }, cookie);
  const ultimo = async (cookie = bruno.cookie) => (await estado(cookie)).registro.filter(item => item.net).at(-1).net;
  return { m, bruno, ana, cena, nyx, jax, guarda, estado, tokenDe, neuroport, acao, ultimo };
}

test('o Jack In: o alvo com Neuroport, à vista e no alcance; o WILL resiste, e o cartão fica com quem sabe', async t => {
  const r = await mesa(t);
  assert.equal((await r.tokenDe(r.jax)).cromo.selfIce, 2, 'o cromo da ficha');
  assert.equal((await r.acao('net.jackin', { alvo: r.guarda })).json.erro, 'Guarda não tem Neuroport: só dá para hackear quem tem.');
  assert.equal((await r.m.op('token.editar', { token: r.guarda, neuroport: { selfIce: 0 } }, r.bruno.cookie)).status, 403, 'só o mestre marca');
  assert.equal((await r.m.op('token.editar', { token: r.jax, neuroport: { selfIce: 3 } }, r.ana.cookie)).json.erro, 'No seu token, você muda só o HP e a lanterna.', 'nem no próprio token');
  assert.equal((await r.m.op('token.editar', { token: r.guarda, neuroport: { selfIce: 9 } })).status, 200);
  assert.deepEqual((await r.tokenDe(r.guarda)).neuroport, { selfIce: 3 });
  assert.equal((await r.tokenDe(r.guarda, r.bruno.cookie)).neuroport, undefined, 'o jogador não vê o Self-ICE do NPC');
  await r.m.op('token.editar', { token: r.guarda, neuroport: { selfIce: 0 } });
  // Quem não é dono, o netrunner sem Interface, o alvo longe e o atrás da parede.
  assert.equal((await r.acao('net.jackin', {}, r.ana.cookie)).status, 403);
  assert.equal((await r.m.op('net.jackin', { token: r.jax, alvo: r.nyx }, r.ana.cookie)).json.erro, 'Jax não tem Interface: só o Netrunner faz o Jack In.');
  assert.equal((await r.acao('net.jackin', { alvo: r.nyx })).json.erro, 'O Jack In é no Neuroport de outra pessoa.');
  const dani = await r.m.jogador('Dani', { ...fichaDoJax, nome: 'Dani', resultado: { ...fichaDoJax.resultado, itens: [deck] } });
  const daDani = (await r.m.op('token.criar', { cena: r.cena, personagem: dani.personagem.id, x: 350, y: 50 })).json.resultado.token;
  assert.equal((await r.m.op('net.jackin', { token: daDani, alvo: r.jax }, dani.cookie)).json.erro, 'Dani não tem Interface: só o Netrunner faz o Jack In.', 'o deck sem a Role de Netrunner (rank 0)');
  await r.m.op('token.mover', { token: r.guarda, x: 150, y: 550 });
  assert.equal((await r.acao('net.jackin', { alvo: r.guarda })).json.erro, 'Guarda está longe demais para o Jack In: 8 m (alcance 6 m).');
  await r.m.op('token.mover', { token: r.guarda, x: 150, y: 350 });
  await r.m.op('parede.criar', { cena: r.cena, paredes: [{ c: [50, 250, 250, 250] }] });
  assert.equal((await r.acao('net.jackin', { alvo: r.guarda })).json.erro, 'Guarda não está à vista: o Jack In precisa ver o alvo.');
  // 6 + 6 = 12 contra WILL 6 + 4 = 10: entra sem ser percebido.
  const tela = await r.m.ouvir(r.ana.cookie);
  r.m.fila.push(6, 4);
  const entrou = await r.acao('net.jackin');
  assert.equal(entrou.status, 200, entrou.text);
  assert.deepEqual(entrou.json.resultado, { total: 12, defesa: 10, percebido: false });
  const cartao = await r.ultimo();
  assert.equal(cartao.frase, `${fichaDaNyx.nome} entrou no Neuroport de Jax (12 contra 10) sem ser percebido.`);
  assert.deepEqual(cartao.notas, ['2 Passwalls (DV 8) antes dos quickhacks: o Breach.']);
  assert.deepEqual(cartao.rolagens.map(item => [item.rotulo, item.rolagem.total]), [['Jack In', 12], ['Resistência', 10]]);
  assert.equal((await r.estado(r.ana.cookie)).registro.some(item => item.net && item.net.acao === 'jackin'), false, 'o alvo que não percebeu não vê o cartão');
  assert.equal(await tela.esperar(item => item.evento === 'registro' && JSON.stringify(item.data).includes('jackin'), 300), null, 'nem ao vivo');
  assert.deepEqual((await r.neuroport()).ligacoes, [{ netrunner: r.nyx, alvo: r.jax, nome: 'Jax', percebido: false, passados: 0, quantos: 2, dv: 8,
    andares: ['Passwall (DV8)', 'Passwall (DV8)', 'Nó de controle: Holophone (DV10)'], jaFez: false }]);
  assert.deepEqual((await r.neuroport(r.ana.cookie)), { ligacoes: [], invasores: [], pedidos: [], acoes: {} }, 'o Jax não sabe');
  assert.deepEqual((await r.neuroport()).acoes, {}, 'fora do combate, sem a conta das Ações NET');
  assert.equal((await r.neuroport()).ligacoes.length, 1);
  assert.equal((await r.neuroport(null)).ligacoes.length, 1, 'o mestre vê');
  assert.equal((await r.acao('net.jackin')).json.erro, `${fichaDaNyx.nome} já está no Neuroport de Jax.`);
  // O empate é do alvo: percebe (o guarda, sem Passwall).
  r.m.fila.push(3, 5);
  assert.deepEqual((await r.acao('net.jackin', { alvo: r.guarda })).json.erro, 'Guarda não está à vista: o Jack In precisa ver o alvo.');
  await r.m.op('token.mover', { token: r.guarda, x: 350, y: 150 });
  r.m.fila.length = 0;
  r.m.fila.push(3, 5);
  assert.deepEqual((await r.acao('net.jackin', { alvo: r.guarda })).json.resultado, { total: 9, defesa: 9, percebido: true });
  assert.deepEqual((await r.ultimo()).notas, ['Sem Passwall: os quickhacks já valem.']);
  // O alvo netrunner sempre sabe: sem a rolagem dele.
  const carla = await r.m.jogador('Carla', fichaDaCarla);
  const daCarla = (await r.m.op('token.criar', { cena: r.cena, personagem: carla.personagem.id, x: 250, y: 50 })).json.resultado.token;
  await r.m.op('token.editar', { token: daCarla, neuroport: { selfIce: 0 } });
  assert.equal((await r.acao('net.jackin', { alvo: daCarla })).json.erro, 'Carla não tem Neuroport: só dá para hackear quem tem.', 'o personagem vem da ficha, não do mestre');
  const vex = await r.m.jogador('Vex', { ...fichaDaCarla, nome: 'Vex', resultado: { ...fichaDaCarla.resultado, itens: [deck, { uid: 'n', id: 'cyberware-2077:neuroport', nome: 'Neuroport' }] } });
  const daVex = (await r.m.op('token.criar', { cena: r.cena, personagem: vex.personagem.id, x: 150, y: 50 })).json.resultado.token;
  r.m.fila.length = 0;
  r.m.fila.push(9);
  assert.deepEqual((await r.acao('net.jackin', { alvo: daVex })).json.resultado, { total: 15, defesa: null, percebido: true });
  const doVex = await r.ultimo();
  assert.equal(doVex.frase, `${fichaDaNyx.nome} entrou no Neuroport de Vex (Jack In 15), mas Vex é netrunner e sempre sabe.`);
  assert.deepEqual(doVex.rolagens.map(item => item.rotulo), ['Jack In'], 'sem a resistência');
  assert.equal((await r.ultimo(vex.cookie)).frase, doVex.frase, 'o Vex vê o cartão');
});

test('o Breach passa um Passwall por vez; o quickhack só depois, com os efeitos simples e o alerta', async t => {
  const r = await mesa(t);
  r.m.fila.push(6, 4);
  await r.acao('net.jackin');
  assert.equal((await r.acao('net.quickhack', { quickhack: 'synapse-burnout' })).json.erro, 'Passe antes os Passwalls de Jax (o Breach).');
  // 6 + 2 = 8 contra DV 8: não passa; 6 + 5 = 11, passa um; outro 11, passa o segundo.
  r.m.fila.push(2);
  assert.deepEqual((await r.acao('net.breach')).json.resultado, { total: 8, passou: false, faltam: 2 });
  r.m.fila.push(5);
  assert.deepEqual((await r.acao('net.breach')).json.resultado, { total: 11, passou: true, faltam: 1 });
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} passou um Passwall de Jax (Breach 11 contra DV 8): falta 1.`);
  assert.equal((await r.neuroport()).ligacoes[0].passados, 1);
  r.m.fila.push(5);
  assert.deepEqual((await r.acao('net.breach')).json.resultado, { total: 11, passou: true, faltam: 0 });
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} passou um Passwall de Jax (Breach 11 contra DV 8): o Neuroport está aberto aos quickhacks.`);
  assert.equal((await r.acao('net.breach')).json.erro, `${fichaDaNyx.nome} já passou os Passwalls de Jax.`);
  assert.equal((await r.acao('net.quickhack', { quickhack: 'xyz' })).json.erro, 'Quickhack desconhecido.');
  // O Synapse Burnout: 6 + 5 = 11 contra DV 10; 3d6 (2, 3, 4) direto no HP; o Jax percebe.
  r.m.fila.push(5, 2, 3, 4);
  assert.deepEqual((await r.acao('net.quickhack', { quickhack: 'synapse-burnout' })).json.resultado, { total: 11, passou: true, alertou: true });
  assert.equal((await r.tokenDe(r.jax)).hp.atual, 36);
  assert.equal((await r.m.pedir(`/api/personagens/${r.ana.personagem.id}`, { cookie: r.ana.cookie })).json.personagem.mesa.hp.atual, 36, 'o dano foi para a ficha');
  const cartao = await r.ultimo(r.ana.cookie);
  assert.equal(cartao.frase, `${fichaDaNyx.nome} fez o Synapse Burnout em Jax (11 contra DV 10), e Jax percebeu.`);
  assert.deepEqual(cartao.notas, ['9 direto no HP de Jax, sem a armadura (HP 45 → 36).']);
  assert.deepEqual((await r.neuroport(r.ana.cookie)).invasores, [{ netrunner: r.nyx, nome: fichaDaNyx.nome, alvo: r.jax, alvoNome: 'Jax' }]);
  // O que falha não faz nada (10 contra DV 10).
  r.m.fila.push(4);
  assert.deepEqual((await r.acao('net.quickhack', { quickhack: 'overheat' })).json.resultado, { total: 10, passou: true, alertou: true });
  const pegouFogo = await r.tokenDe(r.jax);
  assert.deepEqual([pegouFogo.fogo, pegouFogo.queima], [true, 4], 'o Overheat põe fogo: 4 por turno');
  r.m.fila.push(3);
  assert.deepEqual((await r.acao('net.quickhack', { quickhack: 'slow' })).json.resultado, { total: 9, passou: false, alertou: false });
  assert.equal((await r.tokenDe(r.jax)).penalidadesNet, undefined);
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} não conseguiu o Slow em Jax (9 contra DV 10).`);
  // O Impair Movement: o MOVE cai 1 (fora do combate, sem prazo); de novo, não soma.
  r.m.fila.push(5);
  await r.acao('net.quickhack', { quickhack: 'impair-movement' });
  r.m.fila.push(5);
  await r.acao('net.quickhack', { quickhack: 'impair-movement' });
  assert.deepEqual((await r.tokenDe(r.jax)).penalidadesNet, [{ ice: 'qh:impair-movement', nome: 'Impair Movement', valores: { MOVE: -1 } }]);
  // O Puppet: o mestre aplica pelo cartão.
  r.m.fila.push(7);
  await r.acao('net.quickhack', { quickhack: 'puppet' });
  assert.deepEqual((await r.ultimo()).notas, [`O mestre aplica: ${N.quickhackDe('puppet').texto}`]);
  // O Jack Out: sai, com o cartão para os dois (o Jax já sabia).
  assert.equal((await r.acao('net.jackout')).status, 200);
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.equal((await r.ultimo(r.ana.cookie)).frase, `${fichaDaNyx.nome} saiu do Neuroport de Jax (Jack Out).`);
  assert.equal((await r.acao('net.jackout')).json.erro, `${fichaDaNyx.nome} não está no Neuroport de Jax.`);
  assert.equal((await r.acao('net.breach')).status, 409);
});

test('o quickhack que não alerta, o Rank que ele pede, o System Reset e o firewall de fábrica', async t => {
  const r = await mesa(t);
  await r.m.op('token.editar', { token: r.guarda, neuroport: { selfIce: 0 } });
  // 6 + 5 = 11 contra WILL 4 + 5 = 9: sem ser percebido; o Lure não alerta.
  await r.acao('net.jackin', { alvo: r.guarda });
  r.m.fila.push(5);
  assert.deepEqual((await r.acao('net.quickhack', { alvo: r.guarda, quickhack: 'lure' })).json.resultado, { total: 11, passou: true, alertou: false });
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} fez o Lure em Guarda (11 contra DV 10) sem alertar o alvo.`);
  assert.equal((await r.neuroport()).ligacoes[0].percebido, false);
  // O System Reset: 6 + 7 = 13 contra DV 12; inconsciente e caído, até o dano.
  r.m.fila.push(7);
  await r.acao('net.quickhack', { alvo: r.guarda, quickhack: 'system-reset' });
  const dormindo = await r.tokenDe(r.guarda);
  assert.deepEqual([dormindo.inconsciente, dormindo.caido], [true, true]);
  assert.equal((await r.neuroport()).ligacoes[0].percebido, true, 'o System Reset alerta');
  r.m.fila.push(5, 1, 1, 1);
  await r.acao('net.quickhack', { alvo: r.guarda, quickhack: 'synapse-burnout' });
  const acordado = await r.tokenDe(r.guarda);
  assert.deepEqual([Boolean(acordado.inconsciente), acordado.caido, acordado.hp.atual], [false, true, 27], 'o dano acorda e ele continua caído');
  assert.equal((await r.ultimo()).notas[0], '3 direto no HP de Guarda, sem a armadura.', 'o HP do NPC fica com o mestre');
  // A Carla (Rank 2): o firewall de fábrica antes; não faz o que pede Rank 3.
  const carla = await r.m.jogador('Carla', fichaDaCarla);
  const daCarla = (await r.m.op('token.criar', { cena: r.cena, personagem: carla.personagem.id, x: 250, y: 250 })).json.resultado.token;
  const daC = (tipo, corpo = {}) => r.m.op(tipo, { token: daCarla, alvo: r.jax, ...corpo }, carla.cookie);
  // 2 + 4 = 6 contra DV6: não passa, e o Jax não percebe.
  r.m.fila.push(4);
  assert.deepEqual((await daC('net.jackin')).json.resultado, { firewall: 6, entrou: false });
  assert.equal((await r.ultimo(carla.cookie)).frase, 'Carla não passou o firewall de fábrica do Neuroport de Jax (6 contra DV 6), e Jax não percebe.');
  assert.equal((await r.estado(r.ana.cookie)).registro.some(item => item.net && item.net.acao === 'firewall'), false);
  assert.deepEqual((await r.neuroport(carla.cookie)).ligacoes, []);
  // 2 + 5 = 7 passa o firewall; 2 + 9 = 11 contra 6 + 5 = 11: entra, percebida.
  r.m.fila.push(5, 9, 5);
  const entrou = await daC('net.jackin');
  assert.deepEqual(entrou.json.resultado, { total: 11, defesa: 11, percebido: true });
  assert.deepEqual((await r.ultimo(carla.cookie)).rolagens.map(item => item.rotulo), ['Firewall de fábrica', 'Jack In', 'Resistência']);
  assert.equal((await r.ultimo(r.ana.cookie)).frase, 'Carla entrou no Neuroport de Jax (11 contra 11), mas Jax percebeu.', 'percebida, o Jax vê');
  await r.m.op('net.breach', { token: daCarla, alvo: r.jax, mod: 10 }, carla.cookie);
  await r.m.op('net.breach', { token: daCarla, alvo: r.jax, mod: 10 }, carla.cookie);
  assert.equal((await daC('net.quickhack', { quickhack: 'synapse-burnout' })).json.erro, 'O Synapse Burnout pede Interface Rank 3 (Carla tem 2).');
  assert.equal((await daC('net.quickhack', { quickhack: 'overheat' })).status, 200);
});

test('em combate: as Ações NET do Rank por rodada e um quickhack por alvo por rodada; o MOVE volta em 20 rodadas', async t => {
  const r = await mesa(t);
  await r.m.op('combate.iniciar', { cena: r.cena, tokens: [r.nyx, r.jax] });
  // Rank 6: 3 Ações NET. O Jack In, dois Breach; o quickhack já não.
  await r.acao('net.jackin');
  await r.acao('net.breach', { mod: 10 });
  await r.acao('net.breach', { mod: 10 });
  assert.deepEqual((await r.neuroport()).acoes[r.nyx], { usadas: 3, max: 3 });
  assert.equal((await r.acao('net.quickhack', { quickhack: 'impair-movement' })).json.erro, 'Sem Ações NET neste turno (3 de 3).');
  // O mestre passa do limite; o quickhack conta para o alvo nesta rodada.
  assert.equal((await r.m.op('net.quickhack', { token: r.nyx, alvo: r.jax, quickhack: 'impair-movement' })).status, 200);
  const rodada = (await r.estado()).combate.rodada;
  assert.deepEqual((await r.tokenDe(r.jax)).penalidadesNet, [{ ice: 'qh:impair-movement', nome: 'Impair Movement', valores: { MOVE: -1 }, ate: rodada + 20 }]);
  assert.equal((await r.neuroport()).ligacoes[0].jaFez, true);
  assert.equal((await r.m.op('net.quickhack', { token: r.nyx, alvo: r.jax, quickhack: 'sonic-shock' })).json.erro, `Um quickhack por alvo por turno: ${fichaDaNyx.nome} já tentou um em Jax nesta rodada.`);
  // A rodada seguinte: as Ações e o quickhack voltam.
  await r.m.op('combate.proximo', {});
  await r.m.op('combate.proximo', {});
  assert.equal((await r.estado()).combate.rodada, rodada + 1);
  assert.deepEqual((await r.neuroport()).acoes[r.nyx], { usadas: 0, max: 3 });
  assert.equal((await r.neuroport()).ligacoes[0].jaFez, false);
  assert.equal((await r.acao('net.quickhack', { quickhack: 'sonic-shock' })).status, 200);
  // Vinte rodadas depois, o Impair Movement acaba.
  for (let i = 0; i < 38; i += 1) await r.m.op('combate.proximo', {});
  assert.equal((await r.estado()).combate.rodada, rodada + 20);
  assert.equal((await r.tokenDe(r.jax)).penalidadesNet, undefined);
  assert.ok((await r.estado(r.ana.cookie)).registro.some(item => item.texto === 'Jax: Impair Movement acabou (60 segundos).'));
});

test('o Jack Out inseguro: fora do alcance, o alvo morto ou fora da cena; 60 minutos sem voltar', async t => {
  const r = await mesa(t);
  r.m.fila.push(6, 4);
  await r.acao('net.jackin');
  // A Nyx anda para longe: cai, e não volta ao Jax.
  await r.m.op('token.mover', { token: r.nyx, x: 150, y: 950 }, r.bruno.cookie);
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} caiu do Neuroport de Jax (saiu do alcance): Jack Out inseguro, sem voltar a ele por 60 minutos.`);
  assert.equal((await r.estado(r.ana.cookie)).registro.some(item => item.net && item.net.titulo === 'Jack Out inseguro'), false, 'o Jax não percebeu: não vê');
  await r.m.op('token.mover', { token: r.nyx, x: 150, y: 150 }, r.bruno.cookie);
  assert.match((await r.acao('net.jackin')).json.erro, new RegExp(`^Depois do Jack Out inseguro, ${fichaDaNyx.nome.replace(/"/g, '.')} só volta ao Neuroport de Jax em 60 min\\.$`));
  // O guarda morto: a ligação nele cai na vez seguinte.
  await r.m.op('token.editar', { token: r.guarda, neuroport: { selfIce: 0 } });
  await r.acao('net.jackin', { alvo: r.guarda });
  await r.m.op('combate.iniciar', { cena: r.cena, tokens: [r.nyx, r.guarda] });
  assert.equal((await r.m.op('token.estado', { token: r.guarda, morto: true })).status, 200);
  assert.equal((await r.tokenDe(r.guarda)).morto, true, 'o mestre marcou o guarda como morto');
  await r.m.op('combate.proximo', {});
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} caiu do Neuroport de Guarda (Guarda morreu): Jack Out inseguro, sem voltar a ele por 60 minutos.`);
  assert.equal((await r.acao('net.jackin', { alvo: r.guarda })).json.erro, 'Guarda está morto: o Neuroport não responde.');
  // O alvo que sai da cena leva a ligação.
  const npc = (await r.m.op('npc.salvar', { npc: { nome: 'Fixer', hp: 20, stats: { WILL: 2 } } })).json.resultado.id;
  const fixer = (await r.m.op('token.criar', { cena: r.cena, npc, x: 250, y: 250 })).json.resultado.token;
  await r.m.op('token.editar', { token: fixer, neuroport: { selfIce: 1 } });
  await r.acao('net.jackin', { alvo: fixer });
  assert.equal((await r.neuroport()).ligacoes.length, 1);
  await r.m.op('token.apagar', { token: fixer });
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} caiu do Neuroport de Fixer (saiu da cena): Jack Out inseguro, sem voltar a ele por 60 minutos.`);
  // O alvo que anda para longe também derruba.
  const fugitivo = (await r.m.op('token.criar', { cena: r.cena, npc, x: 350, y: 150 })).json.resultado.token;
  await r.m.op('token.editar', { token: fugitivo, neuroport: { selfIce: 0 } });
  await r.acao('net.jackin', { alvo: fugitivo });
  assert.equal((await r.neuroport()).ligacoes.length, 1);
  await r.m.op('token.mover', { token: fugitivo, x: 1150, y: 150 });
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.match((await r.ultimo()).frase, /\(saiu do alcance\): Jack Out inseguro/);
});

// ---------------- A onda 5: a defesa do alvo ----------------
test('a expulsão e a conexão direta: as regras puras', () => {
  assert.deepEqual([N.expulsou(11, 11), N.expulsou(12, 11)], [false, true], 'o empate é do netrunner');
  assert.deepEqual(N.CONEXAO_DIRETA, { alcance: 2, acoesNet: 1 });
  assert.deepEqual([N.acoesNetComDireta(3, false), N.acoesNetComDireta(3, true)], [3, 4]);
  assert.equal(N.alcanceDaLigacao({ direta: true }, { rangeUpgrade: true }), 2);
  assert.equal(N.alcanceDaLigacao({}, { rangeUpgrade: true }), 8);
  assert.equal(N.alcanceDaLigacao(null), 6);
  assert.equal(N.comoADireta({ inconsciente: true, agarrao: { papel: 'agarrado' } }), 'inconsciente');
  assert.equal(N.comoADireta({ agarrao: { papel: 'agarrado' } }), 'agarrado');
  assert.equal(N.comoADireta({ agarrao: { papel: 'agarrando' } }), null, 'quem agarra não está contido');
  assert.equal(N.comoADireta({}), null);
});

test('a conexão direta: o inconsciente não sabe, o agarrado sabe, o acordado decide; os Passwalls passados e o cabo de 2 m', async t => {
  const r = await mesa(t);
  await r.m.op('token.editar', { token: r.guarda, neuroport: { selfIce: 2 } });
  const direta = (corpo = {}, cookie = r.bruno.cookie) => r.m.op('net.direta', { token: r.nyx, ...corpo }, cookie);
  assert.equal((await direta({ alvo: r.guarda })).json.erro, 'Guarda está longe demais para a conexão direta: 4 m (o cabo vai até 2 m).');
  await r.m.op('token.mover', { token: r.guarda, x: 150, y: 250 });
  // O inconsciente: liga sem rolar, sem ser percebido, com os dois Passwalls passados.
  await r.m.op('token.estado', { token: r.guarda, inconsciente: true });
  const ligou = await direta({ alvo: r.guarda });
  assert.equal(ligou.status, 200, ligou.text);
  assert.deepEqual(ligou.json.resultado, { entrou: true, como: 'inconsciente' });
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} se ligou direto ao Neuroport de Guarda pelo Personal Link (Guarda está inconsciente e não percebe).`);
  const ligacao = (await r.neuroport()).ligacoes[0];
  assert.deepEqual([ligacao.direta, ligacao.percebido, ligacao.passados, ligacao.quantos], [true, false, 2, 2]);
  r.m.fila.push(5);
  assert.equal((await r.acao('net.quickhack', { alvo: r.guarda, quickhack: 'sonic-shock' })).status, 200, 'o quickhack já vale');
  // Em combate: uma Ação NET a mais.
  await r.m.op('combate.iniciar', { cena: r.cena, tokens: [r.nyx, r.jax] });
  assert.deepEqual((await r.neuroport()).acoes[r.nyx], { usadas: 0, max: 4 });
  await r.m.op('combate.encerrar', {});
  // O guarda arrastado para longe: o cabo não chega.
  await r.m.op('token.mover', { token: r.guarda, x: 150, y: 350 });
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} caiu do Neuroport de Guarda (o cabo não chega a mais de 2 m): Jack Out inseguro, sem voltar a ele por 60 minutos.`);
  // O Jax acordado e solto: o dono decide.
  const pediu = await direta({ alvo: r.jax });
  assert.deepEqual(pediu.json.resultado, { entrou: false, esperando: true });
  assert.equal((await r.ultimo(r.ana.cookie)).frase, `${fichaDaNyx.nome} quer se ligar direto ao Neuroport de Jax pelo Personal Link e espera a resposta.`);
  assert.deepEqual((await r.neuroport(r.ana.cookie)).pedidos, [{ netrunner: r.nyx, nome: fichaDaNyx.nome, alvo: r.jax, alvoNome: 'Jax' }]);
  assert.deepEqual((await r.neuroport()).pedidos, [], 'o pedido fica com o dono do alvo');
  assert.equal((await direta({ alvo: r.jax })).json.erro, `${fichaDaNyx.nome} já pediu a conexão direta a Jax: espere a resposta.`);
  assert.equal((await r.m.op('net.consentir', { token: r.jax, netrunner: r.nyx, aceitar: true }, r.bruno.cookie)).status, 403);
  assert.deepEqual((await r.m.op('net.consentir', { token: r.jax, netrunner: r.nyx, aceitar: false }, r.ana.cookie)).json.resultado, { aceitou: false });
  assert.equal((await r.ultimo()).frase, `Jax não aceitou a conexão direta de ${fichaDaNyx.nome}.`);
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.equal((await r.m.op('net.consentir', { token: r.jax, netrunner: r.nyx, aceitar: true }, r.ana.cookie)).status, 404, 'o pedido já foi respondido');
  await direta({ alvo: r.jax });
  assert.deepEqual((await r.m.op('net.consentir', { token: r.jax, netrunner: r.nyx, aceitar: true }, r.ana.cookie)).json.resultado, { aceitou: true });
  const aceita = (await r.neuroport()).ligacoes[0];
  assert.deepEqual([aceita.alvo, aceita.direta, aceita.percebido, aceita.passados], [r.jax, true, true, 2]);
  assert.deepEqual((await r.neuroport(r.ana.cookie)).invasores, [{ netrunner: r.nyx, nome: fichaDaNyx.nome, alvo: r.jax, alvoNome: 'Jax', direta: true }]);
  // O Jax arranca o cabo: cai à força.
  assert.equal((await r.m.op('net.cabo', { token: r.jax, netrunner: r.nyx }, r.bruno.cookie)).status, 403);
  assert.equal((await r.m.op('net.cabo', { token: r.jax, netrunner: r.nyx }, r.ana.cookie)).status, 200);
  assert.deepEqual((await r.neuroport()).ligacoes, []);
  assert.equal((await r.ultimo(r.ana.cookie)).frase, `${fichaDaNyx.nome} caiu do Neuroport de Jax (Jax arrancou o cabo): Jack Out inseguro, sem voltar a ele por 60 minutos.`);
  assert.match((await direta({ alvo: r.jax })).json.erro, /^Depois do Jack Out inseguro/);
  // O agarrado: liga e sabe.
  const npc = (await r.m.op('npc.salvar', { npc: { nome: 'Fixer', hp: 20, stats: { WILL: 2 } } })).json.resultado.id;
  const fixer = (await r.m.op('token.criar', { cena: r.cena, npc, x: 50, y: 250 })).json.resultado.token;
  await r.m.op('token.editar', { token: fixer, neuroport: { selfIce: 1 } });
  const capanga = (await r.m.op('token.criar', { cena: r.cena, npc, x: 50, y: 350 })).json.resultado.token;
  assert.match((await direta({ alvo: capanga })).json.erro, / não tem Neuroport: só dá para hackear quem tem\.$/, 'o capanga sem Neuroport');
  await r.m.op('parede.criar', { cena: r.cena, paredes: [{ c: [0, 200, 120, 200] }] });
  assert.equal((await direta({ alvo: fixer })).json.erro, `Uma parede fica entre ${fichaDaNyx.nome} e Fixer: o cabo não passa.`);
  const parede = (await r.estado()).cena.paredes[0].id;
  await r.m.op('parede.apagar', { cena: r.cena, paredes: [parede] });
  assert.equal((await r.estado()).cena.paredes.length, 0, 'a parede saiu');
  r.m.fila.push(9, 2);
  assert.equal((await r.m.op('luta.agarrar', { token: capanga, alvo: fixer })).json.resultado.agarrou, true);
  assert.deepEqual((await direta({ alvo: fixer })).json.resultado, { entrou: true, como: 'agarrado' });
  assert.equal((await r.ultimo()).frase, `${fichaDaNyx.nome} se ligou direto ao Neuroport de Fixer pelo Personal Link (Fixer está agarrado e percebe).`);
  assert.equal((await r.neuroport()).ligacoes[0].percebido, true);
  // Sem o Neuroport, sem o Personal Link; com Interface 2, o firewall de fábrica antes.
  const carla = await r.m.jogador('Carla', fichaDaCarla);
  const daCarla = (await r.m.op('token.criar', { cena: r.cena, personagem: carla.personagem.id, x: 250, y: 250 })).json.resultado.token;
  assert.equal((await r.m.op('net.direta', { token: daCarla, alvo: r.jax }, carla.cookie)).json.erro, 'Carla não tem o Personal Link (vem no Neuroport).');
  const vex = await r.m.jogador('Vex', { ...fichaDaCarla, nome: 'Vex', resultado: { ...fichaDaCarla.resultado, itens: [deck, { uid: 'n', id: 'cyberware-2077:neuroport', nome: 'Neuroport' }] } });
  const daVex = (await r.m.op('token.criar', { cena: r.cena, personagem: vex.personagem.id, x: 350, y: 150 })).json.resultado.token;
  r.m.fila.push(3);
  assert.deepEqual((await r.m.op('net.direta', { token: daVex, alvo: r.jax }, vex.cookie)).json.resultado, { entrou: false });
  assert.equal((await r.ultimo(vex.cookie)).frase, 'Vex não passou o firewall de fábrica do Neuroport de Jax (5 contra DV 6), e Jax não percebe.');
  assert.deepEqual((await r.neuroport(r.ana.cookie)).pedidos, [], 'sem pedido ao Jax');
  // 2 + 6 = 8 passa o firewall: o pedido vai ao Jax.
  r.m.fila.push(6);
  assert.deepEqual((await r.m.op('net.direta', { token: daVex, alvo: r.jax }, vex.cookie)).json.resultado, { entrou: false, esperando: true });
  assert.deepEqual((await r.ultimo(vex.cookie)).rolagens.map(item => [item.rotulo, item.rolagem.total]), [['Firewall de fábrica', 8]]);
  assert.deepEqual((await r.neuroport(r.ana.cookie)).pedidos.map(item => item.nome), ['Vex']);
});

test('a expulsão: só quem percebeu, uma Ação, WILL + Concentração contra a Interface; expulso, cai', async t => {
  const r = await mesa(t);
  await r.m.op('token.editar', { token: r.guarda, neuroport: { selfIce: 0 } });
  // O guarda não percebeu: não há o que expulsar.
  r.m.fila.push(6, 4);
  await r.acao('net.jackin', { alvo: r.guarda });
  assert.equal((await r.m.op('net.expulsar', { token: r.guarda, netrunner: r.nyx })).json.erro, `Guarda não percebeu ${fichaDaNyx.nome}: só dá para expulsar quem se percebeu.`);
  await r.m.op('token.estado', { token: r.guarda, inconsciente: true });
  assert.equal((await r.m.op('net.expulsar', { token: r.guarda, netrunner: r.nyx })).json.erro, 'Guarda não está em condição de agir.');
  const expulsar = (corpo = {}, cookie = r.ana.cookie) => r.m.op('net.expulsar', { token: r.jax, netrunner: r.nyx, ...corpo }, cookie);
  // O Jax não percebeu (12 contra 10): para ele, não há ninguém.
  r.m.fila.push(6, 4);
  await r.acao('net.jackin');
  assert.equal((await expulsar()).json.erro, 'Esse netrunner não está no Neuroport de Jax.');
  assert.equal((await r.m.op('net.cabo', { token: r.jax, netrunner: r.nyx }, r.ana.cookie)).json.erro, 'Esse netrunner não está no Neuroport de Jax.');
  await r.acao('net.jackout');
  // O Jax percebeu (9 contra 11).
  r.m.fila.push(3, 5);
  await r.acao('net.jackin');
  assert.equal((await r.m.op('net.cabo', { token: r.jax, netrunner: r.nyx }, r.ana.cookie)).json.erro, `${fichaDaNyx.nome} não está ligado por cabo a Jax.`, 'sem cabo, nada a arrancar');
  assert.equal((await expulsar({}, r.bruno.cookie)).status, 403);
  assert.equal((await expulsar({ netrunner: r.guarda })).json.erro, 'Esse netrunner não está no Neuroport de Jax.');
  // 6 + 0 + 5 = 11 contra 6 + 5 = 11: o empate é do netrunner.
  r.m.fila.push(5, 5);
  assert.deepEqual((await expulsar()).json.resultado, { total: 11, defesa: 11, expulsou: false });
  const cartao = await r.ultimo(r.bruno.cookie);
  assert.equal(cartao.frase, `Jax não conseguiu expulsar ${fichaDaNyx.nome} do Neuroport dele (11 contra 11).`);
  assert.deepEqual(cartao.rolagens.map(item => item.rolagem.total), [11, 11]);
  assert.equal((await r.neuroport()).ligacoes.filter(item => item.alvo === r.jax).length, 1, 'continua no Jax');
  // Com o modificador 3: 6 + 5 + 3 = 14 contra 6 + 6 = 12, expulso.
  r.m.fila.push(5, 6);
  assert.deepEqual((await expulsar({ mod: 3 })).json.resultado, { total: 14, defesa: 12, expulsou: true });
  assert.deepEqual((await r.neuroport()).ligacoes.filter(item => item.alvo === r.jax), []);
  const registro = (await r.estado(r.ana.cookie)).registro.filter(item => item.net).slice(-2).map(item => item.net.frase);
  assert.deepEqual(registro, [`Jax expulsou ${fichaDaNyx.nome} do Neuroport dele (14 contra 12).`, `${fichaDaNyx.nome} caiu do Neuroport de Jax (expulso): Jack Out inseguro, sem voltar a ele por 60 minutos.`]);
  assert.deepEqual((await r.neuroport(r.ana.cookie)).invasores, []);
  assert.match((await r.acao('net.jackin')).json.erro, /^Depois do Jack Out inseguro/);
});

test('com andares (M27, onda 5), o Jack In e a conexão direta só no mesmo andar', async t => {
  const r = await mesa(t);
  const cima = (await r.m.op('andar.criar', { cena: r.cena, nome: 'Cobertura' })).json.resultado.andar;
  assert.equal((await r.m.op('token.andar', { token: r.jax, andar: cima })).status, 200);
  assert.match((await r.acao('net.jackin')).json.erro, /não está à vista: o Jack In precisa ver o alvo/);
  assert.match((await r.acao('net.direta')).json.erro, /está em outro andar: o cabo não passa/);
});
