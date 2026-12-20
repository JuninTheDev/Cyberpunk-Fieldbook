// Testes dos gestos no servidor (mesa-gestos-servidor.js): vários tokens de uma vez, desfazer, copiar e colar, as condições,
// a trava, a pausa e a lista das cenas. Quem pode o quê, o que o jogador não recebe, e que só a diferença vai para a tela.
const assert = require('node:assert/strict');
const test = require('node:test');
const MC = require('./mesa-condicoes');
const { nomeNumerado } = require('./mesa-gestos-servidor');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const cenaDe = async (m, cookie) => (await m.pedir('/api/mesa/estado', { cookie })).json.cena;
const tokenDe = async (m, id, cookie) => (await cenaDe(m, cookie)).tokens.find(item => item.id === id);
const lugar = async (m, id) => { const { x, y } = await tokenDe(m, id); return [x, y]; };
const certo = resposta => { assert.equal(resposta.status, 200, resposta.text); return resposta.json.resultado; };
const recusado = (resposta, status, texto) => { assert.equal(resposta.status, status, resposta.text); if (texto) assert.match(resposta.json.erro, texto); };
async function mesaPronta(t, extra) {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  return { m, ana, bruno, ...(await cenaComTokens(m, ana, bruno, extra)) };
}

test('vários tokens: o mestre move todos juntos; o jogador, só os dele, e a parede vale para cada um', async t => {
  const { m, ana, cena, jax, nyx, capanga, emboscada } = await mesaPronta(t);
  certo(await m.op('tokens.mover', { tokens: [{ token: jax, x: 350, y: 350 }, { token: capanga, x: 1150, y: 950 }] }));
  assert.deepEqual([await lugar(m, jax), await lugar(m, capanga)], [[350, 350], [1150, 950]]);
  // O jogador manda a lista com o dele e os dos outros: só o dele anda, e o resto volta recusado.
  const feito = certo(await m.op('tokens.mover', { tokens: [{ token: jax, x: 450, y: 350 }, { token: nyx, x: 50, y: 50 }, { token: capanga, x: 50, y: 50 }, { token: emboscada, x: 50, y: 50 }] }, ana.cookie));
  assert.equal(feito.feitos, 1);
  assert.deepEqual(feito.recusados.map(item => item.token), [nyx, capanga, emboscada]);
  assert.ok(!JSON.stringify(feito).includes('Emboscada'), 'a recusa não conta nada do token escondido');
  assert.deepEqual([await lugar(m, jax), await lugar(m, nyx), await lugar(m, capanga)], [[450, 350], [250, 150], [1150, 950]]);
  recusado(await m.op('tokens.mover', { tokens: [{ token: nyx, x: 50, y: 50 }] }, ana.cookie), 403);
  certo(await m.op('parede.criar', { cena, paredes: [{ c: [600, 0, 600, 1500] }] }));
  recusado(await m.op('tokens.mover', { tokens: [{ token: jax, x: 750, y: 350 }] }, ana.cookie), 409, /parede/);
  // Esconder, travar e o tamanho são do mestre; virar, cada um vira o seu.
  recusado(await m.op('tokens.editar', { tokens: [jax], escondido: true }, ana.cookie), 403);
  recusado(await m.op('tokens.apagar', { tokens: [jax] }, ana.cookie), 403);
  recusado(await m.op('tokens.editar', { tokens: [nyx], virado: true }, ana.cookie), 403);
  certo(await m.op('tokens.editar', { tokens: [jax], virado: true }, ana.cookie));
  assert.equal((await tokenDe(m, jax, ana.cookie)).virado, true);
  certo(await m.op('tokens.editar', { tokens: [capanga, emboscada], escondido: false, tamanho: 2 }));
  assert.deepEqual([(await tokenDe(m, emboscada)).escondido, (await tokenDe(m, capanga)).tamanho], [false, 2]);
  certo(await m.op('tokens.editar', { tokens: [capanga], escondido: true }));
  assert.equal(await tokenDe(m, capanga, ana.cookie), undefined);
});

test('desfazer: mover, pôr, apagar e editar token, com o combate; só da própria pessoa', async t => {
  const { m, ana, cena, jax, capanga, emboscada } = await mesaPronta(t);
  const bebado = certo(await m.op('token.criar', { cena, livre: { nome: 'Bêbado' }, x: 550, y: 550 })).token;
  certo(await m.op('token.editar', { token: capanga, hp: { atual: 20 } }));
  certo(await m.op('tokens.combate', { tokens: [jax, capanga] }));
  const ordem = async () => (await m.pedir('/api/mesa/estado')).json.combate.ordem.map(item => [item.token, item.iniciativa]);
  const antes = await ordem();
  certo(await m.op('tokens.mover', { tokens: [{ token: capanga, x: 1050, y: 750 }, { token: bebado, x: 650, y: 550 }] }));
  assert.equal(certo(await m.op('tokens.apagar', { tokens: [capanga, emboscada] })).feitos, 2);
  assert.deepEqual((await ordem()).map(([token]) => token), [jax]);
  // A Ana não desfaz o que o mestre fez.
  recusado(await m.op('mapa.desfazer', {}, ana.cookie), 409, /Nada para desfazer/);
  const tela = await m.ouvir(ana.cookie);
  assert.match(certo(await m.op('mapa.desfazer')).texto, /apagar 2 tokens/);
  assert.ok(await tela.esperar(item => item.evento === 'token' && item.data.id === capanga));
  assert.ok(!tela.eventos.some(item => item.evento === 'cena'), 'sem mandar a cena inteira');
  assert.ok(!JSON.stringify(tela.eventos).includes(emboscada), 'o escondido que voltou não vai para o jogador');
  const voltou = await tokenDe(m, capanga);
  assert.deepEqual([voltou.x, voltou.hp.atual, voltou.notas], [1050, 20, 'Trabalha para o Sato.'], 'volta inteiro, no lugar em que estava');
  assert.deepEqual(await ordem(), antes, 'e na mesma ordem do combate');
  assert.match(certo(await m.op('mapa.desfazer')).texto, /mover 2 tokens/);
  assert.deepEqual([await lugar(m, capanga), await lugar(m, bebado)], [[950, 750], [550, 550]]);
  // O HP não é do mapa: o próximo é pôr o Bêbado.
  assert.match(certo(await m.op('mapa.desfazer')).texto, /pôr Bêbado/);
  assert.equal(await tokenDe(m, bebado), undefined);
  assert.equal((await tokenDe(m, capanga)).hp.atual, 20);
  // Editar, e as condições.
  certo(await m.op('token.editar', { token: capanga, nome: 'Sentinela', escondido: true }));
  certo(await m.op('token.condicao', { token: capanga, condicao: 'cego', ligada: true }));
  certo(await m.op('mapa.desfazer'));
  assert.deepEqual([(await tokenDe(m, capanga)).condicoes, (await tokenDe(m, capanga)).nome], [undefined, 'Sentinela']);
  certo(await m.op('mapa.desfazer'));
  assert.notEqual((await tokenDe(m, capanga)).nome, 'Sentinela');
  assert.equal((await tokenDe(m, capanga)).escondido, false);
});

test('desfazer: parede, luz, tile, nota e desenho voltam, e cada um recebe só a lista que mudou', async t => {
  const { m, ana, cena } = await mesaPronta(t);
  const midia = (await m.pedir('/api/mesa/midia', { method: 'POST', body: png, type: 'image/png' })).json.midia;
  const { paredes: [parede, outra] } = certo(await m.op('parede.criar', { cena, paredes: [{ c: [600, 0, 600, 400], porta: 1 }, { c: [600, 400, 600, 800] }] }));
  const { luz } = certo(await m.op('luz.criar', { cena, x: 300, y: 300, claro: 4, penumbra: 8 }));
  const { tile } = certo(await m.op('tile.criar', { cena, midia, x: 100, y: 100, largura: 200, altura: 200 }));
  const { tile: frente } = certo(await m.op('tile.criar', { cena, midia, x: 150, y: 150, largura: 200, altura: 200 }));
  const { nota } = certo(await m.op('nota.criar', { cena, x: 400, y: 400, titulo: 'Bilhete', mostrar: 'sempre' }));
  const { desenho } = certo(await m.op('desenho.criar', { cena, desenho: { tipo: 'circulo', x: 500, y: 500, dist: 200 } }));
  const foto = async () => { const { paredes, luzes, tiles, notas, desenhos } = await cenaDe(m); return JSON.stringify({ paredes, luzes, tiles, notas, desenhos }); };
  const inicio = await foto();
  const tela = await m.ouvir(ana.cookie);
  for (const [tipo, corpo, evento] of [
    ['parede.apagar', { cena, paredes: [parede, outra] }, 'paredes'], ['parede.editar', { parede, estado: 2 }, 'paredes'], ['luz.editar', { luz, x: 900 }, 'luzes'], ['luz.apagar', { luz }, 'luzes'],
    ['tile.editar', { tile, x: 900 }, 'tiles'], ['tile.editar', { tile, ordem: 'frente' }, 'tiles'], ['tile.apagar', { tile: frente }, 'tiles'],
    ['nota.editar', { nota, titulo: 'Outro', x: 700 }, 'notas'], ['nota.apagar', { nota }, 'notas'], ['desenho.apagar', { desenho }, 'desenhos']
  ]) {
    certo(await m.op(tipo, corpo));
    assert.notEqual(await foto(), inicio, tipo);
    tela.limpar();
    certo(await m.op('mapa.desfazer'));
    assert.equal(await foto(), inicio, `${tipo}: volta como estava`);
    assert.ok(await tela.esperar(item => item.evento.startsWith(evento)), `${tipo}: a tela do jogador recebe ${evento}`);
    assert.ok(!tela.eventos.some(item => item.evento === 'cena'), `${tipo}: sem mandar a cena inteira`);
  }
  // Pôr também se desfaz, e a pilha anda para trás até o começo.
  for (const texto of [/pôr 1 desenho/, /pôr 1 nota/, /pôr 1 tile/, /pôr 1 tile/, /pôr 1 luz/, /pôr 2 paredes/]) assert.match(certo(await m.op('mapa.desfazer')).texto, texto);
  const { paredes, luzes, tiles, notas, desenhos } = await cenaDe(m);
  assert.deepEqual([paredes, luzes, tiles, notas, desenhos], [[], [], [], [], []]);
});

test('desfazer: o que outra pessoa mudou depois fica, e o jogador só volta por onde pode andar', async t => {
  const { m, ana, cena, jax, capanga } = await mesaPronta(t);
  certo(await m.op('token.mover', { token: jax, x: 350, y: 150 }));
  certo(await m.op('token.mover', { token: jax, x: 450, y: 150 }, ana.cookie));
  recusado(await m.op('mapa.desfazer'), 409, /mudou de novo depois/);
  assert.deepEqual(await lugar(m, jax), [450, 150]);
  assert.match(certo(await m.op('mapa.desfazer', {}, ana.cookie)).texto, /mover/);
  assert.deepEqual(await lugar(m, jax), [350, 150]);
  certo(await m.op('token.mover', { token: jax, x: 350, y: 450 }, ana.cookie));
  certo(await m.op('parede.criar', { cena, paredes: [{ c: [0, 300, 2000, 300] }] }));
  recusado(await m.op('mapa.desfazer', {}, ana.cookie), 409, /parede/);
  // Os metros do turno voltam também.
  certo(await m.op('tokens.combate', { tokens: [capanga] }));
  certo(await m.op('token.mover', { token: capanga, x: 950, y: 950 }));
  certo(await m.op('mapa.desfazer'));
  assert.deepEqual(await lugar(m, capanga), [950, 750]);
  // De outra cena, nada: o mestre não desfaz sem ver.
  const outra = certo(await m.op('cena.criar', { nome: 'Telhado' })).cena;
  certo(await m.op('cena.ativar', { cena: outra }));
  recusado(await m.op('mapa.desfazer'), 409, /Nada para desfazer/);
});

test('copiar e colar: o NPC como está, com o número seguinte; o personagem não se copia', async t => {
  const { m, ana, cena, jax, capanga, emboscada } = await mesaPronta(t);
  const base = (await tokenDe(m, capanga)).nome;
  certo(await m.op('token.editar', { token: capanga, hp: { atual: 7 } }));
  certo(await m.op('token.condicao', { token: capanga, condicao: 'sangrando', ligada: true }));
  recusado(await m.op('tokens.colar', { cena, tokens: [{ token: capanga, x: 50, y: 50 }] }, ana.cookie), 403);
  const { tokens: [copia] } = certo(await m.op('tokens.colar', { cena, tokens: [{ token: capanga, x: 550, y: 650 }, { token: jax, x: 650, y: 650 }] }));
  const nova = await tokenDe(m, copia);
  assert.deepEqual([nova.nome, nova.x, nova.y, nova.hp.atual, nova.condicoes], [`${base} 3`, 550, 650, 7, ['sangrando']]);
  recusado(await m.op('tokens.colar', { cena, tokens: [{ token: jax, x: 650, y: 650 }] }), 400, /personagem/);
  // Apagado o 2, o próximo é o 4: nenhum nome repete.
  certo(await m.op('tokens.apagar', { tokens: [emboscada] }));
  const { token: quarto } = certo(await m.op('token.criar', { cena, npc: 'mooks:0', x: 50, y: 50 }));
  assert.equal((await tokenDe(m, quarto)).nome, `${base} 4`);
  assert.deepEqual([nomeNumerado([], 'Guarda'), nomeNumerado([{ nome: 'Guarda' }], 'Guarda'), nomeNumerado([{ nome: 'Guarda 7' }, { nome: 'Guarda-costas' }], 'Guarda')], ['Guarda', 'Guarda 2', 'Guarda 8']);
  certo(await m.op('mapa.desfazer'));
  certo(await m.op('mapa.desfazer'));
  assert.match(certo(await m.op('mapa.desfazer')).texto, new RegExp(`pôr ${base} 3`));
  assert.equal(await tokenDe(m, copia), undefined);
});

test('as condições: o mestre liga à mão, todos que veem o token veem, e a do escondido não sai do servidor', async t => {
  const { m, ana, bruno, jax, capanga, emboscada } = await mesaPronta(t);
  recusado(await m.op('token.condicao', { token: jax, condicao: 'invisivel', ligada: true }, ana.cookie), 403);
  recusado(await m.op('token.condicao', { token: jax, condicao: 'mortal', ligada: true }), 400);
  recusado(await m.op('token.condicao', { token: jax, condicao: 'constructor', ligada: true }), 400);
  const telas = [await m.ouvir(ana.cookie), await m.ouvir(bruno.cookie)];
  certo(await m.op('token.condicao', { tokens: [capanga, emboscada], condicao: 'emChamas', ligada: true }));
  certo(await m.op('token.condicao', { tokens: [capanga, emboscada], condicao: 'cego' }));
  for (const tela of telas) {
    const chegou = await tela.esperar(item => item.evento === 'token' && item.data.id === capanga && item.data.condicoes.length === 2);
    assert.deepEqual(chegou.data.condicoes, ['cego', 'emChamas'], 'na ordem da lista');
    assert.ok(!JSON.stringify(tela.eventos).includes(emboscada));
  }
  for (const { cookie } of [ana, bruno]) assert.ok(!(await m.pedir('/api/mesa/estado', { cookie })).text.includes(emboscada));
  // As que a regra já dá saem do token; morto, caído e inconsciente usam a operação da luta.
  certo(await m.op('token.condicao', { tokens: [capanga], condicao: 'caido', ligada: true }));
  certo(await m.op('token.condicao', { tokens: [capanga], condicao: 'cego' }));
  certo(await m.op('token.editar', { token: capanga, hp: { atual: 0 } }));
  const visto = await tokenDe(m, capanga, ana.cookie);
  assert.deepEqual([visto.caido, visto.condicoes], [true, ['emChamas']]);
  assert.deepEqual(MC.doToken(visto).map(item => item.nome), ['Mortalmente Ferido', 'Caído', 'Em chamas']);
  assert.deepEqual(MC.doToken({ morto: true, estado: 'Mortalmente Ferido', agarrao: { papel: 'agarrado' }, suprimido: true, condicoes: ['nada', 'surdo', 'surdo'] }).map(item => item.id), ['morto', 'agarrado', 'suprimido', 'surdo']);
});

test('a trava e a pausa: o jogador não move nem abre porta; o mestre, sim', async t => {
  const { m, ana, bruno, cena, jax } = await mesaPronta(t);
  const { paredes: [porta] } = certo(await m.op('parede.criar', { cena, paredes: [{ c: [1900, 0, 1900, 100], porta: 1 }] }));
  certo(await m.op('tokens.editar', { tokens: [jax], travado: true }));
  assert.equal((await tokenDe(m, jax, ana.cookie)).travado, true);
  const visto = await tokenDe(m, jax, bruno.cookie);
  assert.ok(visto && visto.travado === undefined, 'a trava do token dos outros não vai');
  for (const [tipo, corpo] of [['token.mover', { token: jax, x: 250, y: 250 }], ['tokens.mover', { tokens: [{ token: jax, x: 250, y: 250 }] }]]) recusado(await m.op(tipo, corpo, ana.cookie), 409, /travado/);
  certo(await m.op('token.mover', { token: jax, x: 250, y: 250 }));
  certo(await m.op('tokens.editar', { tokens: [jax], travado: false }));
  certo(await m.op('token.mover', { token: jax, x: 350, y: 250 }, ana.cookie));
  recusado(await m.op('jogo.pausa', {}, ana.cookie), 403);
  const tela = await m.ouvir(ana.cookie);
  assert.equal(tela.estado.pausa, false);
  assert.equal(certo(await m.op('jogo.pausa')).pausado, true);
  assert.ok(await tela.esperar(item => item.evento === 'pausa' && item.data.pausado));
  for (const [tipo, corpo] of [['token.mover', { token: jax, x: 250, y: 250 }], ['tokens.mover', { tokens: [{ token: jax, x: 250, y: 250 }] }], ['porta', { parede: porta }], ['mapa.desfazer', {}]]) recusado(await m.op(tipo, corpo, ana.cookie), 409, /pausa/);
  certo(await m.op('token.mover', { token: jax, x: 450, y: 250 }));
  certo(await m.op('porta', { parede: porta }));
  assert.equal(certo(await m.op('jogo.pausa')).pausado, false);
  certo(await m.op('token.mover', { token: jax, x: 350, y: 250 }, ana.cookie));
});

test('as cenas: a ordem, as fixadas e a miniatura, que vale até o mapa trocar', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const enviar = async cor => (await m.pedir('/api/mesa/midia', { method: 'POST', body: Buffer.concat([png, Buffer.from(cor)]), type: 'image/png' })).json.midia;
  const [mapa, outro, pequena] = [await enviar('mapa'), await enviar('outro'), await enviar('pequena')];
  const ids = [];
  for (const nome of ['Beco', 'Telhado', 'Porão']) ids.push(certo(await m.op('cena.criar', { nome, imagem: mapa })).cena);
  const lista = async () => (await m.pedir('/api/mesa/estado')).json.cenas;
  certo(await m.op('cenas.ordem', { cenas: [ids[2], ids[0]] }));
  assert.deepEqual((await lista()).map(cena => cena.nome), ['Porão', 'Beco', 'Telhado']);
  certo(await m.op('cena.fixar', { cena: ids[0] }));
  certo(await m.op('cena.miniatura', { cena: ids[0], midia: pequena }));
  const beco = async () => (await lista()).find(cena => cena.id === ids[0]);
  assert.deepEqual([(await beco()).fixada, (await beco()).miniatura.includes(pequena)], [true, true]);
  certo(await m.op('cena.editar', { cena: ids[0], imagem: outro }));
  assert.equal((await beco()).miniatura, undefined);
  for (const [tipo, corpo] of [['cenas.ordem', { cenas: ids }], ['cena.fixar', { cena: ids[0] }], ['cena.miniatura', { cena: ids[0], midia: pequena }]]) recusado(await m.op(tipo, corpo, ana.cookie), 403);
  assert.equal((await m.pedir('/api/mesa/estado', { cookie: ana.cookie })).json.cenas, undefined, 'o jogador não recebe a lista');
});

test('as pastas das cenas: criar numa pasta, mover, renomear e desfazer a pasta; o jogador não pode nem recebe', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const lista = async () => (await m.pedir('/api/mesa/estado')).json.cenas;
  const pastaDe = async id => (await lista()).find(cena => cena.id === id).pasta;
  const beco = certo(await m.op('cena.criar', { nome: 'Beco', pasta: '  Sessão 3  ' })).cena;
  const telhado = certo(await m.op('cena.criar', { nome: 'Telhado' })).cena;
  const porao = certo(await m.op('cena.criar', { nome: 'Porão', pasta: 'Sessão 3' })).cena;
  assert.deepEqual([await pastaDe(beco), await pastaDe(telhado), await pastaDe(porao)], ['Sessão 3', undefined, 'Sessão 3'], 'a pasta limpa, e a cena sem pasta não leva o campo');
  certo(await m.op('cena.pasta', { cena: telhado, pasta: 'Sessão 3' }));
  assert.equal(await pastaDe(telhado), 'Sessão 3');
  certo(await m.op('cena.pasta', { cena: telhado, pasta: '' }));
  assert.equal(await pastaDe(telhado), undefined, 'vazio tira da pasta');
  assert.equal(certo(await m.op('cenas.pasta', { de: 'Sessão 3', para: 'Sessão 4' })).cenas, 2);
  assert.deepEqual([await pastaDe(beco), await pastaDe(porao), await pastaDe(telhado)], ['Sessão 4', 'Sessão 4', undefined], 'renomear leva as cenas da pasta, e só elas');
  recusado(await m.op('cenas.pasta', { de: 'Sessão 3', para: 'X' }), 404);
  certo(await m.op('cenas.pasta', { de: 'Sessão 4', para: '' }));
  assert.deepEqual([await pastaDe(beco), await pastaDe(porao)], [undefined, undefined], 'desfazer a pasta: as cenas ficam soltas');
  // A cena importada de novo do Foundry (substituir) fica na pasta em que o mestre a pôs.
  const doFoundry = { nome: 'Cais', largura: 1000, altura: 1000, origem: { mundo: 'teste', id: 'cais' } };
  const cais = certo(await m.op('cena.importar', { cena: doFoundry })).cena;
  certo(await m.op('cena.pasta', { cena: cais, pasta: 'Do Foundry' }));
  assert.equal(certo(await m.op('cena.importar', { cena: { ...doFoundry, nome: 'Cais 2' }, substituir: true })).cena, cais);
  assert.equal(await pastaDe(cais), 'Do Foundry', 'importar de novo não tira da pasta');
  for (const [tipo, corpo] of [['cena.pasta', { cena: beco, pasta: 'X' }], ['cenas.pasta', { de: 'X', para: 'Y' }]]) recusado(await m.op(tipo, corpo, ana.cookie), 403);
  assert.equal((await m.pedir('/api/mesa/estado', { cookie: ana.cookie })).json.cenas, undefined, 'o jogador não recebe a lista');
});

test('desfazer e colar não mexem nos itens do chão: nada se dobra', async t => {
  const { m, cena, capanga } = await mesaPronta(t);
  const chao = async () => (await m.pedir('/api/mesa/estado')).json.itensNoChao.flatMap(monte => monte.itens.map(item => item.id)).sort();
  certo(await m.op('itens.saquear', { token: capanga }));
  const antes = await chao();
  assert.ok(antes.length >= 1);
  // A cópia de quem já foi saqueado também já foi: as armas não caem duas vezes.
  const { tokens: [copia] } = certo(await m.op('tokens.colar', { cena, tokens: [{ token: capanga, x: 550, y: 550 }] }));
  recusado(await m.op('itens.saquear', { token: copia }), 409);
  certo(await m.op('tokens.apagar', { tokens: [capanga] }));
  certo(await m.op('mapa.desfazer'));
  recusado(await m.op('itens.saquear', { token: capanga }), 409);
  certo(await m.op('mapa.desfazer'));
  assert.equal(await tokenDe(m, copia), undefined);
  assert.deepEqual(await chao(), antes, 'o chão continua igual');
  // O saque não entra na pilha do desfazer do mapa.
  const pilha = [];
  for (;;) { const resposta = await m.op('mapa.desfazer'); if (resposta.status !== 200) break; pilha.push(resposta.json.resultado.texto); }
  assert.ok(pilha.every(texto => !/saque|ite[mn]/i.test(texto)), pilha.join(' | '));
  assert.deepEqual(await chao(), antes);
});
