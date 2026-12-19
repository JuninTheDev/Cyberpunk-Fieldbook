// O desenho do token (mesa-token-tela.js) com uma tela de mentira: o que aparece em cada caso. O visual, as fotos conferem.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('o token: o corpo é feito uma vez, o ferimento fecha o arco, e o nome some de longe', () => {
  const feitas = [];
  const nova = () => {
    const tela = { width: 0, height: 0, feitos: [] };
    const c = new Proxy({ canvas: tela, globalAlpha: 1 }, {
      get: (alvo, nome) => (nome in alvo ? alvo[nome] : /Gradient$/.test(String(nome)) ? () => ({ addColorStop() {} }) : (...args) => { tela.feitos.push([nome, args, alvo.strokeStyle, alvo.fillStyle]); }),
      set: (alvo, nome, valor) => { alvo[nome] = valor; return true; }
    });
    tela.getContext = () => c;
    feitas.push(tela);
    return tela;
  };
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-token-tela.js'), 'utf8'), { window, document: { createElement: nova }, Math, Map });
  const tela = nova();
  const rotulos = [];
  const desenhista = window.mesaTokenTela.novo({ ctx: tela.getContext(), rotulo: texto => rotulos.push(texto), calmo: () => false });
  const token = { cor: '#ff3158', estado: 'Sem ferimentos', hp: { atual: 20, max: 40 } };
  const p = { agora: 0, px: 1, g: 100, r: 44, e: 1, letras: 'JM', nome: 'Ferrugem', estados: [['CAÍDO', '#fff']], nivel: 1 };
  const desenhar = (mudou = {}, dele = {}) => { tela.feitos.length = 0; rotulos.length = 0; desenhista.desenhar({ ...token, ...dele }, 500, 500, { ...p, ...mudou }); return { rotulos: [...rotulos], arcos: tela.feitos.filter(([nome]) => nome === 'arc').map(([, args]) => args), barras: tela.feitos.filter(([nome]) => nome === 'fillRect').map(([, args, , cor]) => [args[2], cor]) }; };
  const antes = feitas.length;
  assert.deepEqual(desenhar().rotulos, ['CAÍDO', 'Ferrugem']);
  desenhar();
  desenhar({ agora: 999 });
  assert.equal(feitas.length, antes + 1, 'o corpo fica pronto');
  desenhar({}, { cor: '#00ff00' });
  assert.equal(feitas.length, antes + 2, 'outra cor, outro corpo');
  // De longe (um quadrado com menos de 30 px na tela), só o nome do escolhido, do da vez e do que está sob o mouse.
  assert.deepEqual(desenhar({ px: 4 }).rotulos, ['CAÍDO']);
  for (const caso of [{ vez: true }, { escolhido: true }, { sobre: true }]) assert.deepEqual(desenhar({ px: 4, ...caso }).rotulos, ['CAÍDO', 'Ferrugem'], JSON.stringify(caso));
  // O ferimento: um terço, dois terços, a volta toda. Morto, sem arco.
  const volta = estado => { const arco = desenhar({}, { estado }).arcos.pop(); return arco ? Math.round((arco[4] - arco[3]) / (Math.PI * 2) * 100) : 0; };
  assert.deepEqual(['Sem ferimentos', 'Levemente Ferido', 'Gravemente Ferido', 'Mortalmente Ferido'].map(volta), [0, 33, 67, 100]);
  assert.equal(desenhar({}, { estado: 'Mortalmente Ferido', morto: true }).arcos.length, 0);
  // A barra de HP nunca fica menor que 26 px na tela, e só existe para quem recebeu o HP.
  assert.ok(desenhar({ px: 4 }).barras[0][0] >= 26 * 4);
  // Com o HP cheio, a barra só aparece no escolhido e no do mouse (dez barras cheias só faziam barulho).
  assert.equal(desenhar({}, { hp: { atual: 40, max: 40 } }).barras.length, 0, 'HP cheio: sem barra');
  for (const caso of [{ escolhido: true }, { sobre: true }]) assert.ok(desenhar(caso, { hp: { atual: 40, max: 40 } }).barras.length > 0, `HP cheio e ${JSON.stringify(caso)}: com barra`);
  // As cores: o anel do escolhido é ciano, e os arcos da vez são amarelos (como a faixa da vez no topo).
  const tracos = mudou => { tela.feitos.length = 0; desenhista.desenhar(token, 500, 500, { ...p, ...mudou }); return new Set(tela.feitos.filter(([nome]) => nome === 'stroke').map(([, , cor]) => cor)); };
  const escolhido = tracos({ escolhido: true });
  assert.ok(escolhido.has('#00ffd2') && !escolhido.has('#f8ef02'), `o escolhido: ${[...escolhido]}`);
  const daVez = tracos({ vez: true });
  assert.ok(daVez.has('#f8ef02') && !daVez.has('#00ffd2'), `a vez: ${[...daVez]}`);
  assert.equal(desenhar({}, { hp: undefined }).barras.length, 0);
  assert.equal(desenhar({ fantasma: true }).rotulos.length, 0, 'o fantasma do arrasto não tem nome nem barra');
});
