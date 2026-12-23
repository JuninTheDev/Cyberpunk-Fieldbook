// Os efeitos do combate no mapa (M28): quem recebe o quê do servidor, os dados no evento da coreografia do Foundry, o que
// cada navegador mostra e toca, e os arquivos servidos. O visual, as fotos conferem.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const E = require('./mesa-efeitos');
const { sleep, montar } = require('./teste-ajuda');
const { carregarPagina } = require('./pagina');

const SCRIPTS = '../foundry-sistema/scripts/';
const coreografia = async () => ({ ...await import(SCRIPTS + 'regras-coreografia.mjs'), textoNoToken: (await import(SCRIPTS + 'regras.mjs')).textoNoToken });
// O que vem de outro contexto (vm) tem outro Object: compara pelo JSON.
const igual = (a, b, nota) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, nota);

const fichaSolo = {
  nome: 'Jax', role: 'solo', stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5 },
  resultado: {
    stats: { REF: 8, DEX: 7, MOVE: 6, BODY: 7, WILL: 6, LUCK: 5 }, derivados: { hp: 45 },
    pericias: [['Handgun', 'REF', 6], ['Evasion', 'DEX', 6], ['Melee Weapon', 'DEX', 4]].map(([nome, stat, nivel]) => ({ nome, stat, nivel })),
    itens: [
      { uid: 'u1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'u9' },
      { uid: 'u3', id: 'core_weapons:light-melee', nome: 'Faca', qtd: 1, uso: 'carregando' },
      { uid: 'u9', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição de pistola pesada', qtd: 30, uso: 'carregando' }
    ]
  }
};
const fichaApoio = { nome: 'Nyx', role: 'netrunner', stats: { REF: 6 }, resultado: { stats: { REF: 6 }, derivados: { hp: 40 }, pericias: [] } };

async function arena(t) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaSolo);
  const bruno = await m.jogador('Bruno', fichaApoio);
  const cena = (await m.op('cena.criar', { nome: 'Arena', largura: 3000, altura: 2000, grade: { tamanho: 100 } })).json.resultado.cena;
  const criar = async dados => (await m.op('token.criar', { cena, ...dados })).json.resultado.token;
  const jax = await criar({ personagem: ana.personagem.id, x: 150, y: 150 });
  const nyx = await criar({ personagem: bruno.personagem.id, x: 250, y: 150 });
  const capanga = await criar({ npc: 'mooks:0', x: 950, y: 150 });
  const v = { mestre: await m.ouvir(), ana: await m.ouvir(ana.cookie), bruno: await m.ouvir(bruno.cookie) };
  const efeitos = quem => v[quem].eventos.filter(item => item.evento === 'efeito').map(item => item.data);
  const esperar = async (quem, n) => { for (let i = 0; i < 100 && efeitos(quem).length < n; i += 1) await sleep(20); return efeitos(quem); };
  return { m, ana, bruno, cena, jax, nyx, capanga, efeitos, esperar };
}

test('servidor: o tiro resolvido na hora chega a todos que o veem, com o dano e sem o HP', async t => {
  const a = await arena(t);
  a.m.fila.push(7, 5, 4, 3);
  assert.equal((await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga }, a.ana.cookie)).status, 200);
  for (const quem of ['mestre', 'ana', 'bruno']) {
    const [um, ...outros] = await a.esperar(quem, 1);
    assert.equal(outros.length, 0, 'um efeito só: não houve espera');
    assert.deepEqual([um.fase, um.modo, um.cena, um.arma.tipo, um.balas, um.soou], ['desfecho', 'tiro', a.cena, 'heavyPistol', 1, undefined]);
    assert.deepEqual(um.origem, { token: a.jax, x: 150, y: 150, tamanho: 1 });
    assert.deepEqual(um.alvos, [{ token: a.capanga, x: 950, y: 150, tamanho: 1, resultado: 'acertou', dano: { perdeu: 5, lesoes: 0, ablado: 1 } }]);
    assert.equal(um.area, null);
  }
});

test('servidor: com a defesa pendente, o tiro soa já, para quem vê o atirador, e o resultado só depois', async t => {
  const a = await arena(t);
  a.m.fila.push(6);
  const tiro = await a.m.op('ataque', { atacante: a.capanga, arma: 'npc:1', modo: 'tiro', alvo: a.jax });
  for (const quem of ['mestre', 'ana', 'bruno']) {
    const [um] = await a.esperar(quem, 1);
    assert.equal(um.fase, 'disparo');
    assert.equal(um.origem.token, a.capanga);
    // Só para onde foi: nada do resultado, nem que ele ainda espera uma escolha.
    assert.deepEqual(um.alvos, [{ token: a.jax, x: 150, y: 150, tamanho: 1, resultado: 'errou', soMira: true }]);
    assert.equal(um.soou, undefined);
  }
  a.m.fila.push(4);
  assert.equal((await a.m.op('ataque.defender', { ataque: tiro.json.resultado.ataque, alvo: a.jax, escolha: 'esquivar' }, a.ana.cookie)).status, 200);
  const [, dois] = await a.esperar('bruno', 2);
  assert.deepEqual([dois.fase, dois.soou, dois.alvos[0].resultado, dois.alvos[0].dano], ['desfecho', true, 'esquivou', undefined]);
});

test('servidor: o token escondido não sai do servidor: nem o atirador, nem o alvo', async t => {
  const a = await arena(t);
  await a.m.op('token.editar', { token: a.capanga, escondido: true });
  // O escondido atira na Nyx (REF 6: resolve na hora). Os jogadores veem o impacto, sem de onde veio.
  a.m.fila.push(9, 6, 5, 4);
  await a.m.op('ataque', { atacante: a.capanga, arma: 'npc:1', modo: 'tiro', alvo: a.nyx });
  const [doMestre] = await a.esperar('mestre', 1);
  assert.equal(doMestre.origem.token, a.capanga);
  await sleep(150);
  for (const quem of ['ana', 'bruno']) {
    const texto = JSON.stringify(a.efeitos(quem));
    assert.ok(!texto.includes(a.capanga) && !texto.includes('950'), quem + ': ' + texto);
    for (const um of a.efeitos(quem)) assert.equal(um.origem, null);
  }
  // O mestre faz a Ana atirar no escondido: quem não o vê fica com o tiro, sem o alvo nem o lugar dele.
  const antes = a.efeitos('bruno').length;
  await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga });
  await a.esperar('mestre', 2);
  await sleep(150);
  const novos = a.efeitos('bruno').slice(antes);
  assert.ok(!JSON.stringify(novos).includes(a.capanga), JSON.stringify(novos));
  for (const um of novos) assert.deepEqual(um.alvos, []);
});

test('servidor: quem está em outra cena não recebe o efeito', async t => {
  const a = await arena(t);
  const outra = (await a.m.op('cena.criar', { nome: 'Longe', largura: 1000, altura: 1000, grade: { tamanho: 100 } })).json.resultado.cena;
  await a.m.op('cena.ativar', { cena: outra });
  await sleep(100);
  a.m.fila.push(7, 5, 4, 3);
  const tiro = await a.m.op('ataque', { atacante: a.jax, arma: 'u1', modo: 'tiro', alvo: a.capanga });
  assert.equal(tiro.status, 200, tiro.text);
  await sleep(200);
  assert.equal(a.efeitos('bruno').length, 0);
});

test('servidor: o desfecho segue o cartão do ataque: quem não o vê fica sem', () => {
  const enviados = [];
  const cena = { id: 'c1', tokens: [{ id: 'o' }, { id: 't' }] };
  const { depois } = require('./mesa-efeitos-servidor')({ R: { AREA_EXPLOSIVO: 10 }, sceneById: () => cena, sceneIdOf: () => 'c1', tokenFor: (_v, _c, token) => lugares[token.id], canSeeEntry: (viewer, entrada) => !entrada.secreta || viewer.mestre, sendEvent: ({ viewer }, nome) => enviados.push([viewer.nome, nome]) });
  const mandar = (fase, entrada) => { enviados.length = 0; for (const viewer of [{ nome: 'mestre', mestre: true }, { nome: 'ana' }]) depois({ viewer }, {}, { efeito: { fase, registro: registro(), entrada } }); return enviados.map(([quem]) => quem); };
  assert.deepEqual(mandar('desfecho', {}), ['mestre', 'ana']);
  assert.deepEqual(mandar('desfecho', { secreta: true }), ['mestre']);
  assert.deepEqual(mandar('disparo'), ['mestre', 'ana'], 'o disparo não espera o cartão');
});

// Um ataque como o mesa-combate.js guarda.
const registro = (extra = {}) => ({ id: 'a1', cena: 'c1', atacante: 'o', modo: 'tiro', arma: { classe: 'heavyPistol', nome: 'Pistola' }, municao: null, efeito: { mira: 't', balas: 1 }, alvos: [{ token: 't', acertou: true, dv: 13, escolha: 'aguentar', dano: { perda: 4, ablacao: 1, lesoes: [], hp: { antes: 20, depois: 16 } } }], ...extra });
const lugares = { o: { x: 50, y: 50, tamanho: 1 }, t: { x: 450.4, y: 50, tamanho: 2 } };
const verTudo = id => lugares[id] || null;

test('dadosPara: o que cada resultado vira, e quem não vê ninguém não recebe nada', () => {
  const de = (extra, fase = 'desfecho', lugarDe = verTudo) => E.dadosPara(registro(extra), { fase, lugarDe });
  const alvo = extra => [{ token: 't', acertou: false, dv: 13, escolha: 'aguentar', ...extra }];
  const resultado = (extra, dele) => de({ ...extra, alvos: alvo(dele) }).alvos[0].resultado;
  assert.equal(resultado({}, {}), 'errou');
  assert.equal(resultado({}, { escolha: 'esquivar' }), 'esquivou');
  assert.equal(resultado({}, { dv: null }), 'fora');
  assert.equal(resultado({ modo: 'corpo' }, { dv: null }), 'errou', 'corpo a corpo não tem DV');
  assert.equal(resultado({ modo: 'voadora' }, { dv: null }), 'errou');
  assert.equal(resultado({ modo: 'supressivo' }, { acertou: true }), 'suprimido');
  assert.equal(resultado({ modo: 'supressivo' }, {}), 'firme');
  assert.deepEqual([de({ modo: 'mirado' }).modo, de({ modo: 'quebraOssos', arma: { classe: 'artesMarciais', nome: 'Karatê' } }).modo, de({ arma: { classe: 'briga', nome: 'Briga' } }).arma.tipo], ['tiro', 'corpo', 'unarmed']);
  // O HP nunca vai; só que caiu.
  assert.equal(JSON.stringify(de()).includes('"hp"'), false);
  assert.equal(de().alvos[0].dano.mortal, undefined);
  const caiu = de({ alvos: alvo({ acertou: true, dano: { perda: 20, ablacao: 1, lesoes: ['x'], fogo: true, hp: { antes: 4, depois: -16 } } }) }).alvos[0];
  assert.deepEqual(caiu.dano, { perdeu: 20, lesoes: 1, ablado: 1, mortal: true, fogo: true });
  assert.equal(de({ alvos: alvo({ acertou: true, dano: { perda: 5, ablacao: 0, lesoes: [], hp: { antes: 0, depois: -5 } } }) }).alvos[0].dano.mortal, undefined, 'já estava caído');
  assert.deepEqual(de({ alvos: alvo({ acertou: true, cobertura: { depois: 3 } }) }).alvos[0].dano, { perdeu: 0, lesoes: 0, ablado: 0, cobertura: true });
  assert.deepEqual(de({ alvos: alvo({ acertou: true, escudo: { depois: 3 } }) }).alvos[0].dano, { perdeu: 0, lesoes: 0, ablado: 0, escudo: true });
  const veneno = de({ municao: 'poison', alvos: alvo({ acertou: true, efeito: { municao: 'Veneno', teste: { passou: false }, direto: { total: 7, hp: { antes: 20, depois: 13 } } } }) }).alvos[0];
  assert.deepEqual([veneno.dano, veneno.efeito, veneno.resistiu], [{ perdeu: 7, lesoes: 0, ablado: 0 }, 'Veneno', false]);
  assert.deepEqual((({ efeito, resistiu }) => [efeito, resistiu])(de({ alvos: alvo({ acertou: true, efeito: { municao: 'Sono', teste: { passou: true } } }) }).alvos[0]), ['Resistiu', true]);
  assert.deepEqual((({ efeito, resistiu }) => [efeito, resistiu])(de({ alvos: alvo({ acertou: true, efeito: { imune: true } }) }).alvos[0]), ['Imune', undefined]);
  // A área só na explosão certeira, no token mirado, e só para quem o vê.
  assert.deepEqual(de({ modo: 'explosivo' }).area, { x: 450, y: 50, lado: 10 });
  assert.equal(de({ modo: 'explosivo' }, 'disparo').area, null);
  assert.equal(de({ modo: 'explosivo' }, 'desfecho', id => (id === 'o' ? lugares.o : null)).area, null);
  const longe = de({ modo: 'explosivo', errou: true, alvos: [] });
  assert.deepEqual([longe.area, longe.alvos], [null, [{ token: 't', x: 450, y: 50, tamanho: 2, resultado: 'errou', soMira: true }]]);
  // Quem vê: só o alvo, só o atirador, ninguém.
  const soAlvo = id => (id === 't' ? lugares.t : null);
  const soAtirador = id => (id === 'o' ? lugares.o : null);
  assert.equal(de({}, 'desfecho', soAlvo).origem, null);
  assert.equal(de({}, 'disparo', soAlvo), null, 'sem ver quem atirou, o disparo não chega');
  assert.deepEqual(de({}, 'desfecho', soAtirador).alvos, []);
  assert.equal(de({}, 'desfecho', () => null), null);
  assert.equal(de({ soou: true }).soou, true);
  assert.equal(de({ soou: true }, 'disparo').soou, undefined);
});

test('eventoDe: a coreografia aceita o evento de todo modo e toda classe da mesa, com o perfil certo', async () => {
  const C = await coreografia();
  const R = require('./mesa-regras');
  const evento = (extra, fase = 'desfecho') => E.eventoDe(E.dadosPara(registro(extra), { fase, lugarDe: verTudo }), C);
  for (const modo of Object.keys(R.MODOS)) for (const classe of ['medPistol', 'heavyPistol', 'vHeavyPistol', 'smg', 'heavySmg', 'shotgun', 'assaultRifle', 'sniperRifle', 'bow', 'grenadeLauncher', 'rocketLauncher', 'lightMelee', 'medMelee', 'heavyMelee', 'vHeavyMelee', 'thrownWeapon', 'briga', 'artesMarciais']) {
    for (const fase of ['disparo', 'desfecho']) {
      const um = evento({ modo, arma: { classe, nome: 'X' } }, fase);
      assert.equal(C.validarEvento(um), null, modo + ' ' + classe + ' ' + fase);
    }
  }
  const perfil = (nome, classe, extra = {}) => evento({ arma: { nome, classe }, ...extra }).arma.perfil;
  assert.equal(perfil('Mantis Blades', 'heavyMelee'), 'mantis');
  assert.equal(perfil('Monowire', 'medMelee'), 'chicote');
  assert.equal(perfil('Gorilla Arms', 'briga'), 'gorilla');
  assert.equal(perfil('Lança-chamas', 'shotgun'), 'lanca-chamas');
  assert.notEqual(perfil('Pistola', 'heavyPistol'), perfil('Rifle', 'sniperRifle'));
  const passos = C.roteiro(evento({ modo: 'explosivo', arma: { classe: 'thrownWeapon', nome: 'Granada' } }), { nivel: 'completo', casa: 100 }).map(p => p.passo);
  assert.ok(passos.includes('explosao') && passos.includes('tremor'), passos.join());
  // O texto do token: o mesmo do cartão do Foundry.
  assert.deepEqual(evento().texto, [{ token: 't', texto: '−4 HP', estilo: 'acerto' }]);
  assert.deepEqual(evento({}, 'disparo').texto, [], 'o disparo não adianta o resultado');
  assert.equal(evento({ alvos: [{ token: 't', acertou: true, escolha: 'aguentar', dv: 13, cobertura: { depois: 1 } }] }).texto[0].texto, 'Na cobertura');
  assert.deepEqual(evento({ municao: 'sleep', alvos: [{ token: 't', acertou: true, escolha: 'aguentar', dv: 13, efeito: { municao: 'Sono', teste: { passou: false } } }] }).texto, [{ token: 't', texto: 'Sono', estilo: 'acerto' }]);
});

test('colidir: a bala para na parede mais perto, e só entre os dois pontos', () => {
  const parede = x => ({ c: [x, 0, x, 100] });
  assert.deepEqual(E.colidir([parede(80), parede(40)], { x: 0, y: 50 }, { x: 100, y: 50 }), { x: 40, y: 50 });
  assert.deepEqual(E.colidir([parede(40), parede(80)], { x: 0, y: 50 }, { x: 100, y: 50 }), { x: 40, y: 50 }, 'em qualquer ordem');
  assert.equal(E.colidir([parede(140)], { x: 0, y: 50 }, { x: 100, y: 50 }), null);
  assert.equal(E.colidir([parede(40)], { x: 0, y: 150 }, { x: 100, y: 150 }), null, 'passa por baixo dela');
  assert.equal(E.colidir([{ c: [0, 50, 100, 50] }], { x: 0, y: 20 }, { x: 100, y: 20 }), null, 'paralela');
});

test('a página serve as regras e os sons, e abre mesmo sem eles', () => {
  const { pagina, versao } = carregarPagina();
  const banco = JSON.parse(pagina.get('/mesa-efeitos/sons/banco.json').conteudo);
  const arquivos = Object.values(banco.sons).flat();
  assert.ok(arquivos.length > 80);
  for (const src of arquivos) assert.equal((pagina.get(src) || {}).tipo, 'audio/ogg', src);
  // As regras só importam o que também é servido.
  for (const [rota, { conteudo }] of pagina) {
    if (!rota.endsWith('.mjs')) continue;
    for (const [, de] of String(conteudo).matchAll(/^import[^;]*from '\.\/([^']+)'/gm)) assert.ok(pagina.has('/mesa-efeitos/' + de), rota + ' importa ' + de);
  }
  const erro = console.error;
  console.error = () => {};
  try {
    const sem = carregarPagina({ sistema: path.join(os.tmpdir(), 'nao-existe-aqui') });
    assert.ok(sem.pagina.has('/mesa') && !sem.pagina.has('/mesa-efeitos/sons/banco.json'));
    assert.notEqual(sem.versao, versao, 'os arquivos dos efeitos contam na versão');
  } finally { console.error = erro; }
});

// A tela, sem a mesa: só as peças.
function tela(extra = {}) {
  const window = { mesaEfeitos: E, ...extra };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-efeitos-tela.js'), 'utf8'), { window, Math, Map, performance, console, fetch: extra.fetch });
  return window.MesaEfeitosTela;
}
function papel() {
  const feitos = [];
  let abertos = 0;
  const ctx = new Proxy({}, {
    get: (alvo, nome) => (nome in alvo ? alvo[nome] : /Gradient$/.test(String(nome)) ? () => ({ addColorStop() {} }) : (...args) => {
      if (nome === 'save') abertos += 1;
      if (nome === 'restore') abertos -= 1;
      for (const n of args) if (typeof n === 'number') assert.ok(Number.isFinite(n), String(nome));
      feitos.push([nome, args]);
    }),
    set: (alvo, nome, valor) => { if (typeof valor === 'number') assert.ok(Number.isFinite(valor), String(nome)); alvo[nome] = valor; return true; }
  });
  return { ctx, feitos, abertos: () => abertos };
}
const dados = (extra = {}, fase = 'desfecho') => E.dadosPara(registro(extra), { fase, lugarDe: verTudo });

test('tela: todo passo que a coreografia pede tem desenho, e acaba sozinho', async () => {
  const C = await coreografia();
  const T = tela();
  const semDesenho = new Set();
  for (const modo of ['tiro', 'autofogo', 'supressivo', 'cartucho', 'explosivo', 'corpo', 'ricochete', 'arremesso']) for (const classe of ['heavyPistol', 'sniperRifle', 'shotgun', 'bow', 'heavyMelee', 'briga', 'thrownWeapon']) for (const acertou of [true, false]) for (const municao of [null, 'incendiary', 'smoke', 'emp']) for (const nivel of ['completo', 'reduzido', 'texto']) {
    const alvos = [{ token: 't', acertou, dv: 13, escolha: acertou ? 'aguentar' : 'esquivar', ...(acertou ? { dano: { perda: 20, ablacao: 1, lesoes: ['a'], fogo: true, hp: { antes: 9, depois: -11 } } } : {}) }];
    const { evento, desenho } = T.passosDe(dados({ modo, municao, arma: { classe, nome: 'X' }, efeito: { mira: 't', balas: modo === 'autofogo' ? 10 : 1 }, alvos }), C, { nivel, g: 100, metros: 2 });
    for (const passo of desenho) if (passo.passo !== 'tremor' && !T.PECAS[passo.passo]) semDesenho.add(passo.passo);
    const P = T.palco();
    P.comecar(evento, desenho, { g: 100, agora: 0, sorte: () => 0.5 });
    const { ctx, abertos } = papel();
    for (const ms of [0, 40, 120, 300, 700, 1500, 3000]) { P.desenhar(ctx, ms, 1); P.desenhar(ctx, ms, 1, true); }
    assert.equal(abertos(), 0);
    P.desenhar(ctx, 60000, 1);
    assert.equal(P.vivos, 0, modo + ' não acabou');
  }
  assert.deepEqual([...semDesenho], []);
});

test('tela: a casa de 2 m vira meia no quadrado de 1 m, a bala perdida para na parede, e o som já ouvido não repete', async () => {
  const C = await coreografia();
  const T = tela();
  const raio = metros => T.passosDe(dados({ modo: 'explosivo', arma: { classe: 'thrownWeapon', nome: 'Granada' } }), C, { nivel: 'completo', g: 100, metros }).desenho.find(p => p.passo === 'onda').raio;
  assert.equal(raio(1), raio(2) * 2, 'os mesmos metros ocupam o dobro de px');
  const perdida = { alvos: [{ token: 't', acertou: false, dv: 13, escolha: 'aguentar' }] };
  const fim = paredes => T.passosDe(dados(perdida), C, { nivel: 'completo', g: 100, metros: 2, paredes }).desenho.find(p => p.passo === 'tracante').para.x;
  assert.ok(fim([]) > 450, 'passa do alvo');
  assert.ok(fim([{ c: [470, -500, 470, 600] }]) <= 471, 'para na parede');
  const chaves = extra => T.passosDe(dados(extra), C, { nivel: 'nada', g: 100, metros: 2 }).sons.map(p => p.token);
  assert.ok(chaves({}).includes('o'), 'o som não depende do nível do desenho');
  assert.ok(!chaves({ soou: true }).includes('o'));
  assert.equal(chaves({ soou: true }).length, chaves({}).length - 1, 'o do impacto continua');
  const golpe = { modo: 'corpo', arma: { classe: 'medMelee', nome: 'Facão' }, soou: true };
  assert.ok(chaves(golpe).includes('o'), 'o golpe não soou no disparo: soa no desfecho');
  assert.equal(T.passosDe(dados(), C, { nivel: 'nada', g: 100, metros: 2 }).desenho.length, 0);
});

test('tela: o que esta tela não mostra sai do efeito', () => {
  const T = tela();
  const um = dados({ modo: 'explosivo' });
  igual(T.soOVisto(um, () => true), JSON.parse(JSON.stringify(um)));
  assert.equal(T.soOVisto(um, () => false), null);
  const semOrigem = T.soOVisto(um, id => id === 't');
  assert.deepEqual([semOrigem.origem, semOrigem.alvos.length], [null, 1]);
  const semAlvo = T.soOVisto(um, id => id === 'o');
  assert.deepEqual([semAlvo.alvos.length, semAlvo.area], [0, null]);
  assert.equal(T.soOVisto(dados({}, 'disparo'), id => id === 't'), null);
});

test('tela: o tremor só com a explosão à vista, e o teto de efeitos vivos', () => {
  const T = tela();
  const P = T.palco();
  const evento = { origem: null, alvos: [] };
  P.comecar(evento, [{ t: 100, passo: 'tremor', duracao: 200, intensidade: 'forte', para: { x: 5, y: 5 } }], { g: 100, agora: 1000, sorte: () => 0.5 });
  assert.equal(P.tremor(1050, () => true), null, 'ainda não começou');
  assert.ok(P.tremor(1120, () => true));
  assert.equal(P.tremor(1120, () => false), null);
  assert.equal(P.tremor(1301, () => true), null);
  for (let i = 0; i < 20; i += 1) P.comecar(evento, [{ t: 0, passo: 'onda', chave: 'onda.frag', para: { x: 5, y: 5 }, raio: 50 }], { g: 100, agora: 1000, sorte: () => 0.5 });
  assert.equal(P.vivos, 6);
  P.limpar();
  assert.equal(P.vivos, 0);
});

// Um AudioContext de mentira.
function audio() {
  const nos = [];
  const no = (tipo, extra = {}) => { const um = { tipo, saidas: [], connect(outro) { um.saidas.push(outro); return outro; }, ...extra }; nos.push(um); return um; };
  class Contexto {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = no('fim'); }
    createGain() { return no('ganho', { gain: { value: 1 } }); }
    createDynamicsCompressor() { return no('limitador', { threshold: {}, ratio: {} }); }
    createBiquadFilter() { return no('filtro', { frequency: {} }); }
    createStereoPanner() { return no('lado', { pan: {} }); }
    createBufferSource() { return no('fonte', { playbackRate: {}, start(quando) { this.comecou = quando; }, stop() { this.parou = true; } }); }
    decodeAudioData(dado) { return Promise.resolve(dado); }
  }
  return { nos, Contexto };
}

test('som: cai com a distância, sai abafado atrás da parede, e cala na outra aba e no volume zero', async () => {
  const R = await import(SCRIPTS + 'regras-sons.mjs');
  const { nos, Contexto } = audio();
  const pedidos = [];
  const T = tela({ AudioContext: Contexto, fetch: async src => { pedidos.push(src); return { ok: true, arrayBuffer: async () => ({ src }) }; } });
  const banco = JSON.parse(carregarPagina().pagina.get('/mesa-efeitos/sons/banco.json').conteudo);
  let aqui = { ouvintes: [{ x: 0, y: 0 }], metro: 50, paredes: [], volume: 0.6, calado: false };
  let livre = true;
  const S = T.som({ R, banco, onde: () => aqui, enxerga: () => livre });
  const passo = x => ({ chave: 'tiro.pistola', t: 0, para: { x, y: 0 } });
  const evento = { id: 'e1', fase: 'desfecho' };
  const perto = S.conta(evento, passo(100));
  const longe = S.conta(evento, passo(1000));
  assert.ok(perto.volume > longe.volume && longe.volume > 0, perto.volume + ' ' + longe.volume);
  assert.equal(perto.abafado, false);
  livre = false;
  assert.equal(S.conta(evento, passo(100)).abafado, true);
  aqui = { ...aqui, ouvintes: [] };
  assert.equal(S.conta(evento, passo(100)).abafado, false, 'sem ouvinte, não há parede no meio');
  aqui = { ...aqui, ouvintes: [{ x: 0, y: 0 }], calado: true };
  assert.equal(S.conta(evento, passo(100)).motivo, 'calado');
  aqui = { ...aqui, calado: false, volume: 0 };
  assert.ok(S.conta(evento, passo(100)).motivo);
  await S.tocar(evento, passo(100));
  assert.equal(pedidos.length, 0, 'mudo: nem baixa');
  aqui = { ...aqui, volume: 0.6 };
  await S.tocar(evento, passo(100));
  const fonte = nos.find(um => um.tipo === 'fonte');
  assert.ok(fonte && fonte.comecou !== undefined && pedidos.length === 1);
  assert.equal(nos.filter(um => um.tipo === 'filtro').length, 1, 'abafado');
  assert.equal(nos.find(um => um.tipo === 'ganho').gain.value, 0.6, 'o volume desta pessoa');
  S.parar();
  assert.equal(fonte.parou, true);
});
