// Testes das janelas da mesa (mesa-janelas.js): as contas de onde a janela fica (dentro da área, no lugar lembrado, em
// cascata quando já há uma ali) e o que o servidor manda para elas: a ficha inteira do NPC (npc.ver, só o mestre, sem
// mudar a mesa) e o id do catálogo em cada item da ficha (a janela do item busca o texto da loja por ele).
// Rodar: node --test Tabletop/
const assert = require('node:assert/strict');
const test = require('node:test');
const J = require('./mesa-janelas');
const { sleep, montar, fichaJax } = require('./teste-ajuda');

const area = { largura: 1000, altura: 700 };

test('encaixar: a janela inteira fica dentro da área, encolhe até caber e não passa do mínimo', () => {
  assert.deepEqual(J.encaixar({ x: 100, y: 50, largura: 400, altura: 300 }, area), { x: 100, y: 50, largura: 400, altura: 300 }, 'dentro, fica igual');
  assert.deepEqual(J.encaixar({ x: 900, y: 650, largura: 400, altura: 300 }, area), { x: 600, y: 400, largura: 400, altura: 300 }, 'passou da direita e de baixo: encosta');
  assert.deepEqual(J.encaixar({ x: -80, y: -20, largura: 400, altura: 300 }, area), { x: 0, y: 0, largura: 400, altura: 300 }, 'passou da esquerda e de cima: encosta');
  assert.deepEqual(J.encaixar({ x: 0, y: 0, largura: 1600, altura: 900 }, area), { x: 0, y: 0, largura: 1000, altura: 700 }, 'maior que a área: encolhe até caber');
  assert.deepEqual(J.encaixar({ x: 10, y: 10, largura: 50, altura: 20 }, area), { x: 10, y: 10, largura: J.MINIMO.largura, altura: J.MINIMO.altura }, 'menor que o mínimo: cresce até ele');
});

test('ondeAbrir: no meio sem lembrança, no lugar lembrado, e em cascata sem cobrir a que já está ali', () => {
  const tamanho = { largura: 400, altura: 300 };
  assert.deepEqual(J.ondeAbrir({ tamanho, area }), { x: 300, y: 133, largura: 400, altura: 300 }, 'no meio, um pouco para cima');
  assert.deepEqual(J.ondeAbrir({ lembrada: { x: 40, y: 60, largura: 500, altura: 420 }, tamanho, area }), { x: 40, y: 60, largura: 500, altura: 420 }, 'o lugar e o tamanho lembrados');
  assert.deepEqual(J.ondeAbrir({ lembrada: { x: 900, y: 600, largura: 500, altura: 420 }, tamanho, area }), { x: 500, y: 280, largura: 500, altura: 420 }, 'o lembrado que não cabe mais (a tela menor) volta para dentro');
  const primeira = J.ondeAbrir({ tamanho, area });
  const segunda = J.ondeAbrir({ tamanho, area, ocupadas: [primeira] });
  assert.deepEqual([segunda.x - primeira.x, segunda.y - primeira.y], [J.CASCATA, J.CASCATA], 'a segunda desce 28 px em diagonal');
  const terceira = J.ondeAbrir({ tamanho, area, ocupadas: [primeira, segunda] });
  assert.deepEqual([terceira.x - primeira.x, terceira.y - primeira.y], [2 * J.CASCATA, 2 * J.CASCATA], 'a terceira, mais 28');
  // No canto de baixo, à direita: a cascata não sai da área nem fica em cima da outra.
  const noCanto = { x: 600, y: 400, largura: 400, altura: 300 };
  const outra = J.ondeAbrir({ lembrada: noCanto, tamanho, area, ocupadas: [noCanto] });
  assert.ok(outra.x + outra.largura <= area.largura && outra.y + outra.altura <= area.altura, `dentro da área: ${JSON.stringify(outra)}`);
  assert.ok(Math.abs(outra.x - noCanto.x) >= 8 || Math.abs(outra.y - noCanto.y) >= 8, `não fica em cima da outra: ${JSON.stringify(outra)}`);
});

test('lerLembrada: só vale o que tem os quatro números', () => {
  assert.deepEqual(J.lerLembrada('{"x":10.4,"y":20,"largura":300,"altura":200}'), { x: 10, y: 20, largura: 300, altura: 200 });
  for (const ruim of [null, '', 'nada', '{"x":1,"y":2}', '{"x":"a","y":2,"largura":3,"altura":4}', '[]']) assert.equal(J.lerLembrada(ruim), null, `não vale: ${ruim}`);
});

test('npc.ver: a ficha inteira do NPC para a janela, só para o mestre, sem mudar a mesa', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  await sleep(20);
  assert.equal((await m.op('npc.ver', { id: 'mooks:0' }, ana.cookie)).status, 403, 'o jogador não vê a ficha do NPC');
  const doLivro = await m.op('npc.ver', { id: 'mooks:0' });
  assert.equal(doLivro.status, 200);
  const npc = doLivro.json.resultado;
  assert.ok(npc.nome && npc.stats && Number.isFinite(npc.stats.REF), `os STATs: ${JSON.stringify(npc.stats)}`);
  assert.ok(npc.pericias.length > 0 && npc.pericias.every(item => item.pt && Number.isFinite(item.base)), 'as perícias, com o nome em português e a base');
  assert.ok(Array.isArray(npc.armas) && npc.armas.length > 0 && npc.armas.every(arma => arma.nome && arma.dano), 'as armas, com o dano');
  assert.equal(doLivro.json.seq, undefined, 'não muda a mesa (não conta como mudança)');
  assert.equal((await m.op('npc.ver', { id: 'nada' })).status, 404);
  // A ficha do mestre: com o SP e as notas.
  const { resultado: { id } } = (await m.op('npc.salvar', { npc: { nome: 'Kiri', grupo: 'Doca', hp: 30, stats: { REF: 7, MOVE: 5 }, sp: { cabeca: 4, corpo: 11 }, notas: 'Foge com metade do HP.' } })).json;
  const minha = (await m.op('npc.ver', { id })).json.resultado;
  assert.deepEqual([minha.nome, minha.proprio, minha.sp, minha.notas], ['Kiri', true, { cabeca: 4, corpo: 11 }, 'Foge com metade do HP.']);
});

test('a ficha na mesa leva o id do catálogo em cada item (a janela do item mostra o texto da loja)', async t => {
  const m = await montar(t);
  const ficha = { ...fichaJax, resultado: { ...fichaJax.resultado, itens: [{ uid: 'cria:1', id: 'core_weapons:very-heavy-pistol', nome: 'Pistola muito pesada', qtd: 1 }] } };
  const ana = await m.jogador('Ana', ficha);
  const { estado } = await m.ouvir(ana.cookie);
  const minha = estado.meus.find(item => item.id === ana.personagem.id);
  const pistola = minha.jogo.itens.find(item => item.tipo === 'arma');
  assert.ok(pistola, `a arma na ficha: ${JSON.stringify(minha.jogo.itens)}`);
  assert.equal(pistola.catalogo, 'core_weapons:very-heavy-pistol');
  assert.equal(pistola.variedade, undefined, 'a variedade da munição continua só no servidor');
});
