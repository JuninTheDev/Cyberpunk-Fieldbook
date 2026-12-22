// O importador do mundo do Foundry 14 (importar-foundry-14.js, importar-foundry-arquivos.js e importar-foundry.js), com um
// mundo inventado: primeiro os conversores, sem banco; depois o caminho inteiro, com o banco de verdade do Foundry (o
// classic-level do que estiver instalado neste PC; sem ele, esses testes são pulados) contra o servidor da mesa.
// Rodar: node --test Tabletop/
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { converterCena14, converterAtores14, converterDiario, playlistDosLugares, nomesDasPericias, htmlLimpo, hpMaximo } = require('./importar-foundry-14');
const { porQueNaoVai, tipoDe, backupMaisNovo, classicLevel, origemTar, mundosDe } = require('./importar-foundry-arquivos');
const { importar } = require('./importar-foundry');
const { criarServidorIsolado } = require('../tests/lib/servidor-isolado');
const { iniciar } = require('./testar');
const { montar, fichaJax } = require('./teste-ajuda');

// Uma cena de 1000 × 800 com grade de 100 e margem de 25%, e a cena 40 px deslocada para a esquerda e 30 para baixo: o
// mapa começa em (300 − 40, 200 + 30) no canvas do Foundry.
const X = 260;
const Y = 230;
const cena = (extra = {}) => ({ _id: 'cena1', name: 'Galpão', width: 1000, height: 800, padding: 0.25, shiftX: 40, shiftY: -30, initialLevel: 'n1', grid: { size: 100, type: 1, distance: 2, units: 'm' }, tokenVision: true, environment: { darknessLevel: 0.6, globalLight: { enabled: true, darkness: { max: 0.5 } } }, fog: { mode: 1 }, ...extra });
const nivel = (extra = {}) => ({ _id: 'n1', name: 'Térreo', sort: 0, elevation: { bottom: 0, top: 10 }, background: { src: 'mapas/galp%C3%A3o.webp' }, textures: { fit: 'fill', scaleX: 1, scaleY: 1 }, ...extra });
const converterUma = (c, embutidos = {}, contexto = {}) => { const lista = converterCena14(c, { niveis: [nivel()], ...embutidos }, { mundo: 'mundo', ...contexto }); assert.equal(lista.length, 1); return lista[0]; };
const perto = (recebido, esperado, texto) => assert.ok(Math.abs(recebido - esperado) < 0.01, `${texto || ''} esperava ${esperado}, veio ${recebido}`);

test('a cena do 14: o mapa vem do nível, e a margem e o deslocamento da cena valem para tudo', () => {
  const { cena: c, midias, avisos } = converterUma(cena(), {
    paredes: [{ c: [X, Y, X + 100, Y] }, { c: [X + 100, Y, X + 100, Y + 100], door: 1, ds: 2, sight: 10, light: 0, move: 20, sound: 10, dir: 1 }, { c: [X, Y, X, Y + 9], sight: 30 }, { c: [0, 0, 1, 1], levels: ['outro'] }],
    tokens: [{ _id: 't1', name: 'Drone', x: X + 200, y: Y + 300, width: 0.5, height: 0.5, sight: { enabled: true, range: 30 } }]
  });
  assert.equal(c.imagem, 'mapas/galpão.webp');
  assert.deepEqual([...midias], ['mapas/galpão.webp']);
  assert.deepEqual(c.paredes, [
    { c: [0, 0, 100, 0], porta: 0, estado: 0, movimento: 20, visao: 20, luz: 20, som: 20 },
    { c: [100, 0, 100, 100], porta: 1, estado: 2, movimento: 20, visao: 10, luz: 0, som: 10 },
    { c: [0, 0, 0, 9], porta: 0, estado: 0, movimento: 20, visao: 20, luz: 20, som: 20 }
  ], 'a parede de proximidade bloqueia, e a de outro nível não vem');
  assert.deepEqual(avisos, ['1 parede de um lado só bloqueia os dois', '1 parede de proximidade bloqueia sempre', '1 parede de outro nível ficou de fora']);
  assert.deepEqual(c.margem, { x: 340, y: 230 });
  assert.deepEqual([c.grade.x, c.grade.y, c.grade.tamanho, c.grade.metros], [40, 70, 100, 2]);
  assert.deepEqual([c.tokens[0].x, c.tokens[0].y, c.tokens[0].tamanho, c.tokens[0].alcance], [225, 325, 1, 30], 'o token de meio quadrado fica no meio dele');
  assert.deepEqual([c.visao, c.luz, c.explorado], [true, { global: false, escuridao: 0.6 }, true]);
  assert.deepEqual(c.origem, { mundo: 'mundo', id: 'cena1' });
});

test('a cena em pés vira a do RED: 5 ft são os 2 m do quadrado, com a luz e a visão junto', () => {
  const { cena: c } = converterUma(cena({ grid: { size: 140, type: 1, distance: 5, units: 'ft' } }), {
    luzes: [{ x: 0, y: 0, config: { bright: 10, dim: 20 } }], tokens: [{ _id: 't1', x: 0, y: 0, sight: { enabled: true, range: 60 }, light: { bright: 5, dim: 10 } }, { _id: 't3', x: 0, y: 0, sight: { enabled: true, range: 60, visionMode: 'darkvision' } }, { _id: 't2', x: 0, y: 0, sight: { enabled: false, range: 60 } }]
  });
  assert.deepEqual([c.grade.metros, c.grade.unidade, c.grade.tamanho], [2, 'm', 140]);
  assert.deepEqual([c.luzes[0].claro, c.luzes[0].penumbra], [4, 8]);
  assert.deepEqual([c.tokens[0].alcance, c.tokens[0].luz.claro, c.tokens[0].luz.penumbra], [24, 2, 4]);
  assert.equal(c.tokens[2].alcance, 0, 'a visão desligada não enxerga no escuro');
  assert.deepEqual(c.tokens.map(token => token.visao && token.visao.modo), [undefined, 'escuro', undefined], 'a visão no escuro vem junto');
  assert.equal(converterUma(cena({ grid: { size: 110, type: 1, distance: 8, units: 'bit' } })).cena.grade.unidade, 'bit', 'a arquitetura da NET continua em bits');
});

test('as luzes vêm com a direção, a animação e a força, e a fonte de escuridão vem como treva', () => {
  const { cena: c, avisos } = converterUma(cena(), { luzes: [
    { x: X + 10, y: Y + 20, rotation: 45, config: { bright: 2, dim: 6, angle: 60, color: '#ff7300', alpha: 0.4, luminosity: 0.9, animation: { type: 'torch', speed: 7 }, darkness: { min: 0, max: 1 } } },
    { x: X, y: Y, config: { bright: 1, dim: 1, color: null, alpha: 0.1, luminosity: 0.8, animation: { type: 'chroma', speed: 0 }, darkness: { min: 0, max: 0.3 } } },
    { x: X, y: Y, hidden: true, config: { bright: 1, dim: 1, animation: { type: 'fog', speed: 4 } } },
    { x: X, y: Y, config: { bright: 1, dim: 1, negative: true } },
    { x: X + 5, y: Y + 5, rotation: 90, config: { bright: 2, dim: 5, angle: 90, color: '#000000', negative: true, animation: { type: 'siren', speed: 3 } } },
    { x: X, y: Y, config: { bright: 1, dim: 1, animation: { type: 'wave', speed: 2 } } },
    { x: X, y: Y, config: { bright: 1, dim: 1, animation: { type: 'energy', speed: 2 } } }
  ] });
  assert.equal(c.luzes.length, 7);
  assert.deepEqual(c.luzes[0], { x: 10, y: 20, claro: 2, penumbra: 6, cor: '#ff7300', intensidade: 0.4, alpha: 0.4, angulo: 60, direcao: 45, animacao: 'tremular', velocidade: 7, escondida: false, escondido: false });
  assert.deepEqual((({ intensidade, animacao, escondida, angulo, direcao }) => ({ intensidade, animacao, escondida, angulo, direcao }))(c.luzes[1]), { intensidade: 0.8, animacao: '', escondida: true, angulo: 360, direcao: 0 }, 'sem cor, a força é a luminosidade; fora da faixa de escuridão, apagada');
  assert.deepEqual([c.luzes[2].escondida, c.luzes[2].animacao], [true, '']);
  assert.deepEqual([c.luzes[3].trevas, c.luzes[3].claro, c.luzes[3].penumbra, c.luzes[3].cor], [true, 1, 1, null], 'a fonte de escuridão vira a treva');
  assert.deepEqual((({ x, y, claro, penumbra, cor, angulo, trevas, animacao, escondida }) => ({ x, y, claro, penumbra, cor, angulo, trevas, animacao, escondida }))(c.luzes[4]),
    { x: 5, y: 5, claro: 2, penumbra: 5, cor: null, angulo: 360, trevas: true, animacao: 'sirene', escondida: false }, 'a treva é um círculo sem cor');
  assert.equal(c.luzes.filter(luz => luz.trevas).length, 2, 'só as negativas são trevas');
  assert.deepEqual(c.luzes.slice(5).map(luz => luz.animacao), ['onda', 'faisca']);
  assert.deepEqual(avisos, ['1 luz que depende da escuridão veio apagada']);
});

test('o x e o y do tile são a âncora: o canto, o meio, e o girado em volta dela', () => {
  const tile = extra => ({ _id: 'x', x: X + 400, y: Y + 300, width: 200, height: 100, rotation: 0, elevation: 0, sort: 0, texture: { src: 'tiles/a.webp', anchorX: 0, anchorY: 0 }, ...extra });
  const { cena: c, avisos } = converterUma(cena(), { tiles: [
    tile({ elevation: 12, sort: -5, hidden: true }), tile(), tile({ sort: 1, texture: { src: 'tiles/a.webp', anchorX: 0.5, anchorY: 0.5, scaleX: -1 } }), tile({ sort: 2, rotation: 90 }),
    tile({ sort: 3, texture: { src: '', anchorX: 0.5, anchorY: 0.5 }, flags: { 'cpr-fieldbook': { pontoDeAcesso: { ativo: true, nome: 'Painel', arquitetura: 'Item.arq1', dv: 8 } } } }),
    tile({ sort: 4, texture: { src: 'icons/svg/chest.svg' } })
  ] });
  assert.deepEqual(c.tiles.map(item => [item.x, item.y, item.acima, item.escondido]), [[400, 300, false, false], [300, 250, false, false], [250, 350, false, false], [400, 300, true, true]], 'na ordem da altura; o do programa do Foundry não vem');
  perto(c.tiles[2].x + 100, 350, 'girado 90° pelo canto: o meio vai para a esquerda');
  perto(c.tiles[2].y + 50, 400);
  assert.deepEqual([c.pontosNet.length, c.pontosNet[0].x, c.pontosNet[0].y, c.pontosNet[0].arqOrigem, c.pontosNet[0].dv], [1, 400, 300, 'arq1', 8]);
  assert.deepEqual(avisos, ['1 tile espelhado veio sem espelhar']);
});

test('a cena com mais de um nível vira uma cena com andares, cada coisa no seu (M27, onda 5)', () => {
  const lista = converterCena14(cena(), {
    niveis: [nivel({ _id: 'n2', name: 'Telhado', sort: 1, elevation: { bottom: 10 }, background: { src: 'mapas/telhado.webp' }, foreground: { src: 'mapas/antenas.webp' }, visibility: { levels: ['n1', 'sumiu', 'n2'] } }), nivel(), nivel({ _id: 'n3', name: 'Vazio', sort: 2, background: { src: '' } })],
    paredes: [{ c: [X, Y, X, Y], levels: ['n2'] }, { c: [X, Y, X, Y], levels: [] }], tokens: [{ _id: 'a', name: 'Embaixo', x: 0, y: 0, level: 'n1' }, { _id: 'b', name: 'Em cima', x: 0, y: 0, level: 'n2' }, { _id: 'c', name: 'Sem nível', x: 0, y: 0, level: 'sumiu' }],
    regioes: [
      { _id: 'esc', name: 'Escada', levels: ['n1', 'n2'], shapes: [{ type: 'rectangle', x: X, y: Y, width: 100, height: 100 }], behaviors: [{ type: 'changeLevel', system: {} }] },
      { _id: 'elev', name: 'Elevador', levels: ['n1'], shapes: [{ type: 'rectangle', x: X, y: Y, width: 100, height: 100 }], behaviors: [{ type: 'teleportToken', system: { destinations: ['Scene.cena1.Region.heli'] } }] },
      { _id: 'heli', name: 'Heliponto', levels: ['n2'], shapes: [{ type: 'rectangle', x: X, y: Y, width: 100, height: 100 }], behaviors: [] }
    ]
  }, { mundo: 'mundo' });
  assert.equal(lista.length, 1, 'uma cena só');
  const [{ cena: c, avisos, midias }] = lista;
  assert.deepEqual([c.nome, c.imagem, c.origem.id, c.andarInicial], ['Galpão', 'mapas/galpão.webp', 'cena1', 'n1'], 'o nome e o mapa da cena, do nível de baixo');
  assert.deepEqual(c.andares, [
    { id: 'n1', nome: 'Térreo', imagem: 'mapas/galpão.webp', ve: [] }, { id: 'n2', nome: 'Telhado', imagem: 'mapas/telhado.webp', ve: ['n1'] }, { id: 'n3', nome: 'Vazio', imagem: null, ve: [] }
  ], 'os andares na ordem dos níveis; por baixo do telhado aparece o térreo');
  const doAndar = (lista2, andar) => lista2.filter(item => item.andar === andar);
  assert.deepEqual(['n1', 'n2', 'n3'].map(andar => [doAndar(c.paredes, andar).length, doAndar(c.tokens, andar).map(token => token.nome)]), [[1, ['Embaixo', 'Sem nível']], [2, ['Em cima']], [1, []]], 'a parede de todos os níveis vem em cada andar; o token sem nível fica no inicial');
  assert.deepEqual(doAndar(c.tiles, 'n2'), [{ midia: 'mapas/antenas.webp', x: 0, y: 0, largura: 1000, altura: 800, rotacao: 0, alpha: 1, escondido: false, acima: true, andar: 'n2' }], 'a frente do nível fica acima dos tokens, no andar dele');
  assert.ok(midias.has('mapas/telhado.webp') && midias.has('mapas/antenas.webp'), 'o mapa e a frente do andar vão junto');
  // A troca de nível vira a escada, de um andar ao outro; o teleporte vai à região de outro andar.
  assert.deepEqual(c.regioes.map(regiao => [regiao.ref, regiao.andar, regiao.leva, regiao.teleporte]), [
    ['esc', 'n1', 'n2', null], ['elev', 'n1', undefined, 'heli'], ['esc.n2', 'n2', 'n1', null], ['heli', 'n2', undefined, null]
  ]);
  assert.deepEqual(avisos, ['2 coisas de mais de um nível vieram uma vez em cada andar'], 'a parede de todos os níveis e a escada');
  assert.equal(converterCena14(cena(), { niveis: [nivel(), nivel({ _id: 'n3', background: {} })], paredes: [] }, { mundo: 'mundo' }).length, 1, 'o nível sem nada não vira andar');
  const umSo = converterCena14(cena(), { niveis: [nivel(), nivel({ _id: 'n3', background: {} })], paredes: [] }, { mundo: 'mundo' })[0].cena;
  assert.deepEqual([umSo.nome, umSo.andares, umSo.origem.id], ['Galpão', undefined, 'cena1'], 'sobrando um nível, a cena não tem andares');
  // O nível que não vem leva junto a escada para ele; o inicial que não vem vira o primeiro.
  const semUm = converterCena14(cena({ initialLevel: 'n4' }), {
    niveis: [nivel(), nivel({ _id: 'n2', name: 'Telhado', sort: 1, background: { src: 'mapas/telhado.webp' } }), nivel({ _id: 'n4', name: 'Sótão', sort: 3, background: {} })],
    regioes: [{ _id: 'esc', name: 'Escada', levels: ['n1', 'n4'], shapes: [{ type: 'rectangle', x: X, y: Y, width: 100, height: 100 }], behaviors: [{ type: 'changeLevel', system: {} }] }]
  }, { mundo: 'mundo' })[0].cena;
  assert.deepEqual([semUm.andares.map(andar => andar.id), semUm.andarInicial, semUm.regioes.map(regiao => regiao.leva)], [['n1', 'n2'], 'n1', [undefined]]);
  // O inicial de cima; a parede de um andar liga a visão da cena; o aviso diz o nível; o som de todos os níveis vem uma vez.
  const deCima = converterCena14(cena({ initialLevel: 'n2', environment: { darknessLevel: 0, globalLight: { enabled: true } } }), {
    niveis: [nivel(), nivel({ _id: 'n2', name: 'Telhado', sort: 1, background: { src: 'mapas/telhado.webp' } })],
    paredes: [{ c: [X, Y, X + 100, Y], levels: ['n2'], dir: 1 }], sons: [{ _id: 's1', x: X, y: Y, path: 'sons/chuva.ogg', radius: 10, volume: 0.5, levels: [] }]
  }, { mundo: 'mundo' })[0];
  assert.deepEqual([deCima.cena.andarInicial, deCima.cena.visao, deCima.sons.length], ['n2', true, 1]);
  assert.deepEqual(deCima.avisos, ['Telhado: 1 parede de um lado só bloqueia os dois', '1 coisa de mais de um nível veio uma vez em cada andar']);
  // Na cena de um nível só, a troca de nível fica de fora.
  const { avisos: deUm } = converterUma(cena(), { regioes: [{ _id: 'esc', name: 'Escada', shapes: [{ type: 'rectangle', x: X, y: Y, width: 100, height: 100 }], behaviors: [{ type: 'changeLevel', system: {} }] }] });
  assert.deepEqual(deUm, ['nas regiões, ficou de fora: a troca de nível']);
});

test('as regiões: as formas na coordenada do mapa, o terreno, o teleporte nesta cena, o aviso e o que fica de fora', () => {
  const r = (id, extra) => ({ _id: id, name: id.toUpperCase(), shapes: [{ type: 'rectangle', x: X, y: Y, width: 100, height: 100 }], behaviors: [], ...extra });
  const regioes = [
    r('a', { visibility: 2, behaviors: [
      { type: 'modifyMovementCost', system: { difficulties: { walk: 3, fly: 4 } } },
      { type: 'teleportToken', system: { destinations: ['Scene.cena1.Region.b'] } },
      { type: 'displayScrollingText', system: { events: ['tokenAnimateIn'], text: '  Água até o joelho.  ', visibility: 2 } },
      { type: 'displayScrollingText', system: { events: ['tokenAnimateOut'], text: 'O segundo.' } },
      { type: 'adjustDarknessLevel', system: {} },
      { type: 'executeMacro', system: {} },
      { type: 'pauseGame', disabled: true, system: {} }
    ] }),
    r('b', { visibility: 0, shapes: [
      { type: 'circle', x: X + 500, y: Y + 500, radius: 100 },
      { type: 'circle', x: X + 500, y: Y + 500, radius: 20, hole: true },
      { type: 'ellipse', x: X, y: Y, radiusX: 50, radiusY: 50 },
      { type: 'emanation', radius: 10 }
    ], behaviors: [{ type: 'teleportToken', system: { destinations: ['Scene.outra.Region.a'] } }, { type: 'displayScrollingText', system: { events: ['tokenAnimateOut'], text: 'Saiu.', visibility: 0 } }] }),
    r('c', { shapes: [{ type: 'polygon', points: [X, Y, X + 100, Y, X + 100, Y + 50] }, { type: 'rectangle', x: X + 100, y: Y, width: 100, height: 50, rotation: 90 }], restriction: { enabled: true },
      behaviors: [{ type: 'teleportToken', system: { destinations: ['.Region.zz'] } }, { type: 'pauseGame', system: {} }, { type: 'modifyMovementCost', system: { difficulties: { swim: 2, walk: null } } }, { type: 'displayScrollingText', system: { events: ['tokenTurnStart'], text: 'Na vez.' } }] }),
    r('d', { shapes: [{ type: 'ellipse', x: X, y: Y, radiusX: 100, radiusY: 50 }, { type: 'line', x: X, y: Y, length: 200, width: 20 }, { type: 'cone', x: X, y: Y, radius: 100, angle: 90 }, { type: 'ring', x: X, y: Y, radius: 50, innerWidth: 10, outerWidth: 10 }], behaviors: [{ type: 'displayScrollingText', system: { events: ['tokenTurnEnd'], text: 'Fim da vez.' } }] }),
    r('e', { shapes: [{ type: 'token' }] }),
    r('f', { levels: ['outro'] })
  ];
  const { cena: c, avisos } = converterUma(cena(), { regioes });
  const porRef = Object.fromEntries(c.regioes.map(regiao => [regiao.ref, regiao]));
  assert.deepEqual(Object.keys(porRef), ['a', 'b', 'c', 'd'], 'a sem forma e a de outro nível ficam de fora');
  assert.deepEqual(porRef.a, { ref: 'a', nome: 'A', formas: [{ tipo: 'retangulo', x: 0, y: 0, w: 100, h: 100 }], visivel: true, terreno: 3, teleporte: 'b', aviso: { texto: 'Água até o joelho.', quando: 'entrar', quem: 'todos' } });
  assert.deepEqual(porRef.b.formas, [{ tipo: 'circulo', x: 500, y: 500, raio: 100 }, { tipo: 'circulo', x: 500, y: 500, raio: 20, buraco: true }, { tipo: 'circulo', x: 0, y: 0, raio: 50 }]);
  assert.deepEqual([porRef.b.visivel, porRef.b.teleporte, porRef.b.aviso], [false, null, { texto: 'Saiu.', quando: 'sair', quem: 'mestre' }], 'o teleporte para outra cena não vem (nem para a região de mesmo id de lá)');
  assert.deepEqual([porRef.c.teleporte, porRef.d.aviso], [null, null], 'o destino que não veio; o texto só da vez');
  assert.deepEqual(porRef.c.formas[0], { tipo: 'poligono', pontos: [[0, 0], [100, 0], [100, 50]] });
  assert.deepEqual(porRef.c.formas[1], { tipo: 'poligono', pontos: [[100, 0], [100, 100], [50, 100], [50, 0]] }, 'o retângulo girado em volta da âncora');
  assert.deepEqual([porRef.c.terreno, porRef.c.aviso], [2, { texto: 'entrou (no Foundry, o jogo pausava aqui).', quando: 'entrar', quem: 'mestre' }], 'sem o andar, o maior custo; a pausa vira o aviso do mestre');
  const [elipse, linha, cone, anel, buraco] = porRef.d.formas;
  assert.equal(elipse.pontos.length, 32);
  assert.deepEqual(elipse.pontos[0], [100, 0]);
  assert.deepEqual(elipse.pontos[8], [0, 50]);
  assert.deepEqual(linha.pontos, [[0, -10], [200, -10], [200, 10], [0, 10]]);
  assert.deepEqual([cone.pontos.length, cone.pontos[0], cone.pontos[1], cone.pontos[9]], [18, [0, 0], [71, -71], [100, 0]]);
  assert.deepEqual([anel, buraco], [{ tipo: 'circulo', x: 0, y: 0, raio: 60 }, { tipo: 'circulo', x: 0, y: 0, raio: 40, buraco: true }]);
  assert.deepEqual(avisos, [
    '2 formas de região ficaram de fora (a emanação, a do token ou a da grade)',
    '1 região sem forma que a mesa tenha ficou de fora',
    '1 região que barra o movimento não barra (a mesa usa as paredes)',
    '2 teleportes para outra cena (ou outro nível) ficaram de fora',
    '3 textos de região ficaram de fora (o da vez e o da rodada, ou o segundo da mesma região)',
    'nas regiões, ficou de fora: a escuridão, a macro'
  ]);
  assert.deepEqual(converterUma(cena(), {}).cena.regioes, [], 'sem regiões');
});

// Os atores do mundo inventado: um personagem da wiki, um sem ficha, um capanga com armadura pesada, um netrunner, um Black
// ICE, um carro e uma loja.
const atributos = valores => Object.fromEntries(Object.entries(valores).map(([id, valor]) => [id, { valor }]));
const bancoDeAtores = () => new Map([
  ['!actors!pj1', { _id: 'pj1', name: 'Jax', type: 'personagem', system: { atributos: atributos({ body: 7, will: 6, ref: 8, move: 6 }), hp: { value: 30, max: 40 } }, flags: { 'cpr-fieldbook': { retrato: { imagens: { notWounded: 'jogadores/jax.png', dead: '' }, escala: 90 } } } }],
  ['!actors!pj2', { _id: 'pj2', name: 'Avulso', type: 'personagem', system: { atributos: atributos({ body: 5, will: 5, ref: 6, move: 5 }), hp: { value: 40, max: 40 } } }],
  ['!actors!cap1', { _id: 'cap1', name: 'Brutamontes', type: 'capanga', folder: 'p1', img: 'icons/svg/mystery-man.svg', prototypeToken: { texture: { src: 'tokens/brutamontes.webp' } },
    system: { atributos: atributos({ int: 3, ref: 7, dex: 6, tech: 2, cool: 4, will: 5, move: 5, body: 9, emp: 2 }), hp: { value: 12, max: 40 }, role: { nome: '', rank: 4 }, notas: '<p>Cobra <b>caro</b>.</p>',
      pericias: { handgun: { nivel: 6 }, brawling: { nivel: 4 }, 'first-aid': { nivel: 0 }, athletics: { nivel: 0 }, 'language-x1': { nivel: 3, familia: 'language', nome: 'Streetslang' }, 'propria-1': { nivel: 2, nome: 'Dirigir Guincho', atributo: 'tech' } } } }],
  ['!actors.items!cap1.a1', { _id: 'a1', name: 'Pistola pesada', type: 'arma', system: { tipo: 'heavyPistol', pericia: 'handgun', dano: '3d6', cdt: 2, aDistancia: true, equipada: true, qualidade: 'excellent' } }],
  ['!actors.items!cap1.a2', { _id: 'a2', name: 'Granada', type: 'arma', system: { tipo: 'thrownWeapon', pericia: 'athletics', dano: 'pela munição', cdt: 0, aDistancia: true, equipada: false } }],
  ['!actors.items!cap1.a3', { _id: 'a3', name: 'Punho', type: 'arma', system: { tipo: 'unarmed', pericia: 'brawling', dano: '4d6 + 2', cdt: 2, aDistancia: false, equipada: true } }],
  ['!actors.items!cap1.b1', { _id: 'b1', name: 'Colete', type: 'armadura', system: { sp: { cabeca: { value: 0, max: 0 }, corpo: { value: 3, max: 13 } }, penalidade: -2, equipada: true } }],
  ['!actors.items!cap1.b2', { _id: 'b2', name: 'Capacete', type: 'armadura', system: { sp: { cabeca: { value: 11, max: 11 }, corpo: { value: 0, max: 0 } }, penalidade: 0, equipada: true } }],
  ['!actors.items!cap1.b3', { _id: 'b3', name: 'Metal na mochila', type: 'armadura', system: { sp: { cabeca: { max: 18 }, corpo: { max: 18 } }, penalidade: 4, equipada: false } }],
  ['!actors.items!cap1.c1', { _id: 'c1', name: 'Cyberolho', type: 'cyberware', system: { instalado: true } }],
  ['!actors.items!cap1.e1', { _id: 'e1', name: 'Scanner médico', type: 'equipamento', system: { quantidade: 1 } }],
  ['!actors.items.effects!cap1.e1.f1', { _id: 'f1', name: 'Scanner', disabled: false, system: { changes: [{ key: 'system.bonus.pericias.first-aid', type: 'add', value: 2 }], situacional: { sim: false } } }],
  ['!actors.items.effects!cap1.e1.f2', { _id: 'f2', name: 'Às vezes', disabled: false, system: { changes: [{ key: 'system.bonus.pericias.handgun', type: 'add', value: 5 }], situacional: { sim: true } } }],
  ['!actors!net1', { _id: 'net1', name: 'Fantasma', type: 'capanga', system: { atributos: atributos({ int: 7, body: 3, will: 3 }), hp: { value: 25, max: 40 }, role: { nome: 'Netrunner', rank: 4 }, pericias: {} } }],
  ['!actors!ice1', { _id: 'ice1', name: 'Cão', type: 'blackice', system: { classe: 'antipersonnel', per: 6, spd: 6, atk: 6, def: 2, rez: { value: 20, max: 20 }, efeito: 'Morde.', dano: '2d6' } }],
  ['!actors!car1', { _id: 'car1', name: 'Sucata', type: 'veiculo', system: { sdp: { value: 20, max: 50 }, assentos: 4, velocidade: { combate: 20, narrativa: '160 km/h' }, tipo: 'terrestre', sp: 7 } }],
  ['!actors!loja1', { _id: 'loja1', name: 'Baú do Zé', type: 'conteiner', system: { tipo: 'loja', dinheiro: 300, notas: '' } }],
  ['!actors.items!loja1.l1', { _id: 'l1', name: 'Atadura', type: 'equipamento', system: { quantidade: 5 } }]
]);

test('os atores viram fichas do mestre: STATs, perícias com a base, armas com a classe, armadura e HP', async () => {
  assert.equal(hpMaximo(7, 6), 45);
  const { npcs, retratos, fora, midias } = converterAtores14(bancoDeAtores(), new Map([['!folders!p1', { _id: 'p1', name: 'Gangue' }]]), 'mundo', { ...await nomesDasPericias(), vinculos: new Map([['pj1', 'ficha1']]) });
  const por = id => npcs.find(item => item.origem.id === id).npc;
  assert.deepEqual(npcs.map(item => item.origem.id).sort(), ['cap1', 'car1', 'ice1', 'net1']);
  const bruto = por('cap1');
  assert.deepEqual([bruto.nome, bruto.grupo, bruto.midia, bruto.tipo, bruto.hp], ['Brutamontes', 'Gangue', 'tokens/brutamontes.webp', 'pessoa', 45], 'o HP é o do BODY e do WILL, e não o 40 gravado');
  assert.deepEqual(bruto.stats, { INT: 3, REF: 5, DEX: 4, TECH: 2, COOL: 4, WILL: 5, MOVE: 3, BODY: 9, EMP: 2 }, 'a penalidade do colete (a da mochila não conta)');
  assert.deepEqual(bruto.pericias, [{ nome: 'Handgun', base: 11 }, { nome: 'Brawling', base: 8 }, { nome: 'First Aid', base: 4 }, { nome: 'Language (Streetslang)', base: 6 }, { nome: 'Dirigir Guincho', base: 4 }], 'com o bônus do item; o situacional não soma');
  assert.deepEqual(bruto.sp, { cabeca: 11, corpo: 13 });
  assert.deepEqual(bruto.armas.map(({ nome, dano, cdt, pericia, classe, distancia }) => [nome, dano, cdt, pericia, classe, distancia]), [
    ['Pistola pesada', '3d6', 2, 'Handgun', 'heavyPistol', true], ['Punho', '4d6+2', 2, 'Brawling', 'briga', false], ['Granada', '', 1, 'Athletics', 'thrownWeapon', true]
  ], 'as da mão primeiro; o dano que não é NdM vai na nota');
  assert.match(bruto.armas[0].nota, /excelente/);
  assert.match(bruto.armas[2].nota, /dano pela munição; guardada/);
  assert.match(bruto.notas, /^Cobra caro\./);
  assert.match(bruto.notas, /penalidade da armadura \(−2\)/);
  assert.match(bruto.notas, /Cyberware: Cyberolho\./);
  assert.deepEqual([por('net1').pericias, por('net1').hp], [[{ nome: 'Interface', base: 4 }], 25], 'o Rank do netrunner é a Interface');
  assert.deepEqual([por('ice1').tipo, por('ice1').hp, por('ice1').stats.REF], ['ice', 20, 6]);
  assert.deepEqual([por('car1').tipo, por('car1').hp, por('car1').assentos, por('car1').stats.MOVE, por('car1').sp], ['veiculo', 50, 4, 20, { cabeca: 7, corpo: 7 }]);
  assert.deepEqual(retratos, [{ nome: 'Jax', personagem: 'ficha1', retrato: { imagens: { notWounded: 'jogadores/jax.png' }, escala: 90 } }]);
  assert.deepEqual(fora, ['Avulso: personagem (sem ficha na wiki: entra como token livre)', 'Baú do Zé: contêiner (entra como token livre, com a nota do que tem)', 'Jax: personagem (entra pela ficha da wiki)']);
  assert.ok(midias.has('tokens/brutamontes.webp') && midias.has('jogadores/jax.png'));
});

test('os tokens: o personagem pelo vínculo, a ficha do ator, o HP que faltava, o morto e a loja com a nota', () => {
  const token = (id, actorId, extra = {}) => ({ _id: id, name: id, actorId, actorLink: true, x: 0, y: 0, width: 1, height: 1, texture: { src: 'icons/svg/mystery-man.svg' }, ...extra });
  const { cena: c } = converterUma(cena(), {
    tokens: [token('jax', 'pj1'), token('avulso', 'pj2'), token('capanga', 'cap1'), token('solto', 'cap1', { actorLink: false, hidden: true }), token('loja', 'loja1'), token('sumido', 'nada', { name: 'Figurante' })],
    deltas: new Map([['solto', { delta: { system: { hp: { value: 0 } } }, efeitos: [{ statuses: ['dead'] }] }]])
  }, { atores: bancoDeAtores(), vinculos: new Map([['pj1', 'ficha1']]) });
  const [jax, avulso, capanga, solto, loja, sumido] = c.tokens;
  assert.deepEqual([jax.personagem, jax.npcOrigem, jax.midia], ['ficha1', undefined, ''], 'a silhueta do Foundry não é imagem');
  assert.deepEqual([avulso.personagem, avulso.npcOrigem, avulso.hp, avulso.ref, avulso.move], [undefined, undefined, 35, 6, 5]);
  assert.deepEqual([capanga.npcOrigem, capanga.hp, capanga.hpAtual, capanga.morto], [{ mundo: 'mundo', id: 'cap1' }, 45, 12, undefined]);
  assert.deepEqual([solto.hpAtual, solto.morto, solto.escondido], [0, true, true], 'o que o token solto mudou');
  assert.equal(loja.notas, 'Contêiner do Foundry (loja): Baú do Zé. Dinheiro: 300 eb.\n\nItens: Atadura (5).');
  assert.deepEqual([loja.npcOrigem, sumido.nome, sumido.npcOrigem], [undefined, 'Figurante', undefined]);
  const peloAtor = new Map([['!actors!pj1', { _id: 'pj1', type: 'personagem', system: {}, flags: { 'cpr-fieldbook': { wiki: { id: 'ficha9' } } } }]]);
  assert.equal(converterUma(cena(), { tokens: [token('jax', 'pj1')] }, { atores: peloAtor }).cena.tokens[0].personagem, 'ficha9', 'sem o vínculo da wiki, o que está no ator');
});

// O diário inventado: uma entrada aberta com uma página fechada e um bloco secreto, e uma só do mestre.
const bancoDoDiario = () => new Map([
  ['!journal!j1', { _id: 'j1', name: 'O cliente', folder: 'p3', sort: 1, ownership: { default: 2 } }],
  ['!journal.pages!j1.p1', { _id: 'p1', name: 'Convite', type: 'text', sort: 1, ownership: { default: -1 }, text: { content: '<div class="x"><p style="color:red" onclick="mal()">Vá ao <strong>bar</strong> com @UUID[Actor.cap1]{o Brutamontes}.</p><script>alert(1)</script><section class="secret" id="s"><p>É uma armadilha.</p></section><img src="imagens/convite.png" onerror="mal()"></div><p>Role [[/r 2d6 #sorte]].</p>' } }],
  ['!journal.pages!j1.p2', { _id: 'p2', name: 'A verdade', type: 'text', sort: 2, ownership: { default: 0 }, text: { content: '<p>O cliente mente.</p>' } }],
  ['!journal.pages!j1.p3', { _id: 'p3', name: 'Foto', type: 'image', sort: 0, ownership: { default: -1 }, src: 'imagens/foto%20do%20bar.png', image: { caption: 'O bar' } }],
  ['!journal!j2', { _id: 'j2', name: 'Plano', sort: 2, ownership: { default: 0, jogador1: 2 } }],
  ['!journal.pages!j2.p4', { _id: 'p4', name: 'Vídeo', type: 'video', src: '', ownership: { default: -1 } }],
  ['!journal.pages!j2.p5', { _id: 'p5', name: 'Link', type: 'video', src: 'https://exemplo.com/v?a=1&b="2', ownership: { default: -1 } }],
  ['!journal!j3', { _id: 'j3', name: 'Vazia', sort: 3 }]
]);
const pastasDoDiario = new Map([['!folders!p2', { _id: 'p2', name: 'Handouts' }], ['!folders!p3', { _id: 'p3', name: 'Sessão 1', folder: 'p2' }]]);

test('o diário vai limpo, e o que a entrada aberta escondia fica só com o mestre', () => {
  const { entradas, midias, avisos } = converterDiario(bancoDoDiario(), pastasDoDiario, 'mundo');
  assert.deepEqual(entradas.map(entrada => [entrada.nome, entrada.pasta, entrada.mostrar, entrada.origem.id, entrada.paginas.map(pagina => `${pagina.tipo}:${pagina.nome}`)]), [
    ['O cliente', 'Handouts / Sessão 1', 'todos', 'j1', ['imagem:Foto', 'texto:Convite', 'imagem:Convite (imagem)']],
    ['O cliente (mestre)', 'Handouts / Sessão 1', 'mestre', 'j1.mestre', ['texto:Convite', 'imagem:Convite (imagem)', 'texto:A verdade']],
    ['Plano', '', 'mestre', 'j2', ['texto:Link']]
  ]);
  const aberto = JSON.stringify(entradas[0]);
  for (const segredo of ['armadilha', 'mente', 'script', 'onclick', 'style', 'UUID']) assert.ok(!aberto.includes(segredo), segredo);
  assert.equal(entradas[0].paginas[1].texto, '<p>Vá ao <strong>bar</strong> com o Brutamontes.</p><br><p>Role 2d6.</p>');
  assert.match(entradas[1].paginas[0].texto, /É uma armadilha/);
  assert.deepEqual([entradas[0].paginas[0].midia, entradas[0].paginas[0].texto], ['imagens/foto do bar.png', 'O bar']);
  assert.equal(entradas[2].paginas[0].texto, '<p><a href="https://exemplo.com/v?a=1&amp;b=2">https://exemplo.com/v?a=1&amp;b=2</a></p>');
  assert.deepEqual([...midias].sort(), ['imagens/convite.png', 'imagens/foto do bar.png']);
  assert.equal(avisos.length, 4, avisos.join(' | '));
  // O bloco secreto que não fechou leva o resto junto; a marca partida não abre nada.
  assert.equal(htmlLimpo('<p>Antes</p><section class="secret"><p>Segredo', { segredos: false }), '<p>Antes</p>');
  assert.equal(htmlLimpo('<section class="secret"><section class="secret"><p>a</p></section><p>b</p></section><p>c</p>', { segredos: false }), '');
  assert.doesNotMatch(htmlLimpo('<img src=x onerror=alert(1) <b>oi</b><a href="javascript:mal()">x</a>'), /<img|javascript|onerror=[^&]*>/);
});

test('a nota do mapa vem ligada ao diário, e o jogador só vê a que podia abrir', () => {
  const diario = bancoDoDiario();
  const { cena: c, midias } = converterUma(cena(), { notas: [
    { x: X + 10, y: Y + 10, entryId: 'j1', pageId: 'p1', text: 'O bar', texture: { tint: '#00ff00' } }, { x: X, y: Y, entryId: 'j1', pageId: 'p3', global: true }, { x: X, y: Y, entryId: 'j1', pageId: 'p2' }, { x: X, y: Y, entryId: null, text: 'Solta' }
  ], desenhos: [{ x: X + 100, y: Y + 100, shape: { type: 'e', width: 200, height: 100 }, text: 'ZONA\nmorta', hidden: true }, { x: X, y: Y, shape: {}, text: '' }] }, { diario });
  assert.deepEqual(c.notas.map(nota => [nota.x, nota.y, nota.titulo, nota.mostrar, nota.midia]), [[10, 10, 'O bar', 'vista', ''], [0, 0, 'O cliente', 'sempre', 'imagens/foto do bar.png'], [0, 0, 'O cliente', 'mestre', ''], [0, 0, 'Solta', 'mestre', ''], [200, 150, 'ZONA', 'mestre', '']]);
  assert.equal(c.notas[0].texto, 'Vá ao bar com o Brutamontes.\nRole 2d6.', 'sem o bloco secreto');
  assert.deepEqual([c.notas[0].cor, c.notas[0].diario], ['#00ff00', { mundo: 'mundo', entrada: 'j1', pagina: 'p1' }]);
  assert.equal(c.notas[2].texto, 'O cliente mente.', 'a nota só do mestre tem o texto');
  assert.equal(c.notas[4].texto, 'ZONA\nmorta');
  assert.ok(midias.has('imagens/foto do bar.png'));
});

test('os sons do lugar vêm no mapa da cena e, cada arquivo uma vez, numa playlist de ambiente (a cena não abre tocando nenhum)', () => {
  const som = (src, extra = {}) => ({ path: src, radius: 10, volume: 1, ...extra });
  const uma = converterUma(cena(), { sons: [som('sons/goteira_01.ogg'), som('sons/chuva.ogg', { radius: 50 }), som('sons/alarme.ogg', { radius: 90, hidden: true }), som('sounds/drums.wav', { radius: 99 })] });
  const outra = converterUma(cena({ _id: 'cena2', playlist: 'pl1' }), { sons: [som('sons/chuva.ogg')] });
  const playlist = playlistDosLugares([uma, outra], 'mundo');
  assert.deepEqual([playlist.canal, playlist.faixas.map(faixa => faixa.nome)], ['ambiente', ['chuva', 'goteira 01', 'alarme']], 'cada arquivo uma vez; o som do programa do Foundry não está no backup');
  assert.deepEqual([uma.cena.musica, outra.cena.musica], [null, { playlist: 'pl1', faixa: null }], 'o som do lugar já toca no mapa');
  assert.equal(playlistDosLugares([converterUma(cena())], 'mundo'), null);
  assert.deepEqual(uma.cena.sons.map(item => [item.midia, item.raio, item.escondido]), [['sons/goteira_01.ogg', 10, false], ['sons/chuva.ogg', 50, false], ['sons/alarme.ogg', 90, true]], 'o do programa do Foundry fica de fora');
  assert.ok(uma.midias.has('sons/chuva.ogg'), 'o arquivo vai junto (mesmo sem as playlists)');
});

test('o som do lugar no mapa: a coordenada, o raio em metros, o volume, as paredes, a curva, repetir e a escuridão', () => {
  const [som] = converterUma(cena(), { sons: [{ _id: 's1', name: 'Gerador', path: 'sons/gerador.ogg', x: X + 150, y: Y + 50, radius: 12, volume: 0.125, walls: false, easing: false, repeat: true, darkness: { min: 0.5, max: 1 } }] }).cena.sons;
  assert.deepEqual(som, { nome: 'Gerador', midia: 'sons/gerador.ogg', x: 150, y: 50, raio: 12, volume: 0.25, paredes: false, suave: false, repetir: true, escondido: false, escuro: { min: 0.5, max: 1 } });
  const padrao = converterUma(cena(), { sons: [{ path: 'sons/gerador.ogg', x: X, y: Y, radius: 5 }] }).cena.sons[0];
  assert.deepEqual([padrao.paredes, padrao.suave, padrao.repetir, padrao.volume, 'escuro' in padrao], [true, true, false, 0.63, false], 'como o Foundry: as paredes e a curva ligadas, sem repetir');
  const emPes = converterUma(cena({ grid: { size: 100, type: 1, distance: 5, units: 'ft' } }), { sons: [{ path: 'sons/gerador.ogg', x: X, y: Y, radius: 30 }] }).cena.sons[0];
  assert.equal(emPes.raio, 12, '30 pés viram 12 m');
  const perto = converterUma(cena(), { paredes: [{ c: [X, Y, X + 100, Y], sound: 30 }] });
  assert.deepEqual([perto.cena.paredes[0].som, perto.avisos], [20, ['1 parede de proximidade bloqueia sempre']], 'a parede de som de proximidade');
});

test('o arquivo que a mesa não aceita fica de fora com o motivo, e o backup mais novo é o do 14', t => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-imp-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const gravar = (nome, conteudo) => { fs.writeFileSync(path.join(pasta, nome), conteudo); return path.join(pasta, nome); };
  const png = (largura, altura, bytes = 64) => { const b = Buffer.alloc(bytes); Buffer.from('89504e470d0a1a0a', 'hex').copy(b); b.writeUInt32BE(largura, 16); b.writeUInt32BE(altura, 20); return b; };
  assert.equal(porQueNaoVai(gravar('ok.png', png(100, 100)), 'image/png'), '');
  assert.match(porQueNaoVai(gravar('enorme.png', png(20000, 100)), 'image/png'), /20000×100/);
  assert.match(porQueNaoVai(gravar('pesado.png', png(100, 100, 3 * 1048576)), 'image/png', 2), /grande demais: 3,0 MB \(até 2 MB\)/);
  assert.match(porQueNaoVai(gravar('celular.mp4', '....ftypisom........hvc1....'), 'video/mp4'), /HEVC/);
  assert.equal(porQueNaoVai(gravar('vazio.webm', ''), 'video/webm'), 'arquivo vazio');
  assert.equal(porQueNaoVai(gravar('texto.txt', 'oi'), tipoDe(gravar('texto.txt', 'oi'), 'texto.txt')), 'tipo que a mesa não abre');
  assert.equal(backupMaisNovo(pasta), '');
  for (const nome of ['foundry12-completo-2026-12-30.tar', 'foundry14-data-completo-2026-12-01.tar.gz', 'foundry14-data-completo-2026-12-14.tar.gz', 'foundry14-data-completo-2026-12-20.tar.gz.parcial', 'backup-2026-12-31.tar.gz']) gravar(nome, '');
  assert.equal(path.basename(backupMaisNovo(pasta)), 'foundry14-data-completo-2026-12-14.tar.gz');
});

test('o backup feito no servidor (Linux) guarda os acentos em UTF-8, e cada arquivo é achado pelo nome do banco', t => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-tar-teste-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  // Um .tar à mão, com os nomes em bytes UTF-8, como o tar do Linux escreve.
  const membro = (nome, conteudo) => {
    const cabeca = Buffer.alloc(512);
    const campo = (texto, onde) => cabeca.write(texto, onde, 'utf8');
    campo(nome, 0); campo('0000644\0', 100); campo('0001750\0', 108); campo('0001750\0', 116); campo(`${conteudo.length.toString(8).padStart(11, '0')}\0`, 124); campo('14700000000\0', 136); campo('        ', 148); campo('0', 156); campo('ustar  \0', 257); campo('foundry', 265); campo('foundry', 297);
    campo(`${cabeca.reduce((soma, byte) => soma + byte, 0).toString(8).padStart(6, '0')}\0 `, 148);
    return Buffer.concat([cabeca, conteudo, Buffer.alloc((512 - conteudo.length % 512) % 512)]);
  };
  const tar = path.join(pasta, 'servidor.tar');
  fs.writeFileSync(tar, Buffer.concat([membro('./Data/worlds/inventado/world.json', Buffer.from('{"id":"inventado","system":"cpr-fieldbook"}')), membro('./Data/mapas/Galpão [1].png', Buffer.from('o mapa')), membro('./Data/mapas/outro.png', Buffer.from('outro')), Buffer.alloc(1024)]));
  assert.deepEqual(mundosDe({ tar }), ['inventado']);
  const origem = origemTar(tar, 'inventado', fs.mkdtempSync(path.join(pasta, 't-')));
  assert.equal(origem.mundo.system, 'cpr-fieldbook');
  assert.equal(origem.tamanho('mapas/Galpão [1].png'), 6);
  origem.buscar(['mapas/galpão [1].png', 'mapas/sumiu.png']);
  assert.equal(fs.readFileSync(origem.arquivo('mapas/galpão [1].png'), 'utf8'), 'o mapa', 'sem diferenciar as maiúsculas');
  assert.deepEqual([origem.tamanho('mapas/sumiu.png'), origem.arquivo('mapas/sumiu.png'), origem.arquivo('mapas/outro.png')], [null, '', ''], 'só sai do backup o que se pede');
});

// ---------------- O caminho inteiro ----------------
let ClassicLevel = null;
try { ClassicLevel = classicLevel(); } catch { /* sem o Foundry neste PC */ }
const semFoundry = ClassicLevel ? false : 'o classic-level vem do Foundry instalado, que não está neste PC';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// Uma imagem diferente para cada nome (o servidor guarda pelo conteúdo).
const imagem = nome => Buffer.concat([PNG, Buffer.from(nome)]);
// Grava o mundo inventado numa pasta Data, com os bancos no formato do Foundry. O mapa tem colchetes no nome (o tar do
// Windows lê isso como um padrão), e o token está escrito com outra caixa.
// telhado: a cena com um segundo nível (M27, onda 5), com o mapa dele e um token lá; o resto fica no térreo.
async function mundoInventado(t, { telhado = false } = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-mundo-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const data = path.join(raiz, 'Data');
  const casa = path.join(data, 'worlds', 'inventado');
  const gravar = (caminho, conteudo) => { const destino = path.join(data, caminho); fs.mkdirSync(path.dirname(destino), { recursive: true }); fs.writeFileSync(destino, conteudo); };
  gravar('worlds/inventado/world.json', JSON.stringify({ id: 'inventado', system: 'cpr-fieldbook', coreVersion: '14.369' }));
  gravar('worlds/antigo/world.json', JSON.stringify({ id: 'antigo', system: 'cyberpunk-red-core' }));
  for (const nome of ['mapas/galpão [18x22].png', 'Tokens/Brutamontes.webp', 'jogadores/jax.png', 'imagens/foto do bar.png', 'imagens/convite.png', 'tiles/caixa.png']) gravar(nome, imagem(nome));
  gravar('sons/chuva.ogg', Buffer.from('OggS chuva'));
  if (telhado) gravar('mapas/telhado.png', imagem('mapas/telhado.png'));
  const bancos = {
    scenes: [
      ['!scenes!cena1', cena()], ['!scenes.levels!cena1.n1', nivel({ background: { src: 'mapas/galp%C3%A3o%20[18x22].png' } })],
      ['!scenes!NUEDEFAULTSCENE0', { _id: 'NUEDEFAULTSCENE0', name: 'Tutorial', width: 1000, height: 1000 }],
      ['!scenes.walls!cena1.w1', { _id: 'w1', c: [X, Y, X + 500, Y], door: 1, ds: 0 }],
      ['!scenes.lights!cena1.l1', { _id: 'l1', x: X, y: Y, config: { bright: 2, dim: 4 } }],
      ['!scenes.tiles!cena1.i1', { _id: 'i1', x: X, y: Y, width: 100, height: 100, texture: { src: 'tiles/caixa.png', anchorX: 0.5, anchorY: 0.5 } }],
      ['!scenes.tiles!cena1.i2', { _id: 'i2', x: X, y: Y, width: 300, height: 300, elevation: 10, sort: 9, texture: { src: 'tiles/caixa.png', anchorX: 0.5, anchorY: 0.5 } }],
      ['!scenes.sounds!cena1.s1', { _id: 's1', x: X, y: Y, path: 'sons/chuva.ogg', radius: 10, volume: 0.5 }],
      ['!scenes.notes!cena1.o1', { _id: 'o1', x: X + 50, y: Y + 50, entryId: 'j1', pageId: 'p1' }],
      ['!scenes.regions!cena1.r1', { _id: 'r1', name: 'Lama', visibility: 2, shapes: [{ type: 'rectangle', x: X, y: Y, width: 200, height: 100 }], behaviors: ['b1'] }],
      ['!scenes.regions.behaviors!cena1.r1.b1', { _id: 'b1', type: 'modifyMovementCost', system: { difficulties: { walk: 2 } } }],
      ['!scenes.tokens!cena1.t1', { _id: 't1', name: 'Jax', actorId: 'pj1', actorLink: true, x: X, y: Y, width: 1, height: 1 }],
      ['!scenes.tokens!cena1.t2', { _id: 't2', name: 'Bruto', actorId: 'cap1', actorLink: false, x: X + 100, y: Y, width: 1, height: 1 }],
      ['!scenes.tokens.delta!cena1.t2.d2', { _id: 'd2', system: { hp: { value: 0 } } }],
      ['!scenes.tokens.delta.effects!cena1.t2.d2.f1', { _id: 'f1', statuses: ['dead'] }],
      ['!scenes.tokens!cena1.t3', { _id: 't3', name: 'Baú', actorId: 'loja1', actorLink: true, x: X + 200, y: Y, width: 1, height: 1 }]
    ],
    actors: [...bancoDeAtores()], journal: [...bancoDoDiario()], folders: [...pastasDoDiario, ['!folders!p1', { _id: 'p1', name: 'Gangue' }]],
    playlists: [['!playlists!pl1', { _id: 'pl1', name: 'Combate', mode: 0, sorting: 'a' }], ['!playlists.sounds!pl1.s1', { _id: 's1', name: 'Chuva', path: 'sons/chuva.ogg', volume: 0.5 }]]
  };
  if (telhado) {
    for (const linha of bancos.scenes) if (/^!scenes\.(walls|lights|tiles|sounds|notes|regions)!/.test(linha[0])) linha[1] = { ...linha[1], levels: ['n1'] };
    bancos.scenes.push(['!scenes.levels!cena1.n2', nivel({ _id: 'n2', name: 'Telhado', sort: 1, background: { src: 'mapas/telhado.png' }, visibility: { levels: ['n1'] } })]);
    bancos.scenes.push(['!scenes.tokens!cena1.t4', { _id: 't4', name: 'Vigia', actorId: 'cap1', actorLink: false, x: X, y: Y, width: 1, height: 1, level: 'n2' }]);
  }
  for (const [nome, linhas] of Object.entries(bancos)) {
    const banco = new ClassicLevel(path.join(casa, 'data', nome), { valueEncoding: 'json' });
    await banco.open();
    for (const [chave, valor] of linhas) await banco.put(chave, valor);
    await banco.close();
  }
  return { raiz, data };
}
// Quantos de cada resposta: { ok: 4, ja: 1 }.
const porStatus = lista => lista.reduce((conta, item) => ({ ...conta, [item.status]: (conta[item.status] || 0) + 1 }), {});

test('o mundo inteiro, da pasta Data para a mesa: rodar de novo não duplica nem manda arquivo outra vez', { skip: semFoundry }, async t => {
  const { data } = await mundoInventado(t);
  // A ligação é de antes, com a mesa no Foundry; depois, o mestre vira a chave.
  const m = await montar(t, { chave: false });
  const ana = await m.jogador('Ana', fichaJax);
  assert.equal((await m.pedir(`/api/personagens/${ana.personagem.id}/foundry`, { method: 'PUT', body: { geracao: 14, ator: 'pj1', nomeAtor: 'Jax' } })).status, 200);
  await m.virarChave('wiki');
  const opcoes = { dados: path.dirname(data), mesa: m.mesa.url, silencioso: true };
  const listado = await importar({ ...opcoes, mundo: 'inventado', listar: true });
  assert.equal(listado.cenas.length, 1);
  assert.deepEqual((await m.pedir('/api/mesa/estado')).json.cenas, [], 'o --listar não manda nada');

  // Sem --mundo: só o do sistema do Fieldbook.
  const primeira = await importar(opcoes);
  assert.deepEqual([primeira.cenas, primeira.playlists, primeira.npcs, primeira.retratos].map(porStatus), [{ ok: 1 }, { ok: 2 }, { ok: 4 }, { ok: 1 }]);
  const estado = (await m.pedir('/api/mesa/estado')).json;
  await m.op('cena.ativar', { cena: estado.cenas[0].id });
  const ver = async () => (await m.pedir('/api/mesa/estado')).json;
  const { cena: naMesa, meusNpcs, audio } = await ver();
  assert.equal((await m.pedir(naMesa.imagem)).status, 200, 'o mapa com colchetes e acento no nome subiu');
  assert.deepEqual([naMesa.paredes.length, naMesa.paredes[0].porta, naMesa.luzes.length, naMesa.tiles.length, naMesa.notas.length], [1, 1, 1, 2, 1]);
  assert.deepEqual(naMesa.regioes.map(regiao => [regiao.nome, regiao.terreno, regiao.visivel, regiao.formas]), [['Lama', 2, true, [{ tipo: 'retangulo', x: 0, y: 0, w: 200, h: 100 }]]], 'a região, com o comportamento que estava em outra chave');
  assert.deepEqual(naMesa.tiles.map(tile => tile.acima), [undefined, true], 'o tile acima dos tokens');
  const [jax, bruto, bau] = naMesa.tokens;
  assert.deepEqual([jax.tipo, jax.personagem], ['pj', ana.personagem.id], 'o token do ator ligado é o personagem da wiki');
  const ficha = meusNpcs.find(npc => npc.nome === 'Brutamontes');
  assert.deepEqual([bruto.tipo, bruto.npc, bruto.nome, bruto.hp, bruto.morto], ['npc', ficha.id, 'Bruto', { atual: 0, max: 45 }, true]);
  assert.match(bruto.imagem, /\.png/, 'a imagem achada com outra caixa');
  assert.deepEqual([bau.tipo, bau.notas], ['livre', 'Contêiner do Foundry (loja): Baú do Zé. Dinheiro: 300 eb.\n\nItens: Atadura (5).']);
  assert.deepEqual(audio.playlists.map(playlist => [playlist.nome, playlist.faixas.length]), [['Combate', 1], ['Ambiente das cenas', 1]]);
  assert.equal(naMesa.notas[0].titulo, 'O cliente');
  assert.equal(naMesa.sons.length, 1, 'o som do lugar, com o arquivo enviado à mesa');
  assert.equal(naMesa.sons[0].midia, audio.playlists.find(playlist => playlist.nome === 'Combate').faixas[0].url.split('/api/mesa/midia/')[1].split('?')[0], 'o mesmo arquivo da faixa');

  // O mestre põe uma nota dele, e o importador roda de novo.
  await m.op('nota.criar', { cena: naMesa.id, x: 10, y: 10, titulo: 'Minha' });
  const segunda = await importar(opcoes);
  assert.deepEqual([segunda.cenas, segunda.playlists, segunda.npcs].map(porStatus), [{ ja: 1 }, { ja: 2 }, { ja: 4 }]);
  assert.equal((await ver()).cenas.length, 1);
  // Trocar: a mesma cena, com as notas do mestre, sem a do Foundry em dobro.
  const terceira = await importar({ ...opcoes, substituir: true });
  assert.deepEqual([terceira.cenas, terceira.playlists, terceira.npcs].map(porStatus), [{ ok: 1 }, { ok: 2 }, { ok: 4 }]);
  const depois = await ver();
  assert.deepEqual([depois.cenas.length, depois.cena.id, depois.meusNpcs.length], [1, naMesa.id, 4]);
  assert.deepEqual(depois.cena.notas.map(nota => nota.titulo).sort(), ['Minha', 'O cliente']);
  assert.equal(depois.cena.sons.length, 1, 'o som do Foundry não vem em dobro');
});

// Um servidor na frente da mesa, para contar e mexer no que passa: devolve true quando respondeu no lugar dela.
async function naFrente(t, destino, responder) {
  const servidor = http.createServer(async (request, response) => {
    const partes = [];
    for await (const parte of request) partes.push(parte);
    const corpo = Buffer.concat(partes);
    if (responder(request, corpo, response)) return;
    const headers = Object.fromEntries(Object.entries(request.headers).filter(([nome]) => !['host', 'connection', 'transfer-encoding', 'content-length'].includes(nome)));
    const resposta = await fetch(destino + request.url, { method: request.method, headers, body: corpo.length ? corpo : undefined });
    response.writeHead(resposta.status, { 'Content-Type': resposta.headers.get('content-type') || 'text/plain' });
    response.end(Buffer.from(await resposta.arrayBuffer()));
  });
  await new Promise(resolve => servidor.listen(0, '127.0.0.1', resolve));
  t.after(() => { servidor.closeAllConnections(); servidor.close(); });
  return `http://127.0.0.1:${servidor.address().port}`;
}
const responderJson = (response, status, dados) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(dados)); return true; };

// Guarda a pasta Data num .tar.gz, com o nome dos backups completos do 14.
function empacotar(raiz) {
  const tar = path.join(raiz, 'foundry14-data-completo-2026-12-14.tar.gz');
  const feito = spawnSync(process.platform === 'win32' ? path.join(process.env.SystemRoot || '', 'System32', 'tar.exe') : 'tar', ['-czf', tar, '-C', raiz, 'Data']);
  assert.equal(feito.status, 0, String(feito.stderr));
  return tar;
}

test('os níveis do Foundry 14 chegam à mesa como os andares da cena, com o mapa de cada um (M27, onda 5)', { skip: semFoundry }, async t => {
  const { data } = await mundoInventado(t, { telhado: true });
  const m = await montar(t);
  const feito = await importar({ dados: path.dirname(data), mesa: m.mesa.url, silencioso: true, mundo: 'inventado' });
  assert.deepEqual(porStatus(feito.cenas), { ok: 1 }, 'uma cena só');
  const estado = (await m.pedir('/api/mesa/estado')).json;
  await m.op('cena.ativar', { cena: estado.cenas[0].id });
  const { cena: naMesa } = (await m.pedir('/api/mesa/estado')).json;
  assert.deepEqual([naMesa.nome, naMesa.andares.map(andar => andar.nome), naMesa.andares[1].ve, naMesa.andarInicial], ['Galpão', ['Térreo', 'Telhado'], ['n1'], 'n1']);
  assert.equal((await m.pedir(naMesa.andares[1].imagem)).status, 200, 'o mapa do telhado subiu');
  assert.notEqual(naMesa.andares[1].imagem, naMesa.imagem);
  assert.deepEqual(naMesa.tokens.filter(token => token.andar === 'n2').map(token => token.nome), ['Vigia']);
  assert.ok(naMesa.paredes.length && naMesa.paredes.every(parede => parede.andar === 'n1'), 'a parede do térreo, no térreo');
});

test('a mesa de teste (testar.js) traz o mundo do backup uma vez, e de novo só com um backup mais novo', { skip: semFoundry }, async t => {
  const { raiz } = await mundoInventado(t);
  const antes = process.env.BACKUPS_FOUNDRY;
  t.after(() => { if (antes === undefined) delete process.env.BACKUPS_FOUNDRY; else process.env.BACKUPS_FOUNDRY = antes; });
  process.env.BACKUPS_FOUNDRY = raiz;
  const dados = path.join(raiz, 'mesa');
  // Liga, vê as cenas que vieram do Foundry e desliga (apagar: a primeira delas, para ver se ela volta).
  const ligar = async (apagar = false) => {
    const mesa = await iniciar({ porta: 0, dados, silencioso: true });
    try {
      const doFoundry = (await (await fetch(`${mesa.url}/api/mesa/estado`)).json()).cenas.filter(item => item.origem);
      if (apagar) await fetch(`${mesa.url}/api/mesa/op`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: 'cena.apagar', cena: doFoundry[0].id }) });
      return doFoundry.length;
    } finally { await mesa.fechar(); }
  };
  assert.equal(await ligar(), 0, 'sem backup, só os dados de teste');
  const tar = empacotar(raiz);
  assert.equal(await ligar(true), 1, 'a mesa que já existia recebe o mundo, sem apagar nada');
  assert.equal(await ligar(), 0, 'a cena que o mestre apagou não volta sozinha');
  fs.renameSync(tar, tar.replace('12-14', '12-20'));
  assert.equal(await ligar(), 1, 'um backup mais novo');
});

test('do .tar.gz, com a queda no meio: a segunda vez só manda o que faltou, e o diário segue o contrato', { skip: semFoundry }, async t => {
  const { raiz } = await mundoInventado(t);
  const tar = empacotar(raiz);
  const m = await montar(t);
  const envios = [];
  const lotes = [];
  let cair = true;
  let engasgos = 1;
  const url = await naFrente(t, m.mesa.url, (request, corpo, response) => {
    if (request.method === 'POST' && request.url.startsWith('/api/mesa/midia')) {
      if (cair && envios.length === 3) return responderJson(response, 507, { erro: 'sem espaço' });
      envios.push(request.url);
    }
    if (!request.url.startsWith('/api/mesa/op')) return false;
    const pedido = JSON.parse(corpo);
    // Um engasgo do túnel: o importador espera e pede de novo.
    if (pedido.tipo === 'npc.salvar' && engasgos) { engasgos -= 1; return responderJson(response, 502, {}); }
    if (pedido.tipo !== 'diario.importar') return false;
    if (pedido.entradas.length) lotes.push(pedido);
    return responderJson(response, 200, { resultado: {} });
  });
  const opcoes = { tar, mundo: 'inventado', mesa: url, silencioso: true };
  await assert.rejects(importar(opcoes), /sem espaço/);
  cair = false;
  const { diario, npcs } = await importar(opcoes);
  assert.deepEqual([porStatus(npcs), engasgos], [{ ok: 4 }, 0], 'a ficha do engasgo também veio');
  // O mapa (com acento e colchetes no nome), o token, o tile, as duas imagens do diário e o som. O retrato do Jax não vai:
  // nesta mesa, ninguém está ligado a ele.
  assert.equal(envios.length, 6, 'os 3 de antes da queda não foram de novo');
  assert.deepEqual(porStatus(diario), { ok: 3 });
  assert.deepEqual(lotes.flatMap(lote => lote.entradas.map(entrada => entrada.mostrar)), ['todos', 'mestre', 'mestre']);
  const foto = lotes[0].entradas[0].paginas[0];
  assert.match(foto.midia, /^[0-9a-f]{40}\.png$/, 'a mídia já com o nome da mesa');
  assert.deepEqual(Object.keys(lotes[0].entradas[0]).sort(), ['mostrar', 'nome', 'origem', 'paginas', 'pasta']);
});

test('com a senha do mestre, da opção ou da variável, sem ela aparecer; e a campanha é a que tem o mundo', { skip: semFoundry }, async t => {
  const { data } = await mundoInventado(t);
  const s = criarServidorIsolado(t);
  const servidor = http.createServer(s.atender);
  await new Promise(resolve => servidor.listen(0, '127.0.0.1', resolve));
  t.after(() => { servidor.closeAllConnections(); servidor.close(); });
  const mesa = `http://127.0.0.1:${servidor.address().port}`;
  const escrito = [];
  const original = console.log;
  console.log = (...partes) => escrito.push(partes.join(' '));
  t.after(() => { console.log = original; delete process.env.MESA_SENHA; });
  const opcoes = { dados: data, mundo: 'inventado', mesa };
  await assert.rejects(importar(opcoes), /não respondeu como mestre|nenhuma campanha|401/);
  await assert.rejects(importar({ ...opcoes, senha: 'errada' }), /A senha do mestre não entrou \(403\)/);
  await assert.rejects(importar({ ...opcoes, mesa: 'http://exemplo.com', senha: s.senha }), /só vai por https/);
  await assert.rejects(importar({ ...opcoes, senha: true }), /MESA_SENHA/);
  const mestre = await s.entrarComoMestre();
  const outra = (await s.pedir('/api/campanhas', { method: 'POST', cookie: mestre, body: { nome: 'Outra' } })).json.campanha.id;
  process.env.MESA_SENHA = s.senha;
  await assert.rejects(importar(opcoes), /não está ligado a nenhuma campanha.*outra/);
  await s.pedir(`/api/campanhas/${outra}`, { method: 'PUT', cookie: mestre, body: { mundo: 'inventado' } });
  assert.deepEqual(porStatus((await importar(opcoes)).cenas), { ok: 1 });
  const cenasDe = async id => (await s.pedir(`/api/mesa/estado?campanha=${id}`, { cookie: mestre })).json.cenas.length;
  assert.deepEqual([await cenasDe(outra), await cenasDe('morana')], [1, 0]);
  console.log = original;
  assert.ok(escrito.length > 5 && !escrito.join('\n').includes(s.senha), 'a senha não é escrita');
});
