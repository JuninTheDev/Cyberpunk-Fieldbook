// O inventário mexido na wiki (o C111): as operações (mover, dividir, juntar), conferidas no servidor da wiki e de novo no
// Foundry com a mesma regra (compartilhado/regras-grade.mjs), e o item resumido que a ficha da mesa leva para isso.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  aplicarOperacao, conferirLugar, conferirOperacao, encaixesDoItem, ENCAIXES, limiteDaPilha, lugaresDoPersonagem, MAXIMO_PENDENTE, MOTIVO_DA_SESSAO, MOTIVO_DO_COMBATE, pilhasDoItem, podeJuntar, projetar,
  regraDoItem, tamanhoDoItem, TIPOS_DE_OPERACAO, usoDoItem
} from '../../foundry-sistema/scripts/compartilhado/regras-grade.mjs';
import { mesmaPilha } from '../../foundry-sistema/scripts/regras-inventario.mjs';
import { aplicadorDaFila } from '../../foundry-sistema/scripts/regras-grade-ator.mjs';

const catalogo = JSON.parse(fs.readFileSync(new URL('../../foundry-sistema/dados/catalogo.json', import.meta.url), 'utf8')).itens;
const doCatalogo = (id, extra = {}) => ({ id, catalogo: id, ...structuredClone(catalogo[id]), qtd: 1, ...extra });
const noLugar = (lugar, x = 0, y = 0, girado = false) => ({ lugar, x, y, girado, rev: 1 });
const LUGARES = lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P' });
const resumido = item => ({ id: item.id, name: item.name, grade: item.grade ?? null, qtd: item.qtd, ...regraDoItem(item, { upgrades: item.upgrades ?? 0 }) });

test('C111: o item resumido que vai para a wiki dá a mesma regra que o inteiro, em cada item do catálogo (o tamanho, os encaixes, as listas, a pilha e o uso)', () => {
  const variantes = Object.entries(catalogo).flatMap(([id, item]) => {
    const base = { id, catalogo: id, name: item.name, type: item.type, system: structuredClone(item.system ?? {}), montada: false };
    return [base, { ...base, system: { ...base.system, equipada: true } }, { ...base, system: { ...base.system, uso: 'guardado' } },
      { ...base, system: { ...base.system, instalado: true } }, { ...base, montada: true }];
  });
  assert.ok(variantes.length > 1000);
  const listas = ['corpo:roupa', 'corpo:emUso', 'organizar'];
  let comTamanho = 0;
  for (const inteiro of variantes) {
    const curto = { ...regraDoItem(inteiro), id: inteiro.id, name: inteiro.name };
    // Pela linha da wiki (o JSON), como o servidor a lê.
    const lido = JSON.parse(JSON.stringify(curto));
    for (const item of [curto, lido]) {
      const rotulo = `${inteiro.id} ${JSON.stringify(inteiro.system).slice(0, 60)}`;
      assert.deepEqual(tamanhoDoItem(item), tamanhoDoItem(inteiro), rotulo);
      assert.equal(limiteDaPilha(item), limiteDaPilha(inteiro), rotulo);
      assert.equal(usoDoItem(item), usoDoItem(inteiro), rotulo);
      for (const body of [0, 6, 8]) for (const encaixe of Object.keys(ENCAIXES)) assert.deepEqual(encaixesDoItem(item, encaixe, body), encaixesDoItem(inteiro, encaixe, body), `${rotulo} ${encaixe}`);
      for (const lista of listas) assert.equal(conferirLugar(LUGARES, [], item, { lugar: lista }), conferirLugar(LUGARES, [], inteiro, { lugar: lista }), `${rotulo} ${lista}`);
    }
    if (tamanhoDoItem(inteiro)) comTamanho++;
  }
  assert.ok(comTamanho > 500);
  assert.equal(regraDoItem({ type: 'equipamento', system: {} }, { upgrades: 2 }).upgrades, 2);
});

test('C111: juntar pilhas pela wiki é o mesmaPilha do CORE (o mesmo tipo empilhável e o mesmo nome; o equipamento e a roupa, só na pilha com upgrades)', () => {
  for (const tipo of ['municao', 'droga', 'equipamento', 'roupa', 'arma', 'armadura', 'cyberware'])
    for (const outroTipo of ['municao', 'equipamento', 'arma'])
      for (const [nome, outroNome] of [['Balas', 'Balas'], ['Balas', 'Outras']])
        for (const upgrades of [0, 1]) {
          const origem = { type: tipo, name: nome }, destino = { type: outroTipo, name: outroNome, upgrades };
          assert.equal(podeJuntar(origem, destino), mesmaPilha(origem, destino), JSON.stringify([origem, destino]));
        }
  assert.deepEqual(TIPOS_DE_OPERACAO, ['mover', 'dividir', 'juntar']);
  assert.equal(MAXIMO_PENDENTE, 200);
});

// Um personagem: a pistola no coldre, o Agent nos bolsos, duas pilhas de balas de pistola pesada no cinto e um computador na mochila.
const personagem = () => [
  doCatalogo('core_weapons:heavy-pistol', { id: 'pistola', grade: noLugar('coldre') }),
  doCatalogo('core_gear:agent', { id: 'agent', grade: noLugar('bolsos') }),
  doCatalogo('core_ammo:heavy-pistol-basic', { id: 'balasA', qtd: 20, grade: noLugar('cinto', 0, 0) }),
  doCatalogo('core_ammo:heavy-pistol-basic', { id: 'balasB', qtd: 5, grade: noLugar('cinto', 1, 0) }),
  doCatalogo('core_gear:computer', { id: 'pc', grade: noLugar('mochila', 0, 0) })
].map(resumido);

test('C111: a conferência das operações: mover (para onde cabe; não para o mesmo lugar nem por cima de outro), dividir (de 1 a uma a menos, numa pilha empilhável, onde cabe) e juntar (a mesma pilha, até o teto)', () => {
  const itens = personagem();
  const pilha = limiteDaPilha(itens.find(item => item.id === 'balasA'));
  assert.ok(pilha >= 25);
  // Mover.
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 2, y: 0 } }), null);
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 0, y: 0 } }), null);
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 0, y: 0, girado: false } }), 'Agent já está aí.');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'agent', para: { lugar: 'mochila', x: 1, y: 1 } }), 'Mochila: Computer já está ali.');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'agent', para: { lugar: 'coldre' } }), 'Coldre: não serve para Agent.');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoPrincipal' } }), null);
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'sumiu', para: { lugar: 'bolsos' } }), 'Esse item não está mais na ficha da mesa.');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'mover', item: 'agent' }), 'Para onde?');
  // O que a wiki não faz.
  for (const tipo of ['apagar', 'dar', 'usar', 'recarregar', undefined]) assert.equal(conferirOperacao(itens, LUGARES, { tipo, item: 'agent' }), 'A wiki só move, divide e junta: o resto é na mesa.');
  // Dividir.
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'dividir', item: 'balasA', qtd: 8, para: { lugar: 'cinto', x: 2, y: 0 } }), null);
  for (const qtd of [0, 20, 21, 2.5, '8']) assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'dividir', item: 'balasA', qtd, para: { lugar: 'cinto', x: 2, y: 0 } }), 'Escolha de 1 a 19 para a pilha nova.');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'dividir', item: 'balasA', qtd: 8, para: { lugar: 'cinto', x: 1, y: 0 } }), 'Cinto: Heavy Pistol (Basic) já está ali.');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'dividir', item: 'pistola', qtd: 1, para: { lugar: 'bolsos', x: 2, y: 0 } }), 'Heavy Pistol não se divide.');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'dividir', item: 'balasA', qtd: 8 }), 'Para onde vai a pilha nova?');
  // Juntar.
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'juntar', item: 'balasB', alvo: 'balasA' }), null);
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'juntar', item: 'balasB', alvo: 'balasB' }), 'Juntar com qual pilha?');
  assert.equal(conferirOperacao(itens, LUGARES, { tipo: 'juntar', item: 'balasB', alvo: 'agent' }), 'Heavy Pistol (Basic) não junta com Agent.');
  const cheia = itens.map(item => (item.id === 'balasA' ? { ...item, qtd: pilha } : item));
  assert.equal(conferirOperacao(cheia, LUGARES, { tipo: 'juntar', item: 'balasB', alvo: 'balasA' }), 'Heavy Pistol (Basic) já está cheia.');
  const comUpgrade = itens.map(item => (item.id === 'balasB' ? { ...item, upgrades: 1 } : item));
  assert.equal(conferirOperacao(comUpgrade, LUGARES, { tipo: 'juntar', item: 'balasB', alvo: 'balasA' }), 'Retire os upgrades de Heavy Pistol (Basic) antes de juntar.');
});

test('C111: o estado depois das operações e o projetado (a ficha da mesa com as pendentes por cima, na ordem do seq; a que não cabe mais fica de fora), sem mexer na entrada', () => {
  const itens = personagem();
  const antes = structuredClone(itens);
  const porId = estado => Object.fromEntries(estado.map(item => [item.id, [item.grade?.lugar, item.grade?.x, item.grade?.y, item.qtd]]));
  const mover = aplicarOperacao(itens, { tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 3, y: 2, girado: true } });
  assert.deepEqual(mover.find(item => item.id === 'agent').grade, { lugar: 'esconderijo', x: 3, y: 2, girado: true, rev: 1 });
  const dividir = aplicarOperacao(itens, { id: 'op9', tipo: 'dividir', item: 'balasA', qtd: 8, para: { lugar: 'cinto', x: 2, y: 0 } });
  assert.deepEqual([porId(dividir).balasA, porId(dividir).op9], [['cinto', 0, 0, 12], ['cinto', 2, 0, 8]]);
  assert.equal(dividir.find(item => item.id === 'op9').name, 'Heavy Pistol (Basic)');
  const juntar = aplicarOperacao(itens, { tipo: 'juntar', item: 'balasB', alvo: 'balasA' });
  assert.deepEqual([porId(juntar).balasA, porId(juntar).balasB], [['cinto', 0, 0, 25], undefined]);
  // Até o teto: o resto fica na origem.
  const limite = limiteDaPilha(itens[2]);
  const quase = itens.map(item => (item.id === 'balasA' ? { ...item, qtd: limite - 2 } : item));
  assert.deepEqual([porId(aplicarOperacao(quase, { tipo: 'juntar', item: 'balasB', alvo: 'balasA' })).balasA[3], porId(aplicarOperacao(quase, { tipo: 'juntar', item: 'balasB', alvo: 'balasA' })).balasB[3]], [limite, 3]);
  assert.deepEqual(itens, antes);
  // O projetado: a ordem é a do seq (não a da lista); a segunda para o mesmo quadrado não cabe e fica de fora.
  const ops = [
    { id: 'b', seq: 2, tipo: 'mover', item: 'pc', para: { lugar: 'esconderijo', x: 0, y: 0 } },
    { id: 'a', seq: 1, tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 0, y: 0 } },
    { id: 'c', seq: 3, tipo: 'mover', item: 'pistola', para: { lugar: 'bolsos', x: 0, y: 0 } }
  ];
  const projetado = porId(projetar(itens, ops, LUGARES));
  assert.deepEqual([projetado.agent, projetado.pc, projetado.pistola], [['esconderijo', 0, 0, 1], ['mochila', 0, 0, 1], ['bolsos', 0, 0, 1]]);
  assert.deepEqual(itens, antes);
});

test('C113: a pilha que chega acima do teto da grade entra dividida, uma por teto; com o teto de 1 (a roupa, o equipamento que não empilha), num item só', () => {
  const balas = doCatalogo('core_ammo:heavy-pistol-basic');
  assert.equal(limiteDaPilha(balas), 30);
  for (const [qtd, pilhas] of [[92, [30, 30, 30, 2]], [30, [30]], [31, [30, 1]], [1, [1]], [0, [0]]]) assert.deepEqual(pilhasDoItem(balas, qtd), pilhas, String(qtd));
  const droga = { type: 'droga', name: 'Speedheal', system: {} };
  assert.deepEqual(pilhasDoItem(droga, 25), [10, 10, 5]);
  const roupa = doCatalogo(Object.keys(catalogo).find(id => catalogo[id].type === 'roupa'));
  assert.equal(limiteDaPilha(roupa), 1);
  assert.deepEqual(pilhasDoItem(roupa, 4), [4]);
  assert.deepEqual(pilhasDoItem(doCatalogo('core_gear:agent'), 3), [3]);
  assert.deepEqual(pilhasDoItem(doCatalogo('core_weapons:heavy-pistol'), 2), [2]);
});

test('C114: as travas: em combate, a wiki só move dentro do mesmo uso; com a mesa aberta, nada entra nem sai do esconderijo e do porta-malas (dentro dele, sim); o motivo da regra vem antes; o projetado não as usa', () => {
  const lugares = lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P', veiculos: [{ id: 'carro', nome: 'Carro', catalogo: '', tipo: '' }] });
  const itens = [...personagem(), resumido(doCatalogo('core_ammo:heavy-pistol-basic', { id: 'guardadas', qtd: 4, grade: noLugar('esconderijo', 0, 0) })),
    resumido(doCatalogo('core_weapons:light-melee', { id: 'faca', grade: noLugar('mochila', 3, 0) }))];
  const conferir = (op, opcoes) => conferirOperacao(itens, lugares, op, opcoes);
  const combate = { emCombate: true }, sessao = { mesaAberta: true };
  // Em combate: sacar da mochila e guardar (os bolsos para o esconderijo), não; mudar de bolso, sim. Sacar do coldre, sim
  // (o coldre é "fácil acesso", a decisão do mestre de 2026-12-10, o C135; antes, o C114 recusava).
  assert.equal(conferir({ tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoPrincipal' } }, combate), null);
  assert.equal(conferir({ tipo: 'mover', item: 'faca', para: { lugar: 'corpo:maoPrincipal' } }, combate), MOTIVO_DO_COMBATE);
  assert.equal(conferir({ tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoPrincipal' } }), null);
  assert.equal(conferir({ tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 3, y: 0 } }, combate), MOTIVO_DO_COMBATE);
  assert.equal(conferir({ tipo: 'mover', item: 'agent', para: { lugar: 'bolsos', x: 2, y: 0 } }, combate), null);
  assert.equal(conferir({ tipo: 'dividir', item: 'balasA', qtd: 5, para: { lugar: 'esconderijo', x: 3, y: 0 } }, combate), MOTIVO_DO_COMBATE);
  assert.equal(conferir({ tipo: 'dividir', item: 'balasA', qtd: 5, para: { lugar: 'cinto', x: 2, y: 0 } }, combate), null);
  assert.equal(conferir({ tipo: 'juntar', item: 'balasB', alvo: 'balasA' }, combate), null);
  assert.equal(conferir({ tipo: 'juntar', item: 'balasB', alvo: 'guardadas' }, combate), MOTIVO_DO_COMBATE);
  // A mesa aberta: o esconderijo e o porta-malas, nem entrar nem sair; dentro do esconderijo, sim; o corpo, livre.
  assert.equal(conferir({ tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 3, y: 0 } }, sessao), MOTIVO_DA_SESSAO);
  assert.equal(conferir({ tipo: 'mover', item: 'agent', para: { lugar: 'veiculo:carro', x: 0, y: 0 } }, sessao), MOTIVO_DA_SESSAO);
  assert.equal(conferir({ tipo: 'mover', item: 'guardadas', para: { lugar: 'bolsos', x: 2, y: 0 } }, sessao), MOTIVO_DA_SESSAO);
  assert.equal(conferir({ tipo: 'mover', item: 'guardadas', para: { lugar: 'esconderijo', x: 4, y: 2 } }, sessao), null);
  assert.equal(conferir({ tipo: 'mover', item: 'pistola', para: { lugar: 'corpo:maoPrincipal' } }, sessao), null);
  assert.equal(conferir({ tipo: 'juntar', item: 'balasB', alvo: 'guardadas' }, sessao), MOTIVO_DA_SESSAO);
  assert.equal(conferir({ tipo: 'dividir', item: 'guardadas', qtd: 2, para: { lugar: 'esconderijo', x: 5, y: 0 } }, sessao), null);
  // O motivo da regra vem antes da trava.
  assert.equal(conferir({ tipo: 'mover', item: 'agent', para: { lugar: 'mochila', x: 0, y: 0 } }, combate), 'Mochila: Computer já está ali.');
  // O projetado (o que já está na fila) não usa as travas: quem confere é a mesa, ao aplicar.
  const ops = [{ id: 'g', seq: 1, tipo: 'mover', item: 'agent', para: { lugar: 'esconderijo', x: 3, y: 0 } }];
  assert.equal(projetar(itens, ops, lugares).find(item => item.id === 'agent').grade.lugar, 'esconderijo');
});

test('C135: em combate, sacar do coldre para a mão livre não custa Ação (o coldre é "fácil acesso"); guardar, sacar de outro lugar e o coldre para fora do corpo, sim; a mão ocupada, a regra recusa', () => {
  const lugares = lugaresDoPersonagem({ moradia: { descricao: 'Quitinete' }, mochila: 'P' });
  const itens = [
    doCatalogo('core_weapons:heavy-pistol', { id: 'pistola', grade: noLugar('coldre') }),
    doCatalogo('core_weapons:light-melee', { id: 'faca', grade: noLugar('corpo:maoPrincipal'), system: { ...structuredClone(catalogo['core_weapons:light-melee'].system), equipada: true } }),
    doCatalogo('core_weapons:assault-rifle', { id: 'rifle', grade: noLugar('costas') }),
    doCatalogo('core_ammo:heavy-pistol-basic', { id: 'balas', qtd: 20, grade: noLugar('cinto', 0, 0) })
  ].map(resumido);
  const combate = { emCombate: true };
  const mover = (item, lugar, opcoes = combate, lista = itens) => conferirOperacao(lista, lugares, { tipo: 'mover', item, para: { lugar, x: 0, y: 0 } }, opcoes);
  // O rifle vai com as duas mãos: sem a faca na mão.
  const maosLivres = itens.filter(item => item.id !== 'faca');
  // O coldre para a mão livre: de graça, em combate também.
  assert.equal(mover('pistola', 'corpo:maoSecundaria'), null);
  // A mão ocupada: a regra recusa antes (não é a trava).
  assert.notEqual(mover('pistola', 'corpo:maoPrincipal'), null);
  assert.notEqual(mover('pistola', 'corpo:maoPrincipal'), MOTIVO_DO_COMBATE);
  // Guardar (a mão para a mochila) e sacar das costas custam a Ação.
  assert.equal(mover('faca', 'mochila'), MOTIVO_DO_COMBATE);
  assert.equal(mover('rifle', 'corpo:maoPrincipal', combate, maosLivres), MOTIVO_DO_COMBATE);
  // O coldre para o esconderijo é guardar; para a mochila, o mesmo uso.
  assert.equal(mover('pistola', 'esconderijo'), MOTIVO_DO_COMBATE);
  assert.equal(mover('pistola', 'mochila'), null);
  // Fora de combate, tudo pela regra.
  assert.equal(mover('faca', 'mochila', {}), null);
  assert.equal(mover('rifle', 'corpo:maoPrincipal', {}, maosLivres), null);
});

test('C114: quem aplica no Foundry: o mestre ativo; sem ele, o primeiro jogador dono conectado (o de menor id); sem ninguém, ninguém', () => {
  assert.equal(aplicadorDaFila({ mestreAtivo: 'gm', donos: ['b', 'a'] }), 'gm');
  assert.equal(aplicadorDaFila({ mestreAtivo: null, donos: ['zz', 'b', 'a'] }), 'a');
  assert.equal(aplicadorDaFila({ donos: [] }), null);
  assert.equal(aplicadorDaFila(), null);
  const donos = ['c', 'a'];
  aplicadorDaFila({ donos });
  assert.deepEqual(donos, ['c', 'a']);
});

test('C136: a pilha vazia continua vazia: a quantidade sem número é 1 e o 0 é 0; juntar uma vazia é recusado com o motivo, e juntar numa vazia a enche sem criar unidade', async () => {
  const regras = await import('../../foundry-sistema/scripts/compartilhado/regras-grade.mjs');
  assert.deepEqual([undefined, null, '', 0, '0', 3, '12', -2, 'x'].map(regras.quantidadeDaPilha), [1, 1, 1, 0, 0, 3, 12, 0, 0]);
  const itens = [
    doCatalogo('core_ammo:heavy-pistol-basic', { id: 'vazia', qtd: 0, grade: noLugar('cinto', 0, 0) }),
    doCatalogo('core_ammo:heavy-pistol-basic', { id: 'cheia', qtd: 20, grade: noLugar('cinto', 1, 0) })
  ].map(resumido);
  const juntar = (item, alvo) => ({ tipo: 'juntar', item, alvo });
  assert.equal(conferirOperacao(itens, LUGARES, juntar('vazia', 'cheia')), regras.MOTIVO_DA_VAZIA('Heavy Pistol (Basic)'));
  assert.equal(regras.MOTIVO_DA_VAZIA('Heavy Pistol (Basic)'), 'Heavy Pistol (Basic) está vazia: não há o que juntar.');
  assert.equal(conferirOperacao(itens, LUGARES, juntar('cheia', 'vazia')), null);
  const depois = regras.aplicarOperacao(itens, { id: 'j', ...juntar('cheia', 'vazia') });
  assert.deepEqual(depois.map(item => [item.id, item.qtd]), [['vazia', 20]]);
  // A soma não muda (antes, a vazia contava 1: 21).
  const projetado = projetar(itens, [{ id: 'j', seq: 1, ...juntar('cheia', 'vazia') }], LUGARES);
  assert.equal(projetado.filter(item => item.type === 'municao').reduce((soma, item) => soma + item.qtd, 0), 20);
});

test('C136: o BODY da grade é o da ficha: no documento, o preparado (com o quadro linear); nos dados (a migração, a criação), o gravado', async () => {
  const { bodyDoAtor } = await import('../../foundry-sistema/scripts/regras-grade-ator.mjs');
  const documento = { _source: { system: { atributos: { body: { valor: 6 } } } }, system: { atributos: { body: { valor: 12, quadro: 12 } } } };
  assert.equal(bodyDoAtor(documento), 12);
  assert.equal(bodyDoAtor({ system: { atributos: { body: { valor: 6 } } } }), 6);
  assert.equal(bodyDoAtor(null), 0);
});
