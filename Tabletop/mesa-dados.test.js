// Os dados 3D (M28, onda 4): quais dados cada cartão rolou, as formas, a face que termina para cima e o palco. O visual, as
// fotos conferem.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const D = require('./mesa-dados');
const { montar, fichaJax, fichaNyx, cenaComTokens } = require('./teste-ajuda');

const curto = lista => lista.map(dado => [dado.chave, dado.faces, dado.valor, dado.cor + (dado.segundo ? '+' : '')].join(' '));
const teste = (dado, extra = 0) => ({ partes: [], dado, extra, total: dado + extra });

test('dados: cada tipo de cartão diz o que rolou', () => {
  const de = entrada => curto(D.dadosDaEntrada(entrada));
  assert.deepEqual(de({ rolagem: { tipo: 'teste', ...teste(7) } }), ['teste 10 7 autor']);
  assert.deepEqual(de({ rolagem: { tipo: 'teste', ...teste(1, -4) } }), ['teste 10 1 autor', 'teste+ 10 4 autor+'], 'o 1 rola outro, que desconta');
  assert.deepEqual(D.dadosDaEntrada({ rolagem: teste(10, 3) }).map(dado => dado.critico), ['sucesso', 'sucesso']);
  assert.deepEqual([D.dadosDaEntrada({ rolagem: teste(1, -3) })[0].critico, D.dadosDaEntrada({ rolagem: teste(5) })[0].critico], ['falha', '']);
  assert.deepEqual(de({ rolagem: { tipo: 'dados', rotulo: '2d20+3', dados: [20, 3] } }), ['dados.0 20 20 autor', 'dados.1 20 3 autor']);
  assert.deepEqual(de({ rolagem: { tipo: 'lesao', dados: [2, 5] } }), ['dados.0 6 2 autor', 'dados.1 6 5 autor']);
  assert.deepEqual(de({ rolagem: { tipo: 'reconhecimento', dados: [9] } }), ['dados.0 10 9 autor']);
  assert.deepEqual(de({ rolagem: { tipo: 'instalacao', conta: 'Humanidade −3 (1d4: 3)', dados: [3] } }), ['dados.0 4 3 autor']);
  assert.deepEqual(de({ luta: { rolagens: [{ rolagem: teste(4) }, { rolagem: teste(6) }] } }), ['rolagem0 10 4 autor', 'rolagem1 10 6 contra']);
  assert.deepEqual(de({ net: { rolagens: [{ rolagem: teste(8) }] } }), ['rolagem0 10 8 autor']);
  assert.deepEqual(de({ deathSave: { dado: 10, penalidade: 1 } }), ['deathsave 10 10 autor']);
  assert.deepEqual(de({ tratamento: { teste: teste(5) } }), ['tratamento 10 5 autor']);
  assert.deepEqual(de({ perigo: { teste: teste(2), direto: { dados: [6, 1] } }, dano: { dados: [3], lesoes: [{ dados: [1, 1] }] } }),
    ['dano.0 6 3 dano', 'dano.lesao0.0 6 1 dano', 'dano.lesao0.1 6 1 dano', 'perigo 10 2 autor', 'direto.0 6 6 dano', 'direto.1 6 1 dano']);
  for (const nada of [null, {}, { tipo: 'chat', texto: 'oi' }, { tipo: 'sistema' }, { luta: {} }, { ataque: { alvos: [{ nome: 'X' }] } }]) assert.deepEqual(de(nada), []);
});

test('dados: o ataque resolvido só rola o que é novo, e a área rola o dano uma vez', () => {
  const antes = { ataque: { modo: 'tiro', rolagem: teste(10, 2), alvos: [{ nome: 'A' }] } };
  const alvo = { defesa: teste(3), dano: { dados: [4, 6, 6], lesoes: [{ dados: [2, 2] }] }, efeito: { teste: teste(8), direto: { dados: [5] } } };
  const depois = { ataque: { ...antes.ataque, alvos: [alvo], segunda: teste(9) } };
  assert.deepEqual(curto(D.dadosNovos(antes)), ['ataque 10 10 autor', 'ataque+ 10 2 autor+']);
  assert.deepEqual(curto(D.dadosNovos(depois, antes)), ['segunda 10 9 autor', 'defesa0 10 3 contra', 'dano0.0 6 4 dano', 'dano0.1 6 6 dano', 'dano0.2 6 6 dano', 'dano0.lesao0.0 6 2 dano', 'dano0.lesao0.1 6 2 dano', 'resiste0 10 8 contra', 'direto0.0 6 5 dano']);
  assert.deepEqual(D.dadosNovos({ ...depois, desfeito: true }, antes), [], 'o desfeito não rola');
  assert.deepEqual(D.dadosNovos(depois, depois), []);
  const dois = modo => curto(D.dadosNovos({ ataque: { modo, alvos: [{ dano: { dados: [1, 2] } }, { dano: { dados: [1, 2], lesoes: [{ dados: [3, 3] }] } }] } }));
  assert.equal(dois('explosivo').length, 4, 'os mesmos dados, uma vez; a lesão do segundo, sim');
  assert.equal(dois('cartucho').length, 4);
  assert.equal(dois('tiro').length, 6);
  assert.deepEqual(curto(D.dadosNovos({ ataque: { alvos: [{ rolou: [2] }, { rolou: [3] }] } })), ['dano0.0 6 2 dano', 'dano1.0 6 3 dano'], 'a cobertura e o escudo');
  assert.equal(D.dadosNovos({ rolagem: { tipo: 'dados', rotulo: '20d6', dados: Array(20).fill(1) } }).length, D.MAX);
});

test('formas: o número certo de faces, planas, e a que saiu termina virada para quem olha, em pé', () => {
  const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' e ' + b);
  for (const [forma, lados] of [[4, 3], [6, 4], [8, 3], [10, 4], [12, 5], [20, 3]]) {
    const { faces, pontas } = D.solido(forma);
    assert.equal(faces.length, forma);
    for (const face of faces) {
      assert.equal(face.pontas.length, lados, 'd' + forma);
      perto(face.normal.reduce((s, v, i) => s + v * face.cima[i], 0), 0);
      // As pontas dão a volta no sentido contrário ao do relógio, vistas de fora (o desenho conta com isso).
      const area = face.pontas.reduce((s, n, m) => { const [a, b] = [pontas[n], pontas[face.pontas[(m + 1) % lados]]]; return s + face.normal[0] * (a[1] * b[2] - a[2] * b[1]) + face.normal[1] * (a[2] * b[0] - a[0] * b[2]) + face.normal[2] * (a[0] * b[1] - a[1] * b[0]); }, 0);
      assert.ok(area > 0, 'd' + forma);
    }
    const l = D.lance(D.sorteador('x'));
    const fim = D.emMovimento(faces[0], l, D.TEMPO.rola);
    assert.deepEqual([fim.longe, fim.alto], [0, 0]);
    const olha = faces.map(face => D.aplicar(fim.giro, face.normal)[2]);
    assert.equal(olha.indexOf(Math.max(...olha)), 0, 'd' + forma + ': a primeira é a mais virada');
    assert.ok(olha[0] > 0.9 && D.aplicar(fim.giro, faces[0].cima)[1] > 0.9, 'e o número, em pé');
    assert.deepEqual(D.emMovimento(faces[0], l, 99999).giro, fim.giro);
  }
  assert.deepEqual([2, 3, 4, 6, 7, 10, 11, 20, 100].map(D.formaDe), [4, 4, 4, 6, 8, 10, 12, 20, 20]);
  assert.deepEqual(D.numeros(6, 4, 6), [4, 1, 2, 3, 5, 6]);
  assert.equal(D.numeros(100, 87, 20)[0], 87);
  assert.deepEqual(D.numeros(2, 1, 4), [1, 2, 2, 2]);
});

test('movimento: sai de longe, para, e o mesmo cartão rola igual para todos', () => {
  const face = D.solido(6).faces[0];
  const l = D.lance(D.sorteador('cartao'));
  assert.deepEqual(D.lance(D.sorteador('cartao')), l);
  assert.notDeepEqual(D.lance(D.sorteador('outro')), l);
  assert.equal(D.emMovimento(face, l, -1), null, 'o segundo dado espera a vez');
  assert.equal(D.emMovimento(face, l, 0).longe, 1);
  assert.notDeepEqual(D.emMovimento(face, l, 100).giro, D.emMovimento(face, l, 900).giro);
  const { rola, segundo, fica, some } = D.TEMPO;
  assert.deepEqual([D.paraEm([]), D.paraEm([{}]), D.paraEm([{}, { segundo: true }])], [0, rola, rola + segundo]);
  assert.equal(D.acabaEm([{}]), rola + fica + some);
});

test('tela: o palco põe um lance por fileira, o segundo d10 entra depois, e tudo some no fim', () => {
  const window = { mesaDados: D };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-dados-tela.js'), 'utf8'), { window, Math, Map, String, Number });
  const feitos = [];
  const ctx = new Proxy({ globalAlpha: 1 }, { get: (alvo, nome) => (nome in alvo ? alvo[nome] : /Gradient$/.test(String(nome)) ? () => { feitos.push([nome]); return { addColorStop() {} }; } : (...args) => feitos.push([nome, args, alvo.globalAlpha])), set: (alvo, nome, valor) => { alvo[nome] = valor; return true; } });
  const palco = window.mesaDadosTela.palco({ area: () => ({ x0: 100, y0: 0, x1: 900, y1: 600 }) });
  const quadro = agora => { feitos.length = 0; const vivo = palco.desenhar(ctx, agora); return { vivo, sombras: feitos.filter(([nome]) => nome === 'ellipse').map(([, args, alfa]) => [Math.round(args[0]), Math.round(args[1]), alfa]), textos: feitos.filter(([nome]) => nome === 'fillText').map(([, args]) => args[0]), brilhos: feitos.filter(([nome]) => nome === 'createRadialGradient').length }; };
  assert.equal(quadro(0).vivo, false);
  const doTeste = D.dadosDaEntrada({ rolagem: teste(10, 6) });
  palco.comecar({ id: 'a', dados: doTeste, cor: '#00ff00', agora: 0 });
  assert.equal(quadro(100).sombras.length, 1);
  assert.equal(quadro(800).sombras.length, 2, 'o segundo já saiu');
  const parado = quadro(1700);
  assert.ok(parado.textos.includes('10') && parado.textos.includes('6.'), 'o 6 do d10 tem o ponto');
  assert.equal(parado.brilhos, 2, 'o crítico brilha parado');
  assert.equal(quadro(500).brilhos, 0, 'rolando, não');
  // Lado a lado, no meio da área livre (x 500).
  assert.ok(parado.sombras[0][0] < 505 && parado.sombras[1][0] > 505 && parado.sombras[0][1] === parado.sombras[1][1]);
  // Outro lance enquanto o primeiro rola vai na fileira de baixo; depois que ele parou, toma o lugar.
  palco.comecar({ id: 'b', dados: D.dadosDaEntrada({ rolagem: teste(5) }), cor: '#00ff00', agora: 1000 });
  assert.equal(palco.vivos, 2);
  const os = quadro(1950).sombras;
  assert.ok(os[2][1] > os[0][1] + 30, JSON.stringify(os));
  palco.comecar({ id: 'c', dados: D.dadosDaEntrada({ rolagem: teste(5) }), cor: '#00ff00', agora: 2000 });
  assert.equal(palco.vivos, 1);
  assert.equal(quadro(2950).sombras[0][1], os[0][1], 'na primeira fileira');
  assert.ok(quadro(2000 + D.TEMPO.rola + D.TEMPO.fica + D.TEMPO.some / 2).sombras[0][2] < 0.6, 'some aos poucos');
  assert.equal(quadro(2000 + D.acabaEm([{}])).vivo, false);
  // Num celular, seis dados quebram em mais de uma fila e ficam dentro da área.
  const estreito = window.mesaDadosTela.palco({ area: () => ({ x0: 0, y0: 0, x1: 200, y1: 500 }) });
  estreito.comecar({ id: 'd', dados: D.dadosDaEntrada({ rolagem: { tipo: 'dados', rotulo: '6d6', dados: [1, 2, 3, 4, 5, 6] } }), cor: '#fff', agora: 0 });
  feitos.length = 0;
  estreito.desenhar(ctx, 900);
  const xs = feitos.filter(([nome]) => nome === 'ellipse').map(([, args]) => args);
  assert.ok(xs.every(args => args[0] > 0 && args[0] < 200) && new Set(xs.map(args => Math.round(args[1]))).size > 1, JSON.stringify(xs.map(args => args.slice(0, 2))));
});

test('servidor: os dados do dano vão no cartão do ataque e no do dano à mão', async t => {
  const m = await montar(t);
  const ana = await m.jogador('Ana', fichaJax);
  const bruno = await m.jogador('Bruno', fichaNyx);
  const { capanga, emboscada } = await cenaComTokens(m, ana, bruno);
  const ouvido = await m.ouvir();
  m.fila.push(3, 5);
  assert.equal((await m.op('dano.aplicar', { token: capanga, expressao: '2d6' })).status, 200);
  const { data } = await ouvido.esperar(item => item.evento === 'registro' && item.data.tipo === 'dano');
  assert.deepEqual(curto(D.dadosNovos(data)), ['dano.0 6 3 dano', 'dano.1 6 5 dano']);
  const arma = (await m.pedir('/api/mesa/estado')).json.cena.tokens.find(item => item.id === capanga).armas[0].id;
  // O tiro (9 no d10) e o dano: os dados do cartão são os que o servidor rolou.
  m.fila.push(9, 2, 3, 4, 5, 6);
  assert.equal((await m.op('ataque', { atacante: capanga, arma, alvo: emboscada })).status, 200);
  const troca = await ouvido.esperar(item => item.evento === 'registro.troca' && item.data.ataque && !item.data.pendente);
  const alvo = troca.data.ataque.alvos[0];
  assert.equal(alvo.acertou, true);
  const dados = D.dadosNovos(troca.data).filter(dado => dado.cor === 'dano').map(dado => dado.valor);
  assert.ok(dados.length >= 2);
  assert.equal(dados.reduce((s, v) => s + v, 0), alvo.dano.total);
  // O tiro que para na cobertura também mostra os dados dele.
  assert.equal((await m.op('cobertura', { token: emboscada, material: 'concreto', espessura: 'grossa' })).status, 200);
  ouvido.limpar();
  m.fila.push(9, 2, 3, 4, 5, 6);
  assert.equal((await m.op('ataque', { atacante: capanga, arma, alvo: emboscada })).status, 200);
  const outra = (await ouvido.esperar(item => item.evento === 'registro.troca' && item.data.ataque && !item.data.pendente)).data;
  const naCobertura = D.dadosNovos(outra).filter(dado => dado.cor === 'dano').map(dado => dado.valor);
  assert.ok(outra.ataque.alvos[0].cobertura && !outra.ataque.alvos[0].dano);
  assert.equal(naCobertura.reduce((s, v) => s + v, 0), outra.ataque.alvos[0].cobertura.total);
});

test('a página serve os dois arquivos e a tela deles', () => {
  const { pagina } = require('./pagina').carregarPagina();
  assert.ok(pagina.has('/mesa-dados.js') && pagina.has('/mesa-dados-tela.js'));
  const html = String(pagina.get('/mesa').conteudo);
  assert.ok(html.includes('id="dados-3d"') && html.indexOf('/mesa-dados.js') < html.indexOf('/mesa-dados-tela.js'));
});
