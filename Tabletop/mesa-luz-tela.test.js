// O desenho da luz (mesa-luz-tela.js) com telas de mentira: o que é refeito em cada caso. O que aparece, as fotos conferem.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const V = require('./mesa-visao');

// Um canvas que aceita tudo e não desenha nada. relogio: performance.now() parado ou andando, para o limite por quadro.
function pagina() {
  const conta = { poligonos: [], imagens: 0, relogio: 0, passo: 0 };
  const degrade = { addColorStop() {} };
  const telaNova = () => {
    const tela = { width: 300, height: 150 };
    const c = new Proxy({ canvas: tela }, {
      get: (alvo, nome) => (nome in alvo ? alvo[nome] : /^create.*Gradient$/.test(String(nome)) ? () => degrade : nome === 'drawImage' ? () => { conta.imagens += 1; } : nome === 'createImageData' ? (l, a) => ({ data: new Uint8ClampedArray(l * a * 4) }) : () => {}),
      set: (alvo, nome, valor) => { alvo[nome] = valor; return true; }
    });
    tela.getContext = () => c;
    return tela;
  };
  const window = {
    mesaVisao: { ...V, poligono: (paredes, olho, l, a, m, opcoes = {}) => { conta.poligonos.push({ tipo: opcoes.tipo === V.LUZ ? 'luz' : 'olho', x: olho.x, y: olho.y }); return V.poligono(paredes, olho, l, a, m, opcoes); } },
    mesaLuz: require('./mesa-luz'), mesaExplorado: require('./mesa-explorado'), matchMedia: () => ({ matches: false })
  };
  const document = { createElement: telaNova };
  const performance = { now: () => { conta.relogio += conta.passo; return conta.relogio; } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mesa-luz-tela.js'), 'utf8'), { window, document, performance, Path2D: class { moveTo() {} lineTo() {} closePath() {} arc() {} }, Uint8Array });
  return { conta, motor: window.mesaLuzTela.novo(), ctx: telaNova().getContext() };
}
const parede = (c, extra = {}) => ({ c, porta: 0, estado: 0, visao: 20, luz: 20, movimento: 20, ...extra });

test('a porta que abre só refaz as luzes que a têm no alcance, e o quadro parado não refaz nada', () => {
  const { conta, motor, ctx } = pagina();
  const porta = parede([1000, 100, 1000, 200], { porta: 1 });
  const paredes = [porta, parede([1000, 0, 1000, 100]), parede([3000, 0, 3000, 4000])];
  const luz = (chave, x, y) => ({ chave, x, y, claro: 100, penumbra: 300, cor: '#ff0000', intensidade: 0.5, semente: 0 });
  const p = { ctx, vista: { x: 0, y: 0, escala: 0.4 }, dpr: 1, versao: '1', escuridao: 0.8, global: false, mestre: false, olhos: [{ x: 800, y: 150, alcance: 600 }], luzes: [luz('a', 900, 150), luz('b', 2000, 2000), luz('c', 2900, 2500)], cena: { largura: 4000, altura: 4000, margem: { x: 0, y: 0 }, quadrado: 100, paredes } };
  motor.abrirExplorado(null, 4000, 4000);
  const quadro = agora => { conta.poligonos.length = 0; const quer = motor.desenhar(p, agora); return { quer, olhos: conta.poligonos.filter(i => i.tipo === 'olho').length, luzes: [...new Set(conta.poligonos.filter(i => i.tipo === 'luz').map(i => p.luzes.reduce((a, b) => (Math.hypot(a.x - i.x, a.y - i.y) < Math.hypot(b.x - i.x, b.y - i.y) ? a : b)).chave))] }; };
  assert.deepEqual(quadro(0), { quer: 1, olhos: 1, luzes: ['a', 'b', 'c'] });
  assert.deepEqual(quadro(1000), { quer: 0, olhos: 0, luzes: [] }, 'acesas, e nada mais a fazer');
  conta.imagens = 0;
  quadro(1010);
  assert.equal(conta.imagens, 3, 'parado, só põe o que já está pronto por cima do mapa');
  assert.ok(motor.explorado().vistas.some(v => v) && motor.explorado().vistas.some(v => !v), 'marcou o que viu, e só');
  // A porta abre: a luz ao lado dela é refeita; as longe continuam com a figura de antes.
  porta.estado = 1;
  p.versao = '2';
  assert.deepEqual(quadro(2000), { quer: 1, olhos: 1, luzes: ['a'] });
  assert.deepEqual(quadro(2600), { quer: 0, olhos: 0, luzes: [] });
  // Uma ponta de parede que o mestre arrasta, perto dela: também.
  p.cena.paredes = [porta, parede([1000, 40, 1000, 100]), paredes[2]];
  p.versao = '3';
  assert.deepEqual(quadro(2700).luzes, ['a']);
  quadro(2990);
  // O zoom e o arrasto do mapa não refazem sombra nenhuma. A luz que muda de cor refaz só ela.
  p.vista = { x: 300, y: 100, escala: 0.3 };
  assert.deepEqual(quadro(3000).luzes, []);
  p.luzes[1] = { ...p.luzes[1], cor: '#00ff00' };
  assert.deepEqual(quadro(3010).luzes, ['b']);
  // A animação pede quadros, mas não refaz polígono.
  p.luzes[2] = { ...p.luzes[2], animacao: 'pulsar', velocidade: 5 };
  assert.deepEqual(quadro(4000), { quer: 2, olhos: 0, luzes: [] });
  assert.deepEqual(quadro(4040), { quer: 2, olhos: 0, luzes: [] });
});

test('muitas luzes novas entram aos poucos: um limite de tempo por quadro', () => {
  const { conta, motor, ctx } = pagina();
  conta.passo = 4;   // cada olhada no relógio passa 4 ms
  const luzes = Array.from({ length: 10 }, (_, i) => ({ chave: `l${i}`, x: 300 + i * 300, y: 500, claro: 50, penumbra: 100, intensidade: 0.5, semente: 0 }));
  const p = { ctx, vista: { x: 0, y: 0, escala: 1 }, dpr: 1, versao: '1', escuridao: 1, global: true, mestre: true, olhos: null, luzes, cena: { largura: 4000, altura: 1000, margem: { x: 0, y: 0 }, quadrado: 100, paredes: [] } };
  let quadros = 0;
  let quer = 1;
  while (quer && quadros < 50) { conta.poligonos.length = 0; quer = motor.desenhar(p, quadros * 400); assert.ok(conta.poligonos.length <= 3, `quadro ${quadros}: ${conta.poligonos.length}`); quadros += 1; }
  assert.ok(quadros >= 4 && quadros < 30, `acendeu tudo em ${quadros} quadros`);
  // Num aparelho lento, o token anda a cada quadro e a vista custa caro: as luzes esperam, mas não para sempre.
  Object.assign(p, { luzes: luzes.map(luz => ({ ...luz, chave: `n${luz.chave}` })), global: false, olhos: [{ x: 100, y: 500, alcance: 300 }] });
  const feitas = [];
  for (let i = 0; i < 12; i += 1) { conta.poligonos.length = 0; p.olhos = [{ x: 100 + i, y: 500, alcance: 300 }]; motor.desenhar(p, 50000 + i * 20); feitas.push(conta.poligonos.filter(item => item.tipo === 'luz').length); }
  assert.ok(feitas.slice(0, 3).every(n => n === 0) && feitas[3] > 0 && feitas[7] > 0, JSON.stringify(feitas));
});

test('a treva: escurece o token que está nela (o mestre, menos), e só a visão no escuro explora o que está nela', () => {
  const { conta, motor, ctx } = pagina();
  const treva = { chave: 't', x: 1000, y: 500, claro: 100, penumbra: 200, cor: null, intensidade: 0.5, semente: 0, trevas: true };
  const p = { ctx, vista: { x: 0, y: 0, escala: 0.4 }, dpr: 1, versao: '1', escuridao: 0, global: true, mestre: false, olhos: [{ x: 300, y: 500, alcance: 3000 }], luzes: [treva], cena: { largura: 2000, altura: 1000, margem: { x: 0, y: 0 }, quadrado: 100, paredes: [] } };
  motor.abrirExplorado(null, 2000, 1000);
  const quadro = agora => { conta.poligonos.length = 0; motor.desenhar(p, agora); return conta.poligonos.filter(i => i.tipo === 'luz').length; };
  assert.equal(quadro(0), 1, 'a treva tem a figura dela');
  quadro(1000);
  assert.ok(motor.claridade({ x: 1000, y: 500 }, 0, false) < 0.05, 'no meio da treva, de dia: escuro');
  const doMestre = motor.claridade({ x: 1000, y: 500 }, 0, true);
  assert.ok(doMestre > 0.2 && doMestre < 0.3, 'o mestre vê mais claro');
  assert.equal(motor.claridade({ x: 1500, y: 500 }, 0, false), 1, 'fora dela, o dia');
  const borda = motor.claridade({ x: 1170, y: 500 }, 0, false);
  assert.ok(borda > 0.5 && borda < 0.95, 'na penumbra, ela some devagar');
  const viu = (x, y) => { const m = motor.explorado(); return Boolean(m.vistas[Math.floor(y / m.celula) * m.colunas + Math.floor(x / m.celula)]); };
  assert.deepEqual([viu(600, 500), viu(1000, 500), viu(1500, 500)], [true, false, true], 'o explorado não marca a treva');
  p.olhos = [{ ...p.olhos[0], escuro: true }];
  quadro(2000);
  assert.ok(viu(1000, 500), 'a visão no escuro marca');
  // O mestre (o ver como): a figura da treva é refeita, com a cor dele.
  p.mestre = true;
  assert.equal(quadro(3000), 1);
  // Sem a visão e de dia, só a treva escurece o mapa: o mapa de luz entra, e a treva não pinta como luz.
  p.olhos = null;
  p.vista = { x: 0, y: 0, escala: 0.1 };
  quadro(4000);
  conta.imagens = 0;
  p.vista = { x: 10, y: 0, escala: 0.1 };
  quadro(5000);
  const comTreva = conta.imagens;
  conta.imagens = 0;
  p.luzes = [{ ...treva, trevas: false, chave: 'l' }];
  quadro(6000);
  quadro(7000);
  conta.imagens = 0;
  p.vista = { x: 20, y: 0, escala: 0.1 };
  quadro(8000);
  // A treva: o mapa de luz e o brilho apagados por ela (2) e o mapa de luz e o brilho por cima do mapa (3). A luz: ela
  // somada no mapa de luz e no brilho (2) e o brilho por cima (2; de dia e sem a visão, o mapa de luz não entra).
  assert.deepEqual([comTreva, conta.imagens], [5, 4]);
});

test('a treva que sai: o que ela escondia entra no explorado, sem ninguém andar', () => {
  const { motor, ctx } = pagina();
  const p = { ctx, vista: { x: 0, y: 0, escala: 0.1 }, dpr: 1, versao: '1', escuridao: 0, global: true, mestre: false, olhos: [{ x: 300, y: 500, alcance: 3000 }], luzes: [{ chave: 't', x: 1000, y: 500, claro: 100, penumbra: 200, cor: null, intensidade: 0.5, semente: 0, trevas: true }], cena: { largura: 2000, altura: 1000, margem: { x: 0, y: 0 }, quadrado: 100, paredes: [] } };
  const viu = (x, y) => { const m = motor.explorado(); return Boolean(m.vistas[Math.floor(y / m.celula) * m.colunas + Math.floor(x / m.celula)]); };
  motor.abrirExplorado(null, 2000, 1000);
  motor.desenhar(p, 0);
  motor.desenhar(p, 1000);
  assert.equal(viu(1000, 500), false);
  p.luzes = [];
  motor.desenhar(p, 2000);
  motor.desenhar(p, 3000);
  assert.equal(viu(1000, 500), true);
});
