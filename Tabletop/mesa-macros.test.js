// A barra de atalhos (M28, onda 5): o que cada lugar guarda e mostra, e as ações que ele manda ao Painel Tático. As teclas,
// o editor e o esmaecer passam pela página, no cenário mesa-janelas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const K = require('./mesa-macros');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const jax = (muda = {}) => ({
  ficha: { id: 'jax' }, token: { id: 't1' }, mexeHp: true, reputacao: 3, stats: { REF: 8, COOL: 6 },
  armas: [{ id: 'a1', nome: 'SMG', dano: '2d6', pente: { atual: 4, max: 30 } }, { id: 'a2', nome: 'Faca', dano: '1d6' }],
  pericias: [{ nome: 'Handgun', pt: 'Armas de uma Mão', base: 14 }, { nome: 'Evasion', pt: 'Evasão', base: 13 }, { nome: 'Athletics', base: 9 }], ...muda
});

test('expressão: a mesma que o servidor aceita', () => {
  assert.deepEqual(['3d6', ' 2D10 + 3 ', 'd6', '1d20-2', '20d100', '2d6+0'].map(K.expressaoValida), ['3d6', '2d10+3', '1d6', '1d20-2', '20d100', '2d6']);
  for (const ruim of ['', null, 'abc', '0d6', '21d6', '1d1', '1d101', '3d6+100', '3d6+1d4']) assert.equal(K.expressaoValida(ruim), null, String(ruim));
});

test('conferir: só o que se conhece, sem campo a mais', () => {
  assert.deepEqual(K.conferir({ tipo: 'arma', arma: 'a1', nome: 'SMG', x: 1 }), { tipo: 'arma', arma: 'a1', nome: 'SMG' });
  assert.deepEqual(K.conferir({ tipo: 'recarregar', arma: 'a1' }), { tipo: 'recarregar', arma: 'a1', nome: 'Arma' });
  assert.deepEqual(K.conferir({ tipo: 'pericia', pericia: 'Evasion' }), { tipo: 'pericia', pericia: 'Evasion' });
  assert.deepEqual(K.conferir({ tipo: 'atributo', stat: 'REF' }), { tipo: 'atributo', stat: 'REF' });
  assert.deepEqual(K.conferir({ tipo: 'facedown', y: 2 }), { tipo: 'facedown' });
  assert.deepEqual(K.conferir({ tipo: 'dados', expressao: 'd10' }), { tipo: 'dados', expressao: '1d10' });
  assert.equal(K.conferir({ tipo: 'frase', texto: 'a'.repeat(400) }).texto.length, 300);
  for (const ruim of [null, 'x', {}, { tipo: 'arma' }, { tipo: 'pericia', pericia: ' ' }, { tipo: 'atributo', stat: 'MOVE' }, { tipo: 'dados', expressao: 'x' }, { tipo: 'frase', texto: '  ' }, { tipo: 'apagar' }]) assert.equal(K.conferir(ruim), null, JSON.stringify(ruim));
});

test('a barra: o padrão é as armas e as favoritas; o guardado manda; estragado volta ao padrão', () => {
  const nomes = lista => lista.map(macro => macro && (macro.nome || macro.pericia || macro.expressao));
  assert.deepEqual(nomes(K.ler(null, jax(), ['Evasion'])), ['SMG', 'Faca', 'Evasion', null, null, null, null, null, null]);
  assert.deepEqual(nomes(K.ler('{estragado', null, [])).slice(0, 4), ['1d10', '1d6', '3d6', null]);
  assert.deepEqual(K.ler('[]', jax(), ['Evasion']).filter(Boolean), [], 'vazia de propósito continua vazia');
  const lida = K.ler(JSON.stringify([null, { tipo: 'dados', expressao: '2d6' }, { tipo: 'lixo' }, ...Array(20).fill({ tipo: 'facedown' })]), jax(), []);
  assert.deepEqual([lida.length, lida[0], lida[1].expressao, lida[2], lida[3].tipo], [9, null, '2d6', null, 'facedown']);
  assert.equal(K.padrao(jax({ armas: Array(6).fill(jax().armas[0]) }), ['Evasion', 'Handgun']).length, 6, 'no máximo quatro armas');
  assert.deepEqual([K.chaveDe(null), K.chaveDe(jax()), K.chaveDe({ token: { id: 't', npc: 'guarda' } }), K.chaveDe({ token: { id: 't' } })], ['geral', 'jax', 'guarda', 't']);
});

test('lugares: pôr, tirar, trocar e quantos aparecem', () => {
  const nada = K.ler('[]', null);
  const [a, b] = [{ tipo: 'facedown' }, { tipo: 'dados', expressao: '1d6' }];
  const com = K.por(K.por(nada, 0, a), 3, b);
  assert.deepEqual([K.visiveis(nada), K.visiveis(com), K.visiveis(Array(9).fill(a))], [1, 5, 9]);
  assert.deepEqual([K.trocar(com, 0, 3)[0], K.trocar(com, 0, 3)[3], K.trocar(com, 0, 1)[0]], [b, a, null]);
  assert.equal(K.visiveis(K.por(com, 3, null)), 2);
  assert.equal(nada[0], null, 'não mexe na lista de antes');
});

test('mostrar: o valor de agora, o que faz e por que não dá', () => {
  const ve = (macro, d = jax()) => { const m = K.mostrar(macro, d); return [m.nome, m.valor, m.acao, m.dados, m.parado]; };
  const smg = { tipo: 'arma', arma: 'a1', nome: 'SMG' };
  assert.deepEqual(ve(smg), ['SMG', '4/30', 'atacar', { arma: 'a1' }, '']);
  assert.deepEqual(ve({ tipo: 'arma', arma: 'a2', nome: 'Faca' }), ['Faca', '1d6', 'atacar', { arma: 'a2' }, '']);
  assert.deepEqual(ve({ ...smg, arma: 'velha' })[3], { arma: 'a1' }, 'a de mesmo nome');
  assert.equal(ve({ tipo: 'arma', arma: 'z', nome: 'Rifle' })[4], 'Não está à mão');
  assert.equal(ve(smg, null)[4], 'Não está à mão');
  assert.equal(ve(smg, jax({ token: null, mexeHp: false }))[4], 'O personagem não está na cena');
  assert.equal(ve(smg, jax({ mexeHp: false }))[4], 'Esse token não é seu');
  assert.equal(ve(smg, jax({ token: { id: 't1', morto: true } }))[4], 'Morto não ataca');
  assert.deepEqual(ve({ ...smg, tipo: 'recarregar' }), ['↻ SMG', '4/30', 'recarregar', { arma: 'a1' }, '']);
  assert.equal(ve({ tipo: 'recarregar', arma: 'a2', nome: 'Faca' })[4], 'Essa arma não recarrega');
  assert.deepEqual(ve({ tipo: 'pericia', pericia: 'Evasion' }), ['Evasão', '13', 'pericia', { pericia: 'Evasion' }, '']);
  assert.equal(ve({ tipo: 'pericia', pericia: 'Stealth' })[4], 'Sem essa perícia');
  assert.equal(ve({ tipo: 'pericia', pericia: 'Stealth' }, null)[4], 'Escolha um token');
  assert.deepEqual(ve({ tipo: 'atributo', stat: 'REF' }), ['REF', '8', 'atributo', { stat: 'REF' }, '']);
  assert.equal(ve({ tipo: 'atributo', stat: 'EMP' })[4], 'Sem esse atributo');
  assert.deepEqual(ve({ tipo: 'facedown' }), ['Facedown', '9', 'facedown', {}, '']);
  assert.deepEqual(ve({ tipo: 'dados', expressao: '3d6' }, null), ['3d6', '', 'dados', { expressao: '3d6' }, '']);
  assert.deepEqual(ve({ tipo: 'frase', texto: 'Cobre!' }, null), ['Cobre!', '', 'frase', { texto: 'Cobre!' }, '']);
});

test('editor: os grupos do que dá para escolher, e tudo o que ele oferece vale', () => {
  assert.deepEqual(K.opcoes(null), []);
  const grupos = K.opcoes(jax());
  assert.deepEqual(grupos.map(([titulo, itens]) => [titulo, itens.map(([, nome]) => nome)]), [['Atacar', ['SMG', 'Faca']], ['Recarregar', ['SMG']], ['Perícias', ['Armas de uma Mão', 'Athletics', 'Evasão']], ['Atributos', ['REF', 'COOL', 'Facedown']]]);
  for (const [, itens] of grupos) for (const [macro] of itens) { assert.deepEqual(K.conferir(macro), macro); assert.equal(K.mostrar(macro, jax()).parado, ''); }
  assert.deepEqual(K.opcoes(jax({ armas: [], stats: {} })).map(([titulo]) => titulo), ['Perícias']);
});

test('servidor: os dados que a barra guarda são os que ele rola', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  await cenaComTokens(m, ana, bruno);
  for (const texto of ['d6', '20d100', '2D10 + 3', '1d20-2', '1d6+99']) assert.equal((await m.op('rolar', { modo: 'dados', expressao: K.expressaoValida(texto) })).status, 200, texto);
});

test('a página serve a barra, e o esmaecer não pega o chat', () => {
  const { pagina } = require('./pagina').carregarPagina();
  assert.ok(pagina.has('/mesa-macros.js') && pagina.has('/mesa-macros-tela.js'));
  const html = String(pagina.get('/mesa').conteudo);
  assert.ok(html.includes('id="macros"') && html.indexOf('/mesa-macros.js') < html.indexOf('/mesa-macros-tela.js'));
  const css = fs.readFileSync(path.join(__dirname, 'mesa.css'), 'utf8');
  const regra = css.match(/body:is\(\.esmaece-pouco, \.esmaece-muito\) :is\(([^)]*)\) \{ opacity: var\(--esmaece\)/);
  assert.deepEqual(regra[1].split(', '), ['.pastilha', '.ferramentas', '.zoom', '.rodape', '#painel-tatico', '.macros']);
});
