// Testes da cena na NET (M13, fase 4; a onda 3 do bloco 2): as regras puras (mesa-net.js) e, pela API, os nós de controle
// ligados às portas, às luzes e aos tokens, o arquivo do Eye-Dee no diário, o Scanner e o Virus com a DV do mestre.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const N = require('./mesa-net');
const { montar } = require('./teste-ajuda');

const linha = (andar, tipo, extra = {}) => ({ andar, ramo: 'a', tipo, ...extra });

// ---------------- As regras puras ----------------
const cenaDeTeste = () => ({
  paredes: [{ id: 'w1', c: [0, 0, 100, 0], porta: 0 }, { id: 'p1', c: [100, 200, 300, 200], porta: 1, estado: 0 }, { id: 'p2', c: [0, 50, 0, 150], porta: 2, estado: 2 }],
  luzes: [{ id: 'l1', x: 400.4, y: 99.6 }],
  tokens: [{ id: 't1', tipo: 'pj', nome: 'Nyx', dono: 'bruno' }, { id: 't2', tipo: 'npc', nome: 'Torreta' }, { id: 't3', tipo: 'npc', nome: 'Drone', dono: 'ana' }]
});
const arqDeTeste = () => N.lerArquitetura({ id: 'a1', nome: 'Teste', andares: N.limparAndares([linha(1, 'controle', { dv: 6, descricao: 'Portas' }), linha(2, 'senha', { dv: 6 }), linha(2, 'controle', { dv: 8, nome: 'Câmeras' })]) });

test('o que a cena tem para ligar, os nós de controle e as ligações conferidas', () => {
  const scene = cenaDeTeste();
  assert.deepEqual(N.objetosDaCena(scene), {
    porta: [{ id: 'p1', nome: 'Porta 1 (200, 200)' }, { id: 'p2', nome: 'Porta 2 (0, 100)' }],
    luz: [{ id: 'l1', nome: 'Luz 1 (400, 100)' }],
    token: [{ id: 't2', nome: 'Torreta' }, { id: 't3', nome: 'Drone' }]
  }, 'a parede sem porta e o personagem do jogador ficam de fora');
  const arq = arqDeTeste();
  assert.deepEqual(N.controlesDe(arq), [
    { chave: '1a.0', andar: 1, ramo: 'a', dv: 6, nome: '', descricao: 'Portas' },
    { chave: '2a.1', andar: 2, ramo: 'a', dv: 8, nome: 'Câmeras', descricao: '' }
  ]);
  const pedidas = [
    { controle: '1a.0', tipo: 'porta', id: 'p1' }, { controle: '1a.0', tipo: 'porta', id: 'p1' }, { controle: '2a.0', tipo: 'porta', id: 'p1' },
    { controle: '1a.0', tipo: 'porta', id: 'w1' }, { controle: '1a.0', tipo: 'token', id: 't1' }, { controle: '1a.0', tipo: 'som', id: 'l1' },
    { controle: '2a.1', tipo: 'luz', id: 'l1' }, { controle: '1a.0', tipo: 'token', id: 't2' }, null
  ];
  assert.deepEqual(N.limparLigacoes(pedidas, arq, scene), [{ controle: '1a.0', tipo: 'porta', id: 'p1' }, { controle: '2a.1', tipo: 'luz', id: 'l1' }, { controle: '1a.0', tipo: 'token', id: 't2' }],
    'sem repetir, sem a senha, sem a parede, sem o jogador e sem o som');
  assert.equal(N.limparLigacoes('nada', arq, scene).length, 0);
  const muitas = scene.luzes.concat(Array.from({ length: 70 }, (_, i) => ({ id: `x${i}`, x: i, y: 0 })));
  assert.equal(N.limparLigacoes(muitas.map(luz => ({ controle: '1a.0', tipo: 'luz', id: luz.id })), arq, { ...scene, luzes: muitas }).length, N.MAX_LIGACOES);
  const ponto = { ligacoes: N.limparLigacoes(pedidas, arq, scene) };
  assert.deepEqual(N.ligacoesDo(ponto, '1a.0').map(item => item.id), ['p1', 't2']);
  assert.deepEqual(N.ligacoesDo({}, '1a.0'), []);
});

test('o comando: a porta abre e tranca, a luz desliga, o token muda de dono e volta', () => {
  const scene = cenaDeTeste();
  const est = { assumidos: [] };
  const corredor = { token: 't1', nome: 'Nyx', dono: 'bruno' };
  const porta = { controle: '1a.0', tipo: 'porta', id: 'p1' };
  assert.deepEqual(N.situacaoDaLigacao(scene, porta, est), { texto: 'fechada', acoes: [['abrir', 'Abrir'], ['trancar', 'Trancar']] });
  assert.deepEqual(N.acionarLigacao(scene, porta, 'abrir', est, corredor), { texto: 'Porta 1 (200, 200): aberta' });
  assert.equal(scene.paredes[1].estado, 1);
  assert.deepEqual(N.situacaoDaLigacao(scene, porta, est).acoes, [['fechar', 'Fechar'], ['trancar', 'Trancar']]);
  assert.deepEqual(N.acionarLigacao(scene, porta, 'trancar', est, corredor), { texto: 'Porta 1 (200, 200): trancada' });
  assert.deepEqual(N.situacaoDaLigacao(scene, porta, est), { texto: 'trancada', acoes: [['abrir', 'Abrir'], ['fechar', 'Fechar']] });
  assert.deepEqual(N.acionarLigacao(scene, porta, 'ligar', est, corredor), { erro: 'Comando de porta desconhecido.' });
  assert.equal(scene.paredes[1].estado, 2);
  const luz = { controle: '1a.0', tipo: 'luz', id: 'l1' };
  assert.deepEqual(N.situacaoDaLigacao(scene, luz, est), { texto: 'ligada', acoes: [['desligar', 'Desligar']] });
  assert.deepEqual(N.acionarLigacao(scene, luz, 'desligar', est, corredor), { texto: 'Luz 1 (400, 100): desligada' });
  assert.deepEqual(N.situacaoDaLigacao(scene, luz, est), { texto: 'desligada', acoes: [['ligar', 'Ligar']] });
  assert.deepEqual(N.acionarLigacao(scene, luz, 'abrir', est, corredor), { erro: 'Comando de luz desconhecido.' });
  assert.deepEqual(N.acionarLigacao(scene, luz, 'ligar', est, corredor), { texto: 'Luz 1 (400, 100): ligada' });
  assert.equal(scene.luzes[0].escondido, false);
  // O token: assumir passa ao dono do netrunner; devolver volta ao de antes (sem dono, fica sem).
  const torreta = { controle: '1a.0', tipo: 'token', id: 't2' };
  const drone = { controle: '1a.0', tipo: 'token', id: 't3' };
  assert.deepEqual(N.situacaoDaLigacao(scene, torreta, est), { texto: 'com o dono de sempre', acoes: [['assumir', 'Assumir']] });
  assert.deepEqual(N.acionarLigacao(scene, torreta, 'devolver', est, corredor), { erro: 'Torreta não está sob controle.' });
  assert.deepEqual(N.acionarLigacao(scene, torreta, 'assumir', est, corredor), { texto: 'Torreta: sob controle de Nyx' });
  assert.deepEqual(N.acionarLigacao(scene, torreta, 'assumir', est, corredor), { erro: 'Torreta já está sob controle.' });
  assert.equal(scene.tokens[1].dono, 'bruno');
  assert.deepEqual(N.situacaoDaLigacao(scene, torreta, est), { texto: 'sob controle do netrunner', acoes: [['devolver', 'Devolver']] });
  N.acionarLigacao(scene, drone, 'assumir', est, corredor);
  assert.deepEqual(est.assumidos, [{ token: 't2', corredor: 't1', antes: null }, { token: 't3', corredor: 't1', antes: 'ana' }]);
  assert.deepEqual(N.acionarLigacao(scene, drone, 'devolver', est, corredor), { texto: 'Drone: devolvido' });
  assert.equal(scene.tokens[2].dono, 'ana');
  assert.equal(N.devolverAssumidos(scene, est, item => item.corredor === 'outro'), 0);
  assert.equal(scene.tokens[1].dono, 'bruno', 'o filtro segura os de outro netrunner');
  assert.equal(N.devolverAssumidos(scene, est), 1);
  assert.equal('dono' in scene.tokens[1], false);
  assert.deepEqual(est.assumidos, []);
  assert.deepEqual(N.acionarLigacao(scene, torreta, 'girar', est, corredor), { erro: 'Comando de token desconhecido.' });
  // O NPC do mestre conectado (sem dono): o token fica do mestre.
  N.acionarLigacao(scene, torreta, 'assumir', est, { token: 'n1', nome: 'Rato', dono: null });
  assert.equal('dono' in scene.tokens[1], false);
  // O objeto que saiu da cena.
  const sumiu = { controle: '1a.0', tipo: 'luz', id: 'l9' };
  assert.deepEqual(N.situacaoDaLigacao(scene, sumiu, est), { texto: 'não está mais na cena', acoes: [] });
  assert.deepEqual(N.acionarLigacao(scene, sumiu, 'ligar', est, corredor), { erro: 'Este objeto não está mais na cena.' });
  assert.equal(N.nomeDaLigacao(scene, sumiu), 'Luz (saiu da cena)');
  assert.equal(N.nomeDaLigacao(scene, { tipo: 'som', id: 'x' }), 'Objeto (saiu da cena)');
});

test('o Scanner acha até o resultado × 10 m, o oculto só acima da DV dele; o Virus contra a DV do mestre', () => {
  const pontos = [{ nome: 'Longe', longe: 130 }, { nome: 'Perto', longe: 4 }, { nome: 'Oculto', longe: 20, oculto: true, dvScanner: 12 }, { nome: 'Oculto fácil', longe: 30, oculto: true }];
  assert.equal(N.RAIO_DO_SCANNER, 10);
  assert.deepEqual(N.achadosDoScanner(pontos, 12).map(item => item.nome), ['Perto', 'Oculto fácil'], 'o 12 não passa da DV 12; o sem DV é 10');
  assert.deepEqual(N.achadosDoScanner(pontos, 13).map(item => item.nome), ['Perto', 'Longe', 'Oculto', 'Oculto fácil'].sort((a, b) => pontos.find(p => p.nome === a).longe - pontos.find(p => p.nome === b).longe));
  assert.deepEqual(N.achadosDoScanner(pontos, 0), []);
  assert.deepEqual(N.achadosDoScanner([{ nome: 'Na borda', longe: 50 }], 5).length, 1, 'a borda conta');
  // O Virus: a DV do mestre; sem ela, a da arquitetura.
  const arq = N.lerArquitetura({ id: 'a', nome: 'T', dv: 6, andares: N.limparAndares([linha(1, 'arquivo', { dv: 6 })]) });
  const corredor = { nome: 'Nyx' };
  assert.deepEqual(N.resolverHabilidade(arq, {}, corredor, { chave: 'virus', total: 11, texto: 'Apagar', dvVirus: 12 }), { texto: 'Virus (11 contra DV 12): o vírus não pegou.', tipo: 'falha' });
  assert.deepEqual(N.resolverHabilidade(arq, {}, corredor, { chave: 'virus', total: 13, texto: 'Apagar', dvVirus: 12 }), { texto: 'Virus (13 contra DV 12): Nyx deixou um vírus (“Apagar”); DV 13 para tirá-lo.', tipo: 'ok' });
  assert.equal(N.resolverHabilidade(arq, {}, corredor, { chave: 'virus', total: 12, dvVirus: 12 }).tipo, 'falha', 'o empate não passa');
  assert.equal(N.resolverHabilidade(arq, {}, corredor, { chave: 'virus', total: 7 }).texto, 'Virus (7 contra DV 6): Nyx deixou um vírus; DV 7 para tirá-lo.');
  assert.deepEqual([N.dvDoVirus(1), N.dvDoVirus(40), N.dvDoVirus('x'), N.dvDoVirus(12.4)], [2, 30, 10, 12]);
  assert.deepEqual([N.acoesDoVirus(0), N.acoesDoVirus(20), N.acoesDoVirus(undefined), N.acoesDoVirus(2)], [1, 10, 1, 2]);
  assert.equal(N.EXEMPLOS_DE_VIRUS.length, 5);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'system-rules.js'), 'utf8'), /'Virus', 'Ações NET definidas pelo mestre', 'contra a DV do mestre'/);
});

// ---------------- Pela API ----------------
const fichaDaNyx = {
  nome: 'Iris "Nyx" Tanaka', role: 'netrunner', rankRole: 6, stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, LUCK: 4 },
  resultado: { stats: { REF: 6, INT: 8, DEX: 5, MOVE: 5, LUCK: 4 }, derivados: { hp: 40 }, pericias: [], itens: [{ uid: 'd1', id: 'core_gear:cyberdeck', nome: 'Cyberdeck', uso: 'equipado' }] }
};
const fichaDoJax = { nome: 'Jax', role: 'solo', stats: { REF: 8 }, resultado: { stats: { REF: 8 }, derivados: { hp: 45 }, pericias: [] } };
const NYX = 'Iris "Nyx" Tanaka';

async function mesa(t, andares, { ponto: extraDoPonto = {} } = {}) {
  const m = await montar(t, {});
  const bruno = await m.jogador('Bruno', fichaDaNyx);
  const ana = await m.jogador('Ana', fichaDoJax);
  const arq = (await m.op('arquitetura.salvar', { arquitetura: { nome: 'Teste', andares } })).json.resultado.id;
  const cena = (await m.op('cena.criar', { nome: 'Prédio', largura: 6000, altura: 1000, grade: { tamanho: 100 } })).json.resultado.cena;
  const nyx = (await m.op('token.criar', { cena, personagem: bruno.personagem.id, x: 150, y: 150 })).json.resultado.token;
  const jax = (await m.op('token.criar', { cena, personagem: ana.personagem.id, x: 250, y: 150 })).json.resultado.token;
  await m.op('cena.ativar', { cena });
  const ponto = (await m.op('net.ponto.criar', { cena, x: 350, y: 150, ponto: { nome: 'Terminal', arquitetura: arq, reiniciar: false, ...extraDoPonto } })).json.resultado.ponto;
  const estado = async cookie => (await m.pedir('/api/mesa/estado', { cookie })).json;
  const run = async (cookie = null) => (await estado(cookie)).cena.net.find(item => item.ponto === ponto);
  const eu = async (cookie = bruno.cookie) => (await run(cookie)).corredores.find(c => c.token === nyx);
  const acao = (tipo, corpo = {}, cookie = bruno.cookie) => m.op(tipo, { ponto, token: nyx, ...corpo }, cookie);
  const log = async () => (await run()).log.map(item => item.texto).join(' | ');
  return { m, bruno, ana, arq, cena, nyx, jax, ponto, estado, run, eu, acao, log };
}

test('o mestre liga o nó de controle à porta, à luz e ao token; quem toma o nó comanda, e o token volta ao desconectar', async t => {
  const r = await mesa(t, [linha(1, 'controle', { dv: 6, nome: 'Segurança', descricao: 'A porta, a luz e a torreta.' }), linha(2, 'arquivo', { dv: 6 })]);
  await r.m.op('parede.criar', { cena: r.cena, paredes: [{ c: [500, 100, 500, 300], porta: 1 }, { c: [0, 500, 300, 500] }] });
  const porta = (await r.estado()).cena.paredes.find(parede => parede.porta === 1).id;
  const { luz } = (await r.m.op('luz.criar', { cena: r.cena, x: 600, y: 200, claro: 4, penumbra: 8 })).json.resultado;
  const torreta = (await r.m.op('token.criar', { cena: r.cena, npc: 'lieutenants:0', x: 700, y: 200 })).json.resultado.token;
  // O mestre vê os nós de controle e o que a cena tem; o jogador, não.
  const doMestre = (await r.estado()).cena.pontosNet.find(item => item.id === r.ponto);
  assert.deepEqual(doMestre.controles, [{ chave: '1a.0', andar: 1, ramo: 'a', dv: 6, nome: 'Segurança', descricao: 'A porta, a luz e a torreta.' }]);
  assert.deepEqual(Object.keys(doMestre.objetos), ['porta', 'luz', 'token']);
  assert.deepEqual(doMestre.objetos.token.map(item => item.id), [torreta], 'os personagens dos jogadores ficam de fora');
  assert.equal((await r.estado(r.bruno.cookie)).cena.pontosNet[0].controles, undefined);
  const ligacoes = [{ controle: '1a.0', tipo: 'porta', id: porta }, { controle: '1a.0', tipo: 'luz', id: luz }, { controle: '1a.0', tipo: 'token', id: torreta }, { controle: '1a.0', tipo: 'token', id: r.nyx }];
  assert.equal((await r.m.op('net.ligacoes', { ponto: r.ponto, ligacoes }, r.bruno.cookie)).status, 403, 'só o mestre liga');
  assert.deepEqual((await r.m.op('net.ligacoes', { ponto: r.ponto, ligacoes })).json.resultado, { ligacoes: 3 });
  // O jogador: antes do Control, não comanda.
  await r.acao('net.conectar');
  await r.acao('net.mover', { destino: '1a' });
  assert.equal((await r.eu()).controles, undefined, 'sem o Control, a janela não mostra os comandos');
  assert.equal((await r.acao('net.acionar', { controle: '1a.0', indice: 0, acao: 'abrir' })).json.erro, 'Tome o nó de controle (Control) antes de comandar.');
  assert.equal((await r.acao('net.acionar', { controle: '2a.0', indice: 0, acao: 'abrir' })).json.erro, 'Este nó de controle não está no seu andar.');
  r.m.fila.push(2);
  await r.acao('net.habilidade', { habilidade: 'control' });
  assert.deepEqual((await r.eu()).controles, [{ chave: '1a.0', nome: 'Segurança', ligacoes: [
    { indice: 0, tipo: 'porta', nome: 'Porta 1 (500, 200)', texto: 'fechada', acoes: [['abrir', 'Abrir'], ['trancar', 'Trancar']] },
    { indice: 1, tipo: 'luz', nome: 'Luz 1 (600, 200)', texto: 'ligada', acoes: [['desligar', 'Desligar']] },
    { indice: 2, tipo: 'token', nome: (await r.estado()).cena.tokens.find(item => item.id === torreta).nome, texto: 'com o dono de sempre', acoes: [['assumir', 'Assumir']] }
  ] }]);
  assert.equal((await r.eu(r.ana.cookie).catch(() => 'fora')), 'fora', 'o outro jogador não vê o netrun');
  // A porta, a luz e o token. A porta chega ao vivo à tela de todos.
  const tela = await r.m.ouvir(r.ana.cookie);
  assert.equal((await r.acao('net.acionar', { controle: '1a.0', indice: 0, acao: 'abrir' })).status, 200);
  assert.ok(await tela.esperar(item => /^paredes/.test(item.evento) && JSON.stringify(item.data).includes(`"id":"${porta}"`) && /"estado":1/.test(JSON.stringify(item.data))), 'a porta aberta chega à outra tela');
  assert.equal((await r.estado(r.bruno.cookie)).cena.paredes.find(parede => parede.id === porta).estado, 1, 'a porta abriu para todos');
  assert.equal((await r.acao('net.acionar', { controle: '1a.0', indice: 1, acao: 'desligar' })).status, 200);
  assert.equal((await r.estado()).cena.luzes.find(item => item.id === luz).escondido, true);
  assert.equal((await r.acao('net.acionar', { controle: '1a.0', indice: 7, acao: 'abrir' })).json.erro, 'Este nó de controle não comanda isso.');
  assert.equal((await r.acao('net.acionar', { controle: '1a.0', indice: 2, acao: 'assumir' }, r.ana.cookie)).status, 403);
  assert.equal((await r.acao('net.acionar', { controle: '1a.0', indice: 2, acao: 'assumir' })).status, 200);
  const daTorreta = async cookie => (await r.estado(cookie)).cena.tokens.find(item => item.id === torreta);
  assert.equal((await daTorreta(r.bruno.cookie)).meu, true, 'a torreta passa ao jogador');
  assert.equal((await r.m.op('token.mover', { token: torreta, x: 800, y: 200 }, r.bruno.cookie)).status, 200, 'e ele move');
  assert.match(await r.log(), /Iris "Nyx" Tanaka pelo nó de controle: Porta 1 \(500, 200\): aberta\. \| .*Luz 1 \(600, 200\): desligada\. \| .*: sob controle de Iris "Nyx" Tanaka\./);
  // Em combate, 1 Ação NET por comando; o comando que não vale não gasta.
  r.m.fila.push(5, 5);
  await r.m.op('combate.iniciar', { tokens: [r.nyx, r.jax] });
  assert.match((await r.acao('net.acionar', { controle: '1a.0', indice: 2, acao: 'assumir' })).json.erro, /já está sob controle/);
  assert.equal((await r.eu()).acoes, 0);
  await r.acao('net.acionar', { controle: '1a.0', indice: 0, acao: 'trancar' });
  assert.equal((await r.eu()).acoes, 1);
  assert.equal((await r.estado()).cena.paredes.find(parede => parede.id === porta).estado, 2);
  await r.m.op('combate.encerrar');
  // Desconectar devolve a torreta.
  await r.acao('net.desconectar');
  assert.equal((await daTorreta(r.bruno.cookie)).meu, false, 'a torreta volta ao mestre');
  assert.match(await r.log(), /Os tokens que Iris "Nyx" Tanaka assumiu voltaram ao dono\./);
  // O mestre reinicia: o que estava assumido volta também.
  await r.acao('net.conectar');
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(2);
  await r.acao('net.habilidade', { habilidade: 'control' });
  await r.acao('net.acionar', { controle: '1a.0', indice: 2, acao: 'assumir' });
  await r.m.op('net.reiniciar', { ponto: r.ponto });
  assert.equal((await daTorreta(r.bruno.cookie)).meu, false);
  // A arquitetura editada: o netrun recomeça (no próximo conectar), e o token volta.
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(2);
  await r.acao('net.habilidade', { habilidade: 'control' });
  await r.acao('net.acionar', { controle: '1a.0', indice: 2, acao: 'assumir' });
  assert.equal((await daTorreta(r.bruno.cookie)).meu, true);
  const editada = await r.m.op('arquitetura.salvar', { id: r.arq, arquitetura: { nome: 'Teste', andares: [linha(1, 'controle', { dv: 7, nome: 'Segurança' }), linha(2, 'arquivo', { dv: 6 })] } });
  assert.equal(editada.status, 200, editada.text);
  await r.m.op('net.revelar', { ponto: r.ponto, tudo: true });
  assert.equal((await daTorreta(r.bruno.cookie)).meu, false, 'a arquitetura nova devolve o token');
  await r.acao('net.conectar');
  // E o ponto apagado.
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(2);
  await r.acao('net.habilidade', { habilidade: 'control' });
  await r.acao('net.acionar', { controle: '1a.0', indice: 2, acao: 'assumir' });
  assert.equal((await daTorreta(r.bruno.cookie)).meu, true);
  await r.m.op('net.ponto.apagar', { ponto: r.ponto });
  assert.equal((await daTorreta(r.bruno.cookie)).meu, false);
});

test('o Eye-Dee copia o arquivo para o diário do dono; de novo, a mesma entrada', async t => {
  const r = await mesa(t, [linha(1, 'arquivo', { dv: 6, nome: 'Agenda', descricao: 'Os contatos do fixer <b>&</b> o cofre.' })]);
  await r.acao('net.conectar');
  await r.acao('net.mover', { destino: '1a' });
  const telas = { bruno: await r.m.ouvir(r.bruno.cookie), ana: await r.m.ouvir(r.ana.cookie) };
  // A falha primeiro: 6 + 1 − 4 = 3 contra DV 6, nada no diário.
  r.m.fila.push(1, 4);
  assert.equal((await r.acao('net.habilidade', { habilidade: 'eyedee' })).json.resultado.ok, false);
  assert.equal((await r.estado()).diario.entradas.length, 0, 'a falha não copia');
  assert.doesNotMatch(await r.log(), /Copiado para o deck/);
  r.m.fila.push(2);
  const eyedee = await r.acao('net.habilidade', { habilidade: 'eyedee' });
  assert.equal(eyedee.status, 200, eyedee.text);
  // Abre na tela do dono, com o aviso da NET (não o do mestre); a outra jogadora não recebe.
  const aberto = await telas.bruno.esperar(item => item.evento === 'diario.abrir');
  assert.ok(aberto, 'o diário abre na tela do dono');
  assert.equal(aberto.data.aviso, 'Copiado para o deck');
  assert.equal(telas.ana.eventos.some(item => item.evento === 'diario.abrir'), false);
  const diario = async cookie => (await r.estado(cookie)).diario;
  const doBruno = await diario(r.bruno.cookie);
  assert.equal(doBruno.entradas.length, 1);
  const entrada = doBruno.entradas[0];
  assert.equal(entrada.nome, 'Arquivo: Teste · andar 1');
  assert.equal(aberto.data.entrada, entrada.id);
  const completa = (await diario(null)).entradas.find(item => item.id === entrada.id);
  assert.deepEqual([completa.pasta, completa.mostrar], ['Arquivos da NET', [r.bruno.conta.id]]);
  const lida = (await r.m.op('diario.ler', { entrada: entrada.id }, r.bruno.cookie)).json.resultado;
  assert.equal(lida.paginas[0].nome, 'Agenda');
  assert.match(lida.paginas[0].texto, /^<p>Os contatos do fixer &lt;b&gt;&amp;&lt;\/b&gt; o cofre\.<\/p><hr><p><i>Copiado por Iris &quot;Nyx&quot; Tanaka em Teste · andar 1 \(DV 6\), pelo ponto de acesso Terminal, em .+\.<\/i><\/p>$/);
  assert.equal((await diario(r.ana.cookie)).entradas.length, 0, 'o outro jogador não lê');
  assert.match(await r.log(), /Eye-Dee \(8 contra DV 6\): Iris "Nyx" Tanaka identificou o arquivo\. Agenda: Os contatos do fixer <b>&<\/b> o cofre\. Copiado para o deck \(diário “Arquivo: Teste · andar 1”\)\./);
  // O mestre reinicia e ela identifica de novo: a mesma entrada.
  await r.m.op('net.reiniciar', { ponto: r.ponto });
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(2);
  await r.acao('net.habilidade', { habilidade: 'eyedee' });
  assert.deepEqual((await diario(null)).entradas.map(item => item.id), [entrada.id]);
  // A falha não copia.
  await r.m.op('net.reiniciar', { ponto: r.ponto });
  await r.acao('net.mover', { destino: '1a' });
  r.m.fila.push(1, 4);
  await r.acao('net.habilidade', { habilidade: 'eyedee' });
  assert.equal((await diario(null)).entradas.length, 1);
});

test('o Scanner acha os pontos por perto, revela o oculto ao dono e fica entre ele e o mestre', async t => {
  const r = await mesa(t, [linha(1, 'arquivo', { dv: 6 })]);
  const oculto = (await r.m.op('net.ponto.criar', { cena: r.cena, x: 1150, y: 150, ponto: { nome: 'Cofre', arquitetura: r.arq, oculto: true, dvScanner: 10 } })).json.resultado.ponto;
  await r.m.op('net.ponto.criar', { cena: r.cena, x: 5950, y: 150, ponto: { nome: 'Longe', arquitetura: r.arq } });
  const pontosDoBruno = async () => (await r.estado(r.bruno.cookie)).cena.pontosNet.map(item => item.nome).sort();
  assert.deepEqual(await pontosDoBruno(), ['Longe', 'Terminal']);
  const scanner = (corpo = {}, cookie = r.bruno.cookie) => r.m.op('net.scanner', { token: r.nyx, ...corpo }, cookie);
  assert.equal((await scanner({}, r.ana.cookie)).status, 403);
  assert.equal((await r.m.op('net.scanner', { token: r.jax }, r.ana.cookie)).json.erro, 'Sem Interface (o Rank de Netrunner): só o Netrunner usa o Scanner.');
  const semInterface = (await r.m.op('npc.salvar', { npc: { nome: 'Capanga', hp: 8, stats: { REF: 5 } } })).json.resultado.id;
  const capanga = (await r.m.op('token.criar', { cena: r.cena, npc: semInterface, x: 450, y: 150 })).json.resultado.token;
  assert.equal((await r.m.op('net.scanner', { token: capanga })).json.erro, 'Sem Interface (o Rank de Netrunner): só o Netrunner usa o Scanner.', 'o NPC sem Interface também não');
  // O cyberdeck sem a Role de Netrunner (rank 0) também não.
  const dani = await r.m.jogador('Dani', { ...fichaDoJax, nome: 'Dani', resultado: { ...fichaDoJax.resultado, itens: fichaDaNyx.resultado.itens } });
  const daDani = (await r.m.op('token.criar', { cena: r.cena, personagem: dani.personagem.id, x: 250, y: 250 })).json.resultado.token;
  assert.equal((await r.estado(dani.cookie)).cena.tokens.find(item => item.id === daDani).netrunner.rank, 0, 'o deck sem a Role');
  assert.equal((await r.m.op('net.scanner', { token: daDani }, dani.cookie)).json.erro, 'Sem Interface (o Rank de Netrunner): só o Netrunner usa o Scanner.');
  // 6 + 2 = 8: até 80 m; o Cofre (20 m) é oculto com DV 10: não acha.
  r.m.fila.push(2);
  const fraco = await scanner();
  assert.equal(fraco.status, 200, fraco.text);
  assert.deepEqual(fraco.json.resultado, { total: 8, achados: ['Terminal'] });
  assert.deepEqual(await pontosDoBruno(), ['Longe', 'Terminal']);
  // 6 + 5 = 11 > 10: acha o Cofre, que passa a aparecer para o Bruno.
  r.m.fila.push(5);
  assert.deepEqual((await scanner()).json.resultado, { total: 11, achados: ['Terminal', 'Cofre'] });
  assert.deepEqual(await pontosDoBruno(), ['Cofre', 'Longe', 'Terminal']);
  assert.deepEqual((await r.estado()).cena.pontosNet.find(item => item.id === oculto).revelados.length, 1);
  const cartao = (await r.estado(r.bruno.cookie)).registro.at(-1);
  assert.equal(cartao.net.frase, 'Scanner (11, até 110 m): achou Terminal (4 m); Cofre (20 m, estava oculto).');
  assert.equal((await r.estado(r.ana.cookie)).registro.some(item => item.net && item.net.acao === 'scanner'), false, 'o outro jogador não vê o cartão');
  // Conectado, não.
  await r.acao('net.conectar');
  assert.equal((await scanner()).json.erro, 'O Scanner é usado fora da NET: desconecte antes.');
});

test('o Virus: o jogador pede, o mestre define a DV e as Ações NET, rola ou recusa', async t => {
  const r = await mesa(t, [linha(1, 'arquivo', { dv: 6 })]);
  await r.acao('net.conectar');
  await r.acao('net.mover', { destino: '1a' });
  assert.equal((await r.acao('net.habilidade', { habilidade: 'virus' })).json.erro, 'Escreva o que o vírus faz: o mestre define a DV e as Ações NET.');
  assert.deepEqual((await r.acao('net.habilidade', { habilidade: 'virus', texto: 'Trancar o cofre', mod: 1, sorte: 1 })).json.resultado, { esperando: true });
  assert.equal((await r.eu()).virus, 'Trancar o cofre');
  assert.equal((await r.eu(null)).virus, 'Trancar o cofre', 'o mestre vê o pedido');
  assert.match(await r.log(), /Iris "Nyx" Tanaka quer deixar um vírus: “Trancar o cofre” \(o mestre define a DV e as Ações NET\)\./);
  assert.equal((await r.acao('net.virus', { dv: 10 })).status, 403, 'só o mestre responde');
  const carla = await r.m.jogador('Carla', { ...fichaDaNyx, nome: 'Vex' });
  const vex = (await r.m.op('token.criar', { cena: r.cena, personagem: carla.personagem.id, x: 250, y: 250 })).json.resultado.token;
  assert.equal((await r.m.op('net.conectar', { ponto: r.ponto, token: vex }, carla.cookie)).status, 200);
  const daNyxPara = async cookie => (await r.run(cookie)).corredores.find(c => c.token === r.nyx);
  assert.ok(await daNyxPara(carla.cookie), 'a Vex vê a Nyx na arquitetura');
  assert.equal((await daNyxPara(carla.cookie)).virus, undefined, 'mas não o vírus que ela pediu');
  // Recusar tira o pedido.
  await r.acao('net.virus', { recusar: true }, null);
  assert.equal((await r.eu()).virus, undefined);
  assert.equal((await r.acao('net.virus', { dv: 10 }, null)).json.erro, `${NYX} não pediu vírus.`);
  // Em combate: as Ações NET dela contam (4 de 3 não dá; o pedido fica).
  r.m.fila.push(5, 5);
  await r.m.op('combate.iniciar', { tokens: [r.nyx, r.jax] });
  await r.acao('net.habilidade', { habilidade: 'virus', texto: 'Trancar o cofre', mod: 1, sorte: 1 });
  assert.equal((await r.acao('net.virus', { dv: 12, acoes: 4 }, null)).json.erro, 'Sem Ações NET neste turno (0 de 3).');
  assert.equal((await r.eu()).virus, 'Trancar o cofre');
  // 6 + 1 (mod) + 1 (Sorte) + 5 = 13 contra DV 12, 2 Ações NET.
  r.m.fila.push(5);
  const virus = await r.acao('net.virus', { dv: 12, acoes: 2 }, null);
  assert.equal(virus.status, 200, virus.text);
  assert.deepEqual(virus.json.resultado, { total: 13, ok: true });
  assert.equal((await r.estado(r.ana.cookie)).registro.at(-1).net.frase, `Virus (13 contra DV 12): ${NYX} deixou um vírus (“Trancar o cofre”); DV 13 para tirá-lo.`);
  assert.deepEqual([(await r.eu()).acoes, (await r.eu()).virus], [2, undefined]);
  assert.equal((await r.estado(r.bruno.cookie)).cena.tokens.find(item => item.id === r.nyx).sorte.atual, 3, 'a Sorte do pedido');
  // O mestre que conduz o netrunner, sem a DV, pede como o jogador; com a DV, rola na hora.
  await r.m.op('combate.encerrar');
  assert.deepEqual((await r.acao('net.habilidade', { habilidade: 'virus', texto: 'Apagar' }, null)).json.resultado, { esperando: true });
  await r.acao('net.virus', { recusar: true }, null);
  r.m.fila.push(2);
  assert.deepEqual((await r.acao('net.habilidade', { habilidade: 'virus', texto: 'Apagar', dv: 9 }, null)).json.resultado, { total: 8, ok: false });
});
