// Os testes das regiões do mapa (M27, onda 2): a conta (mesa-regioes.js) e o que o servidor faz com elas (o terreno difícil
// nos metros do turno, o teleporte, o aviso no chat, quem recebe o quê, a cópia e a importação).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const RG = require('./mesa-regioes');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const retangulo = (x, y, w, h, extra = {}) => ({ tipo: 'retangulo', x, y, w, h, ...extra });
const circulo = (x, y, raio, extra = {}) => ({ tipo: 'circulo', x, y, raio, ...extra });

test('a conta das regiões: as formas, o buraco, o terreno e o lugar do teleporte', () => {
  assert.deepEqual(RG.FORMAS, ['retangulo', 'circulo', 'poligono']);
  const r = retangulo(100, 100, 200, 100);
  assert.deepEqual([RG.naForma(r, { x: 100, y: 100 }), RG.naForma(r, { x: 300, y: 200 }), RG.naForma(r, { x: 301, y: 150 }), RG.naForma(r, { x: 200, y: 99 })], [true, true, false, false], 'a borda conta');
  const c = circulo(0, 0, 50);
  assert.deepEqual([RG.naForma(c, { x: 50, y: 0 }), RG.naForma(c, { x: 36, y: 36 }), RG.naForma(c, { x: 0, y: 51 })], [true, false, false]);
  // Um L: o canto de dentro fica de fora.
  const ele = { tipo: 'poligono', pontos: [[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200]] };
  assert.deepEqual([RG.naForma(ele, { x: 50, y: 150 }), RG.naForma(ele, { x: 150, y: 50 }), RG.naForma(ele, { x: 150, y: 150 }), RG.naForma(ele, { x: -1, y: 50 })], [true, true, false, false]);
  assert.equal(RG.naForma({ tipo: 'nada' }, { x: 0, y: 0 }), false);
  // O anel: o círculo com um buraco no meio.
  const anel = { id: 'a', formas: [circulo(500, 500, 200), circulo(500, 500, 100, { buraco: true })] };
  assert.deepEqual([RG.contem(anel, { x: 500, y: 500 }), RG.contem(anel, { x: 650, y: 500 }), RG.contem(anel, { x: 750, y: 500 })], [false, true, false]);
  assert.equal(RG.contem({ formas: [circulo(0, 0, 10, { buraco: true })] }, { x: 0, y: 0 }), false, 'só buraco não é região');
  assert.deepEqual(RG.caixa(anel), { x0: 300, y0: 300, x1: 700, y1: 700 });
  assert.equal(RG.caixa({ formas: [] }), null);
  // O terreno: de × 1 a × 4, de quarto em quarto.
  assert.deepEqual([RG.terrenoDe(undefined), RG.terrenoDe(0), RG.terrenoDe(2), RG.terrenoDe(1.6), RG.terrenoDe(9), RG.terrenoDe('x')], [1, 1, 2, 1.5, 4, 1]);
  assert.equal(RG.TERRENO_DIFICIL, 2, 'nadar e escalar: 2 m de movimento por metro (p. 169)');
  // Onde chega quem vem pelo teleporte: o meio, no centro do quadrado; no anel, o ponto dele mais perto do meio.
  const grade = { tamanho: 100, tipo: 'quadrada', x: 0, y: 0 };
  assert.deepEqual(RG.lugarNaRegiao({ formas: [retangulo(1000, 400, 400, 200)] }, grade), { x: 1250, y: 550 });
  assert.deepEqual(RG.lugarNaRegiao({ formas: [retangulo(1000, 400, 400, 200)] }, { tipo: 'nenhuma' }), { x: 1200, y: 500 }, 'sem grade, o meio');
  const noAnel = RG.lugarNaRegiao(anel, grade);
  assert.ok(RG.contem(anel, noAnel), 'no anel, e não no buraco');
  assert.ok(Math.hypot(noAnel.x - 500, noAnel.y - 500) < 200, 'perto do meio');
  assert.equal(RG.lugarNaRegiao({ formas: [] }, grade), null);
  assert.equal(RG.lugarNaRegiao({ formas: [circulo(500, 500, 30), circulo(500, 500, 40, { buraco: true })] }, grade), null, 'sem lugar dentro');
  // Um círculo pequeno no canto de um quadrado: o centro do quadrado fica fora, e o meio vale.
  assert.deepEqual(RG.lugarNaRegiao({ formas: [circulo(110, 110, 20)] }, grade), { x: 110, y: 110 });
});

test('a conta do caminho: o fator do terreno (o maior vale), o custo de cada trecho e onde entra e sai', () => {
  const lama = { id: 'l', terreno: 2, formas: [retangulo(0, 100, 1000, 200)] };
  const agua = { id: 'a', terreno: 3, formas: [retangulo(0, 200, 1000, 100)] };
  assert.deepEqual([RG.fatorEm([lama, agua], { x: 50, y: 50 }), RG.fatorEm([lama, agua], { x: 50, y: 150 }), RG.fatorEm([lama, agua], { x: 50, y: 250 })], [1, 2, 3]);
  assert.equal(RG.fatorEm([agua, lama], { x: 50, y: 250 }), 3, 'o maior, em qualquer ordem');
  assert.equal(RG.fatorEm([{ id: 'n', formas: [retangulo(0, 0, 100, 100)] }], { x: 50, y: 50 }), 1, 'a região sem terreno não pesa');
  // De y 0 a 400 (8 m): 100 fora, 100 na lama, 100 na água, 100 fora.
  const a = { x: 50, y: 0 };
  const b = { x: 50, y: 400 };
  assert.equal(RG.pedacosDe(a, b, 100), 16, 'um pedaço a cada quarto de quadrado');
  assert.equal(RG.pedacosDe(a, a, 100), 1);
  assert.equal(RG.custoDoTrecho([lama, agua], a, b, 8, 16), 2 + 4 + 6 + 2);
  assert.equal(RG.custoDoTrecho([], a, b, 8, 16), 8);
  assert.equal(RG.custoDoTrecho([lama], a, b, 8, 0), 16, 'um pedaço só: vale o fator do meio (y 200, na lama)');
  // Entra e sai, na ordem; quem começa dentro não entra.
  const eventos = RG.eventos([lama, agua], [a, b], 100);
  assert.deepEqual(eventos.map(e => `${e.tipo} ${e.regiao} ${Math.round(e.ponto.y)}`), ['entrar l 100', 'entrar a 200', 'sair l 310', 'sair a 310']);
  assert.ok(eventos.every(e => e.trecho === 0));
  const deDentro = RG.eventos([lama], [{ x: 50, y: 150 }, { x: 50, y: 350 }, { x: 60, y: 350 }], 100);
  assert.deepEqual(deDentro.map(e => [e.tipo, e.trecho]), [['sair', 0]]);
  assert.deepEqual(RG.eventos([lama], [a], 100), []);
  assert.deepEqual(RG.eventos([], [a, b], 100), []);
  assert.deepEqual(RG.eventos([{ formas: lama.formas }], [a, b], 100), [], 'sem id não conta');
  // O que a região faz, em palavras.
  assert.equal(RG.descrever({ terreno: 1.5, teleporte: 'a', aviso: { quando: 'sair' } }, [{ id: 'a', nome: 'Saída' }]), 'terreno × 1,5 · teleporte para Saída · aviso ao sair');
  assert.equal(RG.descrever({ teleporte: 'x', aviso: { quando: 'entrar' } }, []), 'teleporte sem destino · aviso ao entrar');
  assert.equal(RG.descrever({}), 'sem efeito');
});

test('o servidor: o mestre põe as regiões; o jogador recebe só as visíveis, sem o teleporte e o aviso', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  const estado = cookie => m.pedir('/api/mesa/estado', { cookie }).then(r => r.json);
  const criar = (regiao, cookie) => m.op('regiao.criar', { cena: ids.cena, regiao }, cookie);
  assert.equal((await criar({ formas: [retangulo(0, 0, 100, 100)] }, ana.cookie)).status, 403, 'só o mestre');
  assert.equal((await criar({ formas: [] })).status, 400, 'sem forma');
  assert.equal((await criar({ formas: [circulo(0, 0, 50, { buraco: true })] })).status, 400, 'só buraco');
  assert.equal((await criar({ formas: [{ tipo: 'poligono', pontos: [[0, 0], [10, 10]] }] })).status, 400, 'o polígono de dois pontos não é forma');
  assert.equal((await criar({ formas: [retangulo(0, 0, 100, 100)], teleporte: 'nao-existe' })).status, 400, 'o destino é uma região desta cena');
  const saida = (await criar({ nome: 'Saída', formas: [circulo(1500, 500, 100)] })).json.resultado.regiao;
  const esgoto = (await criar({ nome: 'Esgoto', formas: [retangulo(300, 400, 200, 200)], teleporte: saida, aviso: { texto: 'Um bueiro aberto.', quem: 'mestre' } })).json.resultado.regiao;
  const lama = (await criar({ nome: 'Lama', visivel: true, terreno: 2, formas: [retangulo(100, 200, 100, 300), { tipo: 'poligono', pontos: [[0, 0], [5, 0], [5, 5], ['x', 1]] }, { tipo: 'nada' }], aviso: { texto: '  O chão afunda.  ', quando: 'qualquer', quem: 'ninguém' } })).json.resultado.regiao;
  const doMestre = (await estado()).cena.regioes;
  assert.deepEqual(doMestre.map(regiao => regiao.nome), ['Saída', 'Esgoto', 'Lama']);
  assert.deepEqual(doMestre[1], { id: esgoto, nome: 'Esgoto', formas: [retangulo(300, 400, 200, 200)], visivel: false, terreno: 1, teleporte: saida, aviso: { texto: 'Um bueiro aberto.', quem: 'mestre', quando: 'entrar' } });
  assert.deepEqual(doMestre[2].formas, [retangulo(100, 200, 100, 300), { tipo: 'poligono', pontos: [[0, 0], [5, 0], [5, 5]] }], 'o ponto torto sai, e a forma que não existe também');
  assert.deepEqual(doMestre[2].aviso, { texto: 'O chão afunda.', quem: 'todos', quando: 'entrar' });
  const daAna = (await estado(ana.cookie)).cena.regioes;
  assert.deepEqual(daAna, [{ id: lama, nome: 'Lama', formas: doMestre[2].formas, terreno: 2, visivel: true }], 'só a visível, e dela só a forma e o terreno');
  // Editar: o nome e o terreno; dx e dy levam as formas (o polígono também); o teleporte para ela mesma não.
  assert.equal((await m.op('regiao.editar', { regiao: lama, mudancas: { nome: 'Lodo' } }, ana.cookie)).status, 403);
  assert.equal((await m.op('regiao.editar', { regiao: esgoto, mudancas: { teleporte: esgoto } })).status, 400);
  assert.equal((await m.op('regiao.editar', { regiao: 'nao-existe', mudancas: {} })).status, 404);
  assert.equal((await m.op('regiao.editar', { regiao: lama, mudancas: { nome: 'Lodo', terreno: 3, dx: 10, dy: -20 } })).status, 200);
  const lodo = (await estado()).cena.regioes[2];
  assert.deepEqual([lodo.nome, lodo.terreno, lodo.formas], ['Lodo', 3, [retangulo(110, 180, 100, 300), { tipo: 'poligono', pontos: [[10, -20], [15, -20], [15, -15]] }]]);
  assert.deepEqual(lodo.aviso, doMestre[2].aviso, 'o resto fica');
  await m.op('regiao.editar', { regiao: lama, mudancas: { visivel: false, aviso: null, teleporte: saida } });
  const escondida = (await estado()).cena.regioes[2];
  assert.deepEqual([escondida.visivel, escondida.aviso, escondida.teleporte, escondida.terreno], [false, null, saida, 3], 'o terreno fica');
  assert.deepEqual((await estado(ana.cookie)).cena.regioes, [], 'a escondida some do jogador');
  // Apagar a de destino desliga o teleporte que ia para ela.
  assert.equal((await m.op('regiao.apagar', { regiao: saida }, ana.cookie)).status, 403);
  assert.equal((await m.op('regiao.apagar', { regiao: saida })).status, 200);
  assert.deepEqual((await estado()).cena.regioes.map(regiao => [regiao.nome, regiao.teleporte]), [['Esgoto', null], ['Lodo', null]]);
});

test('o servidor: o terreno difícil nos metros do turno, o aviso no chat e o teleporte', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  const estado = cookie => m.pedir('/api/mesa/estado', { cookie }).then(r => r.json);
  const criar = regiao => m.op('regiao.criar', { cena: ids.cena, regiao }).then(r => r.json.resultado.regiao);
  const saida = await criar({ nome: 'Saída', formas: [circulo(1500, 500, 100)] });
  const esgoto = await criar({ nome: 'Esgoto', formas: [retangulo(300, 400, 200, 200)], teleporte: saida, aviso: { texto: 'Um bueiro aberto.', quem: 'mestre' } });
  const lama = await criar({ nome: 'Lama', visivel: true, terreno: 2, formas: [retangulo(100, 200, 100, 300)], aviso: { texto: 'O chão afunda.' } });
  await m.op('combate.iniciar', { cena: ids.cena, tokens: [ids.jax, ids.capanga] });
  if ((await estado()).combate.ordem[0].token !== ids.jax) await m.op('combate.proximo', {});
  // O Jax desce 3 quadrados (6 m), de y 150 a 450: os 250 de baixo na lama (× 2). Dos 12 pedaços, 10 na lama: 11 m.
  const doBruno = await m.ouvir(bruno.cookie);
  doBruno.limpar();
  assert.equal((await m.op('token.mover', { token: ids.jax, x: 150, y: 450 }, ana.cookie)).status, 200);
  assert.equal((await estado(ana.cookie)).combate.turno.metros, 11);
  assert.ok(await doBruno.esperar(item => item.evento === 'registro' && /Lama: O chão afunda/.test(item.data.texto)), 'o aviso chega ao vivo');
  // Os avisos das regiões (o nome inteiro do token, o da região e o texto), sem os do combate.
  const avisos = async cookie => (await estado(cookie)).registro.filter(entrada => entrada.tipo === 'sistema' && entrada.texto.includes(' · ')).map(entrada => entrada.texto.replace(/^Jax "Ferrugem" Moreno/, 'Jax').replace(/^Iris "Nyx" Tanaka/, 'Nyx'));
  assert.deepEqual(await avisos(ana.cookie), ['Jax · Lama: O chão afunda.'], 'o aviso ao entrar, para todos');
  assert.deepEqual(await avisos(bruno.cookie), ['Jax · Lama: O chão afunda.']);
  // O jogador recebe a região visível que muda.
  const daAna = await m.ouvir(ana.cookie);
  daAna.limpar();
  await m.op('regiao.editar', { regiao: lama, mudancas: { nome: 'Lama funda' } });
  assert.deepEqual((await daAna.esperar(item => item.evento === 'regioes')).data.regioes.map(regiao => [regiao.nome, regiao.aviso]), [['Lama funda', undefined]]);
  await m.op('regiao.editar', { regiao: lama, mudancas: { nome: 'Lama' } });
  // Andar dentro dela não avisa de novo; sair dela também não (o aviso é ao entrar).
  await m.op('token.mover', { token: ids.jax, x: 150, y: 350 }, ana.cookie);
  await m.op('token.mover', { token: ids.jax, x: 150, y: 650 }, ana.cookie);
  assert.equal((await avisos(ana.cookie)).length, 1);
  // Ao sair, só para o mestre.
  await m.op('regiao.editar', { regiao: lama, mudancas: { aviso: { texto: 'Saiu da lama.', quem: 'mestre', quando: 'sair' } } });
  const doMestreAntes = (await avisos()).length;
  await m.op('token.mover', { token: ids.jax, x: 150, y: 450 }, ana.cookie);
  assert.equal((await avisos()).length, doMestreAntes, 'ao entrar, nada');
  await m.op('token.mover', { token: ids.jax, x: 150, y: 50 }, ana.cookie);
  assert.equal((await avisos()).length, doMestreAntes + 1, 'ao sair, o aviso');
  assert.equal((await avisos(ana.cookie)).length, 1, 'o jogador não vê');
  assert.deepEqual((await avisos()).slice(-1), ['Jax · Lama: Saiu da lama.']);
  // O token escondido: o aviso para todos vai só ao mestre.
  await m.op('regiao.editar', { regiao: lama, mudancas: { aviso: { texto: 'Pisou na lama.' } } });
  await m.op('token.editar', { token: ids.capanga, escondido: true });
  // (Pela esquerda e depois para cima: a reta passaria pelo esgoto.)
  await m.op('token.mover', { token: ids.capanga, x: 150, y: 300, caminho: [{ x: 150, y: 750 }] });
  assert.equal((await avisos(ana.cookie)).length, 1);
  assert.deepEqual((await avisos()).slice(-1), ['Guarda-costas · Lama: Pisou na lama.']);
  // O teleporte: a Nyx vai de (250, 150) a (400, 700) e entra no esgoto no caminho: aparece na saída, no centro do
  // quadrado do meio dela (1550, 550). O resto do caminho fica. O aviso do esgoto é só do mestre.
  // Com a visão ligada e uma parede no meio do mapa: daqui ela não vê a saída. O evento do token diz que ele saltou (aparece
  // lá, sem andar até lá), e o explorado marca onde ela chegou.
  await m.op('cena.editar', { cena: ids.cena, visao: true });
  await m.op('parede.criar', { cena: ids.cena, paredes: [{ c: [1000, -100, 1000, 1600] }] });
  await m.op('visao.esquecer', { cena: ids.cena });
  const daNyx = await m.ouvir(bruno.cookie);
  daNyx.limpar();
  const antes = (await avisos()).length;
  assert.equal((await m.op('token.mover', { token: ids.nyx, x: 400, y: 700 }, bruno.cookie)).status, 200);
  const nyx = (await estado(bruno.cookie)).cena.tokens.find(token => token.id === ids.nyx);
  assert.deepEqual([nyx.x, nyx.y], [1550, 550]);
  const salto = (await daNyx.esperar(item => item.evento === 'token' && item.data.id === ids.nyx)).data;
  assert.deepEqual([salto.saltou, salto.caminho, salto.x, salto.y], [true, undefined, 1550, 550]);
  const E = require('./mesa-explorado');
  await new Promise(resolve => setTimeout(resolve, 300));
  const mapa = E.abrir((await estado(bruno.cookie)).cena.explorado, 2000, 1500);
  const viu = (x, y) => Boolean(mapa.vistas[Math.floor(y / mapa.celula) * mapa.colunas + Math.floor(x / mapa.celula)]);
  assert.deepEqual([viu(1550, 550), viu(1700, 900), viu(350, 450)], [true, true, true], 'onde chegou e o caminho até o esgoto');
  assert.deepEqual((await avisos()).slice(antes), ['Nyx · Esgoto: Um bueiro aberto.']);
  assert.deepEqual((await avisos(bruno.cookie)).filter(texto => texto.includes('Esgoto')), []);
  // Quem já está na saída e anda nela não volta: só quem entra vai.
  await m.op('token.mover', { token: ids.nyx, x: 1450, y: 450 }, bruno.cookie);
  assert.deepEqual((await estado()).cena.tokens.filter(token => token.id === ids.nyx).map(token => [token.x, token.y]), [[1450, 450]]);
  // Sem o destino, o esgoto é só um lugar.
  await m.op('regiao.apagar', { regiao: saida });
  await m.op('token.mover', { token: ids.jax, x: 400, y: 500 }, ana.cookie);
  assert.deepEqual((await estado()).cena.tokens.filter(token => token.id === ids.jax).map(token => [token.x, token.y]), [[400, 500]]);
  // Com um destino de novo, quem sai do esgoto não vai: o teleporte é de quem entra.
  const outraSaida = await criar({ nome: 'Outra saída', formas: [circulo(1500, 1200, 100)] });
  await m.op('regiao.editar', { regiao: esgoto, mudancas: { teleporte: outraSaida } });
  await m.op('token.mover', { token: ids.jax, x: 650, y: 850 }, ana.cookie);
  assert.deepEqual((await estado()).cena.tokens.filter(token => token.id === ids.jax).map(token => [token.x, token.y]), [[650, 850]]);
  // No combate, quem salta paga só o caminho até a borda: de (650, 450) para a esquerda, o esgoto começa em x 500
  // (1,5 quadrado, que a grade arredonda para 2: 4 m); o resto do caminho, até a lama (mais 10 m), não conta.
  await m.op('token.mover', { token: ids.jax, x: 650, y: 450 }, ana.cookie);
  const metrosAntes = (await estado()).combate.turno.metros;
  await m.op('token.mover', { token: ids.jax, x: 150, y: 450 }, ana.cookie);
  assert.equal((await estado()).combate.turno.metros - metrosAntes, 4);
  assert.deepEqual((await estado()).cena.tokens.filter(token => token.id === ids.jax).map(token => [token.x, token.y]), [[1550, 1250]]);
});

test('o servidor: a cena copiada e a importada trazem as regiões, com o teleporte para o id novo', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const ids = await cenaComTokens(m, ana, bruno);
  const criar = regiao => m.op('regiao.criar', { cena: ids.cena, regiao }).then(r => r.json.resultado.regiao);
  const saida = await criar({ nome: 'Saída', formas: [circulo(1500, 500, 100)] });
  const esgoto = await criar({ nome: 'Esgoto', formas: [retangulo(300, 400, 200, 200)], teleporte: saida });
  const outra = (await m.pedir('/api/campanhas', { method: 'POST', body: { nome: 'Corpo e Alma' } })).json.campanha.id;
  assert.equal((await m.op('cena.copiarPara', { cena: ids.cena, para: outra })).status, 200);
  const copia = (await m.pedir(`/api/mesa/estado?campanha=${outra}`)).json.cena.regioes;
  assert.deepEqual(copia.map(regiao => regiao.nome), ['Saída', 'Esgoto']);
  assert.ok(copia.every(regiao => ![saida, esgoto].includes(regiao.id)), 'ids novos');
  assert.equal(copia[1].teleporte, copia[0].id, 'o teleporte vai para a saída da cópia');
  // A importação: o ref é o id do Foundry; o teleporte aponta o ref. A região sem forma fica de fora; o destino que não veio
  // desliga.
  const cena = {
    nome: 'Esgotos', largura: 2000, altura: 1500, grade: { tamanho: 100 }, origem: { mundo: 'teste', id: 'cena1' },
    regioes: [
      { ref: 'r1', nome: 'Entrada', formas: [retangulo(0, 0, 100, 100)], teleporte: 'r2' },
      { ref: 'r2', nome: 'Fundo', formas: [circulo(1000, 1000, 100)], teleporte: 'r9' },
      { ref: 'r3', nome: 'Nada', formas: [] },
      'lixo'
    ]
  };
  const importada = (await m.op('cena.importar', { cena })).json.resultado.cena;
  await m.op('cena.ativar', { cena: importada });
  const regioesDe = async () => (await m.pedir('/api/mesa/estado').then(r => r.json)).cena.regioes;
  let lista = await regioesDe();
  assert.deepEqual(lista.map(regiao => [regiao.nome, regiao.importada]), [['Entrada', true], ['Fundo', true]]);
  assert.deepEqual([lista[0].teleporte, lista[1].teleporte], [lista[1].id, null]);
  // Importar de novo troca as do Foundry; a que o mestre fez aqui fica.
  await m.op('regiao.criar', { cena: importada, regiao: { nome: 'Minha', formas: [retangulo(500, 500, 100, 100)] } });
  await m.op('cena.importar', { cena: { ...cena, regioes: [cena.regioes[1]] }, substituir: true });
  lista = await regioesDe();
  assert.deepEqual(lista.map(regiao => regiao.nome), ['Minha', 'Fundo']);
});
