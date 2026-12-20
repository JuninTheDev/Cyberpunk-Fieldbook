// Testes da onda 2 das regras de combate na mesa da wiki: os perigos do ambiente (a wiki, "Outras formas de se ferir",
// p. 180–181), o Correr, o Reconhecimento (Reputação), a luneta de precisão e o TeleOptics (o catálogo) e o coice da
// Pozhar no autofogo (system-2077.js). As regras sozinhas (mesa-regras.js, mesa-2077.js) e o caminho pela API, com os
// dados rolados de propósito.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const R = require('./mesa-regras');
const K = require('./mesa-2077');
const MC = require('./mesa-condicoes');
const { montar } = require('./teste-ajuda');

global.window = global;
require(path.join(__dirname, '..', 'loja-catalogo.js'));
require(path.join(__dirname, '..', 'system-2077.js'));
const doCatalogo = id => window.shopCatalog.itens.find(item => item.id === id);

test('regras: a queda, o Correr, o Reconhecimento, a luneta, o fogo que não acumula e as balas da Pozhar', () => {
  assert.deepEqual(R.dadosDaQueda(9), { dados: 0, anulada: false }, 'abaixo de 10 m, nada');
  assert.deepEqual(R.dadosDaQueda(10), { dados: 2, anulada: false }, '2d6 a cada 10 m');
  assert.deepEqual(R.dadosDaQueda(29), { dados: 4, anulada: false }, 'os 10 m completos');
  assert.deepEqual(R.dadosDaQueda(30, 2), { dados: 0, anulada: true }, 'duas cyberpernas anulam até 30 m');
  assert.deepEqual(R.dadosDaQueda(5, 2), { dados: 0, anulada: false }, 'abaixo de 10 m não há o que anular');
  assert.deepEqual(R.dadosDaQueda(30, 1), { dados: 6, anulada: false }, 'uma só não anula');
  assert.deepEqual(R.dadosDaQueda(40, 2), { dados: 8, anulada: false }, 'acima de 30 m, cai');
  assert.equal(R.metrosCorrendo(6), 24, 'MOVE × 4');
  assert.equal(R.metrosAndando(6), 12, 'MOVE × 2');
  assert.equal(R.reconhecido(3, 4), true, 'abaixo do nível');
  assert.equal(R.reconhecido(4, 4), false, 'o empate falha');
  assert.equal(R.reconhecido(2, -3), true, 'a má fama pelo tamanho');
  assert.equal(R.reconhecido(1, 0), false, 'sem Reputação, ninguém conhece');
  assert.deepEqual(R.bonusDeLuneta({ modo: 'tiro', metros: 51, luneta: true }), { rotulo: 'Luneta de precisão', valor: 1 });
  assert.equal(R.bonusDeLuneta({ modo: 'tiro', metros: 50, luneta: true }), null, 'só a 51 m ou mais');
  assert.equal(R.bonusDeLuneta({ modo: 'autofogo', metros: 60, luneta: true }), null, 'só no tiro único ou mirado');
  assert.equal(R.bonusDeLuneta({ modo: 'tiro', metros: 60, teleoptics: true }), null, 'o TeleOptics só no mirado');
  assert.deepEqual(R.bonusDeLuneta({ modo: 'mirado', metros: 60, teleoptics: true, luneta: true }), { rotulo: 'TeleOptics', valor: 1 }, 'um só: não acumulam');
  assert.equal(R.fogoMaior({ dano: 4 }, 2), 4, 'vale o maior');
  assert.equal(R.fogoMaior({ dano: 2 }, 6), 6);
  assert.equal(R.fogoMaior(null, 2), 2);
  assert.equal(R.balasDoAtaque({ modo: 'autofogo', kit: { balasAutofogo: 6 } }), 6, 'a Pozhar gasta 6');
  assert.equal(R.balasDoAtaque({ modo: 'supressivo', kit: { balasAutofogo: 6 } }), R.BALAS_AUTOFOGO, 'o supressivo continua 10');
  assert.equal(R.balasDoAtaque({ modo: 'autofogo', kit: {} }), R.BALAS_AUTOFOGO);
  assert.equal(R.PERIGOS.fogo.intensidades.mortal, 6);
  assert.deepEqual(R.PERIGOS.veneno.intensidades.intenso, { dv: 13, direto: '2d6' });
  assert.equal(R.PERIGOS.radiacao.intensidades.extrema, 6);
});

test('mesa-2077: a Pozhar, a luneta montada, o TeleOptics e as cyberpernas; as condições dos perigos', () => {
  const tabela = K.tabela(window.system2077.data.weapons);
  const pozhar = tabela.get('techtronika vst-37 pozhar');
  assert.equal(pozhar.autofogoMod, -2, 'o −2 do coice');
  assert.equal(pozhar.balasAutofogo, 6, 'gasta 6');
  assert.equal([...tabela.values()].filter(perfil => perfil.autofogoMod || perfil.balasAutofogo).length, 1, 'só a Pozhar');
  assert.equal(K.cromoDe([{ nome: 'TeleOptics', tipo: 'cyberEye', base: false }]).teleoptics, true);
  assert.equal(K.cromoDe([{ nome: 'Cyberleg', tipo: 'cyberLeg', base: false }, { nome: 'Cyberleg', tipo: 'cyberLeg', base: false }]).cyberpernas, 2);
  assert.equal(K.cromoDe([{ nome: 'Plastic Covering (Cyber Leg)', tipo: 'cyberLeg', base: false }]).cyberpernas, undefined, 'a cobertura não é perna');
  const catalogo = { item: id => doCatalogo(id) };
  const doc = { resultado: { itens: [{ uid: 'r1', id: 'core_weapons:assault-rifle', nome: 'Rifle de assalto' }, { uid: 'r2', id: 'core_upgrades:sniping-scope', nome: 'Luneta de precisão', em: 'r1' }, { uid: 'r3', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada' }] } };
  const fatos = K.daFicha(doc, catalogo).armas;
  assert.equal(fatos.r1.luneta, true, 'a luneta montada no rifle');
  assert.equal(fatos.r3.luneta, undefined, 'a pistola sem luneta');
  assert.equal(K.comPerfil({ nome: 'Rifle de assalto', classe: 'assaultRifle' }, new Map(), fatos.r1).luneta, true);
  const viva = { mesa: { dona: 'wiki', itens: [{ id: 'a', tipo: 'weapon', nome: 'Rifle', catalogo: 'core_weapons:assault-rifle' }, { id: 'b', tipo: 'upgrade', nome: 'Luneta', catalogo: 'core_upgrades:sniping-scope', instaladoEm: 'a' }] } };
  assert.equal(K.daFicha(viva, catalogo).armas['foundry:a'].luneta, true, 'na ficha viva também');
  const ids = token => MC.doToken(token).map(item => item.id);
  assert.deepEqual(ids({ eletrocucao: true, semAr: true, radiacao: true }), ['eletrocutado', 'semAr', 'radiacao']);
});

// O Jax (BODY 7, MOVE 6, DEX 7, Atletismo 4, Resistir 2): o rifle com ou sem a luneta, a pistola e a Pozhar.
function ficha({ luneta = false, cromo = [], pozhar = false } = {}) {
  return {
    nome: 'Jax "Ferrugem" Moreno', role: 'solo',
    stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, TECH: 5 },
    resultado: {
      stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, TECH: 5 }, derivados: { hp: 45 },
      pericias: [['Shoulder Arms', 'REF', 6], ['Athletics', 'DEX', 4], ['Evasion', 'DEX', 6], ['Resist Torture/Drugs', 'WILL', 2]].map(([nome, stat, nivel]) => ({ nome, stat, nivel })),
      itens: [
        { uid: 'u1', id: 'core_weapons:assault-rifle', nome: 'Rifle de assalto', qtd: 1, uso: 'equipado', municao: 'u9' },
        { uid: 'u9', id: 'core_ammo:rifle-basic', nome: doCatalogo('core_ammo:rifle-basic').nome, qtd: 60, uso: 'carregando' },
        ...(luneta ? [{ uid: 'u3', id: 'core_upgrades:sniping-scope', nome: 'Luneta de precisão', qtd: 1, em: 'u1' }] : []),
        ...(pozhar ? [{ uid: 'u2', id: 'armas-2077:techtronika-vst-37-pozhar', nome: 'Techtronika VST-37 Pozhar', qtd: 1, uso: 'carregando', municao: 'u10' },
          { uid: 'u10', id: 'core_ammo:shotgun-slug-basic', nome: doCatalogo('core_ammo:shotgun-slug-basic').nome, qtd: 30, uso: 'carregando' }] : []),
        ...cromo.map((id, i) => ({ uid: `c${i}`, id, nome: doCatalogo(id).nome, qtd: 1 }))
      ]
    }
  };
}

// O Jax em (1, 1); o Guarda-costas (Kevlar SP 7, 35 HP) a 16 m e outro a 60 m. A grade: 100 px = 2 m.
async function arena(t, opcoes) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', ficha(opcoes));
  const cena = (await m.op('cena.criar', { nome: 'Arena', largura: 4000, altura: 2000, grade: { tamanho: 100 } })).json.resultado.cena;
  const jax = (await m.op('token.criar', { cena, personagem: ana.personagem.id, x: 150, y: 150 })).json.resultado.token;
  const capanga = (await m.op('token.criar', { cena, npc: 'mooks:0', x: 950, y: 150 })).json.resultado.token;
  const longe = (await m.op('token.criar', { cena, npc: 'mooks:0', x: 3150, y: 150 })).json.resultado.token;
  const estado = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json;
  const token = async (id, cookie) => (await estado(cookie)).cena.tokens.find(item => item.id === id);
  const ultima = async cookie => { const registro = (await estado(cookie)).registro; return registro[registro.length - 1]; };
  return { m, ana, cena, jax, capanga, longe, token, ultima, estado };
}

test('perigo: o fogo do mestre queima 2, 4 ou 6, não acumula, só o mestre põe e o desfazer tira', async t => {
  const a = await arena(t);
  assert.equal((await a.m.op('perigo', { token: a.capanga, perigo: 'fogo', intensidade: 'intenso' }, a.ana.cookie)).status, 403, 'o jogador não põe perigo');
  assert.equal((await a.m.op('perigo', { token: a.capanga, perigo: 'fogo' })).status, 400, 'sem a intensidade');
  assert.equal((await a.m.op('perigo', { token: a.capanga, perigo: 'nada' })).status, 400);
  const fogo = await a.m.op('perigo', { token: a.capanga, perigo: 'fogo', intensidade: 'intenso' });
  assert.equal(fogo.status, 200, fogo.text);
  const cartao = await a.ultima();
  assert.equal(cartao.tipo, 'dano');
  assert.equal(cartao.perigo.titulo, 'Fogo');
  assert.equal((await a.token(a.capanga)).fogo, true);
  assert.equal((await a.token(a.capanga)).queima, 4, 'a vista leva quanto queima');
  await a.m.op('perigo', { token: a.capanga, perigo: 'fogo', intensidade: 'brando' });
  assert.equal((await a.token(a.capanga)).queima, 4, 'o brando não baixa o intenso');
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.capanga] });
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).hp.atual, 31, '4 direto no HP no fim do turno');
  // O jogador vê o texto, mas não o HP do NPC.
  const doJogador = await a.ultima(a.ana.cookie);
  assert.match(doJogador.texto, /queima: 4 direto no HP/);
  assert.equal(doJogador.hp, null, 'o HP do NPC fica com o mestre');
  assert.deepEqual((await a.ultima()).hp, { antes: 35, depois: 31 });
  // O desfazer do cartão do perigo tira o fogo (o retrato de antes do intenso não tinha fogo).
  assert.equal((await a.m.op('ataque.desfazer', { entrada: cartao.id })).status, 200);
  assert.equal((await a.token(a.capanga)).fogo, undefined, 'o desfazer apaga');
});

test('perigo: a eletrocução (6d6 com a armadura, de novo no fim do turno, até se afastar) e o sem ar (o BODY no começo)', async t => {
  const a = await arena(t);
  // No Guarda-costas: 6d6 = 6 + 6 + 3 + 1 + 1 + 1 = 18 contra o Kevlar SP 7: passam 11. Sem lesão, mesmo com dois 6.
  a.m.fila.push(6, 6, 3, 1, 1, 1);
  assert.equal((await a.m.op('perigo', { token: a.capanga, perigo: 'eletrocucao' })).status, 200);
  const noCapanga = await a.ultima();
  assert.deepEqual([noCapanga.dano.total, noCapanga.dano.spEfetivo, noCapanga.dano.perda], [18, 7, 11], 'a armadura absorve');
  assert.equal(noCapanga.dano.lesoes.length, 0, 'o perigo não causa lesão crítica');
  assert.equal((await a.token(a.capanga)).hp.atual, 24);
  assert.equal((await a.ultima(a.ana.cookie)).perigo.hp, null, 'o HP do NPC fica com o mestre');
  // No Jax (sem armadura): 18 direto.
  a.m.fila.push(3, 3, 3, 3, 3, 3);
  assert.equal((await a.m.op('perigo', { token: a.jax, perigo: 'eletrocucao' })).status, 200);
  let jax = await a.token(a.jax, a.ana.cookie);
  assert.equal(jax.eletrocucao, true);
  const cartao = await a.ultima(a.ana.cookie);
  assert.equal(cartao.dano.total, 18);
  assert.equal(cartao.dano.perda, 18, 'sem armadura, tudo');
  assert.deepEqual(cartao.perigo.hp, { antes: jax.hp.max, depois: jax.hp.atual }, 'o dono vê o próprio HP');
  const depoisDoChoque = jax.hp.atual;
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.jax] });
  a.m.fila.push(2, 2, 2, 2, 2, 2);
  await a.m.op('combate.proximo', {});
  jax = await a.token(a.jax, a.ana.cookie);
  assert.equal(jax.hp.atual, depoisDoChoque - 12, 'de novo no fim do turno');
  assert.match((await a.ultima(a.ana.cookie)).texto, /Eletrocução/);
  // O desfazer do choque tira a eletrocução (e volta o HP).
  assert.equal((await a.m.op('ataque.desfazer', { entrada: cartao.id })).status, 200);
  assert.equal((await a.token(a.jax)).eletrocucao, undefined, 'o desfazer tira');
  assert.equal((await a.token(a.jax)).hp.atual, jax.hp.max, 'volta ao retrato de antes do choque');
  await a.m.op('perigo', { token: a.jax, perigo: 'eletrocucao' });
  assert.equal((await a.m.op('efeito.encerrar', { token: a.jax, efeito: 'eletrocucao' }, a.ana.cookie)).status, 200, 'o dono se afasta');
  assert.equal((await a.token(a.jax)).eletrocucao, undefined);
  const parado = (await a.token(a.jax)).hp.atual;
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.jax)).hp.atual, parado, 'longe da fonte, nada');
  assert.equal((await a.m.op('efeito.encerrar', { token: a.jax, efeito: 'eletrocucao' }, a.ana.cookie)).status, 400, 'já não está');

  // Sem ar: o BODY (7) no começo da vez dele.
  assert.equal((await a.m.op('perigo', { token: a.jax, perigo: 'afogamento', intensidade: 'folego' })).status, 200);
  assert.match((await a.ultima()).perigo.texto, /7 minutos/, 'o fôlego: BODY minutos');
  assert.equal((await a.token(a.jax)).semAr, undefined, 'segurar o fôlego ainda não tira HP');
  await a.m.op('perigo', { token: a.jax, perigo: 'afogamento', intensidade: 'semAr' });
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.jax)).hp.atual, parado - 7, 'o BODY direto no HP');
  assert.equal((await a.m.op('efeito.encerrar', { token: a.capanga, efeito: 'semAr' })).status, 400, 'o Guarda-costas respira');
  assert.equal((await a.m.op('efeito.encerrar', { token: a.jax, efeito: 'semAr' }, a.ana.cookie)).status, 200, 'respirou');
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.jax)).hp.atual, parado - 7);
});

test('perigo: a queda (2d6 a cada 10 m, Atletismo DV15 ou a Perna quebrada; as duas cyberpernas anulam)', async t => {
  const a = await arena(t);
  assert.equal((await a.m.op('perigo', { token: a.jax, perigo: 'queda' })).status, 400, 'sem a altura');
  // 25 m: 4d6 = 4 × 4 = 16 (o Jax sem armadura). Atletismo DEX 7 + 4 + d10 2 = 13: falha.
  const antes = (await a.token(a.jax)).hp.atual;
  a.m.fila.push(4, 4, 4, 4, 2);
  const queda = await a.m.op('perigo', { token: a.jax, perigo: 'queda', metros: 25 });
  assert.equal(queda.status, 200, queda.text);
  const cartao = await a.ultima();
  assert.equal(cartao.dano.total, 16);
  assert.equal(cartao.perigo.teste.total, 13);
  assert.equal(cartao.perigo.teste.passou, false);
  assert.match(cartao.perigo.lesao.nome, /Perna quebrada/i);
  const jax = await a.token(a.jax);
  assert.ok(jax.lesoes.some(nome => /Perna quebrada/i.test(nome)));
  assert.equal(jax.hp.atual, antes - cartao.dano.perda - 5, 'a lesão: +5 direto no HP');
  assert.equal(cartao.dano.lesoes.length, 0, 'o dano da queda não rola lesão crítica');
  // Passou no Atletismo (d10 9: 20): sem perna quebrada.
  const b = await arena(t);
  b.m.fila.push(1, 1, 9);
  await b.m.op('perigo', { token: b.jax, perigo: 'queda', metros: 10 });
  assert.equal((await b.ultima()).perigo.teste.passou, true);
  assert.equal((await b.ultima()).perigo.lesao, undefined);
  // Abaixo de 10 m: nada, nem teste.
  await b.m.op('perigo', { token: b.jax, perigo: 'queda', metros: 6 });
  assert.equal((await b.ultima()).perigo.teste, undefined);
  assert.match((await b.ultima()).perigo.texto, /abaixo de 10 m/);
  // Mortalmente Ferido: o ataque traz mais uma lesão; a queda, não (não é ataque).
  await b.m.op('token.editar', { token: b.jax, hp: { atual: 0 } });
  b.m.fila.push(1, 1, 9);
  await b.m.op('perigo', { token: b.jax, perigo: 'queda', metros: 10 });
  assert.equal((await b.ultima()).dano.lesoes.length, 0, 'sem a lesão do Mortalmente Ferido');
  // Duas cyberpernas: até 30 m, nada.
  const c = await arena(t, { cromo: ['core_cyberware:cyberleg', 'core_cyberware:cyberleg'] });
  const inteiro = (await c.token(c.jax)).hp.atual;
  await c.m.op('perigo', { token: c.jax, perigo: 'queda', metros: 30 });
  assert.match((await c.ultima()).perigo.texto, /cyberpernas anulam/);
  assert.equal((await c.token(c.jax)).hp.atual, inteiro);
});

test('perigo: o veneno (WILL + Resistir contra a DV; falhou, direto no HP), a droga e a radiação que não se apaga', async t => {
  const a = await arena(t);
  // WILL 6 + Resistir 2 + d10 6 = 14 contra DV15: falha; 3d6 = 2 + 3 + 4 = 9 direto no HP do Guarda-costas (sem perícia:
  // o NPC usa o WILL).
  a.m.fila.push(6, 2, 3, 4);
  assert.equal((await a.m.op('perigo', { token: a.jax, perigo: 'veneno', intensidade: 'mortal' })).status, 200);
  let cartao = await a.ultima();
  assert.equal(cartao.perigo.teste.total, 14);
  assert.equal(cartao.perigo.teste.dv, 15);
  assert.equal(cartao.perigo.teste.passou, false);
  assert.equal(cartao.perigo.direto.total, 9);
  assert.equal((await a.token(a.jax)).hp.atual, 45 - 9);
  // O intenso (DV13) com o mesmo 14: resistiu, nada.
  a.m.fila.push(6);
  await a.m.op('perigo', { token: a.jax, perigo: 'veneno', intensidade: 'intenso' });
  cartao = await a.ultima();
  assert.equal(cartao.perigo.teste.passou, true);
  assert.equal(cartao.perigo.direto, undefined);
  assert.equal((await a.token(a.jax)).hp.atual, 45 - 9);
  // A droga: o mesmo teste, sem dano; o efeito é do mestre.
  a.m.fila.push(1);
  await a.m.op('perigo', { token: a.jax, perigo: 'droga', intensidade: 'brando' });
  assert.match((await a.ultima()).perigo.texto, /efeito da droga é do mestre/);
  assert.equal((await a.token(a.jax)).hp.atual, 45 - 9);
  // O veneno no Guarda-costas: o jogador não vê o HP dele no cartão.
  a.m.fila.push(2, 6, 6, 6);
  await a.m.op('perigo', { token: a.capanga, perigo: 'veneno', intensidade: 'mortal' });
  assert.equal((await a.ultima(a.ana.cookie)).perigo.hp, null, 'o HP do NPC fica com o mestre');
  assert.deepEqual((await a.ultima()).perigo.hp, { antes: 35, depois: 17 });

  // A radiação alta: 2 no fim do turno, até sair da zona; o extremo sobe para 6.
  await a.m.op('perigo', { token: a.capanga, perigo: 'radiacao', intensidade: 'alta' });
  assert.equal((await a.token(a.capanga, a.ana.cookie)).radiacao, true, 'todos veem');
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.capanga] });
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).hp.atual, 15);
  await a.m.op('perigo', { token: a.capanga, perigo: 'radiacao', intensidade: 'extrema' });
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).hp.atual, 9);
  await a.m.op('perigo', { token: a.capanga, perigo: 'radiacao', intensidade: 'alta' });
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).hp.atual, 3, 'a alta não baixa a extrema');
  assert.equal((await a.m.op('efeito.encerrar', { token: a.capanga, efeito: 'radiacao' }, a.ana.cookie)).status, 403, 'o token não é dela');
  assert.equal((await a.m.op('efeito.encerrar', { token: a.capanga, efeito: 'radiacao' })).status, 200);
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).hp.atual, 3, 'saiu da zona');
  // A baixa: o mestre decide; nada muda.
  await a.m.op('perigo', { token: a.capanga, perigo: 'radiacao', intensidade: 'baixa' });
  assert.equal((await a.token(a.capanga)).radiacao, undefined);
});

test('Correr: na vez dele, uma vez por turno, até MOVE × 4; caído não corre', async t => {
  const a = await arena(t);
  assert.equal((await a.m.op('correr', { token: a.jax }, a.ana.cookie)).status, 400, 'fora do combate');
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.jax, a.capanga] });
  const ordem = (await a.estado()).combate.ordem.map(item => item.token);
  if (ordem[0] !== a.jax) await a.m.op('combate.proximo', {});
  assert.equal((await a.m.op('correr', { token: a.capanga }, a.ana.cookie)).status, 403, 'o token não é dela');
  const correu = await a.m.op('correr', { token: a.jax }, a.ana.cookie);
  assert.equal(correu.status, 200, correu.text);
  assert.match((await a.ultima(a.ana.cookie)).texto, /até 24 m neste turno \(MOVE 6 × 4\)/);
  assert.match((await a.m.op('correr', { token: a.jax }, a.ana.cookie)).text, /já correu neste turno/);
  await a.m.op('combate.proximo', {});
  assert.match((await a.m.op('correr', { token: a.jax }, a.ana.cookie)).text, /Não é a vez/);
  await a.m.op('combate.proximo', {});
  await a.m.op('token.estado', { token: a.jax, caido: true });
  assert.match((await a.m.op('correr', { token: a.jax }, a.ana.cookie)).text, /caído/);
  await a.m.op('token.estado', { token: a.jax, caido: false });
  assert.equal((await a.m.op('correr', { token: a.jax }, a.ana.cookie)).status, 200, 'outro turno, corre de novo');
  // O combate é de outra cena: aqui não conta (o mestre pede: o jogador só vê a cena ativa).
  const outra = (await a.m.op('cena.criar', { nome: 'Rua', largura: 2000, altura: 2000, grade: { tamanho: 100 } })).json.resultado.cena;
  const laFora = (await a.m.op('token.criar', { cena: outra, personagem: a.ana.personagem.id, x: 150, y: 150 })).json.resultado.token;
  assert.equal(typeof laFora, 'string', 'o token da outra cena');
  assert.match((await a.m.op('correr', { token: laFora })).text, /Correr conta no combate/);
});

test('Reconhecimento: 1d10 abaixo da Reputação da ficha; o empate falha', async t => {
  const a = await arena(t);
  assert.equal((await a.m.op('personagem.ajustar', { personagem: a.ana.personagem.id, campo: 'reputacao', valor: 4 })).status, 200);
  a.m.fila.push(3);
  const rolou = await a.m.op('rolar', { token: a.jax, modo: 'reconhecimento' }, a.ana.cookie);
  assert.equal(rolou.status, 200, rolou.text);
  let r = (await a.ultima(a.ana.cookie)).rolagem;
  assert.deepEqual({ tipo: r.tipo, total: r.total, reputacao: r.reputacao, reconhecido: r.reconhecido }, { tipo: 'reconhecimento', total: 3, reputacao: 4, reconhecido: true });
  a.m.fila.push(4);
  await a.m.op('rolar', { token: a.jax, modo: 'reconhecimento' }, a.ana.cookie);
  r = (await a.ultima()).rolagem;
  assert.equal(r.reconhecido, false, 'o empate falha');
  await a.m.op('personagem.ajustar', { personagem: a.ana.personagem.id, campo: 'reputacao', valor: 2 });
  a.m.fila.push(3);
  await a.m.op('rolar', { token: a.jax, modo: 'reconhecimento' }, a.ana.cookie);
  r = (await a.ultima()).rolagem;
  assert.deepEqual([r.reputacao, r.reconhecido], [2, false], 'a Reputação de agora');
  assert.equal((await a.m.op('rolar', { token: a.capanga, modo: 'reconhecimento' }, a.ana.cookie)).status, 403, 'pelo token dela');
  assert.equal((await a.m.op('rolar', { modo: 'reconhecimento' }, a.ana.cookie)).status, 400, 'sem o token');
});

test('a luneta de precisão (+1 no tiro a 51 m ou mais), o TeleOptics (só no mirado) e o coice da Pozhar no autofogo', async t => {
  const partesDo = async (a, alvo, modo) => {
    a.m.fila.push(5, 1, 1, 1, 1, 1);
    const tiro = await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo, alvo, ...(modo === 'mirado' ? { local: 'cabeca' } : {}) }, a.ana.cookie);
    assert.equal(tiro.status, 200, tiro.text);
    return (await a.ultima()).ataque.rolagem.partes.map(parte => `${parte.rotulo} ${parte.valor}`);
  };
  const a = await arena(t, { luneta: true });
  assert.ok((await partesDo(a, a.longe, 'tiro')).includes('Luneta de precisão 1'), 'a 60 m, +1');
  assert.ok(!(await partesDo(a, a.capanga, 'tiro')).some(parte => /Luneta/.test(parte)), 'a 16 m, nada');
  const b = await arena(t, { cromo: ['core_cyberware:teleoptics'] });
  assert.ok(!(await partesDo(b, b.longe, 'tiro')).some(parte => /TeleOptics/.test(parte)), 'o TeleOptics não vale no tiro único');
  assert.ok((await partesDo(b, b.longe, 'mirado')).includes('TeleOptics 1'), 'no mirado, +1');
  const c = await arena(t, { luneta: true, cromo: ['core_cyberware:teleoptics'] });
  const ambos = await partesDo(c, c.longe, 'mirado');
  assert.equal(ambos.filter(parte => /Luneta|TeleOptics/.test(parte)).length, 1, 'não acumulam');

  // A Pozhar: −2 no autofogo, que gasta 6 balas do pente de 12.
  const d = await arena(t, { pozhar: true });
  d.m.fila.push(5, 1, 1, 1, 1, 1, 1, 1, 1);
  const rajada = await d.m.op('ataque', { atacante: d.jax, arma: 'u2', modo: 'autofogo', alvo: d.capanga }, d.ana.cookie);
  assert.equal(rajada.status, 200, rajada.text);
  const cartao = await d.ultima();
  assert.ok(cartao.ataque.rolagem.partes.some(parte => parte.rotulo === 'Coice no autofogo' && parte.valor === -2), 'o −2');
  const arma = (await d.token(d.jax, d.ana.cookie)).armas.find(item => item.id === 'u2');
  assert.equal(arma.pente.atual, 6, '12 − 6');
  d.m.fila.push(5, 1, 1, 1, 1, 1, 1, 1, 1);
  await d.m.op('ataque', { atacante: d.jax, arma: 'u2', modo: 'autofogo', alvo: d.capanga }, d.ana.cookie);
  const vazia = await d.m.op('ataque', { atacante: d.jax, arma: 'u2', modo: 'autofogo', alvo: d.capanga }, d.ana.cookie);
  assert.match(vazia.text, /precisa de 6 balas no pente/, 'a mensagem diz as 6');
  // O tiro único da Pozhar não tem o coice.
  await d.m.op('arma.recarregar', { token: d.jax, arma: 'u2', municao: 'u10' }, d.ana.cookie);
  d.m.fila.push(5, 1, 1, 1, 1);
  await d.m.op('ataque', { atacante: d.jax, arma: 'u2', modo: 'tiro', alvo: d.capanga }, d.ana.cookie);
  assert.ok(!(await d.ultima()).ataque.rolagem.partes.some(parte => /Coice/.test(parte.rotulo)));
});
