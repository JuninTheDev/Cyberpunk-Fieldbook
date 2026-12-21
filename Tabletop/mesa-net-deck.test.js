// Testes do deck na NET (M13, fase 4; a onda 2 do bloco 2): as regras puras (mesa-net.js) e, pela API, o ataque com os
// programas de ataque, o netrunner inimigo usando programas contra o jogador (o Shield, o Flak e o Armor), a REZ dos
// programas, uma vez por netrun e a Backup Drive.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const N = require('./mesa-net');
const { montar } = require('./teste-ajuda');

const textoDaWiki = arquivo => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8');
const linha = (andar, tipo, extra = {}) => ({ andar, ramo: 'a', tipo, ...extra });
function cenario(andares, no = '1a') {
  const crua = { id: 'a1', nome: 'Teste', andares: N.limparAndares(andares) };
  const arq = N.lerArquitetura(crua);
  const est = N.estadoNovo(crua);
  const corredor = N.novoCorredor({ token: 't1', nome: 'Nyx', rank: 6 });
  corredor.no = no;
  est.corredores.push(corredor);
  return { arq, est, corredor };
}
const programa = (chave, extra = {}) => ({ id: chave, nome: N.PROGRAMAS[chave].nome, chave, ...N.PROGRAMAS[chave], rezAtual: N.PROGRAMAS[chave].rez, ...extra });

// ---------------- As regras puras ----------------
test('atacar com o programa: ativo antes, o anti-programa no Black ICE e no demônio, o anti-pessoal no netrunner', () => {
  assert.equal(N.motivoParaNaoAtacar(undefined), 'Esse programa não está no deck equipado.');
  assert.equal(N.motivoParaNaoAtacar(programa('armor', { ativo: true })), 'Armor não é um programa de ataque.');
  assert.equal(N.motivoParaNaoAtacar(programa('sword')), 'Ative Sword antes de atacar com ele.');
  assert.equal(N.motivoParaNaoAtacar(programa('sword', { ativo: true, salvo: true })), 'Ative Sword antes de atacar com ele.', 'o salvo na Backup Drive não liga');
  assert.equal(N.motivoParaNaoAtacar(programa('hellbolt', { ativo: true })), null);
  assert.deepEqual(N.PROGRAMAS_DE_ATAQUE, ['banhammer', 'sword', 'deckkrash', 'hellbolt', 'nervescrub', 'poison-flatline', 'superglue', 'vrizzbolt']);
  const { arq, est, corredor } = cenario([linha(1, 'ice', { ice: 'hellhound' }), linha(1, 'demonio', { demonio: 'imp' }), linha(1, 'netrunner', { npc: 'n1' }), linha(2, 'ice', { ice: 'asp' })]);
  assert.equal(N.alvoDoPrograma(arq, est, corredor, programa('sword')).alvo.chave, '1a.0');
  assert.equal(N.alvoDoPrograma(arq, est, corredor, programa('sword'), '1a.1').alvo.chave, '1a.1', 'o demônio');
  assert.equal(N.alvoDoPrograma(arq, est, corredor, programa('sword'), '1a.2').erro, 'Sword é anti-programa: só afeta o Black ICE e os demônios.');
  assert.equal(N.alvoDoPrograma(arq, est, corredor, programa('hellbolt'), '1a.0').erro, 'Hellbolt é anti-pessoal: só afeta netrunners.');
  assert.equal(N.alvoDoPrograma(arq, est, corredor, programa('hellbolt')).alvo.chave, '1a.2');
  assert.equal(N.alvoDoPrograma(arq, est, corredor, programa('sword'), '2a.0').alvo.chave, '1a.0', 'o de outro andar não: o primeiro daqui');
  est.fora = ['1a.2'];
  assert.equal(N.alvoDoPrograma(arq, est, corredor, programa('hellbolt')).erro, 'Não há netrunner inimigo ativo neste andar.');
  const vazio = cenario([linha(1, 'netrunner', { npc: 'n1' })]);
  assert.equal(N.alvoDoPrograma(vazio.arq, vazio.est, vazio.corredor, programa('banhammer')).erro, 'Não há Black ICE nem demônio ativo neste andar.');
  // O dano (a wiki): o Sword 3d6 no Black ICE, o Banhammer 2d6; no demônio, o mesmo; o anti-pessoal no cérebro.
  const ice = { tipo: 'ice' };
  const demonio = { tipo: 'demonio' };
  const netrunner = { tipo: 'netrunner' };
  assert.deepEqual([N.danoDoPrograma(programa('sword'), ice), N.danoDoPrograma(programa('banhammer'), ice), N.danoDoPrograma(programa('sword'), demonio)], ['3d6', '2d6', '3d6']);
  assert.deepEqual([N.danoDoPrograma(programa('hellbolt'), netrunner), N.danoDoPrograma(programa('vrizzbolt'), netrunner), N.danoDoPrograma(programa('deckkrash'), netrunner)], ['2d6', '1d6', '']);
  const wiki = textoDaWiki('system-net.js');
  assert.match(wiki, /name: 'Sword'[^\n]*3d6 de REZ<\/b> num Black ICE, ou <b>2d6<\/b>/);
  assert.match(wiki, /name: 'Banhammer'[^\n]*3d6 de REZ<\/b> num programa que não é Black ICE, ou <b>2d6<\/b> num Black ICE/);
  // O golpe: o empate é da defesa; a REZ sai do inimigo; no netrunner, o dano no cérebro (sem dano, só o acerto).
  const g = cenario([linha(1, 'ice', { ice: 'hellhound' }), linha(1, 'netrunner', { npc: 'n1' })]);
  const hellhound = N.acharConteudo(g.arq, '1a.0').conteudo;
  const rato = N.acharConteudo(g.arq, '1a.1').conteudo;
  assert.deepEqual(N.resolverAtaqueDePrograma(g.est, g.corredor, programa('sword'), hellhound, { total: 9, defesa: 9, dano: 12 }), { texto: 'Sword (9 contra 9): Nyx errou o Hellhound.', tipo: 'falha', acertou: false });
  assert.deepEqual(N.resolverAtaqueDePrograma(g.est, g.corredor, programa('sword'), hellhound, { total: 10, defesa: 9, dano: 12 }), { texto: 'Sword (10 contra 9): Nyx acertou o Hellhound: 12 de REZ, fica com 8.', tipo: 'ok', acertou: true });
  assert.equal(N.resolverAtaqueDePrograma(g.est, g.corredor, programa('deckkrash'), rato, { total: 10, defesa: 9 }, () => 'Rato').texto, 'DeckKRASH (10 contra 9): Nyx acertou Rato.');
  assert.equal(N.resolverAtaqueDePrograma(g.est, g.corredor, programa('hellbolt'), rato, { total: 10, defesa: 9, dano: 7 }, () => 'Rato').texto, 'Hellbolt (10 contra 9): Nyx acertou Rato: 7 no cérebro.');
  assert.equal(N.resolverZap(g.est, g.corredor, hellhound, { total: 10, defesa: 9, dano: 8 }).texto, 'Zap (10 contra 9): Nyx acertou o Hellhound: 8 de REZ, e ele caiu.');
});

test('os defensores: o Flak zera o ATK, o Shield para o primeiro dano de programa, uma cópia por vez e uma vez por netrun', () => {
  const comFlak = { programas: [programa('flak', { ativo: true })] };
  assert.equal(N.atkContra(comFlak, 'hellbolt'), 0);
  assert.equal(N.atkContra({ programas: [programa('flak')] }, 'hellbolt'), 2, 'o Flak desativado não zera');
  assert.equal(N.atkContra({ programas: [programa('flak', { ativo: true, rezAtual: 0 })] }, 'superglue'), 2, 'o Flak sem REZ não zera');
  assert.equal(N.atkContra(null, 'vrizzbolt'), 1);
  const shield = programa('shield', { ativo: true });
  const armor = programa('armor', { ativo: true });
  const dois = { programas: [shield, armor] };
  assert.deepEqual(N.contaDoCerebro(dois, 8, { dePrograma: true }), { recebido: 0, reduzido: 0, shield });
  assert.deepEqual(N.contaDoCerebro(dois, 8), { recebido: 4, reduzido: 4, shield: null }, 'o Black ICE e o Zap: o Shield não para');
  assert.deepEqual(N.contaDoCerebro(dois, 0, { dePrograma: true }), { recebido: 0, reduzido: 0, shield: null }, 'sem dano, o Shield fica');
  assert.deepEqual(N.contaDoCerebro({ programas: [armor] }, 3, { dePrograma: true }), { recebido: 0, reduzido: 3, shield: null });
  assert.deepEqual(N.contaDoCerebro(null, 5.7, { dePrograma: true }), { recebido: 5, reduzido: 0, shield: null });
  assert.deepEqual(N.destruir({ backup: true }), { salvo: true, ativo: false });
  assert.deepEqual(N.destruir({ backup: false }), { destruido: true, ativo: false });
  assert.deepEqual(N.destruir(null), { destruido: true, ativo: false });
  // Uma cópia por vez e uma vez por netrun (os defensores e o Superglue); o booster não.
  assert.deepEqual(N.UMA_VEZ_POR_NETRUN, ['armor', 'flak', 'shield', 'superglue']);
  const corredor = { programasNaRodada: [], usados: ['s1', 'w1'] };
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('shield', { id: 's1' }), true, false), 'Shield já foi usado nesta netrun (cada cópia uma vez por netrun).');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('worm', { id: 'w1' }), true, false), null, 'o booster liga de novo');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('shield', { id: 's1', ativo: true }), false, false), null, 'desligar pode');
  const outro = programa('shield', { id: 's2' });
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, outro, true, false, [programa('shield', { id: 's3', ativo: true }), outro]), 'Já tem um Shield ativo (uma cópia por vez).');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, outro, true, false, [programa('shield', { id: 's3', ativo: true, rezAtual: 0 }), outro]), null, 'o sem REZ não conta');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('worm', { id: 'w2' }), true, false, [programa('worm', { id: 'w3', ativo: true })]), null, 'dois boosters iguais podem');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('sword', { salvo: true }), true, false), 'Sword está na Backup Drive: reinstale antes.');
  assert.equal(N.programaLigado(programa('armor', { ativo: true, salvo: true })), false);
  // O Superglue: 1d6 rodadas (o começo do turno conta 1); a mensagem é dele, e ao soltar volta a do Kraken.
  assert.equal(N.prisaoDoSuperglue(3), 4);
  const { arq, est, corredor: c } = cenario([linha(1, 'arquivo', { dv: 6 }), linha(2, 'arquivo', { dv: 6 })]);
  Object.assign(c, { preso: 2, colado: true });
  assert.equal(N.motivoParaNaoAndar(arq, est, c, '2a'), 'O Superglue te cola: ainda não dá para avançar.');
  assert.equal(N.motivoParaNaoDesconectar(c), 'O Superglue te cola: só a desconexão insegura.');
  N.comecoDoTurno(c);
  assert.deepEqual([c.preso, c.colado], [1, true]);
  N.comecoDoTurno(c);
  assert.deepEqual([c.preso, c.colado], [0, undefined]);
  assert.equal(N.motivoParaNaoAndar(arq, est, c, '2a'), null);
  c.preso = 2;
  assert.equal(N.motivoParaNaoDesconectar(c), 'O Kraken te prende: até o fim do seu próximo turno, só a desconexão insegura.');
  assert.deepEqual(N.efeitoDoPrograma('hellbolt'), { cerebro: true, fogo: true });
  assert.deepEqual(N.efeitoDoPrograma('worm'), {});
  assert.deepEqual(N.efeitoDoPrograma(''), {});
  assert.equal(N.resolverAtaque({ nome: 'Nyx' }, { tipo: 'netrunner', npc: 'n1' }, { ataque: 9, defesa: 8, programa: 'Hellbolt' }, () => 'Rato').texto, 'Rato usa o Hellbolt (9 contra 8) e acerta Nyx.');
});

// ---------------- Pela API ----------------
// Os dados: a fila guarda a face de cada dado (o d10 de 1 tira outro; por isso o "baixo" é 2). A Nyx (Interface 6, HP 40):
// o deck com o Armor (p1), o Speedy Gonzalvez (p2) e o Sword (p3), mais os extras.
const fichaDaNyx = (extras = []) => ({
  nome: 'Iris "Nyx" Tanaka', role: 'netrunner', rankRole: 6, stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, LUCK: 4 },
  resultado: {
    stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, LUCK: 4 }, derivados: { hp: 40 }, pericias: [],
    itens: [
      { uid: 'd1', id: 'core_gear:cyberdeck', nome: 'Cyberdeck', uso: 'equipado' },
      { uid: 'p1', id: 'core_programs:armor', nome: 'Armor' },
      { uid: 'p2', id: 'core_programs:speedy-gonzalvez', nome: 'Speedy Gonzalvez' },
      { uid: 'p3', id: 'core_programs:sword', nome: 'Sword' },
      ...extras
    ]
  }
});
const fichaDoJax = { nome: 'Jax', role: 'solo', stats: { REF: 8 }, resultado: { stats: { REF: 8 }, derivados: { hp: 45 }, pericias: [] } };
const NYX = 'Iris "Nyx" Tanaka';
const extra = (uid, id, nome) => ({ uid, id, nome });

async function netrun(t, andares, { extras } = {}) {
  const m = await montar(t, {});
  const bruno = await m.jogador('Bruno', fichaDaNyx(extras));
  const ana = await m.jogador('Ana', fichaDoJax);
  const rato = (await m.op('npc.salvar', { npc: { nome: 'Rato', hp: 8, stats: { REF: 5 }, pericias: [{ nome: 'Interface', base: 4 }] } })).json.resultado.id;
  const lista = typeof andares === 'function' ? andares(rato) : andares;
  const arq = (await m.op('arquitetura.salvar', { arquitetura: { nome: 'Teste', andares: lista } })).json.resultado.id;
  const cena = (await m.op('cena.criar', { nome: 'Prédio', largura: 2000, altura: 1000, grade: { tamanho: 100 } })).json.resultado.cena;
  const nyx = (await m.op('token.criar', { cena, personagem: bruno.personagem.id, x: 150, y: 150 })).json.resultado.token;
  const jax = (await m.op('token.criar', { cena, personagem: ana.personagem.id, x: 250, y: 150 })).json.resultado.token;
  await m.op('cena.ativar', { cena });
  const ponto = (await m.op('net.ponto.criar', { cena, x: 350, y: 150, ponto: { nome: 'Terminal', arquitetura: arq, reiniciar: false } })).json.resultado.ponto;
  const estado = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json;
  const run = async (cookie = null) => (await estado(cookie)).cena.net.find(item => item.ponto === ponto);
  const eu = async (cookie = bruno.cookie) => (await run(cookie)).corredores.find(c => c.token === nyx);
  const token = async (cookie = bruno.cookie) => (await estado(cookie)).cena.tokens.find(item => item.id === nyx);
  const ultima = async (cookie = null) => { const registro = (await estado(cookie)).registro; return registro[registro.length - 1]; };
  const ficha = async () => (await m.pedir(`/api/personagens/${bruno.personagem.id}`, { cookie: bruno.cookie })).json.personagem;
  const acao = (tipo, corpo = {}, cookie = bruno.cookie) => m.op(tipo, { ponto, token: nyx, ...corpo }, cookie);
  const log = async () => (await run()).log.map(item => item.texto).join(' | ');
  await acao('net.conectar');
  return { m, bruno, ana, rato, cena, nyx, jax, ponto, estado, run, eu, token, ultima, ficha, acao, log };
}
async function jogoDe(r, uids) {
  const itens = (await r.ficha()).mesa.itens;
  return Object.fromEntries(uids.map(uid => [uid, (itens.find(item => item.uid === uid) || {}).jogo || null]));
}
const rolagensDe = cartao => cartao.net.rolagens.map(item => [item.quem, item.rotulo, item.rolagem.total]);
const ligados = async r => (await r.token()).netrunner.programas.filter(p => p.ativo).map(p => p.nome);

test('o jogador ataca com o Sword no demônio, com o Hellbolt e o DeckKRASH no netrunner inimigo; o programa desativa depois', async t => {
  const r = await netrun(t, rato => [linha(1, 'demonio', { demonio: 'imp' }), linha(1, 'netrunner', { npc: rato })], {
    extras: [extra('p4', 'core_programs:hellbolt', 'Hellbolt'), extra('p5', 'core_programs:deckkrash', 'DeckKRASH')]
  });
  await r.acao('net.mover', { destino: '1a' });
  const atacar = (programa, alvo, corpo = {}, cookie) => r.acao('net.programa.atacar', { programa, alvo, ...corpo }, cookie);
  assert.equal((await atacar('p3', '1a.0')).json.erro, 'Ative Sword antes de atacar com ele.');
  assert.equal((await atacar('p1', '1a.0')).json.erro, 'Armor não é um programa de ataque.');
  assert.equal((await atacar('p9', '1a.0')).json.erro, 'Esse programa não está no deck equipado.');
  await r.acao('net.programa', { programa: 'p3', ativo: true });
  assert.equal((await atacar('p3', '1a.1')).json.erro, 'Sword é anti-programa: só afeta o Black ICE e os demônios.');
  assert.equal((await atacar('p3', '1a.0', {}, r.ana.cookie)).status, 403, 'só o dono e o mestre');
  // O Sword no Imp: 6 + 1 (ATK) + 7 + 1 (Sorte) = 15 contra a Interface 3 + 5 = 8; 3d6 = 12 na REZ (15 → 3).
  r.m.fila.push(7, 5, 4, 4, 4);
  const sword = await atacar('p3', '1a.0', { sorte: 1 });
  assert.equal(sword.status, 200, sword.text);
  assert.deepEqual(sword.json.resultado, { total: 15, ok: true });
  const cartao = await r.ultima();
  assert.deepEqual([cartao.net.acao, cartao.net.titulo, cartao.net.alvo, cartao.net.resultado], ['programa', 'Sword', 'Imp', 'passou']);
  assert.deepEqual(rolagensDe(cartao), [[NYX, 'Sword', 15], ['Imp', 'Defesa', 8]]);
  assert.equal(cartao.net.frase, `Sword (15 contra 8): ${NYX} acertou o Imp: 12 de REZ, fica com 3.`);
  assert.deepEqual(cartao.net.notas, ['Sword desativou depois do ataque.']);
  assert.deepEqual(await ligados(r), []);
  assert.equal((await r.token()).sorte.atual, 3, 'a Sorte gasta');
  await r.m.op('token.ficha', { token: r.nyx });
  assert.equal((await r.token()).sorte.atual, 3, 'a Sorte gasta ficou na ficha');
  assert.deepEqual(await jogoDe(r, ['p3']), { p3: { ativo: false } });
  // Errou (6 + 1 + 2 = 9 contra 3 + 9 = 12): a REZ fica, e desativa do mesmo jeito.
  await r.acao('net.programa', { programa: 'p3', ativo: true });
  r.m.fila.push(2, 9);
  await atacar('p3', '1a.0');
  assert.equal((await r.ultima()).net.frase, `Sword (9 contra 12): ${NYX} errou o Imp.`);
  assert.equal((await r.ultima()).net.resultado, 'falhou');
  assert.equal((await r.run()).completa.find(no => no.id === '1a').conteudos[0].rezAtual, 3);
  assert.deepEqual(await ligados(r), []);
  // O Hellbolt no Rato (o anti-pessoal; no demônio não): 6 + 2 + 8 = 16 contra 4 + 3 = 7; 2d6 = 6 no cérebro (HP 8) e o fogo.
  await r.acao('net.programa', { programa: 'p4', ativo: true });
  assert.equal((await atacar('p4', '1a.0')).json.erro, 'Hellbolt é anti-pessoal: só afeta netrunners.');
  r.m.fila.push(8, 3, 3, 3);
  await atacar('p4', '1a.1');
  const hellbolt = await r.ultima();
  assert.equal(hellbolt.net.frase, `Hellbolt (16 contra 7): ${NYX} acertou Rato: 6 no cérebro.`);
  assert.deepEqual(hellbolt.net.notas, ['Rato pegou fogo: 2 no HP no fim de cada turno, até apagar (o mestre aplica; o Insulated Wiring evita).', 'Hellbolt desativou depois do ataque.']);
  // O DeckKRASH: 6 + 0 + 5 = 11 contra 4 + 2 = 6; sem dano, ele cai da NET.
  await r.acao('net.programa', { programa: 'p5', ativo: true });
  r.m.fila.push(5, 2);
  await atacar('p5', '1a.1');
  const krash = await r.ultima();
  assert.equal(krash.net.frase, `DeckKRASH (11 contra 6): ${NYX} acertou Rato.`);
  assert.deepEqual(krash.net.notas, ['Rato caiu da NET (desconexão insegura): sofre os Black ICE ativos que encontrou (o mestre aplica; a KRASH Barrier evita).', 'DeckKRASH desativou depois do ataque.']);
  await r.acao('net.programa', { programa: 'p4', ativo: true });
  assert.equal((await atacar('p4')).json.erro, 'Não há netrunner inimigo ativo neste andar.');
  // Em combate, o ataque é mais 1 Ação NET.
  r.m.fila.push(5, 5);
  await r.m.op('combate.iniciar', { tokens: [r.nyx, r.jax] });
  await r.acao('net.programa', { programa: 'p3', ativo: true });
  r.m.fila.push(2, 9);
  await atacar('p3', '1a.0');
  assert.equal((await r.eu()).acoes, 2);
});

test('o netrunner inimigo usa programas: o Shield para o Hellbolt uma vez, o Armor tira 4 do Vrizzbolt, o Flak zera o ATK', async t => {
  const r = await netrun(t, rato => [linha(1, 'netrunner', { npc: rato })], {
    extras: [extra('p4', 'core_programs:shield', 'Shield'), extra('p5', 'core_programs:flak', 'Flak'), extra('p6', 'core_programs:shield', 'Shield')]
  });
  await r.acao('net.mover', { destino: '1a' });
  const atacar = programa => r.acao('net.inimigo.atacar', { inimigo: '1a.0', ...(programa ? { programa } : {}) }, null);
  assert.equal((await atacar('armor')).json.erro, 'Só o netrunner inimigo usa programa de ataque.');
  await r.acao('net.programa', { programa: 'p4', ativo: true });
  assert.equal((await r.acao('net.programa', { programa: 'p6', ativo: true })).json.erro, 'Já tem um Shield ativo (uma cópia por vez).');
  await r.acao('net.programa', { programa: 'p1', ativo: true });
  // O Hellbolt: Interface 4 + 2 + 8 = 14 contra 6 + 3 = 9; o Shield para o 2d6 e desliga; o fogo pega.
  r.m.fila.push(8);
  assert.deepEqual((await atacar('hellbolt')).json.resultado, { esperando: true });
  assert.match(await r.log(), /Rato usa o Hellbolt em Iris "Nyx" Tanaka/);
  const pedida = (await r.eu()).reacao;
  assert.deepEqual([pedida.tipo, pedida.ataque, pedida.programa], ['defesa', 14, 'Hellbolt']);
  r.m.fila.push(3, 4, 4);
  await r.acao('net.reagir');
  const hellbolt = await r.ultima();
  assert.deepEqual(rolagensDe(hellbolt), [['Rato', 'Hellbolt', 14], [NYX, 'Defesa contra o Rato', 9]]);
  assert.equal(hellbolt.net.frase, `Rato usa o Hellbolt (14 contra 9) e acerta ${NYX}.`);
  assert.deepEqual(hellbolt.net.notas, [`O Shield de ${NYX} parou o dano (o Hellbolt de Rato) e se desativou.`, `${NYX} pegou fogo: 2 no HP no fim de cada turno, até apagar.`]);
  assert.equal((await r.token()).hp.atual, 40);
  assert.deepEqual(await ligados(r), ['Armor']);
  assert.equal((await r.acao('net.programa', { programa: 'p4', ativo: true })).json.erro, 'Shield já foi usado nesta netrun (cada cópia uma vez por netrun).');
  // O Vrizzbolt: 4 + 1 + 9 = 14 contra 6 + 2 = 8; 1d6 = 6, o Armor tira 4; e a Ação NET a menos.
  r.m.fila.push(9);
  await atacar('vrizzbolt');
  r.m.fila.push(2, 6);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX} levou 2 no cérebro (o Vrizzbolt de Rato; o Armor tirou 4): HP 40 → 38.`, `${NYX} terá 1 Ação NET a menos no próximo turno (no mínimo 2).`]);
  // O Flak zera o ATK do Banhammer (4 + 0 + 9 = 13); acertando (8), 3d6 = 9 na REZ do Flak (o 2 sorteia entre o Armor e o Flak;
  // o Sword ativo, sem REZ, não entra no sorteio).
  await r.acao('net.programa', { programa: 'p5', ativo: true });
  await r.acao('net.programa', { programa: 'p3', ativo: true });
  r.m.fila.push(9);
  await atacar('banhammer');
  assert.equal((await r.eu()).reacao.ataque, 13);
  r.m.fila.push(2, 2, 3, 3, 3);
  await r.acao('net.reagir');
  const banhammer = await r.ultima();
  assert.deepEqual(banhammer.net.rolagens[0].rolagem.partes.map(p => [p.rotulo, p.valor]).slice(0, 2), [['Interface', 4], ['Banhammer (o Flak zerou)', 0]]);
  assert.deepEqual(banhammer.net.notas, ['Flak levou 9 de REZ e desativou (REZ 0).']);
  const flak = (await r.token()).netrunner.programas.find(p => p.id === 'p5');
  assert.deepEqual([flak.ativo, flak.rezAtual, Boolean(flak.destruido)], [false, 0, false]);
  assert.equal((await r.acao('net.programa', { programa: 'p5', ativo: true })).json.erro, 'Flak foi destruído ou está sem REZ.');
  // O mestre devolve a REZ; o Flak continua usado nesta netrun.
  assert.equal((await r.m.op('net.programa.rez', { token: r.nyx, programa: 'p5' }, r.bruno.cookie)).status, 403);
  assert.equal((await r.m.op('net.programa.rez', { token: r.nyx, programa: 'p2' })).status, 200, 'o Speedy já cheio');
  assert.equal((await r.m.op('net.programa.rez', { token: r.nyx, programa: 'p3' })).json.erro, 'Esse programa não tem REZ para devolver.');
  await r.m.op('net.programa.rez', { token: r.nyx, programa: 'p5' });
  assert.equal((await r.token()).netrunner.programas.find(p => p.id === 'p5').rezAtual, 7);
  assert.equal((await r.acao('net.programa', { programa: 'p5', ativo: true })).json.erro, 'Flak já foi usado nesta netrun (cada cópia uma vez por netrun).');
  assert.deepEqual(await jogoDe(r, ['p1', 'p4', 'p5']), { p1: { ativo: true }, p4: { ativo: false }, p5: { ativo: false, rezPerdida: 0 } });
  // O Zap do netrunner inimigo não é programa: o rótulo é o Zap, e o Armor tira 4.
  r.m.fila.push(9);
  await atacar();
  r.m.fila.push(2, 5);
  await r.acao('net.reagir');
  assert.deepEqual(rolagensDe(await r.ultima())[0], ['Rato', 'Zap', 13]);
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX} levou 1 no cérebro (o Zap de Rato; o Armor tirou 4): HP 38 → 37.`]);
});

test('a Backup Drive salva o programa do Poison Flatline e do Killer; o Superglue cola, o Nervescrub tira 1d6 e o DeckKRASH derruba', async t => {
  const r = await netrun(t, rato => [linha(1, 'netrunner', { npc: rato }), linha(2, 'ice', { ice: 'killer' })], {
    extras: [extra('h1', 'core_upgrades:backup-drive', 'Backup Drive')]
  });
  assert.equal((await r.token()).netrunner.backup, true);
  await r.acao('net.mover', { destino: '1a' });
  const atacar = programa => r.acao('net.inimigo.atacar', { inimigo: '1a.0', programa }, null);
  // O Poison Flatline: 4 + 0 + 9 = 13 contra 8; o 3 sorteia o Sword, que vai para a Backup Drive.
  r.m.fila.push(9);
  await atacar('poison-flatline');
  r.m.fila.push(2, 3);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['Sword foi salvo na Backup Drive (o Poison Flatline de Rato ia destruir).']);
  assert.equal((await r.acao('net.programa', { programa: 'p3', ativo: true })).json.erro, 'Sword está na Backup Drive: reinstale antes.');
  assert.deepEqual(await jogoDe(r, ['p3']), { p3: { ativo: false, salvo: true } });
  await r.m.op('token.ficha', { token: r.nyx });
  assert.equal((await r.token()).netrunner.programas.find(p => p.id === 'p3').salvo, true, 'a ficha guarda o salvo');
  assert.equal((await r.acao('net.programa', { programa: 'p3', ativo: true })).json.erro, 'Sword está na Backup Drive: reinstale antes.');
  // Reinstalar: uma Ação Carnal, de quem controla o token.
  assert.equal((await r.m.op('net.backup', { token: r.nyx }, r.ana.cookie)).status, 403);
  assert.equal((await r.m.op('net.backup', { token: r.nyx }, r.bruno.cookie)).status, 200);
  assert.match(await r.log(), /Iris "Nyx" Tanaka reinstalou da Backup Drive \(uma Ação Carnal\): Sword\./);
  assert.deepEqual(await jogoDe(r, ['p3']), { p3: { ativo: false, salvo: false } });
  assert.equal((await r.m.op('net.backup', { token: r.nyx }, r.bruno.cookie)).json.erro, 'Nada salvo na Backup Drive.');
  assert.equal((await r.acao('net.programa', { programa: 'p3', ativo: true })).status, 200);
  // O Nervescrub: −1d6 = −2 em INT, REF e DEX por 1 hora.
  r.m.fila.push(9);
  await atacar('nervescrub');
  r.m.fila.push(2, 2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX}: −2 em INT, REF e DEX por 1 hora (no mínimo 1).`]);
  assert.deepEqual((await r.token()).penalidadesNet, [{ ice: 'nervescrub', nome: 'Nervescrub', valores: { INT: -2, REF: -2, DEX: -2 } }]);
  // O Superglue: 1d6 = 3 rodadas; não desce nem desconecta com segurança.
  r.m.fila.push(8);
  await atacar('superglue');
  r.m.fila.push(2, 3);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`O Superglue cola ${NYX} por 3 rodadas: não avança nem desconecta com segurança.`]);
  assert.deepEqual([(await r.eu()).preso, (await r.eu()).colado], [4, true]);
  assert.equal((await r.acao('net.desconectar')).json.erro, 'O Superglue te cola: só a desconexão insegura.');
  assert.equal((await r.acao('net.mover', { destino: '2a' })).json.erro, 'O Superglue te cola: ainda não dá para avançar.');
  // O DeckKRASH derruba (sem a KRASH Barrier).
  r.m.fila.push(9);
  await atacar('deckkrash');
  r.m.fila.push(2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX} caiu da NET (desconexão insegura).`]);
  assert.equal(await r.eu().catch(() => 'fora'), 'fora', 'fora da NET, a Nyx não vê o netrun');
  assert.equal((await r.run()).corredores.length, 0);
  assert.match(await r.log(), /caiu da NET \(derrubado pelo DeckKRASH de Rato\)/);
  // O Killer zera a REZ do Speedy: a Backup Drive o salva (no estado em que estava).
  await r.acao('net.conectar');
  await r.acao('net.programa', { programa: 'p2', ativo: true });
  await r.acao('net.mover', { destino: '1a' });
  await r.m.op('net.inimigo.ajustar', { ponto: r.ponto, inimigo: '1a.0', fora: true });
  await r.acao('net.mover', { destino: '2a' });
  r.m.fila.push(2, 9, 1, 6, 6, 6, 6);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['Speedy Gonzalvez levou 24 de REZ e desativou; a Backup Drive o salvou.']);
  assert.deepEqual(await jogoDe(r, ['p2']), { p2: { ativo: false, salvo: true, rezPerdida: 7 } });
});

test('o sorteio pula o salvo, o Hellbolt derruba o Rato, o Insulated Wiring segura o fogo e o Nervescrub soma ao Liche', async t => {
  const r = await netrun(t, rato => [linha(1, 'netrunner', { npc: rato }), linha(2, 'ice', { ice: 'asp' }), linha(3, 'ice', { ice: 'liche' }), linha(3, 'netrunner', { nome: 'Fantasma' })], {
    extras: [extra('h1', 'core_upgrades:backup-drive', 'Backup Drive'), extra('h2', 'core_upgrades:insulated-wiring', 'Insulated Wiring'), extra('p4', 'core_programs:hellbolt', 'Hellbolt')]
  });
  await r.acao('net.mover', { destino: '1a' });
  const atacar = (inimigo, programa) => r.acao('net.inimigo.atacar', { inimigo, programa }, null);
  // Dois Poison Flatline: o 1 sorteia o primeiro que não está salvo (o Armor, depois o Speedy).
  r.m.fila.push(9);
  await atacar('1a.0', 'poison-flatline');
  r.m.fila.push(2, 1);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['Armor foi salvo na Backup Drive (o Poison Flatline de Rato ia destruir).']);
  r.m.fila.push(9);
  await atacar('1a.0', 'poison-flatline');
  r.m.fila.push(2, 1);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['Speedy Gonzalvez foi salvo na Backup Drive (o Poison Flatline de Rato ia destruir).']);
  // O Hellbolt da Nyx: 6 + 2 + 8 = 16 contra 4 + 2 = 6; 2d6 = 9 no cérebro do Rato (HP 8): ele cai da NET.
  await r.acao('net.programa', { programa: 'p4', ativo: true });
  r.m.fila.push(8, 2, 5, 4);
  await r.acao('net.programa.atacar', { programa: 'p4', alvo: '1a.0' });
  assert.equal((await r.ultima()).net.frase, `Hellbolt (16 contra 6): ${NYX} acertou Rato: 9 no cérebro. Rato caiu da NET.`);
  assert.equal((await atacar('1a.0', 'hellbolt')).status, 409, 'fora da NET, o Rato não ataca');
  // O Asp: o 1 sorteia o primeiro que não está salvo nem destruído (o Sword), e a Backup Drive o salva.
  await r.acao('net.mover', { destino: '2a' });
  r.m.fila.push(2, 9, 1);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['Sword foi salvo na Backup Drive (o Asp ia destruir).']);
  // O Liche: −3 (o Slide passa pelo Asp); o Nervescrub do Fantasma (sem ficha: Interface 0) entra junto, sem tirar o do Liche.
  r.m.fila.push(9, 2);
  await r.acao('net.habilidade', { habilidade: 'slide', alvo: '2a.0' });
  await r.acao('net.mover', { destino: '3a' });
  r.m.fila.push(2, 9, 3);
  await r.acao('net.reagir');
  r.m.fila.push(9);
  await atacar('3a.1', 'nervescrub');
  r.m.fila.push(2, 2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.token()).penalidadesNet, [
    { ice: 'liche', nome: 'Liche', valores: { INT: -3, REF: -3, DEX: -3 } },
    { ice: 'nervescrub', nome: 'Nervescrub', valores: { INT: -2, REF: -2, DEX: -2 } }
  ]);
  // O Hellbolt do Fantasma: o Insulated Wiring segura o fogo.
  r.m.fila.push(9);
  await atacar('3a.1', 'hellbolt');
  r.m.fila.push(2, 3, 3);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX} levou 6 no cérebro (o Hellbolt de Fantasma): HP 40 → 34.`, 'O fogo do Hellbolt não pegou: o deck tem o Insulated Wiring.']);
  assert.equal((await r.token()).fogo, undefined);
});

test('a KRASH Barrier segura o DeckKRASH; o netrunner inimigo sem ficha: o mestre aplica o dano, e o DeckKRASH o derruba', async t => {
  const r = await netrun(t, [linha(1, 'netrunner', { nome: 'Fantasma' })], {
    extras: [extra('h3', 'core_upgrades:krash-barrier', 'KRASH Barrier'), extra('p4', 'core_programs:hellbolt', 'Hellbolt'), extra('p5', 'core_programs:deckkrash', 'DeckKRASH')]
  });
  await r.acao('net.mover', { destino: '1a' });
  // O DeckKRASH do Fantasma (Interface 0 + 0 + 9 = 9 contra 6 + 2 = 8): a KRASH Barrier segura a conexão.
  r.m.fila.push(9);
  await r.acao('net.inimigo.atacar', { inimigo: '1a.0', programa: 'deckkrash' }, null);
  r.m.fila.push(2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`A KRASH Barrier segurou a conexão: o DeckKRASH de Fantasma não derrubou ${NYX}.`]);
  assert.equal((await r.eu()).no, '1a');
  // O Hellbolt da Nyx (6 + 2 + 8 = 16 contra 0 + 2): 2d6 = 6, e o Fantasma não tem ficha com HP.
  await r.acao('net.programa', { programa: 'p4', ativo: true });
  r.m.fila.push(8, 2, 3, 3);
  await r.acao('net.programa.atacar', { programa: 'p4', alvo: '1a.0' });
  assert.equal((await r.ultima()).net.frase, `Hellbolt (16 contra 2): ${NYX} acertou Fantasma: 6 no cérebro (sem ficha com HP: o mestre aplica o dano).`);
  // O DeckKRASH da Nyx (6 + 0 + 5 = 11 contra 2): sem dano, nada de "sem ficha"; ele cai da NET.
  await r.acao('net.programa', { programa: 'p5', ativo: true });
  r.m.fila.push(5, 2);
  await r.acao('net.programa.atacar', { programa: 'p5', alvo: '1a.0' });
  assert.equal((await r.ultima()).net.frase, `DeckKRASH (11 contra 2): ${NYX} acertou Fantasma.`);
  assert.equal((await r.acao('net.programa.atacar', { programa: 'p4', alvo: '1a.0' })).json.erro, 'Ative Hellbolt antes de atacar com ele.');
});
