// A ficha viva (a mesa nova, parte 2): numa campanha com a mesa na wiki, a wiki é a dona da ficha (ficha-viva.js). Aqui, a
// regra pura: adotar as três origens, entregar a compra, mexer na grade, desfazer, passar pacotes e trocar. A API fica no
// ficha-viva-api.test.js. As fichas são inventadas, no formato do que o Foundry e o criador mandam.
const assert = require('node:assert/strict');
const test = require('node:test');
const jogo = require('../../personagem-jogo.js');
const { carregar, viva } = require('../../ficha-viva.js');
const F = require('../lib/fichas-de-exemplo.js');

const AGORA = '2026-12-16T12:00:00.000Z';
const copia = valor => structuredClone(valor);
const linha = (doc, nome) => doc.mesa.itens.find(item => item.nome === nome);
const lugar = item => `${item.grade.lugar} ${item.grade.x},${item.grade.y}`;
const adotado = async doc => { const V = await carregar(); V.adotar(doc, { agora: AGORA }); return { V, doc }; };
// Duas linhas no mesmo quadrado, ou fora do lugar, quebram a ficha: a conferência do sistema diz.
function conferirGrade(V, doc) {
  const itens = doc.mesa.itens.filter(item => item.grade);
  const antes = JSON.stringify(doc.mesa);
  V.acertar(doc.mesa, { costasAntes: V.nasCostas(doc.mesa) });
  assert.equal(JSON.stringify(doc.mesa), antes, 'a ficha gravada já está acertada');
  assert.ok(itens.every(item => doc.mesa.lugares.some(outro => outro.id === item.grade.lugar)), 'todo item está num lugar que existe');
}

test('adotar a ficha do Foundry 14: nada muda, e o que a mesa da wiki tinha por cima entra', async () => {
  const doc = F.doFoundry14();
  const antes = copia(doc);
  const { V } = await adotado(doc);
  assert.equal(doc.mesa.dona, 'wiki');
  assert.deepEqual(doc.mesa.adotada, { quando: AGORA, origem: 'foundry14' });
  assert.deepEqual(doc.mesa.lugares, antes.mesa.lugares);
  for (const campo of ['stats', 'hp', 'sp', 'sorte', 'humanidade', 'dinheiro', 'ip', 'reputacao', 'roles', 'pericias', 'lesoes']) assert.deepEqual(doc.mesa[campo], antes.mesa[campo], campo);
  assert.deepEqual(doc.mesa.itens.map(({ semLugar, ...item }) => item), antes.mesa.itens);
  conferirGrade(V, doc);
  // Adotar de novo não muda nada.
  const gravado = JSON.stringify(doc);
  assert.equal(V.adotar(doc), null);
  assert.equal(JSON.stringify(doc), gravado);

  // A mesa da wiki mexeu depois da última ficha do Foundry: vale o dela, e o doc.jogo some.
  const mexido = F.doFoundry14();
  jogo.gravar(mexido, { hp: 12, dinheiro: 70, armas: { 'foundry:pistola': { pente: 3 } }, itens: { 'foundry:faca': { uso: 'equipado' } }, sp: { corpo: 4 }, lesoes: ['Perna quebrada'] }, '2026-12-16T11:00:00.000Z');
  assert.ok(mexido.jogo);
  await adotado(mexido);
  assert.equal(mexido.jogo, undefined);
  assert.deepEqual([mexido.mesa.hp.atual, mexido.mesa.dinheiro, linha(mexido, 'Heavy Pistol').pente.atual, mexido.mesa.sp.corpo, linha(mexido, 'Kevlar').corpo], [12, 70, 3, 4, 4]);
  assert.equal(linha(mexido, 'Combat Knife').grade.lugar, 'corpo:maoSecundaria');
  assert.equal(mexido.mesa.stats.MOVE, antes.mesa.stats.MOVE - 4, 'a perna quebrada tira 4 do MOVE');
  // O doc.jogo velho (o Foundry mandou a ficha depois) não volta.
  const velho = F.doFoundry14();
  velho.jogo = { hp: { atual: 1 }, quando: '2026-12-01T00:00:00.000Z' };
  await adotado(velho);
  assert.deepEqual([velho.mesa.hp.atual, velho.jogo], [antes.mesa.hp.atual, undefined]);
});

test('adotar quem só tem a criação: a grade que o jogador arrumou, a arma carregada, o que está dentro e os números', async () => {
  const doc = F.daCriacao();
  const r = doc.resultado;
  const { V } = await adotado(doc);
  assert.equal(doc.mesa.adotada.origem, 'criacao');
  assert.deepEqual([doc.mesa.dinheiro, doc.mesa.hp, doc.mesa.humanidade, doc.mesa.ip], [420, { atual: 45, max: 45 }, { atual: 44, max: 58 }, 30]);
  // Cada entrada da criação tem a linha dela, e o id serve na API.
  for (const entrada of r.itens) assert.ok(doc.mesa.itens.some(item => item.uid === entrada.uid && /^[\w.-]{1,40}$/.test(item.id)), entrada.nome);
  const pistola = linha(doc, 'Heavy Pistol');
  assert.deepEqual([pistola.pente, pistola.municao], [{ atual: 8, max: 8 }, 'Heavy Pistol (Basic)']);
  // 50 balas menos as 8 do pente: o teto é 30 por pilha.
  assert.deepEqual(doc.mesa.itens.filter(item => item.nome === 'Heavy Pistol (Basic)').map(item => item.qtd), [30, 12]);
  assert.equal(pistola.carregada, doc.mesa.itens.find(item => item.nome === 'Heavy Pistol (Basic)').id);
  assert.equal(linha(doc, 'Sword').instaladoEm, linha(doc, 'Cyberdeck').id);
  assert.equal(linha(doc, 'Neural Link').instalado, true);
  assert.equal(linha(doc, 'Neural Link').grade, undefined, 'o cyberware instalado não ocupa lugar');
  // O que o jogador arrumou na grade da criação continua no mesmo quadrado.
  assert.equal(lugar(linha(doc, 'Agent')), 'bolsos 3,1');
  conferirGrade(V, doc);
  // A ficha de jogo lê os mesmos números de antes.
  const antes = jogo.ficha(F.daCriacao(), F.loja());
  const depois = jogo.ficha(doc, F.loja());
  for (const campo of ['stats', 'hp', 'sp', 'sorte', 'humanidade', 'dinheiro', 'ip']) assert.deepEqual(depois[campo], antes[campo], campo);
  assert.deepEqual(depois.armas[0].pente, { atual: 8, max: 8 });

  // As compras que a mesa da wiki tinha entregado (doc.jogo.compras) viram linhas, com o que mudou nelas.
  const comprou = F.daCriacao();
  jogo.gravar(comprou, { compras: [{ uid: 'pedido:p1:0', id: 'core_gear:agent', nome: 'Agent', qtd: 1, uso: '' }], dinheiro: 320, itens: { 'i:agente': { uso: 'guardado' } }, armas: { 'i:pistola': { pente: 2 } } }, AGORA);
  await adotado(comprou);
  assert.equal(comprou.mesa.itens.filter(item => item.nome === 'Agent').length, 2);
  assert.deepEqual([comprou.mesa.dinheiro, linha(comprou, 'Heavy Pistol').pente.atual, linha(comprou, 'Agent').uso], [320, 2, 'owned']);
  // Sem ficha nenhuma (criando), não há o que adotar.
  const vazio = { id: 'x', nome: 'Novo' };
  assert.equal((await carregar()).adotar(vazio), null);
  assert.deepEqual(vazio, { id: 'x', nome: 'Novo' });
});

test('adotar a criação: o programa vai no deck escolhido, o sem escolha no primeiro com slot livre, e o solto fica solto', async () => {
  const programa = (uid, extra = {}) => ({ uid, id: 'core_programs:sword', nome: 'Sword', qtd: 1, ...extra });
  const doc = { id: 'nyx', nome: 'Nyx', resultado: {
    stats: { INT: 8, BODY: 5 }, derivados: { hp: 40 }, pericias: [], dinheiro: { saldo: 0 },
    itens: [
      { uid: 'd1', id: 'core_gear:cyberdeck', nome: 'Cyberdeck', uso: 'equipado' }, { uid: 'd2', id: 'core_gear:cyberdeck', nome: 'Cyberdeck', uso: 'carregando' },
      ...[1, 2, 3, 4, 5].map(n => programa(`a${n}`)), programa('escolhido', { em: 'd1' }), programa('solto', { em: '' }),
      { uid: 'alcance', id: 'core_upgrades:range-upgrade', nome: 'Range Upgrade' }, programa('sobra'), { uid: 'mira', id: 'core_upgrades:sniping-scope', nome: 'Sniping Scope' }
    ]
  } };
  await adotado(doc);
  const de = uid => doc.mesa.itens.find(item => item.uid === uid);
  const onde = uid => (doc.mesa.itens.find(item => item.id === de(uid).instaladoEm) || {}).uid || '';
  assert.deepEqual(['a1', 'a5', 'escolhido', 'alcance', 'sobra', 'solto', 'mira'].map(uid => [uid, onde(uid)]),
    [['a1', 'd1'], ['a5', 'd1'], ['escolhido', 'd1'], ['alcance', 'd1'], ['sobra', 'd2'], ['solto', ''], ['mira', '']], 'os 7 slots do primeiro deck, contando o escolhido, e o resto no segundo');
});

test('adotar a ficha antiga do Foundry 12: nada some, o catálogo é achado pelo nome, e cada item ganha id e lugar', async () => {
  const doc = F.doFoundry12();
  const antes = copia(doc.mesa);
  const { V } = await adotado(doc);
  assert.equal(doc.mesa.adotada.origem, 'foundry12');
  assert.deepEqual(doc.mesa.itens.map(item => [item.nome, item.qtd]), antes.itens.map(item => [item.nome, item.qtd]));
  assert.deepEqual([doc.mesa.dinheiro, doc.mesa.hp, doc.mesa.stats], [antes.dinheiro, antes.hp, antes.stats]);
  assert.equal(linha(doc, 'Heavy Pistol').catalogo, 'core_weapons:heavy-pistol');
  assert.equal(linha(doc, 'Heavy Pistol').carregada, linha(doc, 'Heavy Pistol (Basic)').id);
  assert.equal(linha(doc, 'Heavy Pistol').grade.lugar, 'corpo:maoPrincipal');
  // O que o catálogo não conhece continua na lista, sem lugar na grade.
  assert.deepEqual([linha(doc, 'Amuleto da avó').semLugar, linha(doc, 'Amuleto da avó').grade], [true, undefined]);
  assert.equal(new Set(doc.mesa.itens.map(item => item.id)).size, doc.mesa.itens.length);
  conferirGrade(V, doc);
});

test('a chave volta para o Foundry: a ficha fica como está e deixa de ser da wiki', async () => {
  const { V, doc } = await adotado(F.doFoundry14());
  const itens = copia(doc.mesa.itens);
  assert.equal(V.soltar(doc), true);
  assert.equal(viva(doc), false);
  assert.deepEqual(doc.mesa.itens, itens);
  assert.equal(V.adotar(doc, { agora: AGORA }), 'foundry14', 'e vira da wiki de novo, sem mudar nada');
  assert.deepEqual(doc.mesa.itens, itens);
});

test('a compra: os itens no primeiro lugar livre, a arma carregada, o acessório dentro, a pilha dividida e o dinheiro', async () => {
  const { V, doc } = await adotado(F.doFoundry14());
  const naFicha = doc.mesa.itens.length;
  const pedido = { id: 'p1', total: 350, itens: [
    { uid: 'pedido:p1:0', id: 'core_weapons:heavy-pistol', nome: 'Pistola Pesada', qtd: 1, municao: 'pedido:p1:1' },
    { uid: 'pedido:p1:1', id: 'core_ammo:heavy-pistol-basic', nome: 'Munição', qtd: 40 },
    { uid: 'pedido:p1:2', id: 'core_upgrades:extended-magazine-heavy-pistol', nome: 'Carregador', qtd: 1, em: 'pedido:p1:0' }
  ] };
  const saiu = V.entregar(doc, pedido, AGORA);
  assert.equal(saiu.erro, undefined);
  assert.equal(doc.mesa.dinheiro, 1000 - 350);
  assert.deepEqual(doc.mesa.extrato.at(-1), { quando: AGORA, campo: 'dinheiro', antes: 1000, depois: 650, motivo: 'Compra na loja: Pistola Pesada, Munição ×40, Carregador' });
  const nova = doc.mesa.itens.find(item => item.uid === 'pedido:p1:0');
  // O carregador estendido leva o pente de 8 para 14, e as balas saem da caixa: 40 - 14 = 26.
  assert.deepEqual([nova.pente, nova.dentro, nova.uso], [{ atual: 14, max: 14 }, ['Extended Magazine (Heavy Pistol)'], 'carried']);
  assert.deepEqual(doc.mesa.itens.filter(item => item.uid === 'pedido:p1:1').map(item => item.qtd), [26]);
  assert.equal(doc.mesa.itens.length, naFicha + 3);
  assert.ok(doc.mesa.itens.every(item => item.grade || !item.tamanho));
  conferirGrade(V, doc);

  // Sem dinheiro, ou com um item que o sistema não tem, nada muda.
  for (const [errado, motivo] of [[{ ...pedido, total: 9999 }, /Dinheiro insuficiente: tem 650eb, e o pedido custa 9999eb/], [{ id: 'p2', total: 1, itens: [{ uid: 'a', id: 'nao:existe', nome: 'Nada' }] }, /Ainda não existe neste sistema: Nada/]]) {
    const antes = JSON.stringify(doc);
    assert.match(V.entregar(doc, errado, AGORA).erro, motivo);
    assert.equal(JSON.stringify(doc), antes);
  }
  // O presente entra sem cobrar; o cyberware chega sem instalar, e a instalação funciona com a ficha viva.
  const presente = V.entregar(doc, { id: 'p3', presente: true, total: 0, itens: [{ uid: 'pedido:p3:0', id: 'core_cyberware:grafted-muscle-and-bone-lace', nome: 'Enxerto', qtd: 1, cyber: true }] }, AGORA);
  assert.match(presente.avisos.join(' '), /o mestre instala/);
  assert.equal(doc.mesa.dinheiro, 650);
  assert.match(doc.mesa.extrato.at(-1).motivo, /^Recompensa do mestre/);
  const enxerto = linha(doc, 'Grafted Muscle and Bone Lace');
  assert.deepEqual([enxerto.instalado, Boolean(enxerto.grade)], [false, true]);
  const [peca] = jogo.ficha(doc, F.loja()).cyber;
  const antesDe = copia(doc.mesa);
  const instalou = jogo.instalacao(doc, F.loja(), peca.id, { lugar: 'hospital', cobrar: false, perda: 'fixa', quando: AGORA });
  assert.equal(instalou.erro, undefined);
  jogo.gravar(doc, instalou.mudancas, AGORA);
  V.acertar(doc.mesa);
  assert.deepEqual([enxerto.instalado, enxerto.grade, doc.mesa.stats.BODY, doc.mesa.hp.max], [true, undefined, antesDe.stats.BODY + 2, antesDe.hp.max + 5]);
  assert.ok(doc.mesa.humanidade.max < antesDe.humanidade.max && doc.mesa.humanidade.atual < antesDe.humanidade.atual);
  assert.match(jogo.instalacao(doc, F.loja(), peca.id, { lugar: 'hospital' }).erro, /já está instalado/);
});

test('a grade na hora: mover, dividir e juntar com a conferência do sistema, e o Desfazer do último', async () => {
  const { V, doc } = await adotado(F.doFoundry14());
  const caixa = () => linha(doc, 'Heavy Pistol (Basic)');
  // Mover para a mão equipa; o lugar ocupado recusa.
  assert.equal(V.operar(doc, { tipo: 'mover', item: 'faca', para: { lugar: 'corpo:maoSecundaria', x: 0, y: 0, girado: false } }, { autor: 'Ana' }).op.estado, 'aplicada');
  assert.equal(linha(doc, 'Combat Knife').uso, 'equipped');
  assert.match(V.operar(doc, { tipo: 'mover', item: 'faca', para: { lugar: 'corpo:maoPrincipal', x: 0, y: 0, girado: false } }).erro, /já tem Heavy Pistol/);
  // Dividir a caixa da arma, e juntar de volta: a arma continua com a caixa que existe.
  const dividiu = V.operar(doc, { tipo: 'dividir', item: 'caixa', qtd: 5, para: { lugar: 'bolsos', x: 2, y: 0, girado: false } });
  assert.equal(dividiu.erro, undefined);
  const nova = doc.mesa.itens.find(item => item.id === dividiu.op.nova);
  assert.deepEqual([caixa().qtd, nova.qtd], [15, 5]);
  assert.equal(V.operar(doc, { tipo: 'juntar', item: 'caixa', alvo: nova.id }).erro, undefined);
  assert.deepEqual([doc.mesa.itens.some(item => item.id === 'caixa'), nova.id && caixa().qtd, linha(doc, 'Heavy Pistol').carregada], [false, 20, nova.id]);
  conferirGrade(V, doc);
  // O Desfazer volta o que o último movimento mudou, uma vez só.
  const op = doc.mesa.desfazer.op;
  assert.equal(V.desfazer(doc, op).erro, undefined);
  assert.deepEqual([doc.mesa.itens.filter(item => item.tipo === 'ammo').map(item => item.qtd).sort(), linha(doc, 'Heavy Pistol').carregada], [[15, 5], 'caixa']);
  assert.match(V.desfazer(doc, op).erro, /último movimento/);
  // Mexido depois (a mesa atirou e recarregou), não desfaz.
  const outra = V.operar(doc, { tipo: 'mover', item: 'caixa', para: { lugar: 'cinto', x: 5, y: 0, girado: false } });
  jogo.gravar(doc, { itens: { 'foundry:caixa': { qtd: 3 } } }, AGORA);
  V.acertar(doc.mesa);
  assert.match(V.desfazer(doc, outra.op.id).erro, /já mudou/);
  // Em combate, mudar o uso espera a mesa; o item da troca fica como está.
  doc.mesa.emCombate = true;
  assert.match(V.operar(doc, { tipo: 'mover', item: 'faca', para: { lugar: 'cinto', x: 0, y: 0, girado: true } }).erro, /Em combate/);
  doc.mesa.emCombate = false;
  assert.match(V.operar(doc, { tipo: 'mover', item: 'faca', para: { lugar: 'cinto', x: 0, y: 0, girado: true } }, { reservados: new Set(['faca']) }).erro, /numa troca/);
});

test('a mochila: tirar das costas leva o que está dentro, e pôr de volta traz', async () => {
  const { V, doc } = await adotado(F.doFoundry14());
  assert.equal(linha(doc, 'Agent').grade.lugar, 'mochila');
  assert.equal(V.operar(doc, { tipo: 'mover', item: 'mochila1', para: { lugar: 'esconderijo', x: 0, y: 0, girado: false } }).erro, undefined);
  assert.deepEqual([linha(doc, 'Agent').grade.lugar, linha(doc, 'Agent').uso, doc.mesa.lugares.some(item => item.id === 'mochila')], ['mochila:mochila1', 'owned', false]);
  conferirGrade(V, doc);
  assert.equal(V.operar(doc, { tipo: 'mover', item: 'mochila1', para: { lugar: 'corpo:mochila', x: 0, y: 0, girado: false } }).erro, undefined);
  assert.deepEqual([linha(doc, 'Agent').grade.lugar, linha(doc, 'Agent').uso], ['mochila', 'carried']);
  conferirGrade(V, doc);
});

test('o pacote: tirar com tudo o que está dentro e pôr em outra ficha, sem perder nem dobrar nada', async () => {
  const V = await carregar();
  const ana = F.doFoundry14();
  const beto = F.daCriacao();
  V.adotar(ana, { agora: AGORA });
  V.adotar(beto, { agora: AGORA });
  const antes = V.bensDe([ana, beto]);
  // A mochila cheia vai com o que está nela, e nas costas livres de quem pega.
  const mochila = V.tirar(ana, 'mochila1');
  assert.deepEqual(mochila.pacote.linhas.map(item => item.nome), ['Carryall', 'Agent']);
  assert.equal(ana.mesa.itens.some(item => ['Carryall', 'Agent'].includes(item.nome)), false);
  conferirGrade(V, ana);
  const posta = V.porPacote(beto, mochila.pacote);
  assert.equal(posta.lugar, 'corpo:mochila');
  conferirGrade(V, beto);
  // A arma sai sem as balas: elas voltam para a caixa de quem deu.
  const pistola = V.tirar(ana, 'foundry:pistola');
  assert.deepEqual([pistola.pacote.linhas[0].pente.atual, linha(ana, 'Heavy Pistol (Basic)').qtd], [0, 26]);
  assert.equal(V.porPacote(beto, pistola.pacote).erro, undefined);
  // Só uma parte da pilha; o resto fica.
  const balas = V.tirar(ana, 'caixa', { qtd: 10 });
  assert.deepEqual([balas.pacote.qtd, linha(ana, 'Heavy Pistol (Basic)').qtd], [10, 16]);
  assert.equal(V.porPacote(beto, balas.pacote, { para: { lugar: 'cinto', x: 0, y: 0 } }).lugar, 'cinto');
  assert.equal(V.bensDe([ana, beto]), antes);
  // Os limites: o que não existe, a quantidade errada, o cyberware instalado, o lugar ocupado.
  assert.match(V.tirar(ana, 'nada').erro, /não está mais na ficha/);
  assert.match(V.tirar(ana, 'caixa', { qtd: 99 }).erro, /entre 1 e 16/);
  assert.match(V.tirar(ana, 'neural').erro, /instalado não se troca/);
  const ocupado = JSON.stringify(beto);
  assert.match(V.porPacote(beto, balas.pacote, { para: { lugar: 'cinto', x: 0, y: 0 } }).erro, /já está ali/);
  assert.equal(JSON.stringify(beto), ocupado);
  // Do catálogo: a pilha até o teto, e o que não empilha, um por pacote.
  assert.equal(V.pacoteDoCatalogo('core_ammo:heavy-pistol-basic', { qtd: 30 }).pacote.qtd, 30);
  assert.match(V.pacoteDoCatalogo('core_ammo:heavy-pistol-basic', { qtd: 31 }).erro, /de 1 a 30/);
  assert.match(V.pacoteDoCatalogo('core_weapons:heavy-pistol', { qtd: 2 }).erro, /não empilha/);
  assert.match(V.pacoteDoCatalogo('nao:existe').erro, /não existe/);
});

test('a troca: os dois lados de uma vez, ou nada', async () => {
  const V = await carregar();
  const ana = F.doFoundry14();
  const beto = F.daCriacao();
  V.adotar(ana, { agora: AGORA });
  V.adotar(beto, { agora: AGORA });
  const antes = V.bensDe([ana, beto]);
  const intactos = JSON.stringify([ana, beto]);
  const agente = linha(beto, 'Agent').id;
  // A arma e a caixa dela na mesma oferta: as balas voltam para a caixa antes de ela sair.
  const feita = V.trocar(ana, beto, { a: { itens: [{ id: 'caixa', quantidade: 20 }, { id: 'pistola', quantidade: 1 }], eb: 0 }, b: { itens: [{ id: agente, quantidade: 1 }], eb: 100 } }, { agora: AGORA });
  assert.equal(feita.erro, undefined);
  assert.equal(V.bensDe([feita.a, feita.b]), antes);
  assert.deepEqual([feita.a.mesa.dinheiro, feita.b.mesa.dinheiro], [1100, 320]);
  assert.match(feita.a.mesa.extrato.at(-1).motivo, /Troca na wiki com Beto/);
  assert.equal(feita.b.mesa.itens.filter(item => item.nome === 'Heavy Pistol').length, 2);
  assert.equal(JSON.stringify([ana, beto]), intactos, 'os documentos dados não mudam');
  // O que falta de um lado para a troca inteira.
  const semDinheiro = V.trocar(ana, beto, { a: { itens: [{ id: 'faca', quantidade: 1 }] }, b: { itens: [], eb: 9999 } });
  assert.match(semDinheiro.erro, /tem 420eb; a oferta pede 9999eb/);
  assert.match(V.trocar(ana, beto, { a: { itens: [{ id: 'sumiu', nome: 'Mira', quantidade: 1 }] }, b: { itens: [] } }).erro, /Mira não está mais com Ana/);
  ana.mesa.emCombate = true;
  assert.match(V.trocar(ana, beto, { a: { itens: [{ id: 'faca', quantidade: 1 }] }, b: { itens: [] } }).erro, /Em combate/);
});

test('a mesa lê e grava na ficha viva: o HP, o SP, o pente, a Sorte, as lesões e o uso', async () => {
  const { V, doc } = await adotado(F.doFoundry14());
  const loja = F.loja();
  const antes = jogo.ficha(doc, loja);
  assert.deepEqual(antes.sp, { cabeca: { atual: 0, max: 0 }, corpo: { atual: 7, max: 7 } });
  assert.deepEqual([antes.armas[0].pente, antes.armas[0].municaoId, antes.armas[0].municoes.map(item => item.qtd)], [{ atual: 6, max: 8 }, 'foundry:caixa', [20]]);
  jogo.gravar(doc, { hp: 20, sorte: 2, sp: { corpo: 5 }, armas: { 'foundry:pistola': { pente: 1, carga: { turnos: 1 } } }, morto: false, deathSave: 1 }, AGORA);
  V.acertar(doc.mesa);
  const depois = jogo.ficha(doc, loja);
  assert.deepEqual([depois.hp.atual, depois.sorte.atual, depois.sp.corpo, depois.deathSave], [20, 2, { atual: 5, max: 7 }, 1]);
  assert.deepEqual([depois.armas[0].pente.atual, depois.armas[0].carga, linha(doc, 'Kevlar').corpo, doc.mesa.sp.corpo], [1, { turnos: 1 }, 5, 5]);
  assert.equal(doc.jogo, undefined);
  // Recarregar tira da caixa; tirar a armadura guarda a ablação, e vestir de novo não conserta.
  const recarga = jogo.recarga(doc, loja, 'foundry:pistola');
  jogo.gravar(doc, recarga.mudancas, AGORA);
  V.acertar(doc.mesa);
  assert.deepEqual([linha(doc, 'Heavy Pistol').pente.atual, linha(doc, 'Heavy Pistol (Basic)').qtd], [8, 13]);
  for (const [uso, sp, onde] of [['guardado', 0, 'esconderijo'], ['equipado', 5, 'corpo:tronco']]) {
    jogo.gravar(doc, jogo.comUso(doc, loja, 'foundry:kevlar', uso).mudancas, AGORA);
    V.acertar(doc.mesa);
    assert.deepEqual([doc.mesa.sp.corpo, linha(doc, 'Kevlar').grade.lugar], [sp, onde]);
  }
  conferirGrade(V, doc);
  // A munição guardada em casa não serve para recarregar (o C135).
  assert.equal(V.operar(doc, { tipo: 'mover', item: 'caixa', para: { lugar: 'esconderijo', x: 5, y: 5, girado: false } }).erro, undefined);
  jogo.gravar(doc, { armas: { 'foundry:pistola': { pente: 0 } } }, AGORA);
  assert.match(jogo.recarga(doc, loja, 'foundry:pistola').erro, /Sem munição/);
  // O ajuste do mestre vai para o extrato da ficha.
  const ajuste = jogo.ajuste(doc, 'dinheiro', { delta: -100, motivo: 'Suborno', quando: AGORA });
  jogo.gravar(doc, ajuste.mudancas, AGORA);
  assert.deepEqual([doc.mesa.dinheiro, doc.mesa.extrato.at(-1).motivo], [900, 'Suborno']);
});
