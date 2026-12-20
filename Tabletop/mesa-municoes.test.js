// Testes das munições especiais na mesa da wiki (a wiki, Equipamento → Munição, p. 344–347, system-catalog.js): as regras
// sozinhas (mesa-regras.js, mesa-2077.js) e o caminho pela API (o dano, o teste de resistência, os efeitos que duram, o
// fogo no fim do turno, o desfazer e a Inteligente com a Luneta de Mira), com os dados rolados de propósito.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const R = require('./mesa-regras');
const K = require('./mesa-2077');
const MC = require('./mesa-condicoes');
const { montar } = require('./teste-ajuda');

global.window = global;
require(path.join(__dirname, '..', 'loja-catalogo.js'));
const doCatalogo = id => window.shopCatalog.itens.find(item => item.id === id);

test('regras: a ablação, a lesão e a borracha que não mata; o teste, a Inteligente e o prazo', () => {
  const ap = R.municaoDoTipo('armorPiercing');
  const borracha = R.municaoDoTipo('rubber');
  assert.equal(R.contaDoDano({ dados: [5, 4, 3], total: 12, sp: 7, municao: ap }).ablacao, 2, 'perfurante: 2 de SP');
  assert.equal(R.contaDoDano({ dados: [1, 1, 1], total: 3, sp: 7, municao: ap }).ablacao, 0, 'sem passar, nada de ablação');
  assert.deepEqual(R.contaDoDano({ dados: [6, 6, 3], total: 15, sp: 7, municao: borracha }), { total: 15, spEfetivo: 7, passou: 8, hp: 8, ablacao: 0, lesao: false }, 'borracha: sem lesão nem ablação');
  assert.equal(R.contaDoDano({ dados: [6, 6, 3], total: 15, sp: 7 }).lesao, true, 'a básica com dois 6 ainda tem a lesão');
  assert.equal(R.hpDaBorracha(10, -5), 1, 'com mais de 1 HP, fica com 1');
  assert.equal(R.hpDaBorracha(1, -5), -5, 'com 1 HP, a borracha já não segura');
  assert.equal(R.hpDaBorracha(10, 4), 4);
  assert.equal(R.resistiu(13, 13), false, 'o empate na DV falha');
  assert.equal(R.resistiu(14, 13), true);
  assert.equal(R.podeRepetirComInteligente({ modo: 'tiro', ataque: 16, contra: 20 }), true, 'errou por 4');
  assert.equal(R.podeRepetirComInteligente({ modo: 'tiro', ataque: 15, contra: 20 }), false, 'errou por 5: não');
  assert.equal(R.podeRepetirComInteligente({ modo: 'tiro', ataque: 21, contra: 20 }), false, 'acertou: não precisa');
  assert.equal(R.podeRepetirComInteligente({ modo: 'mirado', ataque: 20, contra: 20 }), true, 'o empate é erro');
  assert.equal(R.podeRepetirComInteligente({ modo: 'autofogo', ataque: 18, contra: 20 }), false, 'só o tiro único');
  assert.equal(R.podeRepetirComInteligente({ modo: 'explosivo', ataque: 18, contra: 20, missil: true }), true, 'o míssil');
  assert.equal(R.podeRepetirComInteligente({ modo: 'explosivo', ataque: 18, contra: 20 }), false, 'a granada não');
  assert.equal(R.fimDoEfeito(3), 23, '1 minuto: 20 rodadas');
  assert.equal(R.fimDoEfeito(null), null, 'fora do combate, o mestre encerra');
  assert.equal(R.efeitoAcabou({ ate: 23 }, 22), false);
  assert.equal(R.efeitoAcabou({ ate: 23 }, 23), true);
  assert.equal(R.efeitoAcabou({ ate: null }, 99), false);
  assert.deepEqual(R.municaoDoTipo('biotoxin').resistir, { pericia: 'Resist Torture/Drugs', stat: 'WILL', dv: 15 });
  assert.equal(R.municaoDoTipo('poison').direto, '2d6');
  assert.equal(R.municaoDoTipo('emp').resistir.pericia, 'Cybertech');
  assert.equal(R.municaoDoTipo('basic'), null);
  assert.equal(R.municaoDoTipo('special'), null, 'as do Black Chrome ficam com o mestre');
});

test('mesa-2077: o tipo da munição pelo catálogo e pelo nome, a Luneta de Mira e os cyberolhos', () => {
  assert.equal(K.municaoDe(doCatalogo('core_ammo:heavy-pistol-rubber')).tipo, 'rubber');
  assert.equal(K.municaoDe(doCatalogo('core_ammo:grenade-sleep')).tipo, 'sleep');
  assert.equal(K.municaoDe(doCatalogo('core_ammo:heavy-pistol-smart')).tipo, 'smart', 'a Inteligente do RED');
  assert.equal(K.municaoDe(doCatalogo('core_ammo:heavy-pistol-basic')).tipo, undefined, 'a básica não tem tipo');
  assert.equal(K.municaoDe(doCatalogo('armas-2077:smart-melhorada-pistola-pesada')).tipo, undefined, 'a Smart melhorada é do Kit');
  assert.equal(K.municaoDe(null, 'Armor-Piercing Heavy Pistol Ammo').tipo, 'armorPiercing', 'a do Foundry, pelo nome');
  assert.equal(K.municaoDe(null, 'Granada de gás lacrimogêneo').tipo, 'teargas');
  assert.equal(K.comPerfil({ nome: 'Granada de fumaça', classe: 'thrownWeapon' }, new Map(), null).tipoMunicao, 'smoke', 'a granada do NPC');
  assert.equal(K.comPerfil({ nome: 'Pistola muito pesada', classe: 'vHeavyPistol' }, new Map(), null).tipoMunicao, undefined);
  assert.equal(K.cromoDe([{ nome: 'Targeting Scope', tipo: 'cyberEye', base: false }]).lunetaDeMira, true);
  assert.equal(K.cromoDe([{ nome: 'Cybereye', tipo: 'cyberEye', base: true }, { nome: 'Cybereye', tipo: 'cyberEye', base: true }]).cyberolhos, 2);
  assert.deepEqual(K.cromoDe([]), { conexaoSmart: false, coprocessador: false, bracoForte: false }, 'sem nada, o cromo de antes');
  // As condições do token: o fogo e o sono pelos ícones de mão; o flashbang e o EMP pelos próprios.
  const ids = token => MC.doToken(token).map(item => item.id);
  assert.deepEqual(ids({ fogo: { dano: 2 }, efeitos: [{ id: 'sono' }, { id: 'flashbang' }, { id: 'emp' }] }), ['emChamas', 'dormindo', 'ofuscado', 'emp']);
  assert.deepEqual(ids({ fogo: { dano: 2 }, condicoes: ['emChamas'] }), ['emChamas'], 'a de mão e a do fogo não repetem');
});

// Um Solo com a pistola pesada e o lança-granadas; muda a munição de cada um por teste. cromo: os cyberwares instalados.
function ficha({ pistola = 'core_ammo:heavy-pistol-basic', granada = 'core_ammo:grenade-sleep', cromo = [] } = {}) {
  return {
    nome: 'Jax "Ferrugem" Moreno', role: 'solo',
    stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, TECH: 5 },
    resultado: {
      stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, TECH: 5 }, derivados: { hp: 45 },
      pericias: [['Handgun', 'REF', 6], ['Heavy Weapons', 'REF', 6], ['Evasion', 'DEX', 6], ['Resist Torture/Drugs', 'WILL', 2]].map(([nome, stat, nivel]) => ({ nome, stat, nivel })),
      itens: [
        { uid: 'u1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'u9' },
        { uid: 'u2', id: 'core_weapons:grenade-launcher', nome: 'Lança-granadas', qtd: 1, uso: 'carregando', municao: 'u10' },
        { uid: 'u9', id: pistola, nome: doCatalogo(pistola).nome, qtd: 30, uso: 'carregando' },
        { uid: 'u10', id: granada, nome: doCatalogo(granada).nome, qtd: 6, uso: 'carregando' },
        ...cromo.map((id, i) => ({ uid: `c${i}`, id, nome: doCatalogo(id).nome, qtd: 1 }))
      ]
    }
  };
}

// O Jax em (1, 1); o Guarda-costas (REF 6, Kevlar SP 7, 35 HP) a 16 m; a Nyx (outro jogador) ao lado do Jax.
async function arena(t, opcoes) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', ficha(opcoes));
  const bruno = await m.jogador('Bruno', { nome: 'Iris "Nyx" Tanaka', role: 'netrunner', stats: { REF: 6 }, resultado: { stats: { REF: 6 }, derivados: { hp: 40 }, pericias: [] } });
  const cena = (await m.op('cena.criar', { nome: 'Arena', largura: 3000, altura: 2000, grade: { tamanho: 100 } })).json.resultado.cena;
  const jax = (await m.op('token.criar', { cena, personagem: ana.personagem.id, x: 150, y: 150 })).json.resultado.token;
  const nyx = (await m.op('token.criar', { cena, personagem: bruno.personagem.id, x: 250, y: 150 })).json.resultado.token;
  const capanga = (await m.op('token.criar', { cena, npc: 'mooks:0', x: 950, y: 150 })).json.resultado.token;
  const estado = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json;
  const token = async (id, cookie) => (await estado(cookie)).cena.tokens.find(item => item.id === id);
  const ultima = async cookie => { const registro = (await estado(cookie)).registro; return registro[registro.length - 1]; };
  return { m, ana, bruno, cena, jax, nyx, capanga, token, ultima, estado };
}

test('perfurante tira 2 de SP; borracha não tira SP, não causa lesão e deixa com 1 HP', async t => {
  const a = await arena(t, { pistola: 'core_ammo:heavy-pistol-armor-piercing' });
  // REF 8 + 6 + 7 = 21 contra DV 20. Dano 5 + 4 + 3 = 12 contra SP 7: passam 5.
  a.m.fila.push(7, 5, 4, 3);
  const tiro = await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  assert.equal(tiro.status, 200, tiro.text);
  const capanga = await a.token(a.capanga);
  assert.deepEqual(capanga.sp.corpo, { atual: 5, max: 7 }, 'perfurante: 2 de SP');
  assert.deepEqual(capanga.hp, { atual: 30, max: 35 });
  const cartao = await a.ultima();
  assert.equal(cartao.ataque.municao, 'Perfurante');
  assert.ok(cartao.ataque.notas.some(nota => /Perfurante/.test(nota)), 'o cartão diz o que a munição faz');

  const b = await arena(t, { pistola: 'core_ammo:heavy-pistol-rubber' });
  await b.m.op('token.editar', { token: b.capanga, hp: { atual: 6 } });
  // 6 + 6 + 3 = 15 contra SP 7: passam 8, com dois 6. A básica levaria o Guarda-costas a 6 − 8 − 5 = −7.
  b.m.fila.push(7, 6, 6, 3);
  assert.equal((await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'tiro', alvo: b.capanga }, b.ana.cookie)).status, 200);
  const alvo = await b.token(b.capanga);
  assert.equal(alvo.hp.atual, 1, 'a borracha não mata');
  assert.deepEqual(alvo.sp.corpo, { atual: 7, max: 7 }, 'sem ablação');
  assert.deepEqual(alvo.lesoes, [], 'sem lesão crítica');
  // Com 1 HP, a borracha já não segura.
  b.m.fila.push(7, 5, 4, 3);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'tiro', alvo: b.capanga }, b.ana.cookie);
  assert.equal((await b.token(b.capanga)).hp.atual, -4);
});

test('incendiária: o dano que passa põe fogo, 2 no fim de cada turno dele, até uma Ação para apagar; desfazer tira o fogo', async t => {
  const a = await arena(t, { pistola: 'core_ammo:heavy-pistol-incendiary' });
  // Errou a armadura (1 + 1 + 2 = 4 contra SP 7): sem fogo.
  a.m.fila.push(7, 1, 1, 2);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  assert.equal((await a.token(a.capanga)).fogo, undefined, 'sem passar da armadura, não pega fogo');
  a.m.fila.push(7, 5, 4, 3);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  const queimando = await a.token(a.capanga, a.bruno.cookie);
  assert.equal(queimando.fogo, true, 'todos veem o fogo');
  assert.ok(MC.doToken(queimando).some(item => item.id === 'emChamas'), 'o ícone de Em chamas');
  // Outro tiro que passa não acumula.
  a.m.fila.push(7, 5, 4, 3);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  assert.equal((await a.token(a.capanga)).hp.atual, 24, '35 − 5 − 6 (o SP já caiu para 6; sem o fogo ainda)');
  // O combate só com o Guarda-costas: cada passar de vez é o fim do turno dele.
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.capanga] });
  const passou = await a.m.op('combate.proximo', {});
  assert.equal(passou.status, 200, passou.text);
  assert.equal((await a.token(a.capanga)).hp.atual, 22, '2 direto no HP no fim do turno');
  assert.match((await a.ultima()).texto, /queima: 2 direto no HP/);
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).hp.atual, 20, 'não acumula: 2 por turno');
  // A Ana não apaga o fogo do Guarda-costas; o mestre, sim.
  assert.equal((await a.m.op('efeito.encerrar', { token: a.capanga, efeito: 'fogo' }, a.ana.cookie)).status, 403);
  assert.equal((await a.m.op('efeito.encerrar', { token: a.capanga, efeito: 'fogo' })).status, 200);
  assert.equal((await a.token(a.capanga)).fogo, undefined);
  await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).hp.atual, 20, 'apagado, não queima mais');

  // O desfazer do tiro que pôs o fogo tira o fogo.
  const b = await arena(t, { pistola: 'core_ammo:heavy-pistol-incendiary' });
  b.m.fila.push(7, 5, 4, 3);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'tiro', alvo: b.capanga }, b.ana.cookie);
  const cartao = await b.ultima();
  const desfeito = await b.m.op('ataque.desfazer', { entrada: cartao.id });
  assert.equal(desfeito.status, 200, desfeito.text);
  const voltou = await b.token(b.capanga);
  assert.equal(voltou.fogo, undefined, 'o desfazer tira o fogo');
  assert.equal(voltou.hp.atual, 35);
});

test('sonífera: sem dano, Resistir Tortura/Drogas DV13; falhou, dorme e cai por 20 rodadas; o dano acorda', async t => {
  const a = await arena(t, { granada: 'core_ammo:grenade-sleep' });
  // REF 8 + Armas Pesadas 6 + 7 = 21 contra a DV da granada; o Guarda-costas rola 2 na resistência.
  a.m.fila.push(7, 2);
  const tiro = await a.m.op('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.equal(tiro.status, 200, tiro.text);
  const cartao = await a.ultima();
  const efeito = cartao.ataque.alvos.find(alvo => alvo.token === a.capanga).efeito;
  assert.equal(efeito.municao, 'Sonífera');
  assert.equal(efeito.teste.dv, 13);
  assert.equal(efeito.teste.passou, false);
  assert.equal(efeito.efeito.id, 'sono');
  assert.equal(efeito.efeito.ate, null, 'fora do combate, sem prazo: o mestre encerra');
  const dormindo = await a.token(a.capanga, a.bruno.cookie);
  assert.deepEqual(dormindo.hp, undefined, 'o jogador não vê o HP do NPC');
  assert.equal(dormindo.inconsciente, true);
  assert.equal(dormindo.caido, true);
  assert.deepEqual(dormindo.efeitos, [{ id: 'sono', ate: null }]);
  assert.deepEqual((await a.token(a.capanga)).hp, { atual: 35, max: 35 }, 'a sonífera não causa dano');
  // A Nyx (outro token na cena) gasta a Ação para acordar.
  assert.equal((await a.m.op('efeito.encerrar', { token: a.capanga, efeito: 'sono' }, a.bruno.cookie)).status, 200);
  const acordado = await a.token(a.capanga);
  assert.equal(acordado.inconsciente, undefined, 'acordou');
  assert.equal(acordado.caido, true, 'continua caído');

  // No combate: 20 rodadas. E o dano acorda antes.
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.capanga] });
  a.m.fila.push(7, 2);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.deepEqual((await a.token(a.capanga)).efeitos, [{ id: 'sono', ate: 21 }], 'rodada 1 + 20');
  for (let i = 0; i < 19; i += 1) await a.m.op('combate.proximo', {});
  assert.equal((await a.token(a.capanga)).inconsciente, true, 'na rodada 20, ainda dorme');
  await a.m.op('combate.proximo', {});
  const fim = await a.token(a.capanga);
  assert.equal(fim.inconsciente, undefined, 'na rodada 21, acorda');
  assert.equal(fim.efeitos, undefined);
  assert.match((await a.ultima()).texto, /Dormindo acabou/);
  // O lança-granadas leva 2: recarrega com a caixa da ficha.
  assert.equal((await a.m.op('arma.recarregar', { token: a.jax, arma: 'u2' }, a.ana.cookie)).status, 200);
  a.m.fila.push(7, 2);
  const terceira = await a.m.op('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.equal(terceira.status, 200, terceira.text);
  assert.equal((await a.token(a.capanga)).inconsciente, true, 'dorme de novo');
  const dano = await a.m.op('dano.aplicar', { token: a.capanga, valor: 10, local: 'corpo' });
  assert.equal(dano.status, 200, dano.text);
  assert.equal((await a.token(a.capanga)).inconsciente, undefined, 'o dano acorda');

  // Resistiu: nada.
  const b = await arena(t, { granada: 'core_ammo:grenade-sleep' });
  b.m.fila.push(7, 10, 10);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u2', modo: 'explosivo', alvo: b.capanga }, b.ana.cookie);
  const resistiu = (await b.ultima()).ataque.alvos.find(alvo => alvo.token === b.capanga).efeito;
  assert.equal(resistiu.teste.passou, true);
  assert.equal(resistiu.efeito, undefined);
  assert.equal((await b.token(b.capanga)).inconsciente, undefined);
});

test('flashbang: Olho e Ouvido danificados por 1 minuto, sem o +5; a lesão de antes fica quando acaba', async t => {
  const a = await arena(t, { granada: 'core_ammo:grenade-flashbang' });
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.capanga] });
  // O Guarda-costas já tinha o Ouvido danificado (uma lesão de antes).
  a.m.fila.push(7, 5, 4, 3, 6, 6);
  await a.m.op('dano.aplicar', { token: a.capanga, valor: 7, local: 'cabeca', sem: true });
  const antes = (await a.token(a.capanga)).lesoes;
  const hpAntes = (await a.token(a.capanga)).hp.atual;
  a.m.fila.push(7, 2);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  const alvo = await a.token(a.capanga);
  assert.ok(alvo.lesoes.includes('Olho danificado') && alvo.lesoes.includes('Ouvido danificado'));
  assert.equal(alvo.hp.atual, hpAntes, 'a flashbang não tira HP (o +5 das lesões não entra)');
  const efeito = (await a.ultima()).ataque.alvos[0].efeito.efeito;
  assert.deepEqual(efeito.lesoes, ['Olho danificado', 'Ouvido danificado'].filter(nome => !antes.includes(nome)), 'só as novas');
  for (let i = 0; i < 20; i += 1) await a.m.op('combate.proximo', {});
  assert.deepEqual((await a.token(a.capanga)).lesoes, antes, 'as do efeito saem; as de antes ficam');
});

test('biotoxina: falhou na DV15, 3d6 direto no HP (sem armadura); o desfazer volta', async t => {
  const a = await arena(t, { granada: 'core_ammo:grenade-biotoxin' });
  a.m.fila.push(7, 2, 4, 5, 6);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  const capanga = await a.token(a.capanga);
  assert.deepEqual(capanga.hp, { atual: 20, max: 35 }, '4 + 5 + 6 = 15 direto');
  assert.deepEqual(capanga.sp.corpo, { atual: 7, max: 7 }, 'a armadura não entra');
  const cartao = await a.ultima();
  assert.equal(cartao.ataque.alvos[0].efeito.direto.total, 15);
  assert.deepEqual(cartao.ataque.alvos[0].efeito.direto.hp, { antes: 35, depois: 20 }, 'o mestre vê o HP');
  const doJogador = (await a.ultima(a.bruno.cookie)).ataque.alvos[0].efeito.direto;
  assert.equal(doJogador.total, 15);
  assert.equal(doJogador.hp, null, 'o HP do NPC não vai para os jogadores, nem pelo dano direto');
  assert.equal((await a.m.op('ataque.desfazer', { entrada: cartao.id })).status, 200);
  assert.equal((await a.token(a.capanga)).hp.atual, 35);
});

test('Inteligente: sem a Luneta de Mira não dispara; com ela, errou por 4 ou menos, 10 + 1d10 contra o mesmo número', async t => {
  const a = await arena(t, { pistola: 'core_ammo:heavy-pistol-smart' });
  const sem = await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  assert.equal(sem.status, 400);
  assert.match(sem.json.erro, /Luneta de Mira/);

  const b = await arena(t, { pistola: 'core_ammo:heavy-pistol-smart', cromo: ['core_cyberware:cybereye', 'core_cyberware:targeting-scope'] });
  // 8 + 6 + 2 = 16 contra DV 20: errou por 4. A segunda: 10 + 1d10 (9) = 19… errou; e a outra, 10 + 10 + 3.
  b.m.fila.push(2, 9);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'tiro', alvo: b.capanga }, b.ana.cookie);
  let alvo = (await b.ultima()).ataque.alvos[0];
  assert.equal(alvo.acertou, false);
  assert.equal(alvo.segundaChance.total, 19, '10 + 9');
  b.m.fila.push(2, 10, 3, 5, 4, 3);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'tiro', alvo: b.capanga }, b.ana.cookie);
  alvo = (await b.ultima()).ataque.alvos[0];
  assert.equal(alvo.acertou, true, 'a segunda acertou');
  assert.equal(alvo.segundaChance.total, 23);
  // Errou por 6 (14 + 1 − 1): sem segunda.
  b.m.fila.push(1, 1);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'tiro', alvo: b.capanga }, b.ana.cookie);
  assert.equal((await b.ultima()).ataque.alvos[0].segundaChance, undefined);
});

test('expansiva: o Objeto estranho alojado traz outra lesão, sem o segundo +5', async t => {
  const a = await arena(t, { pistola: 'core_ammo:heavy-pistol-expansive' });
  // 6 + 6 + 3 = 15 contra SP 7: passam 8, com dois 6. A lesão: 3 + 4 = 7 (Objeto estranho); a outra: 4 + 5 = 9.
  a.m.fila.push(7, 6, 6, 3, 3, 4, 4, 5);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  const alvo = await a.token(a.capanga);
  assert.deepEqual(alvo.lesoes, ['Objeto estranho alojado', 'Músculo rompido']);
  assert.equal(alvo.hp.atual, 35 - 8 - 5, 'um +5 só');
  // A básica, com a mesma rolagem, só o Objeto estranho.
  const b = await arena(t);
  b.m.fila.push(7, 6, 6, 3, 3, 4, 4, 5);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'tiro', alvo: b.capanga }, b.ana.cookie);
  assert.deepEqual((await b.token(b.capanga)).lesoes, ['Objeto estranho alojado']);
});

test('gás lacrimogêneo: só pega olhos de carne; com os dois cyberolhos, não faz o teste', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', ficha({ granada: 'core_ammo:grenade-teargas' }));
  const comOlhos = { nome: 'Iris "Nyx" Tanaka', role: 'netrunner', stats: { REF: 6, WILL: 5 }, resultado: { stats: { REF: 6, WILL: 5 }, derivados: { hp: 40 }, pericias: [],
    itens: [{ uid: 'o1', id: 'core_cyberware:cybereye', nome: 'Cyberolho', qtd: 1 }, { uid: 'o2', id: 'core_cyberware:cybereye', nome: 'Cyberolho', qtd: 1 }] } };
  const bruno = await m.jogador('Bruno', comOlhos);
  const cena = (await m.op('cena.criar', { nome: 'Arena', largura: 3000, altura: 2000, grade: { tamanho: 100 } })).json.resultado.cena;
  const jax = (await m.op('token.criar', { cena, personagem: ana.personagem.id, x: 150, y: 150 })).json.resultado.token;
  const nyx = (await m.op('token.criar', { cena, personagem: bruno.personagem.id, x: 950, y: 150 })).json.resultado.token;
  const capanga = (await m.op('token.criar', { cena, npc: 'mooks:0', x: 1050, y: 150 })).json.resultado.token;
  m.fila.push(7, 2);
  const tiro = await m.op('ataque', { atacante: jax, arma: 'u2', modo: 'explosivo', alvo: capanga }, ana.cookie);
  assert.equal(tiro.status, 200, tiro.text);
  const registro = (await m.pedir('/api/mesa/estado')).json.registro;
  const alvos = registro[registro.length - 1].ataque.alvos;
  const daNyx = alvos.find(alvo => alvo.token === nyx).efeito;
  assert.match(daNyx.imune, /cyberolhos/, 'a Nyx, com os dois cyberolhos, não pega');
  assert.equal(daNyx.teste, undefined);
  const doCapanga = alvos.find(alvo => alvo.token === capanga).efeito;
  assert.equal(doCapanga.teste.passou, false);
  assert.deepEqual(doCapanga.efeito.lesoes, ['Olho danificado']);
});
