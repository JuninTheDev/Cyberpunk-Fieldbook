// Testes da onda 3 das regras de combate na mesa da wiki: a cobertura com HP (a wiki, "Cobertura", p. 182–183), a
// correção rápida e o tratamento das lesões críticas (a tabela de lesões da wiki) e as Ações do turno ("Seu turno",
// p. 168). As regras sozinhas (mesa-regras.js) e o caminho pela API, com os dados rolados de propósito.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const R = require('./mesa-regras');
const MC = require('./mesa-condicoes');
const { montar } = require('./teste-ajuda');

global.window = global;
require(path.join(__dirname, '..', 'loja-catalogo.js'));
const doCatalogo = id => window.shopCatalog.itens.find(item => item.id === id);

test('regras: o HP da cobertura, quando protege, o dano nela, as opções de tratamento e as Ações', () => {
  assert.equal(R.hpDaCobertura('aco', 'grossa'), 50);
  assert.equal(R.hpDaCobertura('madeira', 'fina'), 5);
  assert.equal(R.hpDaCobertura('gesso', 'fina'), 0, 'gesso fino não é cobertura');
  assert.equal(R.hpDaCobertura('papel', 'grossa'), null);
  assert.equal(R.hpDaCobertura('aco', 'media'), null);
  assert.equal(R.hpDaCobertura('toString', 'grossa'), null, 'só os materiais da tabela');
  const fina = { espessura: 'fina' };
  const grossa = { espessura: 'grossa' };
  assert.equal(R.coberturaProtege({ cobertura: grossa, modo: 'tiro' }), true);
  assert.equal(R.coberturaProtege({ cobertura: null, modo: 'tiro' }), false);
  assert.equal(R.coberturaProtege({ cobertura: grossa, modo: 'tiro', corpo: true }), false, 'o corpo a corpo alcança');
  assert.equal(R.coberturaProtege({ cobertura: grossa, modo: 'ricochete' }), false, 'o ricochete contorna');
  assert.equal(R.coberturaProtege({ cobertura: fina, modo: 'tiro', atravessa: 'fina' }), false, 'a Tech carregada atravessa a fina');
  assert.equal(R.coberturaProtege({ cobertura: grossa, modo: 'tiro', atravessa: 'fina' }), true, 'mas não a grossa');
  assert.equal(R.coberturaProtege({ cobertura: grossa, modo: 'tiro', atravessa: 'grossa' }), false, 'a Nekomata, as duas');
  assert.deepEqual(R.danoNaCobertura(25, 15), { antes: 25, depois: 10, destruida: false, passa: false });
  assert.deepEqual(R.danoNaCobertura(20, 20), { antes: 20, depois: 0, destruida: true, passa: false }, 'quebrou: o resto se perde');
  assert.deepEqual(R.danoNaCobertura(5, 18, true), { antes: 5, depois: 0, destruida: true, passa: true }, 'o explosivo passa inteiro');
  assert.deepEqual(R.danoNaCobertura(25, 18, true), { antes: 25, depois: 7, destruida: false, passa: false }, 'a que aguenta protege');
  assert.deepEqual(R.opcoesDeTratamento('Paramédico DV15 ou Cirurgia DV13').map(o => [o.pericia, o.dv]), [['Paramedic', 15], ['Surgery', 13]]);
  assert.deepEqual(R.opcoesDeTratamento('Primeiros Socorros ou Paramédico DV13').map(o => [o.pericia, o.dv]), [['First Aid', 13], ['Paramedic', 13]], 'a DV da seguinte');
  assert.deepEqual(R.opcoesDeTratamento('—'), []);
  assert.deepEqual(R.opcoesDeTratamento('A correção rápida resolve de vez'), []);
  const objeto = R.tratamentoDaLesao([7, 'Objeto estranho alojado', '', 'Primeiros Socorros ou Paramédico DV13', 'A correção rápida resolve de vez']);
  assert.equal(objeto.deVez, true);
  assert.equal(objeto.tratamento.length, 0);
  assert.equal(R.tratamentoDaLesao([8, 'Perna quebrada', '', 'Paramédico DV13', 'Paramédico DV15 ou Cirurgia DV13']).deVez, false);
  assert.equal(R.acoesUsadas([{ nome: 'Atacar', arma: 'briga', cdt: 2 }, { nome: 'Atacar', arma: 'briga', cdt: 2 }]), 1, 'CDT 2: dois ataques, uma Ação');
  assert.equal(R.acoesUsadas([{ nome: 'Atacar', arma: 'briga', cdt: 2 }, { nome: 'Atacar', arma: 'briga', cdt: 2 }, { nome: 'Atacar', arma: 'briga', cdt: 2 }]), 2);
  assert.equal(R.acoesUsadas([{ nome: 'Atacar', arma: 'rifle', cdt: 1 }, { nome: 'Correr' }]), 2);
  assert.equal(R.acoesUsadas([]), 0);
  assert.deepEqual(MC.doToken({ cobertura: { nome: 'Concreto (grossa)' } }).map(item => item.id), ['cobertura'], 'a condição Em cobertura');
});

// Três quadrados da grade padrão (mesa-api.js: 2 m por quadrado).
const METROS_DE_TRES = 6;

// O Jax (TECH 5, sem perícia médica): o rifle de assalto e o lança-granadas. A Nyx (TECH 7, Paramédico 6).
function ficha() {
  return {
    nome: 'Jax "Ferrugem" Moreno', role: 'solo',
    stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, TECH: 5 },
    resultado: {
      stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5, TECH: 5 }, derivados: { hp: 45 },
      pericias: [['Shoulder Arms', 'REF', 6], ['Heavy Weapons', 'REF', 6], ['Evasion', 'DEX', 6]].map(([nome, stat, nivel]) => ({ nome, stat, nivel })),
      itens: [
        { uid: 'u1', id: 'core_weapons:assault-rifle', nome: 'Rifle de assalto', qtd: 1, uso: 'equipado', municao: 'u9' },
        { uid: 'u9', id: 'core_ammo:rifle-basic', nome: doCatalogo('core_ammo:rifle-basic').nome, qtd: 60, uso: 'carregando' },
        { uid: 'u2', id: 'core_weapons:grenade-launcher', nome: 'Lança-granadas', qtd: 1, uso: 'carregando', municao: 'u10' },
        { uid: 'u10', id: 'core_ammo:grenade-armor-piercing', nome: doCatalogo('core_ammo:grenade-armor-piercing').nome, qtd: 6, uso: 'carregando' }
      ]
    }
  };
}
const fichaDaNyx = {
  nome: 'Iris "Nyx" Tanaka', role: 'medtech', stats: { REF: 6, TECH: 7, BODY: 6, MOVE: 5 },
  resultado: { stats: { REF: 6, TECH: 7, BODY: 6, MOVE: 5 }, derivados: { hp: 40 }, pericias: [{ nome: 'Paramedic', stat: 'TECH', nivel: 6 }] }
};

// O Jax em (1, 1); a Nyx ao lado; o Guarda-costas (REF 6, Kevlar SP 7, 35 HP) a 16 m.
async function arena(t) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', ficha());
  const bruno = await m.jogador('Bruno', fichaDaNyx);
  const cena = (await m.op('cena.criar', { nome: 'Arena', largura: 3000, altura: 2000, grade: { tamanho: 100 } })).json.resultado.cena;
  const jax = (await m.op('token.criar', { cena, personagem: ana.personagem.id, x: 150, y: 150 })).json.resultado.token;
  const nyx = (await m.op('token.criar', { cena, personagem: bruno.personagem.id, x: 250, y: 150 })).json.resultado.token;
  const capanga = (await m.op('token.criar', { cena, npc: 'mooks:0', x: 950, y: 150 })).json.resultado.token;
  const estado = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json;
  const token = async (id, cookie) => (await estado(cookie)).cena.tokens.find(item => item.id === id);
  const ultima = async cookie => { const registro = (await estado(cookie)).registro; return registro[registro.length - 1]; };
  return { m, ana, bruno, cena, jax, nyx, capanga, token, ultima, estado };
}

test('cobertura: o tiro acerta o trecho até ele quebrar; o resto se perde; o desfazer volta o HP', async t => {
  const a = await arena(t);
  assert.equal((await a.m.op('cobertura', { token: a.capanga, material: 'concreto', espessura: 'grossa' }, a.ana.cookie)).status, 403, 'o token não é dela');
  assert.equal((await a.m.op('cobertura', { token: a.capanga, material: 'gesso', espessura: 'fina' })).status, 400, 'gesso fino não é cobertura');
  assert.match((await a.m.op('cobertura', { token: a.capanga, material: 'concreto' })).text, /Escolha o material e a espessura/, 'sem a espessura');
  assert.equal((await a.m.op('cobertura', { token: a.capanga, material: 'concreto', espessura: 'grossa' })).status, 200);
  assert.deepEqual((await a.token(a.capanga, a.ana.cookie)).cobertura, { nome: 'Concreto (grossa)', hp: 25, max: 25 }, 'todos veem');
  // REF 8 + Armas de Ombro 6 + d10 7 = 21. 5d6 = 3 × 5 = 15: o concreto vai a 10, o Guarda-costas fica inteiro.
  a.m.fila.push(7, 3, 3, 3, 3, 3);
  const tiro = await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  assert.equal(tiro.status, 200, tiro.text);
  let capanga = await a.token(a.capanga);
  assert.equal(capanga.hp.atual, 35, 'a cobertura segurou');
  assert.equal(capanga.cobertura.hp, 10);
  const cartao = await a.ultima();
  assert.deepEqual(cartao.ataque.alvos[0].cobertura, { nome: 'Concreto (grossa)', total: 15, antes: 25, depois: 10, destruida: false, passa: false });
  // 5d6 = 4 × 5 = 20: quebra o concreto (10), e os outros 10 se perdem.
  a.m.fila.push(7, 4, 4, 4, 4, 4);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  capanga = await a.token(a.capanga);
  assert.equal(capanga.cobertura, undefined, 'quebrou');
  assert.equal(capanga.hp.atual, 35, 'o resto se perde');
  assert.equal((await a.ultima()).ataque.alvos[0].cobertura.destruida, true);
  // O desfazer do segundo tiro volta o concreto com 10.
  assert.equal((await a.m.op('ataque.desfazer', { entrada: (await a.ultima()).id })).status, 200);
  assert.deepEqual((await a.token(a.capanga)).cobertura, { nome: 'Concreto (grossa)', hp: 10, max: 25 });
  // Sem cobertura, o tiro pega: 5 × 3 = 15 − SP 7 = 8.
  assert.equal((await a.m.op('cobertura', { token: a.capanga, sair: true })).status, 200);
  assert.equal((await a.m.op('cobertura', { token: a.capanga, sair: true })).status, 400, 'já saiu');
  a.m.fila.push(7, 3, 3, 3, 3, 3);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  assert.equal((await a.token(a.capanga)).hp.atual, 27);
  // O corpo a corpo alcança quem está em cobertura: o Guarda-costas vai ao lado da Nyx, que se protege, e a soca.
  await a.m.op('token.mover', { token: a.capanga, x: 350, y: 150 });
  await a.m.op('cobertura', { token: a.nyx, material: 'aco', espessura: 'grossa' }, a.bruno.cookie);
  a.m.fila.push(9, 2, 6, 6, 6, 6);
  const soco = await a.m.op('ataque', { atacante: a.capanga, arma: 'briga', alvo: a.nyx });
  assert.equal(soco.status, 200, soco.text);
  const nyx = await a.token(a.nyx, a.bruno.cookie);
  assert.ok(nyx.hp.atual < 40, 'o soco pegou');
  assert.equal(nyx.cobertura.hp, 50, 'e a cobertura ficou inteira');
  // O jogador se protege pelo próprio token.
  assert.equal((await a.m.op('cobertura', { token: a.jax, material: 'aco', espessura: 'fina' }, a.ana.cookie)).status, 200);
  assert.equal((await a.token(a.jax)).cobertura.hp, 25);
});

test('cobertura: a granada que quebra a cobertura passa inteira; a que não quebra, não passa', async t => {
  const a = await arena(t);
  await a.m.op('cobertura', { token: a.capanga, material: 'madeira', espessura: 'fina' });
  // REF 8 + Armas Pesadas 6 + d10 7 = 21. 6d6 = 3 × 6 = 18: a madeira fina (5) quebra, e os 18 pegam o Guarda-costas.
  a.m.fila.push(7, 3, 3, 3, 3, 3, 3);
  const granada = await a.m.op('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.equal(granada.status, 200, granada.text);
  const capanga = await a.token(a.capanga);
  assert.equal(capanga.cobertura, undefined);
  assert.equal(capanga.hp.atual, 35 - (18 - 7), 'o dano inteiro, menos o SP');
  const alvo = (await a.ultima()).ataque.alvos[0];
  assert.equal(alvo.cobertura.passa, true);
  assert.ok(alvo.dano, 'e o dano no alvo');
  // O aço grosso (50) aguenta os 18: ninguém se fere.
  const b = await arena(t);
  await b.m.op('cobertura', { token: b.capanga, material: 'aco', espessura: 'grossa' });
  b.m.fila.push(7, 3, 3, 3, 3, 3, 3);
  await b.m.op('ataque', { atacante: b.jax, arma: 'u2', modo: 'explosivo', alvo: b.capanga }, b.ana.cookie);
  assert.equal((await b.token(b.capanga)).hp.atual, 35);
  assert.equal((await b.token(b.capanga)).cobertura.hp, 32);
  // O fogo supressivo: o Guarda-costas, em cobertura, não rola; a Nyx, ao lado e fora dela, sim.
  b.m.fila.push(5, 5, 5, 5, 5, 5);
  const supressivo = await b.m.op('ataque', { atacante: b.jax, arma: 'u1', modo: 'supressivo' }, b.ana.cookie);
  assert.equal(supressivo.status, 200, supressivo.text);
  assert.deepEqual((await b.ultima()).ataque.alvos.map(alvo => alvo.nome), ['Iris "Nyx" Tanaka']);
});

test('lesões: a correção rápida (o próprio ferido, TECH + a perícia contra a DV), o Voltou e o Death Save', async t => {
  const a = await arena(t);
  // O dano à mão com dois 6 (2d6 = 12) e a lesão 1 + 3 = 4: Pulmão colapsado (Death Save base +1; Paramédico DV15).
  a.m.fila.push(6, 6, 1, 3);
  assert.equal((await a.m.op('dano.aplicar', { token: a.jax, expressao: '2d6', local: 'corpo' })).status, 200);
  assert.deepEqual((await a.token(a.jax)).lesoes, ['Pulmão colapsado']);
  // TECH 5 + d10 9 = 14 contra DV15: falhou.
  a.m.fila.push(9);
  assert.equal((await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Pulmão colapsado', modo: 'correcao' }, a.ana.cookie)).status, 200);
  let cartao = await a.ultima();
  assert.equal(cartao.tipo, 'tratamento');
  assert.deepEqual([cartao.tratamento.teste.total, cartao.tratamento.teste.dv, cartao.tratamento.teste.passou], [14, 15, false]);
  assert.equal((await a.token(a.jax)).corrigidas, undefined);
  // TECH 5 + d10 10 (e mais 1) = 16: corrigida.
  a.m.fila.push(10, 1);
  await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Pulmão colapsado', modo: 'correcao' }, a.ana.cookie);
  cartao = await a.ultima();
  assert.equal(cartao.tratamento.teste.passou, true);
  assert.equal(cartao.tratamento.pericia, 'Paramédico');
  let jax = await a.token(a.jax, a.ana.cookie);
  assert.deepEqual(jax.corrigidas, ['Pulmão colapsado'], 'o dono vê');
  assert.deepEqual(jax.lesoes, ['Pulmão colapsado'], 'a lesão fica, sem o efeito');
  assert.equal((await a.token(a.jax, a.bruno.cookie)).corrigidas, undefined, 'os outros jogadores não veem as lesões');
  assert.match((await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Pulmão colapsado', modo: 'correcao' }, a.ana.cookie)).text, /já está corrigida/);
  // O mestre desfaz a correção: a marca sai; e corrige de novo (d10 10 + 1).
  assert.equal((await a.m.op('ataque.desfazer', { entrada: cartao.id })).status, 200);
  assert.equal((await a.token(a.jax)).corrigidas, undefined, 'o desfazer tira a correção');
  a.m.fila.push(10, 1);
  await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Pulmão colapsado', modo: 'correcao' }, a.ana.cookie);
  assert.deepEqual((await a.token(a.jax)).corrigidas, ['Pulmão colapsado']);
  // Mortalmente Ferido: a corrigida não soma no Death Save (d10 6 + 0 = 6 < BODY 7: vive).
  await a.m.op('token.editar', { token: a.jax, hp: { atual: 0 } });
  a.m.fila.push(6);
  await a.m.op('deathsave', { token: a.jax }, a.ana.cookie);
  cartao = await a.ultima();
  assert.equal(cartao.deathSave.penalidade, 0, 'corrigida, não soma');
  assert.equal(cartao.deathSave.vive, true);
  // O Voltou: o efeito volta (a próxima soma 1 da lesão e 1 do Death Save que passou).
  assert.equal((await a.m.op('lesao.voltou', { token: a.jax, lesao: 'Pulmão colapsado' }, a.ana.cookie)).status, 200);
  assert.equal((await a.token(a.jax)).corrigidas, undefined);
  assert.equal((await a.m.op('lesao.voltou', { token: a.jax, lesao: 'Pulmão colapsado' }, a.ana.cookie)).status, 400, 'não está corrigida');
  a.m.fila.push(2);
  await a.m.op('deathsave', { token: a.jax }, a.ana.cookie);
  assert.equal((await a.ultima()).deathSave.penalidade, 2, 'a lesão soma de novo');

  // A lesão sem correção (Braço desmembrado, 1 + 1 = 2) e a que a correção resolve de vez (Objeto estranho, 3 + 4 = 7).
  const b = await arena(t);
  b.m.fila.push(6, 6, 1, 1);
  await b.m.op('dano.aplicar', { token: b.jax, expressao: '2d6', local: 'corpo' });
  assert.match((await b.m.op('lesao.tratar', { token: b.jax, lesao: 'Braço desmembrado', modo: 'correcao' }, b.ana.cookie)).text, /não tem correção rápida/);
  b.m.fila.push(6, 6, 3, 4);
  await b.m.op('dano.aplicar', { token: b.jax, expressao: '2d6', local: 'corpo' });
  assert.ok((await b.token(b.jax)).lesoes.includes('Objeto estranho alojado'));
  assert.match((await b.m.op('lesao.tratar', { token: b.jax, lesao: 'Objeto estranho alojado', modo: 'tratamento', quem: b.nyx }, b.bruno.cookie)).text, /resolve Objeto estranho alojado de vez/);
  // Gravemente ferido (21 de 45 HP: −2). TECH 5 + d10 9 − 2 = 12 contra DV13: falhou.
  b.m.fila.push(9);
  await b.m.op('lesao.tratar', { token: b.jax, lesao: 'Objeto estranho alojado', modo: 'correcao' }, b.ana.cookie);
  const falhou = (await b.ultima()).tratamento;
  assert.deepEqual([falhou.teste.total, falhou.teste.passou], [12, false], 'a penalidade de quem trata');
  // A Nyx: Paramédico (TECH 7 + 6) é melhor que Primeiros Socorros (só TECH 7). 13 + d10 2 = 15 contra DV13: sai de vez.
  b.m.fila.push(2);
  await b.m.op('lesao.tratar', { token: b.jax, lesao: 'Objeto estranho alojado', modo: 'correcao', quem: b.nyx }, b.bruno.cookie);
  assert.deepEqual((await b.token(b.jax)).lesoes, ['Braço desmembrado'], 'resolvida de vez');
  const nyx = (await b.ultima()).tratamento;
  assert.deepEqual([nyx.pericia, nyx.teste.total], ['Paramédico', 15], 'a melhor perícia');
  assert.match(nyx.resultado, /de vez/);
  assert.equal((await b.m.op('lesao.tratar', { token: b.jax, lesao: 'Pulmão colapsado', modo: 'correcao' }, b.ana.cookie)).status, 404, 'a lesão que ele não tem');
});

test('lesões: o tratamento (outra pessoa, a melhor perícia), não em si mesmo, e o desfazer do mestre', async t => {
  const a = await arena(t);
  // Perna quebrada (4 + 4 = 8): tratamento Paramédico DV15 ou Cirurgia DV13.
  a.m.fila.push(6, 6, 4, 4);
  await a.m.op('dano.aplicar', { token: a.jax, expressao: '2d6', local: 'corpo' });
  const daFicha = async () => (await a.m.pedir(`/api/personagens/${a.ana.personagem.id}`, { cookie: a.ana.cookie })).json.personagem.mesa.lesoes;
  assert.deepEqual(await daFicha(), ['Perna quebrada'], 'a lesão na ficha');
  assert.match((await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Perna quebrada', modo: 'tratamento' }, a.ana.cookie)).text, /não pode ser em si mesmo/);
  assert.equal((await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Perna quebrada', modo: 'tratamento', quem: a.jax }, a.bruno.cookie)).status, 403, 'o Bruno trata pela Nyx');
  // A Nyx: TECH 7 + Paramédico 6 = 13 (contra 15) é melhor que a Cirurgia (TECH 7 contra 13). d10 2 = 15: o empate falha.
  a.m.fila.push(2);
  await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Perna quebrada', modo: 'tratamento', quem: a.nyx }, a.bruno.cookie);
  let cartao = await a.ultima();
  assert.deepEqual([cartao.tratamento.pericia, cartao.tratamento.teste.total, cartao.tratamento.teste.dv, cartao.tratamento.teste.passou], ['Paramédico', 15, 15, false]);
  assert.equal(cartao.tratamento.tratador, 'Iris "Nyx" Tanaka');
  // d10 3 = 16: tratada, a lesão sai e vai para a ficha.
  a.m.fila.push(3);
  await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Perna quebrada', modo: 'tratamento', quem: a.nyx }, a.bruno.cookie);
  assert.deepEqual((await a.token(a.jax)).lesoes, []);
  assert.deepEqual(await daFicha(), [], 'a ficha sem a lesão');
  // A perícia pedida vale (a Cirurgia, TECH 7 + d10 7 = 14 > 13).
  a.m.fila.push(6, 6, 4, 4);
  await a.m.op('dano.aplicar', { token: a.jax, expressao: '2d6', local: 'corpo' });
  a.m.fila.push(7);
  await a.m.op('lesao.tratar', { token: a.jax, lesao: 'Perna quebrada', modo: 'tratamento', quem: a.nyx, pericia: 'Surgery' }, a.bruno.cookie);
  cartao = await a.ultima();
  assert.deepEqual([cartao.tratamento.pericia, cartao.tratamento.teste.dv, cartao.tratamento.teste.passou], ['Cirurgia', 13, true]);
  // O mestre desfaz: a lesão volta.
  assert.equal((await a.m.op('ataque.desfazer', { entrada: cartao.id })).status, 200);
  assert.deepEqual((await a.token(a.jax)).lesoes, ['Perna quebrada']);
});

test('as Ações do turno: o combate mostra as de quem tem a vez, quanto andou e o limite (correndo, × 4)', async t => {
  const a = await arena(t);
  await a.m.op('combate.iniciar', { cena: a.cena, tokens: [a.jax, a.capanga] });
  if ((await a.estado()).combate.ordem[0].token !== a.jax) await a.m.op('combate.proximo', {});
  let turno = (await a.estado(a.ana.cookie)).combate.turno;
  assert.deepEqual(turno, { token: a.jax, acoes: [], usadas: 0, metros: 0, limite: 12, correu: false }, 'MOVE 6 × 2');
  // Anda três quadrados para baixo.
  assert.equal((await a.m.op('token.mover', { token: a.jax, x: 150, y: 450 }, a.ana.cookie)).status, 200);
  turno = (await a.estado(a.ana.cookie)).combate.turno;
  assert.ok(turno.metros > 0 && turno.metros === METROS_DE_TRES, `andou ${turno.metros} m`);
  a.m.fila.push(7, 1, 1, 1, 1, 1);
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie);
  await a.m.op('correr', { token: a.jax }, a.ana.cookie);
  turno = (await a.estado(a.ana.cookie)).combate.turno;
  assert.deepEqual([turno.acoes, turno.usadas, turno.limite, turno.correu], [['Atacar', 'Correr'], 2, 24, true]);
  await a.m.op('arma.recarregar', { token: a.jax, arma: 'u1', municao: 'u9' }, a.ana.cookie);
  assert.equal((await a.estado()).combate.turno.usadas, 3, 'o mestre vê o excesso');
  // A vez passa: o turno é do Guarda-costas, sem nada.
  await a.m.op('combate.proximo', {});
  turno = (await a.estado()).combate.turno;
  assert.equal(turno.token, a.capanga);
  assert.equal(turno.usadas, 0);
  // E volta: as do Jax recomeçam.
  await a.m.op('combate.proximo', {});
  assert.deepEqual((await a.estado()).combate.turno.acoes, [], 'o turno novo começa sem Ações');
  await a.m.op('arma.recarregar', { token: a.jax, arma: 'u1', municao: 'u9' }, a.ana.cookie);
  assert.deepEqual((await a.estado()).combate.turno.acoes, ['Recarregar'], 'só as do turno novo');
});

test('com andares (M27, onda 5), a granada só pega quem está no mesmo andar', async t => {
  const a = await arena(t);
  const vizinho = (await a.m.op('token.criar', { cena: a.cena, npc: 'mooks:0', x: 1050, y: 150 })).json.resultado.token;
  const cima = (await a.m.op('andar.criar', { cena: a.cena, nome: 'Cobertura' })).json.resultado.andar;
  assert.equal((await a.m.op('token.andar', { token: vizinho, andar: cima })).status, 200);
  a.m.fila.push(7, 3, 3, 3, 3, 3, 3);
  const granada = await a.m.op('ataque', { atacante: a.jax, arma: 'u2', modo: 'explosivo', alvo: a.capanga }, a.ana.cookie);
  assert.equal(granada.status, 200, granada.text);
  assert.deepEqual((await a.ultima()).ataque.alvos.map(alvo => alvo.token), [a.capanga], 'o vizinho, a 2 m, está no andar de cima');
});
