// Testes dos inimigos na NET (M13, fase 3; a onda 1 do bloco 2): as regras puras (mesa-net.js) e, pela API, a
// velocidade na chegada, o ataque do inimigo e a defesa do jogador (com a Sorte e o prazo), o Zap, o Slide, os programas
// e o efeito de cada Black ICE na ficha.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const N = require('./mesa-net');
const { montar } = require('./teste-ajuda');

const textoDaWiki = arquivo => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8');
const linha = (andar, tipo, extra = {}) => ({ andar, ramo: 'a', tipo, ...extra });
// Uma arquitetura lida, com o estado novo e um corredor no andar dado.
function cenario(andares, no = '1a') {
  const crua = { id: 'a1', nome: 'Teste', andares: N.limparAndares(andares) };
  const arq = N.lerArquitetura(crua);
  const est = N.estadoNovo(crua);
  const corredor = N.novoCorredor({ token: 't1', nome: 'Nyx', rank: 6 });
  corredor.no = no;
  est.corredores.push(corredor);
  return { arq, est, corredor };
}

// ---------------- As regras puras ----------------
test('o Zap: o empate é da defesa; acertando, o 1d6 sai da REZ (em 0, o inimigo cai); no netrunner, vai para o cérebro', () => {
  const { arq, est, corredor } = cenario([linha(1, 'ice', { ice: 'hellhound' }), linha(1, 'netrunner', { nome: 'Rato' })]);
  const [ice, rato] = N.conteudosDoNo(arq, '1a');
  assert.deepEqual(N.resolverZap(est, corredor, ice, { total: 9, defesa: 9, dano: 4 }), { texto: 'Zap (9 contra 9): Nyx errou o Hellhound.', tipo: 'falha', acertou: false });
  assert.equal(N.rezDe(est, ice), 20, 'errou: a REZ fica');
  assert.match(N.resolverZap(est, corredor, ice, { total: 10, defesa: 9, dano: 4 }).texto, /acertou o Hellhound: 4 de REZ, fica com 16/);
  assert.equal(N.rezDe(est, ice), 16);
  const caiu = N.resolverZap(est, corredor, ice, { total: 20, defesa: 3, dano: 16 });
  assert.equal(caiu.texto, 'Zap (20 contra 3): Nyx acertou o Hellhound: 16 de REZ, e ele caiu.');
  assert.equal(N.inimigoAtivo(est, ice), false);
  assert.deepEqual(N.resolverZap(est, corredor, rato, { total: 12, defesa: 8, dano: 5 }), { texto: 'Zap (12 contra 8): Nyx acertou Rato: 5 no cérebro.', tipo: 'ok', acertou: true });
  assert.equal(N.resolverZap(est, corredor, rato, { total: 7, defesa: 8, dano: 0 }).texto, 'Zap (7 contra 8): Nyx errou Rato.');
});

test('o Slide: contra a PER do Black ICE (o empate é dele), uma vez por turno em combate; o Skunk ativo tira 2 cada', () => {
  const { arq, est, corredor } = cenario([linha(1, 'ice', { ice: 'wisp' }), linha(1, 'ice', { ice: 'skunk' }), linha(1, 'ice', { ice: 'skunk' }), linha(2, 'senha', { dv: 6 })]);
  const [wisp, skunk1, skunk2] = N.conteudosDoNo(arq, '1a');
  assert.equal(N.motivoParaNaoAndar(arq, est, corredor, '2a'), 'O Wisp deste andar te segura: derrube a REZ dele ou use o Slide.');
  assert.equal(N.resolverSlide(corredor, wisp, { total: 8, per: 8 }).tipo, 'falha');
  assert.deepEqual(corredor.escapou, []);
  assert.equal(N.resolverSlide(corredor, wisp, { total: 9, per: 8 }).texto, 'Slide (9 contra 8): Nyx escapou do Wisp e pode seguir para um andar vizinho.');
  assert.deepEqual(corredor.escapou, [wisp.chave]);
  N.resolverSlide(corredor, wisp, { total: 9, per: 8 });
  assert.deepEqual(corredor.escapou, [wisp.chave], 'sem repetir');
  assert.equal(N.motivoParaNaoSlide(corredor, true), null);
  corredor.slides = 1;
  assert.equal(N.motivoParaNaoSlide(corredor, true), 'O Slide é uma vez por turno.');
  assert.equal(N.motivoParaNaoSlide(corredor, false), null, 'fora de combate, não conta');
  corredor.skunks = [skunk1.chave, skunk2.chave];
  assert.equal(N.penalidadeDoSkunk(arq, est, corredor), -4, 'acumula');
  N.mudarRez(est, skunk2, 0);
  assert.equal(N.penalidadeDoSkunk(arq, est, corredor), -2, 'só o Skunk ainda ativo');
  assert.equal(N.penalidadeDoSkunk(arq, est, { skunks: [] }), 0);
});

test('a velocidade e o ataque: o empate não é do Black ICE nem do inimigo; quem ataca e quem é atacado', () => {
  const { arq, est, corredor } = cenario([linha(1, 'ice', { ice: 'giant' }), linha(1, 'demonio', { demonio: 'efreet' }), linha(1, 'netrunner', { npc: 'n1' }), linha(2, 'ice', { ice: 'asp' })]);
  const [giant, efreet, rato] = N.conteudosDoNo(arq, '1a');
  assert.deepEqual(N.resolverVelocidade(corredor, giant, { meu: 8, dele: 8 }), { iceVence: false, texto: 'Velocidade (8 contra 8): Nyx viu o Giant a tempo.', tipo: 'ok' });
  assert.deepEqual(N.resolverVelocidade(corredor, giant, { meu: 8, dele: 9 }), { iceVence: true, texto: 'Velocidade (8 contra 9): o Giant foi mais rápido e age na hora.', tipo: 'falha' });
  assert.deepEqual(N.resolverAtaque(corredor, giant, { ataque: 12, defesa: 12 }), { acertou: false, texto: 'O Giant ataca (12 contra 12), e Nyx se defende.', tipo: 'ok' });
  assert.deepEqual(N.resolverAtaque(corredor, efreet, { ataque: 13, defesa: 12 }), { acertou: true, texto: 'O Efreet usa o Zap (13 contra 12) e acerta Nyx.', tipo: 'falha' });
  assert.equal(N.resolverAtaque(corredor, rato, { ataque: 13, defesa: 2 }, id => (id === 'n1' ? 'Rato da ficha' : '')).texto, 'Rato da ficha usa o Zap (13 contra 2) e acerta Nyx.');
  // A defesa e o ataque de cada um: o Black ICE pela tabela; o demônio e o netrunner pela Interface.
  assert.deepEqual([N.defesaDoInimigo(giant), N.ataqueDoInimigo(giant)], [4, 8]);
  assert.deepEqual([N.defesaDoInimigo(efreet), N.ataqueDoInimigo(efreet)], [4, 4]);
  assert.deepEqual([N.defesaDoInimigo(rato, 5), N.ataqueDoInimigo(rato, 5), N.defesaDoInimigo(rato)], [5, 5, 0]);
  // Quem ataca: os ativos do andar dele, menos o Black ICE driblado (o demônio não se dribla).
  assert.deepEqual(N.inimigosQueAtacam(arq, est, corredor).map(c => c.chave), ['1a.0', '1a.1', '1a.2']);
  corredor.escapou = ['1a.0', '1a.1'];
  assert.deepEqual(N.inimigosQueAtacam(arq, est, corredor).map(c => c.chave), ['1a.1', '1a.2']);
  est.fora = ['1a.2'];
  assert.deepEqual(N.inimigosQueAtacam(arq, est, corredor).map(c => c.chave), ['1a.1'], 'o netrunner fora da NET não ataca');
  assert.deepEqual(N.alvosDoInimigo(arq, est, '1a.1').map(c => c.nome), ['Nyx']);
  assert.deepEqual(N.alvosDoInimigo(arq, est, '1a.0'), [], 'o driblado não alcança');
  assert.deepEqual(N.alvosDoInimigo(arq, est, '2a.0'), [], 'o de outro andar não alcança');
});

test('o efeito de cada Black ICE é o da tabela da wiki, e a queda insegura traz o Black ICE encontrado', () => {
  const tabela = textoDaWiki('system-rules.js');
  for (const [id, ice] of Object.entries(N.BLACK_ICE)) {
    const efeito = N.efeitoDoIce(id);
    assert.ok(tabela.includes(`'${ice.nome}', '${ice.classe}'`), `${ice.nome} na tabela da wiki`);
    assert.equal(Boolean(efeito.cerebro), /no cérebro/.test(ice.efeito), `${ice.nome}: o dano no cérebro`);
    assert.equal(Boolean(efeito.cerebro), Boolean(ice.dano) && ice.classe === 'Anti-pessoal', `${ice.nome}: o dano é o do cérebro`);
    assert.equal(Boolean(efeito.programa), ice.classe === 'Anti-programa', `${ice.nome}: o anti-programa`);
  }
  assert.deepEqual(N.efeitoDoIce('liche').penalidade, ['INT', 'REF', 'DEX']);
  assert.deepEqual(N.efeitoDoIce('scorpion').penalidade, ['MOVE']);
  assert.deepEqual(N.efeitoDoIce('nenhum'), { cerebro: true }, 'o Black ICE sem modelo: o dano no cérebro');
  assert.deepEqual(N.efeitoDoIce('hasOwnProperty'), { cerebro: true });
  assert.equal(N.PRISAO_DO_KRAKEN, 2);
  assert.equal(N.FOGO_DO_HELLHOUND, 2);
  const { arq, est, corredor } = cenario([linha(1, 'ice', { ice: 'giant' }), linha(1, 'ice', { ice: 'wisp' }), linha(1, 'ice', { ice: 'asp' }), linha(1, 'demonio')]);
  corredor.engajado = ['1a.0', '1a.1', '1a.2', '1a.3'];
  N.mudarRez(est, N.conteudosDoNo(arq, '1a')[2], 0);
  assert.deepEqual(N.iceDaQueda(arq, est, corredor).map(c => c.ice), ['giant', 'wisp'], 'o ativo, sem o demônio');
  assert.deepEqual(N.iceDaQueda(arq, est, corredor, '1a.0').map(c => c.ice), ['wisp'], 'menos o que derrubou');
  assert.deepEqual(N.iceDaQueda(arq, est, { engajado: ['9z.0'] }), []);
});

test('os programas: o booster ativo soma, o Armor tira 4, o destruído não conta; ativar uma vez por rodada', () => {
  const programa = (chave, extra = {}) => ({ id: chave, nome: N.PROGRAMAS[chave].nome, chave, ...N.PROGRAMAS[chave], rezAtual: N.PROGRAMAS[chave].rez, ...extra });
  const net = { programas: [programa('speedy-gonzalvez', { ativo: true }), programa('worm'), programa('armor', { ativo: true }), programa('see-ya', { ativo: true, destruido: true }), programa('eraser', { ativo: true, rezAtual: 0 })] };
  assert.deepEqual(N.bonusDosProgramas(net, 'velocidade'), [{ rotulo: 'Speedy Gonzalvez', valor: 2 }]);
  assert.deepEqual(N.bonusDosProgramas(net, 'backdoor'), [], 'o Worm desativado');
  assert.deepEqual(N.bonusDosProgramas(net, 'pathfinder'), [], 'o See Ya destruído');
  assert.deepEqual(N.bonusDosProgramas(net, 'cloak'), [], 'o Eraser sem REZ');
  assert.deepEqual(N.bonusDosProgramas(null, 'velocidade'), []);
  assert.equal(N.reducaoDoArmor(net), 4);
  assert.equal(N.reducaoDoArmor({ programas: [programa('armor')] }), 0);
  assert.equal(N.reducaoDoArmor(null), 0);
  assert.equal(N.programaLigado(programa('sword', { ativo: true, rezAtual: 0 })), true, 'o programa sem REZ (o de ataque) liga');
  const corredor = { programasNaRodada: [] };
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, undefined, true, true), 'Esse programa não está no deck equipado.');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('see-ya', { destruido: true }), true, true), 'See Ya foi destruído ou está sem REZ.');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('eraser', { rezAtual: 0 }), true, true), 'Eraser foi destruído ou está sem REZ.');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('see-ya', { destruido: true, ativo: true }), false, true), null, 'desativar o destruído pode');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('armor', { ativo: true }), true, true), 'Armor já está ativo.');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('armor'), false, true), 'Armor já está desativado.');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('armor'), true, true), null);
  corredor.programasNaRodada = ['armor'];
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('armor'), true, true), 'Armor já mudou nesta rodada (cada programa uma vez por rodada).');
  assert.equal(N.motivoParaNaoMudarPrograma(corredor, programa('armor'), true, false), null, 'fora de combate, não conta');
  // A penalidade de 1 hora: soma as de cada Black ICE, no mínimo 1, e não cria o atributo que não há.
  assert.deepEqual(N.comPenalidades({ REF: 6, INT: 8, MOVE: 3 }, [{ valores: { REF: -4, INT: -4 } }, { valores: { MOVE: -5, BODY: -2 } }, { valores: { REF: -1 } }]), { REF: 1, INT: 4, MOVE: 1 });
  assert.deepEqual(N.comPenalidades({ REF: 6 }), { REF: 6 });
  assert.deepEqual(N.comPenalidades({ REF: 0, INT: 1 }, [{ valores: { REF: -2, INT: -3 } }]), { REF: 0, INT: 1 }, 'o que era 0 fica 0');
});


// ---------------- Pela API ----------------
// Os dados: a fila guarda a face de cada dado. O d10 de 10 soma outro e o de 1 tira outro (o crítico): por isso o
// "baixo" é 2. A Nyx (Interface 6, HP 40): o deck com o Armor, o Speedy Gonzalvez e o Sword; o Jax ao lado; o ponto a 4 m.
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

// andares: a lista, ou uma função que recebe o id do Rato (o netrunner inimigo da ficha do mestre: Interface 4, HP 8).
async function netrun(t, andares, { prazoDefesa, extras } = {}) {
  const m = await montar(t, { prazoDefesa });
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
  // cookie null: o mestre.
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
const hpDaFicha = doc => doc.mesa.hp.atual;
// O que a mesa gravou em cada programa da ficha (o jogo da linha do item).
async function jogoDosProgramas(r) {
  const itens = (await r.ficha()).mesa.itens;
  return Object.fromEntries(['p1', 'p2', 'p3'].map(uid => [uid, (itens.find(item => item.uid === uid) || {}).jogo || null]));
}
const rolagensDe = cartao => cartao.net.rolagens.map(item => [item.quem, item.rotulo, item.rolagem.total]);

test('a velocidade na chegada: o jogador rola (com o Speedy e a Sorte); o Hellhound vence, queima o cérebro e põe fogo', async t => {
  const r = await netrun(t, [linha(1, 'ice', { ice: 'hellhound' }), linha(2, 'arquivo', { dv: 6 })]);
  // Os programas: ativar vai para o token e para a ficha.
  assert.equal((await r.acao('net.programa', { programa: 'p1', ativo: true })).status, 200);
  assert.equal((await r.acao('net.programa', { programa: 'p2', ativo: true })).status, 200);
  assert.match((await r.acao('net.programa', { programa: 'p2', ativo: true })).json.erro, /Speedy Gonzalvez já está ativo/);
  assert.match((await r.acao('net.programa', { programa: 'zz', ativo: true })).json.erro, /não está no deck/);
  assert.equal((await r.acao('net.programa', { programa: 'p1', ativo: true }, r.ana.cookie)).status, 403);
  assert.deepEqual((await r.token()).netrunner.programas.map(p => [p.nome, p.ativo]), [['Armor', true], ['Speedy Gonzalvez', true], ['Sword', false]]);
  assert.match(await r.log(), /Tanaka ativou Armor\. \| .*Tanaka ativou Speedy Gonzalvez/);
  await r.acao('net.mover', { destino: '1a' });
  const pedida = (await r.eu()).reacao;
  assert.deepEqual([pedida.tipo, pedida.inimigo], ['velocidade', 'Hellhound']);
  assert.ok(Date.parse(pedida.prazo) > Date.now(), 'com prazo');
  assert.equal((await r.eu(null)).reacao.tipo, 'velocidade', 'o mestre vê o que se espera');
  assert.match(await r.log(), /Tanaka encontrou o Hellhound: a velocidade decide quem age primeiro/);
  // Antes de responder, nada mais.
  assert.match((await r.acao('net.mover', { destino: '2a' })).json.erro, /Responda antes: velocidade contra o Hellhound/);
  assert.match((await r.acao('net.programa', { programa: 'p3', ativo: true })).json.erro, /Responda antes/);
  assert.match((await r.acao('net.habilidade', { habilidade: 'zap' })).json.erro, /Responda antes/);
  assert.match((await r.acao('net.desconectar')).json.erro, /Responda antes/);
  assert.equal((await r.acao('net.reagir', {}, r.ana.cookie)).status, 403, 'outro jogador não responde pela Nyx');
  // 6 + 2 (Speedy) + 1 (Sorte) + 2 = 11 contra 6 + 6 = 12: o Hellhound vence. 2d6 = 3 + 4 = 7, menos 4 do Armor = 3.
  r.m.fila.push(2, 6, 3, 4);
  const resposta = await r.acao('net.reagir', { sorte: 1 });
  assert.equal(resposta.status, 200, resposta.text);
  const cartao = await r.ultima(r.ana.cookie);
  assert.deepEqual([cartao.tipo, cartao.net.acao, cartao.net.titulo, cartao.net.quem, cartao.net.alvo], ['net', 'velocidade', 'Velocidade na NET', 'Hellhound', NYX]);
  assert.deepEqual(rolagensDe(cartao), [[NYX, 'Velocidade contra o Hellhound', 11], ['Hellhound', 'SPD', 12]]);
  assert.deepEqual(cartao.net.rolagens[0].rolagem.partes, [{ rotulo: 'Interface', valor: 6 }, { rotulo: 'Speedy Gonzalvez', valor: 2 }, { rotulo: 'Sorte', valor: 1 }]);
  assert.equal(cartao.net.resultado, 'falhou');
  assert.equal(cartao.net.frase, `Velocidade (11 contra 12): o Hellhound foi mais rápido e age na hora.`);
  assert.deepEqual(cartao.net.notas, [`${NYX} levou 3 no cérebro (o Hellhound; o Armor tirou 4): HP 40 → 37.`, `${NYX} pegou fogo: 2 no HP no fim de cada turno, até apagar.`]);
  const vista = await r.token();
  assert.deepEqual([vista.hp.atual, vista.fogo, vista.queima, vista.sorte.atual], [37, true, 2, vista.sorte.max - 1]);
  assert.equal(hpDaFicha(await r.ficha()), 37, 'na ficha');
  assert.equal((await r.eu()).reacao, undefined, 'respondida');
  assert.match(await r.log(), /Hellhound: 2d6 no cérebro/);
  // Respondida, ela não volta, e o Hellhound não deixa descer.
  assert.match((await r.acao('net.reagir')).json.erro, /Nada a rolar agora/);
  assert.match((await r.acao('net.mover', { destino: '2a' })).json.erro, /O Hellhound deste andar te segura/);
  // A ficha guardou os programas ativos.
  assert.deepEqual(await jogoDosProgramas(r), { p1: { ativo: true }, p2: { ativo: true }, p3: null });
});

test('a velocidade empatada é do netrunner; o Insulated Wiring segura o fogo do Hellhound', async t => {
  const r = await netrun(t, [linha(1, 'ice', { ice: 'hellhound' }), linha(2, 'ice', { ice: 'hellhound' })], { extras: [{ uid: 'h1', id: 'core_upgrades:insulated-wiring', nome: 'Insulated Wiring' }] });
  // 6 + 5 = 11 contra 6 + 5 = 11: o empate é da Nyx.
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(5, 5);
  await r.acao('net.reagir');
  const empate = await r.ultima();
  assert.deepEqual([empate.net.frase, empate.net.resultado, empate.net.notas], [`Velocidade (11 contra 11): ${NYX} viu o Hellhound a tempo.`, 'passou', []]);
  assert.equal((await r.token()).hp.atual, 40);
  // O Slide: 6 + 7 = 13 contra 6 + 6 = 12, e ela desce. O outro Hellhound vence (8 contra 15); o deck isolado não queima.
  r.m.fila.push(7, 6);
  assert.equal((await r.acao('net.habilidade', { habilidade: 'slide', alvo: '1a.0' })).status, 200);
  assert.equal((await r.acao('net.mover', { destino: '2a' })).status, 200);
  r.m.fila.push(2, 9, 2, 2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX} levou 4 no cérebro (o Hellhound): HP 40 → 36.`, 'O fogo do Hellhound não pegou: o deck tem o Insulated Wiring.']);
  assert.equal((await r.token()).fogo, undefined);
});

test('o NPC netrunner do mestre rola a velocidade na hora, sem a Sorte e sem prazo', async t => {
  const m = await montar(t);
  const arq = (await m.op('arquitetura.salvar', { arquitetura: { nome: 'T', andares: [linha(1, 'ice', { ice: 'wisp' })] } })).json.resultado.id;
  const cena = (await m.op('cena.criar', { nome: 'P', largura: 2000, altura: 1000, grade: { tamanho: 100 } })).json.resultado.cena;
  const npc = (await m.op('token.criar', { cena, npc: 'lieutenants:0', x: 150, y: 150 })).json.resultado.token;
  await m.op('cena.ativar', { cena });
  const ponto = (await m.op('net.ponto.criar', { cena, x: 250, y: 150, ponto: { nome: 'T', arquitetura: arq } })).json.resultado.ponto;
  assert.equal((await m.op('net.conectar', { ponto, token: npc })).status, 200);
  // 4 + 2 = 6 contra 4 + 9 = 13: o Wisp vence (1d6 = 2 no cérebro, 1 Ação NET a menos no próximo turno).
  m.fila.push(2, 9, 2);
  const andou = await m.op('net.mover', { ponto, token: npc, destino: '1a' });
  assert.equal(andou.status, 200, andou.text);
  const estado = (await m.pedir('/api/mesa/estado')).json;
  const corredor = estado.cena.net.find(item => item.ponto === ponto).corredores[0];
  assert.equal(corredor.reacao, undefined, 'não esperou');
  const cartao = estado.registro[estado.registro.length - 1];
  assert.equal(cartao.net.acao, 'velocidade');
  assert.deepEqual(cartao.net.rolagens.map(item => item.rolagem.total), [6, 13]);
  const token = estado.cena.tokens.find(item => item.id === npc);
  assert.deepEqual(cartao.net.notas, [`${token.nome} levou 2 no cérebro (o Wisp): HP ${token.hp.max} → ${token.hp.max - 2}.`, `${token.nome} terá 1 Ação NET a menos no próximo turno (no mínimo 2).`]);
  assert.equal(token.hp.atual, token.hp.max - 2);
});

test('o mestre faz o inimigo atacar: o jogador se defende com a Sorte; sem resposta no prazo, o servidor rola', async t => {
  const r = await netrun(t, [linha(1, 'demonio', { demonio: 'efreet' }), linha(1, 'ice', { ice: 'kraken' })], { prazoDefesa: 150 });
  // O demônio detecta; o Kraken pede a velocidade (o prazo curto: o servidor rola sem a Sorte, 6 + 9 contra 2 + 2).
  r.m.fila.push(9, 2);
  await r.acao('net.mover', { destino: '1a' });
  assert.match(await r.log(), /O demônio Efreet detectou Iris "Nyx" Tanaka/);
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal((await r.eu()).reacao, undefined, 'o prazo passou');
  const sozinha = await r.ultima();
  assert.deepEqual([sozinha.net.acao, sozinha.net.resultado], ['velocidade', 'passou']);
  assert.deepEqual(rolagensDe(sozinha), [[NYX, 'Velocidade contra o Kraken', 15], ['Kraken', 'SPD', 4]]);
  assert.deepEqual(sozinha.net.notas, [`${NYX} não rolou a tempo: o servidor rolou, sem a Sorte.`]);
  // Só o mestre faz atacar, e só quem alcança.
  assert.equal((await r.acao('net.inimigo.atacar', { inimigo: '1a.0' })).status, 403);
  assert.match((await r.acao('net.inimigo.atacar', { inimigo: '9z.0' }, null)).json.erro, /Esse inimigo não alcança o netrunner/);
  // O Efreet: Interface 4 + 8 = 12. A Nyx: 6 + 2 (Sorte) + 3 = 11. Acertou: 1d6 = 5 (o Armor desativado não tira).
  r.m.fila.push(8);
  const atacou = await r.acao('net.inimigo.atacar', { inimigo: '1a.0' }, null);
  assert.equal(atacou.status, 200, atacou.text);
  assert.deepEqual(atacou.json.resultado, { esperando: true });
  assert.match(await r.log(), /O Efreet usa o Zap em Iris "Nyx" Tanaka/);
  const pedida = (await r.eu()).reacao;
  assert.deepEqual([pedida.tipo, pedida.inimigo, pedida.ataque], ['defesa', 'Efreet', 12]);
  r.m.fila.push(3, 5);
  await r.acao('net.reagir', { sorte: 2 });
  const cartao = await r.ultima();
  assert.deepEqual([cartao.net.acao, cartao.net.titulo], ['defesa', 'Ataque na NET']);
  assert.deepEqual(rolagensDe(cartao), [['Efreet', 'Zap', 12], [NYX, 'Defesa contra o Efreet', 11]]);
  assert.equal(cartao.net.frase, `O Efreet usa o Zap (12 contra 11) e acerta ${NYX}.`);
  assert.deepEqual(cartao.net.notas, [`${NYX} levou 5 no cérebro (o Zap de Efreet): HP 40 → 35.`]);
  const depois = await r.token();
  assert.equal(depois.sorte.atual, depois.sorte.max - 2);
  // O Kraken: ATK 8 + 6 = 14 contra 6 + 4 = 10. 3d6 = 2 + 2 + 2 = 6 e prende (só a desconexão insegura).
  r.m.fila.push(6);
  await r.acao('net.inimigo.atacar', { inimigo: '1a.1' }, null);
  r.m.fila.push(4, 2, 2, 2);
  await r.acao('net.reagir');
  const kraken = await r.ultima();
  assert.deepEqual(rolagensDe(kraken), [['Kraken', 'ATK', 14], [NYX, 'Defesa contra o Kraken', 10]]);
  assert.deepEqual(kraken.net.notas, [`${NYX} levou 6 no cérebro (o Kraken): HP 35 → 29.`, `O Kraken prende ${NYX}: até o fim do próximo turno, não avança nem desconecta com segurança.`]);
  assert.equal((await r.eu()).preso, 2);
  assert.equal((await r.token()).hp.atual, 29);
  assert.match((await r.acao('net.desconectar')).json.erro, /O Kraken te prende/);
  // Defendeu: 4 + 2 = 6 contra 6 + 8 = 14, nada.
  r.m.fila.push(2);
  await r.acao('net.inimigo.atacar', { inimigo: '1a.0' }, null);
  r.m.fila.push(8);
  await r.acao('net.reagir');
  assert.deepEqual([(await r.ultima()).net.resultado, (await r.ultima()).net.notas], ['passou', []]);
  assert.equal((await r.token()).hp.atual, 29);
});

test('o Zap no Black ICE, no demônio e no netrunner inimigo da ficha; o Slide com o Skunk, uma vez por turno', async t => {
  const r = await netrun(t, rato => [linha(1, 'ice', { ice: 'skunk' }), linha(1, 'demonio', { demonio: 'imp' }), linha(1, 'netrunner', { npc: rato })]);
  await r.acao('net.mover', { destino: '1a' });
  assert.match(await r.log(), /Rato, um netrunner inimigo, está neste andar/);
  r.m.fila.push(9, 2);
  await r.acao('net.reagir');
  // O Zap no Skunk: 6 + 5 = 11 contra DEF 2 + 9 = 11, errou (o empate é da defesa).
  r.m.fila.push(5, 9);
  await r.acao('net.habilidade', { habilidade: 'zap', alvo: '1a.0' });
  const errou = await r.ultima();
  assert.deepEqual(rolagensDe(errou), [[NYX, 'Zap', 11], ['Skunk', 'Defesa', 11]]);
  assert.deepEqual([errou.net.alvo, errou.net.resultado, errou.net.titulo], ['Skunk', 'falhou', 'Zap']);
  // 6 + 8 = 14 contra 2 + 2 = 4: 1d6 = 6 de REZ (10 → 4).
  r.m.fila.push(8, 2, 6);
  await r.acao('net.habilidade', { habilidade: 'zap', alvo: '1a.0' });
  assert.equal((await r.ultima()).net.frase, `Zap (14 contra 4): ${NYX} acertou o Skunk: 6 de REZ, fica com 4.`);
  assert.equal((await r.ultima()).net.resultado, 'passou');
  // O demônio se defende com a Interface: Imp 3 + 9 = 12 contra 6 + 7 = 13: 1d6 = 3 (15 → 12).
  r.m.fila.push(7, 9, 3);
  await r.acao('net.habilidade', { habilidade: 'zap', alvo: '1a.1' });
  assert.deepEqual(rolagensDe(await r.ultima()), [[NYX, 'Zap', 13], ['Imp', 'Defesa', 12]]);
  assert.match((await r.ultima()).net.frase, /acertou o Imp: 3 de REZ, fica com 12\.$/);
  // O Rato (Interface 4 da ficha, HP 8): 6 no cérebro e fica; mais 3, e cai da NET.
  r.m.fila.push(9, 2, 6);
  await r.acao('net.habilidade', { habilidade: 'zap', alvo: '1a.2' });
  assert.deepEqual(rolagensDe(await r.ultima()), [[NYX, 'Zap', 15], ['Rato', 'Defesa', 6]]);
  assert.equal((await r.ultima()).net.frase, `Zap (15 contra 6): ${NYX} acertou Rato: 6 no cérebro.`);
  r.m.fila.push(9, 2, 2);
  await r.acao('net.habilidade', { habilidade: 'zap', alvo: '1a.2' });
  assert.equal((await r.ultima()).net.frase, `Zap (15 contra 6): ${NYX} acertou Rato: 2 no cérebro. Rato caiu da NET.`, 'os 8 de HP: cai no 8');
  assert.deepEqual((await r.run()).completa.find(no => no.id === '1a').conteudos.map(c => c.feito), [false, false, true], 'o Rato fora');
  // Em combate (a Nyx primeiro: 6 + 9 contra 8 + 2): o Skunk acerta (4 + 9 = 13 contra 6 + 2 = 8) e põe −2 no Slide.
  r.m.fila.push(9, 2);
  await r.m.op('combate.iniciar', { tokens: [r.nyx, r.jax] });
  assert.equal((await r.estado(null)).combate.ordem[0].token, r.nyx);
  r.m.fila.push(9);
  await r.acao('net.inimigo.atacar', { inimigo: '1a.0' }, null);
  r.m.fila.push(2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX} leva −2 no Slide enquanto este Skunk estiver ativo.`]);
  assert.equal((await r.eu()).skunk, -2);
  // O Slide: 6 − 2 + 5 = 9 contra PER 2 + 6 = 8: escapou. Uma vez por turno, e gasta a Ação NET.
  r.m.fila.push(5, 6);
  await r.acao('net.habilidade', { habilidade: 'slide', alvo: '1a.0' });
  const slide = await r.ultima();
  assert.deepEqual(slide.net.rolagens[0].rolagem.partes, [{ rotulo: 'Interface', valor: 6 }, { rotulo: 'Skunk', valor: -2 }]);
  assert.deepEqual(rolagensDe(slide), [[NYX, 'Slide', 9], ['Skunk', 'PER', 8]]);
  assert.equal(slide.net.frase, `Slide (9 contra 8): ${NYX} escapou do Skunk e pode seguir para um andar vizinho.`);
  const eu = await r.eu();
  assert.deepEqual([eu.escapou, eu.slides, eu.acoes], [['1a.0'], 1, 1]);
  assert.match((await r.acao('net.habilidade', { habilidade: 'slide', alvo: '1a.0' })).json.erro, /O Slide é uma vez por turno/);
  assert.equal((await r.eu()).acoes, 1, 'o Slide recusado não gasta');
  // Os programas em combate: 1 Ação NET e cada um uma vez por rodada.
  assert.equal((await r.acao('net.programa', { programa: 'p3', ativo: true })).status, 200);
  assert.equal((await r.eu()).acoes, 2);
  assert.match((await r.acao('net.programa', { programa: 'p3', ativo: false })).json.erro, /Sword já mudou nesta rodada/);
  assert.equal((await r.acao('net.programa', { programa: 'p1', ativo: true })).status, 200);
  assert.match((await r.acao('net.programa', { programa: 'p2', ativo: true })).json.erro, /Sem Ações NET neste turno \(3 de 3\)/);
  assert.match((await r.acao('net.inimigo.atacar', { inimigo: '1a.0' }, null)).json.erro, /driblado com o Slide/);
  assert.deepEqual((await r.eu(null)).inimigos.map(i => i.nome), ['Imp'], 'o mestre vê quem ainda alcança');
  assert.equal((await r.eu()).inimigos, undefined, 'o jogador não');
});

test('o Giant derruba (a desconexão insegura traz o outro Black ICE); a KRASH Barrier segura; a queda pela mão do jogador', async t => {
  const r = await netrun(t, [linha(1, 'ice', { ice: 'giant' }), linha(1, 'ice', { ice: 'wisp' })]);
  await r.acao('net.mover', { destino: '1a' });
  assert.equal((await r.eu()).reacao.inimigo, 'Giant', 'um de cada vez, na ordem do andar');
  // O Giant: 6 + 2 = 8 contra 2 + 9 = 11. 3d6 = 1 + 1 + 1 = 3; derruba, e o Wisp (ativo, encontrado) age: 1d6 = 2.
  r.m.fila.push(2, 9, 1, 1, 1, 2);
  await r.acao('net.reagir');
  const cartao = await r.ultima();
  assert.deepEqual(cartao.net.notas, [`${NYX} levou 3 no cérebro (o Giant): HP 40 → 37.`, `${NYX} caiu da NET (desconexão insegura).`]);
  assert.equal((await r.token()).hp.atual, 35, 'e o Wisp: 2');
  assert.equal((await r.token()).naNet, undefined);
  assert.equal(await r.eu().catch(() => 'fora'), 'fora', 'fora da NET, a Nyx não vê o netrun');
  assert.match(await r.log(), /caiu da NET \(derrubado pelo Giant\): desconexão insegura/);
  assert.match(await r.log(), /Wisp: 1d6 no cérebro/);
  assert.equal((await r.run()).corredores.length, 0);
  assert.equal(hpDaFicha(await r.ficha()), 35);
  // Com a KRASH Barrier, o Giant não derruba.
  const k = await netrun(t, [linha(1, 'ice', { ice: 'giant' })], { extras: [{ uid: 'h2', id: 'core_upgrades:krash-barrier', nome: 'KRASH Barrier' }] });
  await k.acao('net.mover', { destino: '1a' });
  k.m.fila.push(2, 9, 1, 1, 1);
  await k.acao('net.reagir');
  assert.deepEqual((await k.ultima()).net.notas, [`${NYX} levou 3 no cérebro (o Giant): HP 40 → 37.`, `A KRASH Barrier segurou a conexão: o Giant não derrubou ${NYX}.`]);
  assert.equal((await k.token()).naNet, true);
  // A desconexão insegura pelo jogador: o Giant ativo e encontrado age (3d6 = 2 + 2 + 2).
  k.m.fila.push(2, 2, 2);
  const caiu = await k.acao('net.desconectar', { inseguro: true });
  assert.equal(caiu.status, 200, caiu.text);
  assert.equal((await k.token()).hp.atual, 31);
  assert.ok((await k.ultima()).net.notas.some(nota => /^Giant: 3d6 no cérebro/.test(nota)), (await k.ultima()).net.notas.join(' / '));
  assert.equal(hpDaFicha(await k.ficha()), 31);
  assert.equal((await k.log()).match(/KRASH Barrier segurou/g).length, 1, 'a queda pela mão dele não passa pela KRASH');
});

test('o Raven desativa o defensor, o Killer tira a REZ, o Asp destrói um programa e o Liche tira 1d6 por 1 hora', async t => {
  const r = await netrun(t, [linha(1, 'ice', { ice: 'raven' }), linha(2, 'ice', { ice: 'killer' }), linha(3, 'ice', { ice: 'asp' }), linha(4, 'ice', { ice: 'liche' })]);
  await r.acao('net.programa', { programa: 'p1', ativo: true });
  await r.acao('net.programa', { programa: 'p2', ativo: true });
  // O Raven (8 + 2 contra 4 + 9): o Armor (o único defensor ativo; o 1 da fila o sorteia) desliga antes do 1d6 = 5.
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(2, 9, 1, 5);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['O Raven desativou Armor.', `${NYX} levou 5 no cérebro (o Raven): HP 40 → 35.`]);
  assert.deepEqual((await r.token()).netrunner.programas.map(p => [p.nome, p.ativo]), [['Armor', false], ['Speedy Gonzalvez', true], ['Sword', false]]);
  // O Killer: 4d6 = 24 na REZ do único ativo (o Speedy, 7): desativa e destrói.
  r.m.fila.push(9, 2);
  await r.acao('net.habilidade', { habilidade: 'slide', alvo: '1a.0' });
  await r.acao('net.mover', { destino: '2a' });
  r.m.fila.push(2, 9, 1, 6, 6, 6, 6);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['Speedy Gonzalvez levou 24 de REZ, desativou e foi destruído.']);
  const speedy = (await r.token()).netrunner.programas.find(p => p.id === 'p2');
  assert.deepEqual([speedy.ativo, speedy.destruido, speedy.rezAtual], [false, true, 0]);
  assert.match((await r.acao('net.programa', { programa: 'p2', ativo: true })).json.erro, /Speedy Gonzalvez foi destruído/);
  // O Asp: destrói um programa ao acaso, entre os não destruídos (o 2 sorteia o segundo deles: o Sword, não o Speedy).
  r.m.fila.push(9, 2);
  await r.acao('net.habilidade', { habilidade: 'slide', alvo: '2a.0' });
  await r.acao('net.mover', { destino: '3a' });
  r.m.fila.push(2, 9, 2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, ['O Asp destruiu Sword.']);
  assert.deepEqual((await r.token()).netrunner.programas.map(p => [p.nome, Boolean(p.destruido)]), [['Armor', false], ['Speedy Gonzalvez', true], ['Sword', true]]);
  // O Liche: −1d6 = −3 em INT, REF e DEX por 1 hora (fica no token; o REF 6 vira 3 na iniciativa).
  r.m.fila.push(9, 2);
  await r.acao('net.habilidade', { habilidade: 'slide', alvo: '3a.0' });
  await r.acao('net.mover', { destino: '4a' });
  r.m.fila.push(2, 9, 3);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX}: −3 em INT, REF e DEX por 1 hora (no mínimo 1).`]);
  assert.deepEqual((await r.token()).penalidadesNet, [{ ice: 'liche', nome: 'Liche', valores: { INT: -3, REF: -3, DEX: -3 } }]);
  assert.equal((await r.token(r.ana.cookie)).penalidadesNet, undefined, 'só o dono e o mestre');
  // A ficha guardou o que a mesa mudou nos programas.
  assert.deepEqual(await jogoDosProgramas(r), { p1: { ativo: false }, p2: { ativo: false, destruido: true, rezPerdida: 7 }, p3: { ativo: false, destruido: true } });
  r.m.fila.push(5, 5);
  await r.m.op('combate.iniciar', { tokens: [r.nyx, r.jax] });
  assert.equal((await r.estado(null)).combate.ordem.find(item => item.token === r.nyx).iniciativa, 3 + 5, 'o REF 6 − 3');
  await r.m.op('combate.encerrar');
  // Passou a hora: quem controla o token tira.
  assert.equal((await r.m.op('net.penalidade.tirar', { token: r.nyx, ice: 'liche' }, r.ana.cookie)).status, 403);
  assert.equal((await r.m.op('net.penalidade.tirar', { token: r.nyx, ice: 'liche' }, r.bruno.cookie)).status, 200);
  assert.equal((await r.token()).penalidadesNet, undefined);
  assert.match((await r.m.op('net.penalidade.tirar', { token: r.nyx, ice: 'liche' }, r.bruno.cookie)).json.erro, /Essa penalidade já passou/);
  r.m.fila.push(5, 5);
  await r.m.op('combate.iniciar', { tokens: [r.nyx, r.jax] });
  assert.equal((await r.estado(null)).combate.ordem.find(item => item.token === r.nyx).iniciativa, 6 + 5);
});

test('o Liche no NPC do mestre: a penalidade de 1 hora entra no REF da iniciativa', async t => {
  const m = await montar(t);
  const arq = (await m.op('arquitetura.salvar', { arquitetura: { nome: 'T', andares: [linha(1, 'ice', { ice: 'liche' })] } })).json.resultado.id;
  const cena = (await m.op('cena.criar', { nome: 'P', largura: 2000, altura: 1000, grade: { tamanho: 100 } })).json.resultado.cena;
  const npc = (await m.op('token.criar', { cena, npc: 'lieutenants:0', x: 150, y: 150 })).json.resultado.token;
  await m.op('cena.ativar', { cena });
  const ponto = (await m.op('net.ponto.criar', { cena, x: 250, y: 150, ponto: { nome: 'T', arquitetura: arq } })).json.resultado.ponto;
  await m.op('net.conectar', { ponto, token: npc });
  const antes = (await m.pedir('/api/mesa/estado')).json.cena.tokens.find(item => item.id === npc);
  // O Liche vence (4 + 2 contra 2 + 9): −1d6 = −2 em INT, REF e DEX. A iniciativa do NPC é o REF.
  m.fila.push(2, 9, 2);
  await m.op('net.mover', { ponto, token: npc, destino: '1a' });
  const depois = (await m.pedir('/api/mesa/estado')).json.cena.tokens.find(item => item.id === npc);
  assert.deepEqual(depois.penalidadesNet, [{ ice: 'liche', nome: 'Liche', valores: { INT: -2, REF: -2, DEX: -2 } }]);
  m.fila.push(5);
  await m.op('combate.iniciar', { tokens: [npc] });
  const ordem = (await m.pedir('/api/mesa/estado')).json.combate.ordem;
  assert.equal(ordem[0].iniciativa, Math.max(1, antes.stats.REF - 2) + 5);
});

test('o mestre ajusta a REZ do inimigo e tira o netrunner inimigo da NET', async t => {
  const r = await netrun(t, [linha(1, 'ice', { ice: 'wisp' }), linha(1, 'netrunner', { nome: 'Rato' })]);
  assert.equal((await r.acao('net.inimigo.ajustar', { inimigo: '1a.0', rez: 3 })).status, 403);
  assert.equal((await r.acao('net.inimigo.ajustar', { inimigo: '1a.0', rez: 3 }, null)).status, 200);
  assert.equal((await r.run()).completa.find(no => no.id === '1a').conteudos[0].rezAtual, 3);
  assert.match(await r.log(), /O mestre pôs a REZ do Wisp em 3/);
  await r.acao('net.inimigo.ajustar', { inimigo: '1a.1', fora: true }, null);
  assert.match(await r.log(), /O mestre tirou Rato da NET/);
  await r.acao('net.inimigo.ajustar', { inimigo: '1a.0', rez: 0 }, null);
  // Os dois fora: quem chega não encontra ninguém.
  assert.equal((await r.acao('net.mover', { destino: '1a' })).status, 200);
  assert.equal((await r.eu()).reacao, undefined);
  assert.doesNotMatch(await r.log(), /encontrou|netrunner inimigo, está/);
  assert.equal((await r.acao('net.inimigo.ajustar', { inimigo: '9z.0', rez: 1 }, null)).status, 404);
  await r.acao('net.inimigo.ajustar', { inimigo: '1a.1', fora: false }, null);
  assert.match(await r.log(), /Rato voltou à NET/);
  assert.deepEqual((await r.run()).completa.find(no => no.id === '1a').conteudos.map(c => c.feito), [true, false], 'o Rato ativo de novo');
  assert.equal((await r.eu(null)).inimigos.map(i => i.nome).join(), 'Rato', 'e alcança a Nyx');
});

test('o Raven só desativa o defensor (o booster ativo fica); sair do alcance traz o Black ICE encontrado, e a ficha grava', async t => {
  const r = await netrun(t, [linha(1, 'ice', { ice: 'raven' })]);
  await r.acao('net.programa', { programa: 'p2', ativo: true });
  // 6 + 2 (Speedy) + 2 = 10 contra 4 + 9 = 13: sem defensor ativo, só o 1d6 = 4 no cérebro.
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(2, 9, 4);
  await r.acao('net.reagir');
  assert.deepEqual((await r.ultima()).net.notas, [`${NYX} levou 4 no cérebro (o Raven): HP 40 → 36.`]);
  assert.deepEqual((await r.token()).netrunner.programas.map(p => [p.nome, p.ativo]), [['Armor', false], ['Speedy Gonzalvez', true], ['Sword', false]]);
  // A Nyx anda para longe do ponto: caiu (desconexão insegura), e o Raven ainda ativo age (1d6 = 3).
  r.m.fila.push(3);
  assert.equal((await r.m.op('token.mover', { token: r.nyx, x: 150, y: 750 }, r.bruno.cookie)).status, 200);
  assert.equal((await r.token()).naNet, undefined);
  assert.equal((await r.token()).hp.atual, 33);
  assert.match(await r.log(), /saiu do alcance/);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(hpDaFicha(await r.ficha()), 33, 'a ficha grava a queda');
});

test('o NPC derrubado pelo Giant não encontra o resto do andar; o Wisp tira a Ação NET do próximo turno', async t => {
  const m = await montar(t);
  const arq = (await m.op('arquitetura.salvar', { arquitetura: { nome: 'T', andares: [linha(1, 'ice', { ice: 'giant' }), linha(1, 'ice', { ice: 'wisp' }), linha(2, 'ice', { ice: 'wisp' })] } })).json.resultado.id;
  const cena = (await m.op('cena.criar', { nome: 'P', largura: 2000, altura: 1000, grade: { tamanho: 100 } })).json.resultado.cena;
  const npc = (await m.op('token.criar', { cena, npc: 'lieutenants:0', x: 150, y: 150 })).json.resultado.token;
  await m.op('cena.ativar', { cena });
  const ponto = (await m.op('net.ponto.criar', { cena, x: 250, y: 150, ponto: { nome: 'T', arquitetura: arq, reiniciar: false } })).json.resultado.ponto;
  const estado = async () => (await m.pedir('/api/mesa/estado')).json;
  const hp = async () => (await estado()).cena.tokens.find(item => item.id === npc).hp;
  await m.op('net.conectar', { ponto, token: npc });
  const max = (await hp()).max;
  // O Giant vence (4 + 2 contra 2 + 9): 3d6 = 1 + 1 + 1, derruba, e o Wisp encontrado age na queda (1d6 = 2). Só isso.
  m.fila.push(2, 9, 1, 1, 1, 2);
  await m.op('net.mover', { ponto, token: npc, destino: '1a' });
  assert.equal((await hp()).atual, max - 5);
  const registro = (await estado()).registro.filter(item => item.tipo === 'net' && item.net.acao === 'velocidade');
  assert.equal(registro.length, 1, 'uma velocidade só: a do Giant');
  // Conecta de novo; no andar 2, o Wisp vence (2 contra 13; 1d6 = 2): no próximo turno, 1 Ação NET já gasta.
  await m.op('net.conectar', { ponto, token: npc });
  await m.op('net.inimigo.ajustar', { ponto, inimigo: '1a.0', rez: 0 });
  await m.op('net.inimigo.ajustar', { ponto, inimigo: '1a.1', rez: 0 });
  await m.op('net.mover', { ponto, token: npc, destino: '1a' });
  m.fila.push(2, 9, 2);
  await m.op('net.mover', { ponto, token: npc, destino: '2a' });
  m.fila.push(5);
  await m.op('combate.iniciar', { tokens: [npc] });
  const corredor = (await estado()).cena.net.find(item => item.ponto === ponto).corredores[0];
  assert.deepEqual([corredor.acoes, corredor.max], [1, 3], 'o Wisp: 1 das 3 já gasta');
});

test('a penalidade de 1 hora entra nos números: o MOVE do Correr (a Nyx e o NPC) e a perícia base do NPC no soco', async t => {
  const r = await netrun(t, [linha(1, 'ice', { ice: 'scorpion' }), linha(1, 'ice', { ice: 'liche' })]);
  const rato = (await r.m.op('npc.salvar', { npc: { nome: 'Capanga', hp: 30, stats: { REF: 6, DEX: 6, MOVE: 5 }, pericias: [{ nome: 'Interface', base: 4 }, { nome: 'Brawling', base: 8 }] } })).json.resultado.id;
  const capanga = (await r.m.op('token.criar', { cena: r.cena, npc: rato, x: 250, y: 250 })).json.resultado.token;
  assert.equal((await r.m.op('net.conectar', { ponto: r.ponto, token: capanga })).status, 200);
  // A Nyx: o Scorpion vence (2 contra 15; −1d6 = −3 no MOVE); o Liche, não (15 contra 4).
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(2, 9, 3);
  await r.acao('net.reagir');
  r.m.fila.push(9, 2);
  await r.acao('net.reagir');
  assert.deepEqual((await r.token()).penalidadesNet, [{ ice: 'scorpion', nome: 'Scorpion', valores: { MOVE: -3 } }]);
  // O capanga: o Scorpion vence (−1d6 = −4 no MOVE) e o Liche também (−1d6 = −2 em INT, REF e DEX).
  r.m.fila.push(2, 9, 4, 2, 9, 2);
  await r.m.op('net.mover', { ponto: r.ponto, token: capanga, destino: '1a' });
  // O Correr diz o MOVE de cada um: a Nyx 5 − 3; o capanga 5 − 4.
  r.m.fila.push(9, 5, 2);
  await r.m.op('combate.iniciar', { tokens: [r.nyx, r.jax, capanga] });
  const correu = await r.m.op('correr', { token: r.nyx }, r.bruno.cookie);
  assert.equal(correu.status, 200, correu.text);
  assert.match((await r.ultima()).texto, /\(MOVE 2 × 4\)/);
  const ordem = (await r.estado(null)).combate.ordem;
  const vezDoCapanga = ordem.findIndex(item => item.token === capanga);
  await r.m.op('combate.proximo', { vez: (await r.estado(null)).combate.vez });
  if ((await r.estado(null)).combate.vez !== vezDoCapanga) await r.m.op('combate.proximo', { vez: (await r.estado(null)).combate.vez });
  assert.equal((await r.m.op('correr', { token: capanga })).status, 200);
  assert.match((await r.ultima()).texto, /\(MOVE 1 × 4\)/);
  // O soco do capanga: a base do Brawling (8, que já soma o DEX) perde os 2 do Liche.
  r.m.fila.push(5, 5, 2, 2);
  const soco = await r.m.op('ataque', { atacante: capanga, arma: 'briga', alvo: r.jax });
  assert.equal(soco.status, 200, soco.text);
  const cartao = (await r.estado(null)).registro.filter(item => item.tipo === 'ataque').pop();
  assert.deepEqual(cartao.ataque.rolagem.partes, [{ rotulo: 'Briga (base)', valor: 6 }]);
});
