// Os tokens dinâmicos (M28, onda 3): a folha guardada por personagem e por NPC, para onde o token olha, armado ou não, e o
// quadro que a tela escolhe. O visual, as fotos conferem.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const A = require('./mesa-arte');
const CAM = require('./mesa-caminho');
const { montar } = require('./teste-ajuda');

const SCRIPTS = '../foundry-sistema/scripts/';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a41d0000000049454e44ae426082', 'hex');
const JPG = Buffer.concat([Buffer.from('ffd8ffe000104a464946', 'hex'), Buffer.alloc(64, 0)]);
const pericias = [['Handgun', 'REF', 6], ['Brawling', 'DEX', 6], ['Evasion', 'DEX', 6]].map(([nome, stat, nivel]) => ({ nome, stat, nivel }));
const stats = { REF: 8, DEX: 7, WILL: 6, MOVE: 6, BODY: 7 };
const fichaJax = { nome: 'Jax', role: 'solo', stats, resultado: { stats, derivados: { hp: 45 }, pericias, itens: [
  { uid: 'u1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'equipado', municao: 'u9' },
  { uid: 'u9', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição de pistola pesada', qtd: 30, uso: 'carregando' }] } };
const fichaNyx = { nome: 'Nyx', role: 'netrunner', stats, resultado: { stats, derivados: { hp: 40 }, pericias, itens: [
  { uid: 'n1', id: 'core_weapons:heavy-pistol', nome: 'Pistola pesada', qtd: 1, uso: 'carregando' }] } };
const certo = resposta => { assert.equal(resposta.status, 200, resposta.text); return resposta.json.resultado; };

test('regras: a arte conferida, o lugar do quadro na folha, o giro e o armado', async () => {
  const R = await import(SCRIPTS + 'regras-token-dinamico.mjs');
  assert.deepEqual(A.CHAVES, R.CHAVES, 'as chaves são as do sistema');
  assert.deepEqual(A.DIRECOES, R.DIRECOES);
  const arte = A.limpar({ folha: 'x.webp', l: 100, a: 120.4, quadros: ['parado-0', 'morto'], escala: 999, angulos: { inicio: 45, sentido: 'antihorario' } });
  assert.deepEqual(arte, { ativo: true, folha: 'x.webp', l: 100, a: 120, quadros: ['parado-0', 'morto'], escala: 250, angulos: { inicio: 45, sentido: 'antihorario' } });
  assert.deepEqual(A.limpar({ folha: 'x', quadros: ['morto'], ativo: false, angulos: { inicio: 50, sentido: 'x' } }), { ativo: false, folha: 'x', l: 256, a: 256, quadros: ['morto'], escala: 125, angulos: { inicio: 0, sentido: 'horario' } });
  for (const ruim of [null, {}, { folha: 'x', quadros: [] }, { quadros: ['morto'] }, { folha: 'x', quadros: ['morto', 'inventado'] }, { folha: 'x', quadros: ['morto', 'morto'] }]) assert.equal(A.limpar(ruim), null, JSON.stringify(ruim));
  assert.deepEqual(A.lugarDoQuadro({ quadros: A.CHAVES, l: 10, a: 20 }, 'caminhando-45'), { x: 10, y: 20, l: 10, a: 20 });
  assert.equal(A.lugarDoQuadro(arte, 'caido'), null);
  // Como o Foundry: 0 para baixo, 90 para a esquerda, 180 para cima, 270 para a direita.
  const de = { x: 5, y: 5 };
  assert.deepEqual([[5, 9], [1, 5], [5, 1], [9, 5], [1, 9]].map(([x, y]) => A.giroEntre(de, { x, y })), [0, 90, 180, 270, 45]);
  assert.equal(A.giroEntre(de, { ...de }), null);
  assert.equal(A.giroDoCaminho([{ x: 0, y: 0 }, { x: 0, y: 9 }, { x: 9, y: 9 }, { x: 9, y: 9 }]), 270, 'o último trecho em que andou');
  assert.equal(A.giroDoCaminho([de]), null);
  assert.equal(A.giroDoCaminho(undefined), null);
  assert.deepEqual([-45, 360, 725.4, 'x'].map(A.limparGiro), [315, 0, 5, 0]);
  const pj = armas => A.armado({ tipo: 'pj', armas }, true);
  assert.deepEqual([pj([{ uso: 'equipado' }]), pj([{ uso: 'carregando' }]), pj([{ uso: 'equipado', largada: true }]), pj([])], [true, false, false, false]);
  assert.deepEqual([[[{}], true], [[{}], false], [[{ largada: true }], true], [[], true]].map(([armas, combate]) => A.armado({ tipo: 'npc', armas }, combate)), [true, false, false, false]);
  assert.deepEqual(['Sem ferimentos', 'Levemente Ferido', 'Gravemente Ferido', 'Mortalmente Ferido', null].map(estado => A.estadoDo({ estado }).ferimento), ['ileso', 'leve', 'grave', 'mortal', 'ileso']);
  assert.deepEqual(A.estadoDo({ caido: true, armado: true }), { ferimento: 'ileso', morto: false, inconsciente: false, caido: true, armado: true });
});

async function arena(t) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const cena = certo(await m.op('cena.criar', { nome: 'Arena', largura: 3000, altura: 2000, grade: { tamanho: 100 } })).cena;
  const criar = async dados => certo(await m.op('token.criar', { cena, ...dados })).token;
  const jax = await criar({ personagem: ana.personagem.id, x: 550, y: 550 });
  const nyx = await criar({ personagem: bruno.personagem.id, x: 650, y: 650 });
  const capanga = await criar({ npc: 'mooks:0', x: 950, y: 550 });
  const outro = await criar({ npc: 'mooks:0', x: 950, y: 950 });
  const enviar = async (corpo, tipo, cookie) => { const feito = await m.pedir('/api/mesa/midia', { method: 'POST', body: corpo, type: tipo, cookie }); assert.equal(feito.status, 200, feito.text); return feito.json.midia; };
  const png = await enviar(PNG, 'image/png', ana.cookie);
  const arte = { ativo: true, folha: png, l: 200, a: 220, quadros: ['parado-0', 'mirando-90', 'morto'], escala: 130, angulos: { inicio: 0, sentido: 'horario' } };
  const verToken = async (id, cookie) => (await m.pedir('/api/mesa/estado', { cookie })).json.cena.tokens.find(item => item.id === id);
  return { m, ana, bruno, cena, jax, nyx, capanga, outro, png, arte, enviar, verToken };
}

test('servidor: o dono grava a arte do personagem e o mestre a do NPC, que vale em todos os tokens dele', async t => {
  const a = await arena(t);
  const { m, ana, bruno, arte } = a;
  const jaxId = ana.personagem.id;
  assert.equal((await m.op('arte.salvar', { personagem: jaxId, arte }, bruno.cookie)).status, 403, 'o personagem de outro, não');
  assert.equal((await m.op('arte.ver', { personagem: jaxId }, bruno.cookie)).status, 403);
  assert.equal((await m.op('arte.salvar', { npc: 'mooks:0', arte }, ana.cookie)).status, 403, 'o NPC é do mestre');
  assert.equal((await m.op('arte.salvar', { npc: 'nada:9', arte })).status, 404);
  assert.match((await m.op('arte.salvar', { personagem: jaxId, arte: { ...arte, quadros: [] } }, ana.cookie)).json.erro, /corte os quadros/);
  const jpg = await a.enviar(JPG, 'image/jpeg');
  assert.match((await m.op('arte.salvar', { personagem: jaxId, arte: { ...arte, folha: jpg } }, ana.cookie)).json.erro, /PNG ou WebP/);
  assert.equal((await m.op('arte.salvar', { personagem: jaxId, arte: { ...arte, folha: 'a'.repeat(40) + '.png' } }, ana.cookie)).status, 400, 'a folha que não foi enviada');
  assert.deepEqual(certo(await m.op('arte.ver', { personagem: jaxId }, ana.cookie)), { arte: null, url: '' });
  assert.equal((await a.verToken(a.jax)).arte, undefined, 'sem arte, o token de sempre');

  certo(await m.op('arte.salvar', { personagem: jaxId, arte }, ana.cookie));
  const guardada = certo(await m.op('arte.ver', { personagem: jaxId }, ana.cookie));
  assert.deepEqual(guardada.arte, arte);
  assert.ok(guardada.url.includes(arte.folha));
  // O outro jogador vê a figura e que está armado, sem ver as armas.
  const visto = await a.verToken(a.jax, bruno.cookie);
  const { ativo, folha, ...resto } = arte;
  assert.ok(visto.arte.folha.startsWith('/api/mesa/midia/' + folha));
  assert.deepEqual({ ...visto.arte, folha: 0 }, { ...resto, folha: 0 });
  assert.equal(ativo, true);
  assert.deepEqual([visto.armado, visto.giro, visto.armas], [true, 0, undefined]);
  // A arma que está só carregada não é arma na mão.
  certo(await m.op('arte.salvar', { personagem: bruno.personagem.id, arte }));
  assert.equal((await a.verToken(a.nyx)).armado, undefined);

  certo(await m.op('arte.salvar', { npc: 'mooks:0', arte }));
  assert.ok((await a.verToken(a.capanga)).arte && (await a.verToken(a.outro)).arte, 'todos os do mesmo NPC');
  assert.equal((await a.verToken(a.capanga)).armado, undefined, 'fora do combate, o NPC não mira');
  certo(await m.op('tokens.combate', { tokens: [a.capanga] }));
  assert.equal((await a.verToken(a.capanga)).armado, true);
  assert.equal((await a.verToken(a.outro)).armado, undefined, 'só o que está no combate');

  // Desligada, fica guardada; tirada, some.
  certo(await m.op('arte.salvar', { personagem: jaxId, arte: { ...arte, ativo: false } }, ana.cookie));
  const desligado = await a.verToken(a.jax);
  assert.deepEqual([desligado.arte, desligado.armado], [undefined, undefined]);
  assert.equal(certo(await m.op('arte.ver', { personagem: jaxId })).arte.ativo, false);
  certo(await m.op('arte.salvar', { personagem: jaxId, arte: null }, ana.cookie));
  assert.equal(certo(await m.op('arte.ver', { personagem: jaxId })).arte, null);
});

test('servidor: quem anda, ataca ou vira muda o giro', async t => {
  const a = await arena(t);
  const { m, ana, bruno, arte } = a;
  certo(await m.op('arte.salvar', { personagem: ana.personagem.id, arte }, ana.cookie));
  const giro = async () => (await a.verToken(a.jax)).giro;
  certo(await m.op('token.mover', { token: a.jax, x: 750, y: 550 }, ana.cookie));
  assert.equal(await giro(), 270, 'para a direita');
  certo(await m.op('token.mover', { token: a.jax, x: 750, y: 350 }, ana.cookie));
  assert.equal(await giro(), 180, 'para cima');
  certo(await m.op('token.virar', { token: a.jax, giro: -45 }, ana.cookie));
  assert.equal(await giro(), 315);
  assert.equal((await m.op('token.virar', { token: a.jax, giro: 0 }, bruno.cookie)).status, 403);
  certo(await m.op('token.mover', { token: a.jax, x: 950, y: 350 }, ana.cookie));
  certo(await m.op('ataque', { atacante: a.jax, arma: 'u1', alvo: a.capanga }, ana.cookie));
  assert.equal(await giro(), 0, 'olha para o alvo, embaixo');
});

test('servidor: a cópia para outra campanha leva a arte do NPC, sem trocar a que já está lá', async t => {
  const a = await arena(t);
  const { m, arte } = a;
  const outra = (await m.pedir('/api/campanhas', { method: 'POST', body: { nome: 'Corpo e Alma' } })).json.campanha.id;
  const la = async npc => (await m.pedir('/api/mesa/op?campanha=' + outra, { method: 'POST', body: { tipo: 'arte.ver', npc } })).json.resultado.arte;
  const sato = certo(await m.op('npc.salvar', { npc: { nome: 'Sato', hp: 35, stats: { REF: 7, MOVE: 5 } } })).id;
  certo(await m.op('token.criar', { cena: a.cena, npc: sato, x: 600, y: 900 }));
  certo(await m.op('arte.salvar', { npc: sato, arte }));
  certo(await m.op('arte.salvar', { npc: 'mooks:0', arte }));
  certo(await m.op('cena.copiarPara', { cena: a.cena, para: outra }));
  assert.deepEqual(await la('mooks:0'), arte);
  assert.equal((await m.pedir('/api/mesa/midia/' + arte.folha + '?campanha=' + outra)).status, 200, 'a folha foi junto');
  const copia = certo(await m.op('npc.copiarPara', { id: sato, para: outra })).id;
  assert.notEqual(copia, sato);
  assert.deepEqual(await la(copia), arte, 'na ficha nova');
  certo(await m.op('arte.salvar', { npc: 'mooks:0', arte: { ...arte, escala: 200 } }));
  certo(await m.op('cena.copiarPara', { cena: a.cena, para: outra }));
  assert.equal((await la('mooks:0')).escala, 130, 'a de lá fica');
  // Só a ficha.
  const yui = certo(await m.op('npc.salvar', { npc: { nome: 'Yui', hp: 30, stats: { REF: 5, MOVE: 5 } } })).id;
  const png2 = await a.enviar(Buffer.concat([PNG, Buffer.from([0])]), 'image/png');
  certo(await m.op('arte.salvar', { npc: yui, arte: { ...arte, folha: png2 } }));
  const yuiLa = certo(await m.op('npc.copiarPara', { id: yui, para: outra })).id;
  assert.equal((await la(yuiLa)).folha, png2);
  assert.equal((await m.pedir('/api/mesa/midia/' + png2 + '?campanha=' + outra)).status, 200);
});

// A tela, sem a página: o window só com a mesa-arte.js.
const telaDaArte = () => {
  const window = { mesaArte: A };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-arte-tela.js'), 'utf8'), { window, document: {}, Math, Map, Object, console });
  return window.mesaArteTela;
};

test('tela: o quadro segue a direção, a arma, o ferimento e o passo', async () => {
  const R = await import(SCRIPTS + 'regras-token-dinamico.mjs');
  const tela = telaDaArte();
  const arte = { quadros: A.CHAVES, l: 10, a: 20, escala: 100, angulos: { inicio: 0, sentido: 'horario' } };
  const quadro = (token, mais = {}) => tela.quadroDo({ arte, giro: 90, tamanho: 1, estado: 'Sem ferimentos', ...token }, { R, CAM, g: 100, ...mais });
  assert.equal(quadro({ arte: undefined }), null);
  assert.deepEqual({ ...quadro({}) }, { x: 20, y: 0, l: 10, a: 20, chave: 'parado-90', sobe: 0 });
  const chaves = [{ armado: true }, { armado: true, estado: 'Levemente Ferido' }, { estado: 'Levemente Ferido' }, { estado: 'Gravemente Ferido' }, { estado: 'Mortalmente Ferido' }, { caido: true }, { inconsciente: true }, { morto: true }].map(token => quadro(token).chave);
  assert.deepEqual(chaves, ['mirando-90', 'mirando-90', 'ferido-leve', 'ferido-grave', 'incapacitado', 'caido', 'incapacitado', 'morto']);
  assert.equal(quadro({}, { giro: 180 }).chave, 'parado-180', 'arrastando, para onde vai');
  assert.equal(quadro({ arte: { ...arte, angulos: { inicio: 0, sentido: 'antihorario' } } }).chave, 'parado-270', 'a calibração');

  // Dois quadrados para a direita e dois para baixo, a 3 por segundo: o quadro é o do trecho em que está.
  const token = { x: 200, y: 200, vx: 0, vy: 0 };
  CAM.comecar(token, [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }], 1000, 100, A.ANDAR);
  assert.ok(Math.abs(token.anda.duracao - 4 / 3 * 1000) < 1, String(token.anda.duracao));
  const em = (casas, mais = {}) => quadro({ ...token, ...mais }, { agora: 1000 + casas / 3 * 1000 });
  const andou = [0.25, 0.75, 1.25, 1.75, 2.25, 2.75].map(casas => em(casas).chave);
  assert.deepEqual([...new Set(andou.slice(0, 4).map(chave => chave.split('-')[1]))], ['270']);
  assert.deepEqual([...new Set(andou.slice(4).map(chave => chave.split('-')[1]))], ['0']);
  assert.deepEqual([...new Set(andou.map(chave => chave.split('-')[0]))].sort(), ['caminhando', 'parado'], 'os passos alternam');
  assert.ok(em(0.25).sobe > 0 && em(0.25).sobe <= 4);
  assert.deepEqual([em(0.25, { armado: true }).chave, em(0.75, { armado: true }).chave], ['mirando-270', 'mirando-270']);
  assert.deepEqual([em(0.25, { caido: true }).chave, em(0.25, { caido: true }).sobe], ['caido', 0]);
  assert.equal(em(0.25, { dentro: 'carro' }).chave, 'parado-90', 'dentro do veículo, parado');
  // Sem folha, o de sempre: 7 por segundo.
  const outro = { x: 700, y: 0, vx: 0, vy: 0 };
  CAM.comecar(outro, [{ x: 0, y: 0 }, { x: 700, y: 0 }], 0, 100);
  assert.ok(Math.abs(outro.anda.duracao - 1000) < 1);
});

test('tela: o cortador recorta as células com a mesma caixa, recusa fundo, e a montagem cabe na folha', async () => {
  const K = await import(SCRIPTS + 'regras-cortador.mjs');
  const tela = telaDaArte();
  // Uma folha de 80 x 40, 8 colunas e 4 linhas: um quadradinho de 4 x 6 em cada célula de 10 x 10, menos na 1ª da última.
  const pintado = (x, y) => { const [cx, cy] = [x % 10, y % 10]; return cx >= 3 && cx < 7 && cy >= 2 && cy < 8 && !(y >= 30 && x < 50); };
  const novas = [];
  const nova = fundo => () => {
    const cv = { width: 0, height: 0, desenhos: [] };
    cv.getContext = () => ({ drawImage: (...args) => cv.desenhos.push(args), getImageData: (x, y, l, a) => { const data = new Uint8ClampedArray(l * a * 4); for (let j = 0; j < a; j += 1) for (let i = 0; i < l; i += 1) data[(j * l + i) * 4 + 3] = fundo || pintado(x + i, y + j) ? 255 : 0; return { data }; } });
    novas.push(cv);
    return cv;
  };
  const imagem = { naturalWidth: 80, naturalHeight: 40 };
  const feito = tela.cortar(imagem, K.DISPOSICAO_PADRAO, K, nova(false));
  assert.equal(feito.quadros.length, 24 + 3, 'as 8 direções das 3 poses, e as 3 poses com figura (a da célula vazia não)');
  assert.ok(feito.quadros.every(chave => A.CHAVES.includes(chave)) && !feito.quadros.includes('ferido-leve'));
  const folha = novas.at(-1);
  assert.deepEqual([folha.width, folha.height], [8 * feito.l, 4 * feito.a]);
  assert.equal(folha.desenhos.length, 27);
  const [de, x, y, l, a, px, py] = folha.desenhos[9];
  assert.equal(de, imagem);
  assert.ok(x > 10 && x <= 13 && y > 9 && y <= 12 && l >= 4 && l < 10 && a >= 6 && a <= 10, JSON.stringify([x, y, l, a]));
  assert.deepEqual([px, py], [feito.l, feito.a], 'o 10º quadro: 2ª linha, 2ª coluna');
  assert.throws(() => tela.cortar(imagem, K.DISPOSICAO_PADRAO, K, nova(true)), /fundo/);
  assert.throws(() => tela.cortar(imagem, { ...K.DISPOSICAO_PADRAO, linhas: [{ tipo: 'ignorar' }] }, K, nova(false)), /Nenhuma figura/);
  // As imagens já cortadas, de tamanhos diferentes: a maior encolhe até 320, e as outras na mesma conta, no meio do quadro.
  const montada = tela.empacotar([{ chave: 'parado-0', imagem, x: 0, y: 0, l: 640, a: 320 }, { chave: 'morto', imagem, x: 0, y: 0, l: 320, a: 320 }], nova(false));
  assert.deepEqual([montada.l, montada.a, [...montada.quadros], montada.folha.width, montada.folha.height], [320, 160, ['parado-0', 'morto'], 640, 160]);
  assert.deepEqual(montada.folha.desenhos[1].slice(5), [320 + 80, 0, 160, 160]);
});

test('a página serve as regras do token e do cortador, e os dois arquivos', () => {
  const pagina = require('./pagina').carregarPagina().pagina;
  for (const rota of ['/mesa-arte.js', '/mesa-arte-tela.js', '/mesa-efeitos/regras-token-dinamico.mjs', '/mesa-efeitos/regras-cortador.mjs']) assert.ok(pagina.has(rota), rota);
});

test('tela: a figura em pé sobre a base, o passo que sobe, o cinza do morto sem pose e o glitch da troca', () => {
  const feitas = [];
  const nova = () => {
    const cv = { width: 0, height: 0, feitos: [], filtros: [] };
    const c = new Proxy({ canvas: cv, globalAlpha: 1 }, {
      get: (alvo, nome) => (nome in alvo ? alvo[nome] : /Gradient$/.test(String(nome)) ? () => ({ addColorStop() {} }) : (...args) => { cv.feitos.push([nome, args, alvo.globalAlpha]); }),
      set: (alvo, nome, valor) => { alvo[nome] = valor; if (nome === 'filter') cv.filtros.push(valor); return true; }
    });
    cv.getContext = () => c;
    feitas.push(cv);
    return cv;
  };
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-token-tela.js'), 'utf8'), { window, document: { createElement: nova }, Math, Map });
  const cv = nova();
  let calmo = false;
  const desenhista = window.mesaTokenTela.novo({ ctx: cv.getContext(), rotulo() {}, calmo: () => calmo });
  const imagem = { naturalWidth: 100, naturalHeight: 200 };
  const arte = { imagem, x: 50, y: 0, l: 50, a: 100, chave: 'f|parado-0', escala: 1, sobe: 0, falha: 0, deitado: false };
  const desenhar = (mudou = {}, dele = {}, p = {}) => {
    cv.feitos.length = 0;
    desenhista.desenhar({ cor: '#f00', estado: null, ...dele }, 500, 500, { agora: 0, px: 1, g: 100, r: 40, e: 1, letras: 'J', nome: 'J', estados: [], nivel: 1, arte: { ...arte, ...mudou }, ...p });
    return cv.feitos.filter(([nome]) => nome === 'drawImage').map(([, args, alfa]) => [...args.slice(1), alfa]);
  };
  const figura = desenhar();
  assert.equal(figura.length, 2, 'a base e a figura');
  // A maior medida do quadro cobre o token (80), sem deformar.
  assert.deepEqual(figura[1], [480, 460, 40, 80, 1]);
  const recorte = feitas.at(-1).feitos.find(([nome]) => nome === 'drawImage')[1];
  assert.deepEqual(recorte.slice(0, 5), [imagem, 50, 0, 50, 100], 'só o quadro dela');
  assert.deepEqual(desenhar({ escala: 1.5 })[1], [470, 440, 60, 120, 1]);
  assert.equal(desenhar({ sobe: 4 })[1][1], 456);
  // No escuro, o contorno preto por cima, com a mesma forma.
  const escura = desenhar({}, {}, { nivel: 0 });
  assert.equal(escura.length, 3);
  assert.deepEqual(escura[2], [480, 460, 40, 80, 0.5]);
  assert.ok(feitas.at(-1).filtros.includes('brightness(0)'));
  // O morto: com a pose, deitado e sem o X; sem ela, cinza e com o X.
  const riscos = () => cv.feitos.filter(([nome]) => nome === 'lineTo').length;
  desenhar({ chave: 'f|morto', deitado: true }, { morto: true });
  assert.equal(riscos(), 0);
  assert.ok(feitas.at(-1).filtros.every(filtro => filtro === 'none'));
  desenhar({}, { morto: true });
  assert.ok(riscos() > 0);
  assert.ok(feitas.at(-1).filtros.some(filtro => filtro.includes('grayscale')));
  // O glitch: seis faixas no lugar da figura; calmo, nem ele nem o passo.
  assert.equal(desenhar({ falha: 0.8 }).length, 1 + 6);
  calmo = true;
  assert.deepEqual(desenhar({ falha: 0.8, sobe: 4 }).slice(1), [[480, 460, 40, 80, 1]]);
});
