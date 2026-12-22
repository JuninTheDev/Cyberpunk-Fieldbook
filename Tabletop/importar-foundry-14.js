// Os conversores do mundo do Foundry 14 com o sistema do Fieldbook (cpr-fieldbook), para a mesa da wiki. Só transformam
// dados: quem lê o banco e manda para a mesa é o importar-foundry.js.
//
// O que muda do Foundry 12 para o 14:
//   · o mapa saiu da cena e foi para os níveis (scene.levels): cada nível tem o fundo e a frente dele. Uma cena com mais
//     de um nível vira uma cena da mesa com andares (M27, onda 5), um por nível; a troca de nível vira a escada;
//   · o x e o y do tile são a posição da âncora (texture.anchorX e anchorY), e não mais o canto de cima;
//   · os atores e os itens são os do sistema do Fieldbook (atributos, perícias pelo id, "capanga", "arma", "armadura"…).
const { caminhoDe, DO_PROGRAMA, resto, nivelDoFoundry, textoDe, idDoAtor, juntar, sonsDoMapa } = require('./importar-foundry-comum');

const doBanco = (banco, colecao, dono) => [...banco.entries()].filter(([chave]) => chave.startsWith(`!${colecao}!${dono}.`)).map(([, valor]) => valor);
const numero = (valor, padrao = 0) => (valor !== null && valor !== '' && Number.isFinite(Number(valor)) ? Number(valor) : padrao);
const duasCasas = valor => Math.round(valor * 100) / 100;

// ---------------- As medidas ----------------
// A cena em pés (5 ft por quadrado, o mapa feito para D&D) vira a do RED: o quadrado de 2 m. As distâncias da cena (a
// luz, a visão) vão junto, e o desenho fica do mesmo tamanho na tela.
const METROS_POR_PE = 2 / 5;
const emPes = unidade => /^(ft|feet|pés|pes|')\.?$/i.test(String(unidade || '').trim());

// ---------------- As luzes ----------------
// As animações da mesa (mesa-luz.js): parada, tremular (fogo), pulsar, neon (a cor que muda), estroboscópio, sirene,
// faísca e onda. As do Foundry entram na mais parecida; a neblina e as que não estão aqui ficam paradas.
const ANIMACOES = {
  torch: 'tremular', flame: 'tremular', flicker: 'tremular',
  pulse: 'pulsar', reactivepulse: 'pulsar', sunburst: 'pulsar', emanation: 'pulsar', dome: 'pulsar', ghost: 'pulsar',
  hexa: 'pulsar', vortex: 'pulsar',
  siren: 'sirene', revolving: 'sirene', wave: 'onda', witchwave: 'onda', energy: 'faisca',
  chroma: 'neon', rainbowswirl: 'neon', radialrainbow: 'neon', fairy: 'neon', grid: 'neon', starlight: 'neon'
};
// Uma luz (da cena ou do token) com tudo o que a mesa guarda. fator: da unidade da cena para metros. direcao: para onde o
// cone aponta, o mesmo número da rotação do Foundry (mesa-luz.js): 0 é para baixo, no sentido do relógio.
// intensidade: a força da cor (o alpha); na luz sem cor, o quanto ela clareia.
function luzDe(config, rotacao = 0, fator = 1) {
  const c = config || {};
  const animacao = c.animation || {};
  const velocidade = Math.round(numero(animacao.speed, 5));
  const alpha = numero(c.alpha, 0.5);
  return {
    claro: duasCasas(numero(c.bright) * fator), penumbra: duasCasas(numero(c.dim) * fator), cor: c.color || null,
    intensidade: c.color ? alpha : Math.min(1, Math.max(0, numero(c.luminosity, 0.5))), alpha,
    angulo: numero(c.angle, 360) || 360, direcao: resto(numero(rotacao), 360),
    animacao: velocidade > 0 ? ANIMACOES[animacao.type] || '' : '', velocidade: Math.min(10, Math.max(1, velocidade))
  };
}

// ---------------- Os atores, para o token ----------------
const ATRIBUTOS = { int: 'INT', ref: 'REF', dex: 'DEX', tech: 'TECH', cool: 'COOL', will: 'WILL', move: 'MOVE', body: 'BODY', emp: 'EMP' };
// O HP máximo do RED (p. 79), que o sistema calcula ao abrir o ator: o que está gravado é só o padrão.
const hpMaximo = (body, will) => 10 + 5 * Math.ceil((numero(body) + numero(will)) / 2);
const atributo = (sistema, id) => numero(sistema && sistema.atributos && sistema.atributos[id] && sistema.atributos[id].valor);
// O HP do ator (REZ no Black ICE e no demônio, SDP no veículo): { max, atual }; null no que não tem (o contêiner). delta:
// o que o token solto mudou.
function hpDe(ator, delta) {
  if (!ator) return null;
  const s = ator.system || {};
  const d = (delta && delta.system) || {};
  const recurso = campo => {
    const max = numero(d[campo] && d[campo].max, numero(s[campo] && s[campo].max));
    return max ? { max, atual: Math.min(max, numero(d[campo] && d[campo].value, numero(s[campo] && s[campo].value, max))) } : null;
  };
  if (ator.type === 'blackice' || ator.type === 'demonio') return recurso('rez');
  if (ator.type === 'veiculo') return recurso('sdp');
  if (ator.type !== 'personagem' && ator.type !== 'capanga') return null;
  const valor = id => numero(d.atributos && d.atributos[id] && d.atributos[id].valor, atributo(s, id));
  const max = hpMaximo(valor('body'), valor('will'));
  return { max, atual: Math.min(max, numero(d.hp && d.hp.value, numero(s.hp && s.hp.value, max))) };
}
// O personagem da wiki de um ator: pelo vínculo que a wiki guarda (vinculos: do id do ator para o do personagem) ou pelo
// que o importador gravou no ator (o do sistema do 14, ou o do 12 que migrou).
function personagemDo(ator, vinculos = new Map()) {
  if (!ator) return '';
  const flags = ator.flags || {};
  const daFlag = flag => (flag && flag.wiki && flag.wiki.id ? String(flag.wiki.id) : '');
  return vinculos.get(ator._id) || daFlag(flags['cpr-fieldbook']) || daFlag(flags['cpr-2077']);
}
const comQuantidade = item => (numero(item.system && item.system.quantidade, 1) > 1 ? `${item.name} (${item.system.quantidade})` : item.name);
// O que é o token do contêiner, para a nota do mestre: a mesa ainda não tem o contêiner.
function notaDoConteiner(ator, itens) {
  const s = ator.system || {};
  return juntar([
    `Contêiner do Foundry (${s.tipo || 'loja'}): ${ator.name}.${numero(s.dinheiro) ? ` Dinheiro: ${s.dinheiro} eb.` : ''}`,
    itens.length ? `Itens: ${itens.map(comQuantidade).join(', ')}.` : 'Está vazio.', textoDe(s.notas)
  ]);
}
// A silhueta padrão do Foundry não é imagem nenhuma: o token fica com as iniciais.
const imagemPropria = src => { const caminho = caminhoDe(src); return DO_PROGRAMA.test(caminho) ? '' : caminho; };

// ---------------- As regiões ----------------
// As formas da região do Foundry 14 (shapes) nas da mesa (mesa-regioes.js: o retângulo, o círculo e o polígono), já na
// coordenada do mapa. O retângulo girado, a elipse, a linha e o cone viram polígono; o anel vira o círculo com o buraco do
// meio. A emanação, a forma do token e a da grade ficam de fora (null).
const LADOS_DA_CURVA = 32;
const giro = (cx, cy, graus) => { const a = (numero(graus) * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a); return ([x, y]) => [Math.round(cx + x * c - y * s), Math.round(cy + x * s + y * c)]; };
function formasDaRegiao(forma, origemX, origemY) {
  const buraco = forma.hole ? { buraco: true } : {};
  const x = numero(forma.x) - origemX;
  const y = numero(forma.y) - origemY;
  const poligono = pontos => [{ tipo: 'poligono', pontos, ...buraco }];
  if (forma.type === 'rectangle') {
    const w = numero(forma.width);
    const h = numero(forma.height);
    const canto = [-numero(forma.anchorX) * w, -numero(forma.anchorY) * h];
    if (!numero(forma.rotation)) return [{ tipo: 'retangulo', x: Math.round(x + canto[0]), y: Math.round(y + canto[1]), w: Math.round(w), h: Math.round(h), ...buraco }];
    return poligono([[0, 0], [w, 0], [w, h], [0, h]].map(([px, py]) => [px + canto[0], py + canto[1]]).map(giro(x, y, forma.rotation)));
  }
  if (forma.type === 'circle') return [{ tipo: 'circulo', x: Math.round(x), y: Math.round(y), raio: Math.round(numero(forma.radius)), ...buraco }];
  if (forma.type === 'ellipse') {
    const rx = numero(forma.radiusX);
    const ry = numero(forma.radiusY);
    if (rx === ry) return [{ tipo: 'circulo', x: Math.round(x), y: Math.round(y), raio: Math.round(rx), ...buraco }];
    return poligono(Array.from({ length: LADOS_DA_CURVA }, (_, i) => { const a = (i / LADOS_DA_CURVA) * Math.PI * 2; return [Math.cos(a) * rx, Math.sin(a) * ry]; }).map(giro(x, y, forma.rotation)));
  }
  if (forma.type === 'polygon') {
    const pontos = Array.isArray(forma.points) ? forma.points : [];
    return poligono(Array.from({ length: Math.floor(pontos.length / 2) }, (_, i) => [Math.round(numero(pontos[i * 2]) - origemX), Math.round(numero(pontos[i * 2 + 1]) - origemY)]));
  }
  if (forma.type === 'line') {
    const meia = numero(forma.width) / 2;
    return poligono([[0, -meia], [numero(forma.length), -meia], [numero(forma.length), meia], [0, meia]].map(giro(x, y, forma.rotation)));
  }
  if (forma.type === 'cone') {
    const raio = numero(forma.radius);
    const abre = numero(forma.angle, 90);
    const arco = Array.from({ length: 17 }, (_, i) => { const a = ((-abre / 2 + (abre * i) / 16) * Math.PI) / 180; return [Math.cos(a) * raio, Math.sin(a) * raio]; });
    return poligono([[0, 0], ...arco].map(giro(x, y, forma.rotation)));
  }
  if (forma.type === 'ring') {
    const raio = numero(forma.radius);
    const meio = { x: Math.round(x), y: Math.round(y) };
    const dentro = Math.round(Math.max(0, raio - numero(forma.innerWidth)));
    return [{ tipo: 'circulo', ...meio, raio: Math.round(raio + numero(forma.outerWidth)), ...buraco }, ...(dentro && !forma.hole ? [{ tipo: 'circulo', ...meio, raio: dentro, buraco: true }] : [])];
  }
  return null;
}
// Os comportamentos que a mesa não tem, pelo nome (o aviso da importação).
const COMPORTAMENTOS_DE_FORA = {
  adjustDarknessLevel: 'a escuridão', applyActiveEffect: 'o efeito', changeLevel: 'a troca de nível', defineSurface: 'a superfície',
  executeMacro: 'a macro', executeScript: 'o script', suppressWeather: 'o clima', toggleBehavior: 'ligar e desligar'
};
// O aviso do texto que sobe: ao entrar (tokenAnimateIn, e os do Foundry 13) ou ao sair; para o mestre (a visibilidade 0) ou
// para todos. Os da vez e da rodada a mesa não tem.
const ENTRAR = ['tokenAnimateIn', 'tokenMoveIn', 'tokenEnter'];
const SAIR = ['tokenAnimateOut', 'tokenMoveOut', 'tokenExit'];
// Da região do Foundry 14 para a da mesa: ref (o id dela), o nome, as formas, se os jogadores a veem (sempre visível), o
// terreno (o custo de andar), o teleporte (o ref do destino nesta cena) e o aviso. naCena: os ids das regiões que vieram
// para esta cena (o teleporte para outra fica de fora). fora: conta o que não veio.
function converterRegiao(regiao, { origemX, origemY, cenaId, naCena, fora, levaDe = null }) {
  const formas = [];
  for (const forma of Array.isArray(regiao.shapes) ? regiao.shapes : []) {
    const convertidas = forma && formasDaRegiao(forma, origemX, origemY);
    if (convertidas) formas.push(...convertidas); else fora.formas += 1;
  }
  if (!formas.some(forma => !forma.buraco)) { fora.vazias += 1; return null; }
  const saida = { ref: regiao._id, nome: regiao.name || '', formas, visivel: numero(regiao.visibility) === 2, terreno: 1, teleporte: null, aviso: null };
  if (regiao.restriction && regiao.restriction.enabled) fora.bloqueio += 1;
  for (const comportamento of Array.isArray(regiao.behaviors) ? regiao.behaviors : []) {
    if (!comportamento || typeof comportamento !== 'object' || comportamento.disabled) continue;
    const sistema = comportamento.system || {};
    if (comportamento.type === 'modifyMovementCost') {
      const custos = sistema.difficulties || {};
      const andar = custos.walk ?? Math.max(...Object.values(custos).map(valor => numero(valor, 1)), 1);
      saida.terreno = Math.max(saida.terreno, numero(andar, 1));
    } else if (comportamento.type === 'teleportToken') {
      const destinos = (Array.isArray(sistema.destinations) ? sistema.destinations : []).map(String);
      const aqui = destinos.map(uuid => ({ uuid, cena: (/Scene.([^.]+)/.exec(uuid) || [])[1], regiao: (/Region.([^.]+)$/.exec(uuid) || [])[1] }))
        .find(destino => destino.regiao && (!destino.cena || destino.cena === cenaId) && naCena.has(destino.regiao) && destino.regiao !== regiao._id);
      if (aqui && !saida.teleporte) saida.teleporte = aqui.regiao; else fora.teleporte += 1;
    } else if (comportamento.type === 'changeLevel' && levaDe && levaDe(regiao)) {
      // A troca de nível (M27, onda 5): a escada leva ao andar mais perto, o de cima primeiro (o Foundry pergunta qual).
      saida.leva = levaDe(regiao);
    } else if (comportamento.type === 'displayScrollingText' || comportamento.type === 'pauseGame') {
      const eventos = Array.isArray(sistema.events) ? sistema.events : [];
      const quando = comportamento.type === 'pauseGame' || eventos.some(nome => ENTRAR.includes(nome)) ? 'entrar' : eventos.some(nome => SAIR.includes(nome)) ? 'sair' : null;
      const texto = comportamento.type === 'pauseGame' ? 'entrou (no Foundry, o jogo pausava aqui).' : String(sistema.text || '').trim();
      if (!quando || !texto || saida.aviso) { fora.avisos += 1; continue; }
      saida.aviso = { texto, quando, quem: comportamento.type === 'pauseGame' || numero(sistema.visibility) === 0 ? 'mestre' : 'todos' };
    } else {
      fora.comportamentos.add(COMPORTAMENTOS_DE_FORA[comportamento.type] || `"${comportamento.type}"`);
    }
  }
  return saida;
}

// ---------------- As cenas ----------------
// Da cena do Foundry 14 para a da mesa: uma cena, com um andar por nível. embutidos: os documentos de dentro da cena (niveis, tokens, tiles,
// paredes, luzes, notas, desenhos, sons, regioes, e deltas: do id do token para { delta, efeitos }). contexto:
// { mundo, atores, diario (os bancos, pela chave do LevelDB), vinculos }. Cada cena volta com os avisos (o que não veio
// igual), as mídias (o caminho na pasta Data) e os sons do lugar.
function converterCena14(cena, embutidos, contexto) {
  const e = { niveis: [], tokens: [], tiles: [], paredes: [], luzes: [], notas: [], desenhos: [], sons: [], regioes: [], deltas: new Map(), ...embutidos };
  // Uma cena que não passou pelos níveis (do 13 ou de antes) tem o fundo nela mesma.
  const niveis = e.niveis.length
    ? [...e.niveis].sort((a, b) => numero(a.sort) - numero(b.sort) || numero(a.elevation && a.elevation.bottom) - numero(b.elevation && b.elevation.bottom))
    : [{ _id: '', name: '', background: cena.background, foreground: typeof cena.foreground === 'string' ? { src: cena.foreground } : cena.foreground }];
  const inicial = niveis.find(nivel => nivel._id === cena.initialLevel) || niveis[0];
  if (niveis.length === 1) return [converterNivel(cena, e, contexto, { nivel: inicial, inicial, niveis })];
  // Um nível sem nada (nem mapa) não vira andar; sobrando um só, a cena não tem andares.
  const convertidas = niveis.map(nivel => ({ nivel, ...converterNivel(cena, e, contexto, { nivel, inicial, niveis, junto: true }) }));
  const cheias = convertidas.filter(({ cena: c }) => c.imagem || c.tokens.length || c.tiles.length || c.paredes.length);
  if (cheias.length < 2) { const { nivel } = cheias[0] || convertidas[0]; return [converterNivel(cena, e, contexto, { nivel, inicial: nivel, niveis: [nivel] })]; }
  return [juntarNiveis(cena, e, cheias, inicial, contexto)];
}
// Os níveis numa cena só (M27, onda 5): o de baixo dá o mapa da cena; cada coisa vai ao andar do nível dela, e a que vale
// em mais de um nível vem uma vez em cada andar. O que aparece por baixo de cada andar é o visibility.levels do nível.
function juntarNiveis(cena, e, convertidas, inicial, { mundo }) {
  const [primeira] = convertidas;
  const ids = new Set(convertidas.map(({ nivel }) => nivel._id));
  const juntas = { ...primeira.cena, nome: cena.name || 'Cena', origem: { mundo, id: cena._id }, visao: convertidas.some(({ cena: c }) => c.visao) };
  juntas.andares = convertidas.map(({ nivel, cena: c }) => ({
    id: nivel._id, nome: nivel.name || 'Nível', imagem: c.imagem || null,
    ve: [...((nivel.visibility && nivel.visibility.levels) || [])].filter(id => ids.has(id) && id !== nivel._id)
  }));
  juntas.andarInicial = ids.has(inicial._id) ? inicial._id : primeira.nivel._id;
  const vistas = new Set();
  for (const lista of ['tokens', 'tiles', 'paredes', 'luzes', 'pontosNet', 'notas', 'regioes', 'sons']) {
    juntas[lista] = convertidas.flatMap(({ nivel, cena: c }) => c[lista].map(item => {
      const pronto = { ...item, andar: nivel._id };
      // A região de vários níveis: a primeira guarda o id do Foundry (o destino dos teleportes); as outras, com o nível.
      if (lista === 'regioes') { if (vistas.has(item.ref)) pronto.ref = `${item.ref}.${nivel._id}`; vistas.add(item.ref); }
      if (pronto.leva && !ids.has(pronto.leva)) delete pronto.leva;
      return pronto;
    }));
  }
  const avisos = convertidas.flatMap(({ nivel, avisos: deste }) => deste.map(aviso => `${nivel.name || 'Nível'}: ${aviso}`));
  const emQuantos = doc => (Array.isArray(doc.levels) && doc.levels.length ? doc.levels.filter(id => ids.has(id)).length : ids.size);
  const repetidas = ['paredes', 'luzes', 'tiles', 'notas', 'desenhos', 'sons', 'regioes'].reduce((soma, lista) => soma + e[lista].filter(doc => emQuantos(doc) > 1).length, 0);
  if (repetidas) avisos.push(repetidas === 1 ? '1 coisa de mais de um nível veio uma vez em cada andar' : `${repetidas} coisas de mais de um nível vieram uma vez em cada andar`);
  const sons = [];
  for (const som of convertidas.flatMap(({ sons: deste }) => deste)) if (!sons.some(outro => outro.midia === som.midia)) sons.push(som);
  return { avisos, midias: new Set(convertidas.flatMap(({ midias }) => [...midias])), sons, cena: juntas };
}
function converterNivel(cena, e, { mundo, atores = new Map(), diario = new Map(), vinculos = new Map() }, { nivel, inicial, niveis, junto = false }) {
  const varios = niveis.length > 1;
  const avisos = [];
  const midias = new Set();
  const contar = (quantos, um, muitos) => { if (quantos) avisos.push(quantos === 1 ? um : muitos.replace('#', quantos)); };
  const usar = src => { const caminho = imagemPropria(src); if (caminho) midias.add(caminho); return caminho; };
  // O documento sem nível vale em todos. O token está sempre num só; o de um nível que não existe fica no inicial.
  const daqui = doc => !nivel._id || !Array.isArray(doc.levels) || !doc.levels.length || doc.levels.includes(nivel._id);
  const tokenDaqui = token => !varios || (niveis.some(item => item._id === token.level) ? token.level : inicial._id) === nivel._id;

  const grid = cena.grid || {};
  const tamanho = numero(grid.size, 100) || 100;
  const tipo = numero(grid.type, 1);
  if (tipo > 1) avisos.push('grade hexagonal virou quadrada');
  const pes = emPes(grid.units);
  const fator = pes ? METROS_POR_PE : 1;
  const metros = duasCasas((numero(grid.distance) || (pes ? 5 : 2)) * fator);
  if (pes) avisos.push(`em pés: o quadrado de ${grid.distance} ft virou ${String(metros).replace('.', ',')} m`);
  const largura = numero(cena.width, 1000) || 1000;
  const altura = numero(cena.height, 1000) || 1000;
  const padding = numero(cena.padding);
  const deslocX = numero(cena.shiftX, numero(cena.background && cena.background.offsetX));
  const deslocY = numero(cena.shiftY, numero(cena.background && cena.background.offsetY));
  // Onde o mapa começa no canvas do Foundry: a margem arredondada para a grade, menos o deslocamento da cena. Tudo é
  // trazido para a coordenada do mapa.
  const origemX = Math.ceil((padding * largura) / tamanho) * tamanho - deslocX;
  const origemY = Math.ceil((padding * altura) / tamanho) * tamanho - deslocY;
  const texturas = nivel.textures || {};
  if ((texturas.fit && texturas.fit !== 'fill') || ['offsetX', 'offsetY', 'rotation'].some(campo => numero(texturas[campo])) || ['scaleX', 'scaleY'].some(campo => numero(texturas[campo], 1) !== 1)) {
    avisos.push('o mapa tem um encaixe próprio no Foundry; aqui ele cobre a cena inteira: confira');
  }

  const tokens = e.tokens.filter(tokenDaqui).map(token => {
    const ator = atores.get(`!actors!${token.actorId}`) || null;
    const { delta = null, efeitos = [] } = e.deltas.get(token._id) || {};
    const hp = hpDe(ator, delta);
    const w = numero(token.width, 1) || 1;
    const h = numero(token.height, 1) || 1;
    const luz = luzDe(token.light, token.rotation, fator);
    const doAtor = token.actorLink && ator ? doBanco(atores, 'actors.effects', ator._id) : [];
    const jogador = ator && ator.type === 'personagem';
    const conteiner = ator && ator.type === 'conteiner';
    return {
      nome: token.name || (delta && delta.name) || (ator && ator.name) || 'Token',
      x: numero(token.x) - origemX + (w * tamanho) / 2, y: numero(token.y) - origemY + (h * tamanho) / 2,
      tamanho: Math.max(1, Math.min(4, Math.round(Math.max(w, h)))), escondido: Boolean(token.hidden), midia: usar(token.texture && token.texture.src),
      personagem: (jogador && token.actorLink && personagemDo(ator, vinculos)) || undefined,
      // A ficha do mestre que veio deste ator (converterAtores14). O personagem sem ficha na wiki e o contêiner são
      // tokens livres.
      npcOrigem: ator && !jogador && !conteiner ? { mundo, id: ator._id } : undefined,
      hp: hp ? hp.max : undefined, hpAtual: hp ? hp.atual : undefined,
      morto: [...efeitos, ...doAtor].some(efeito => efeito && !efeito.disabled && (efeito.statuses || []).includes('dead')) || undefined,
      ref: jogador ? atributo(ator.system, 'ref') : undefined, move: jogador ? atributo(ator.system, 'move') : undefined,
      notas: conteiner ? notaDoConteiner(ator, doBanco(atores, 'actors.items', ator._id)) : undefined,
      // A visão e a luz do token, em metros. O token com a visão desligada não enxerga no escuro.
      alcance: token.sight ? (token.sight.enabled ? duasCasas(numero(token.sight.range) * fator) : 0) : undefined,
      ...(token.sight && token.sight.enabled && ['darkvision', 'lightAmplification'].includes(token.sight.visionMode) ? { visao: { modo: 'escuro' } } : {}),
      luz: luz.claro || luz.penumbra ? luz : { claro: 0, penumbra: 0 }
    };
  });

  // O tile: o x e o y são a âncora, e ele gira em volta dela. A mesa guarda o canto de cima e gira pelo meio.
  const noMapa = tile => {
    const textura = tile.texture || {};
    const w = numero(tile.width) * Math.abs(numero(textura.scaleX, 1) || 1);
    const h = numero(tile.height) * Math.abs(numero(textura.scaleY, 1) || 1);
    const giro = (numero(tile.rotation) * Math.PI) / 180;
    const dx = (0.5 - numero(textura.anchorX)) * w;
    const dy = (0.5 - numero(textura.anchorY)) * h;
    return { w, h, meioX: numero(tile.x) - origemX + dx * Math.cos(giro) - dy * Math.sin(giro), meioY: numero(tile.y) - origemY + dx * Math.sin(giro) + dy * Math.cos(giro) };
  };
  const chao = numero(nivel.elevation && nivel.elevation.bottom);
  const daCena = e.tiles.filter(daqui).sort((a, b) => numero(a.elevation) - numero(b.elevation) || numero(a.sort) - numero(b.sort));
  const comImagem = daCena.filter(tile => tile.texture && imagemPropria(tile.texture.src));
  const tiles = comImagem.map(tile => {
    const { w, h, meioX, meioY } = noMapa(tile);
    return {
      midia: usar(tile.texture.src), x: meioX - w / 2, y: meioY - h / 2, largura: w, altura: h, rotacao: numero(tile.rotation), alpha: numero(tile.alpha, 1),
      // Acima do token (o telhado, a copa da árvore): o tile levantado do chão do nível.
      escondido: Boolean(tile.hidden), acima: numero(tile.elevation) > chao
    };
  });
  contar(comImagem.filter(({ texture }) => numero(texture.scaleX, 1) < 0 || numero(texture.scaleY, 1) < 0).length, '1 tile espelhado veio sem espelhar', '# tiles espelhados vieram sem espelhar');
  const frente = nivel.foreground && usar(nivel.foreground.src);
  if (frente) tiles.push({ midia: frente, x: 0, y: 0, largura, altura, rotacao: 0, alpha: 1, escondido: false, acima: true });
  // Os pontos de acesso da NET, no meio do tile (o mesmo formato do NET Architect do 12).
  const pontosNet = daCena.map(tile => [tile, tile.flags && ((tile.flags['cpr-fieldbook'] || {}).pontoDeAcesso || (tile.flags['net-architect'] || {}).pontoDeAcesso)])
    .filter(([, ponto]) => ponto && typeof ponto === 'object' && ponto.ativo !== false)
    .map(([tile, ponto]) => {
      const { meioX, meioY } = noMapa(tile);
      return {
        x: meioX, y: meioY, nome: ponto.nome || 'Ponto de acesso', arqOrigem: ponto.arquitetura ? idDoAtor(ponto.arquitetura) : '', alcance: ponto.alcance ?? 6, dv: numero(ponto.dv),
        exigeDeck: ponto.exigeDeck !== false, rankMinimo: ponto.rankMinimo ?? 1, oculto: Boolean(ponto.oculto || tile.hidden), dvScanner: ponto.dvScanner ?? 10, reiniciar: ponto.reiniciar !== false
      };
    });

  // As paredes: 0 não bloqueia, 10 limitada, 20 bloqueia. A de proximidade e a de distância (30 e 40: a janela que só
  // deixa ver de perto, ou de longe) viram a que bloqueia: na dúvida, nada vaza.
  const bloqueio = valor => { const n = numero(valor, 20); return n === 0 || n === 10 ? n : 20; };
  const muros = e.paredes.filter(daqui).filter(parede => Array.isArray(parede.c) && parede.c.length === 4);
  const paredes = muros.map(parede => ({
    c: [parede.c[0] - origemX, parede.c[1] - origemY, parede.c[2] - origemX, parede.c[3] - origemY],
    porta: numero(parede.door), estado: numero(parede.ds), movimento: bloqueio(parede.move), visao: bloqueio(parede.sight), luz: bloqueio(parede.light), som: bloqueio(parede.sound)
  }));
  contar(muros.filter(parede => numero(parede.dir)).length, '1 parede de um lado só bloqueia os dois', '# paredes de um lado só bloqueiam os dois');
  contar(muros.filter(parede => ['move', 'sight', 'light', 'sound'].some(campo => numero(parede[campo], 20) > 20)).length, '1 parede de proximidade bloqueia sempre', '# paredes de proximidade bloqueiam sempre');
  if (!varios) contar(e.paredes.filter(parede => !daqui(parede)).length, '1 parede de outro nível ficou de fora', '# paredes de outro nível ficaram de fora');

  const ambiente = cena.environment || {};
  const escuridao = numero(ambiente.darknessLevel);
  // A fonte de escuridão (uma luz ao contrário, config.negative) vira a treva da mesa: um círculo sem cor e sem cone. A luz
  // que só acende numa faixa da escuridão da cena vem apagada se a de agora está fora da faixa.
  const lampadas = e.luzes.filter(daqui);
  const apagada = luz => { const faixa = luz.config && luz.config.darkness; return Boolean(faixa) && (escuridao < numero(faixa.min) || escuridao > numero(faixa.max, 1)); };
  const luzes = lampadas.map(luz => {
    const escondida = Boolean(luz.hidden) || apagada(luz);
    const trevas = Boolean(luz.config && luz.config.negative);
    const jeito = luzDe(luz.config, luz.rotation, fator);
    return { x: numero(luz.x) - origemX, y: numero(luz.y) - origemY, ...jeito, ...(trevas ? { cor: null, angulo: 360, trevas: true } : {}), escondida, escondido: escondida };
  });
  contar(lampadas.filter(luz => !luz.hidden && apagada(luz)).length, '1 luz que depende da escuridão veio apagada', '# luzes que dependem da escuridão vieram apagadas');
  const globalLight = ambiente.globalLight || {};
  const luz = { global: Boolean(globalLight.enabled) && escuridao <= numero(globalLight.darkness && globalLight.darkness.max, 1), escuridao };

  const riscos = e.desenhos.filter(daqui);
  const notas = [...e.notas.filter(daqui).map(nota => notaDoMapa(nota, { origemX, origemY, diario, mundo, usar })), ...riscos.map(desenho => notaDoDesenho(desenho, { origemX, origemY })).filter(Boolean)];
  contar(riscos.filter(desenho => !String(desenho.text || '').trim()).length, '1 desenho sem texto ficou de fora', '# desenhos sem texto ficaram de fora');
  // As regiões (M27): as deste nível, com o que a mesa tem (o terreno, o teleporte nesta cena, o aviso).
  const daqueles = e.regioes.filter(daqui);
  const fora = { formas: 0, vazias: 0, bloqueio: 0, teleporte: 0, avisos: 0, comportamentos: new Set() };
  // Com os andares, o teleporte vai à região de outro nível; e a troca de nível leva ao nível mais perto da região, o de
  // cima primeiro.
  const naCena = new Set((junto ? e.regioes : daqueles).map(regiao => regiao._id));
  const levaDe = junto ? regiao => {
    const dela = Array.isArray(regiao.levels) && regiao.levels.length ? regiao.levels : niveis.map(item => item._id);
    const i = niveis.indexOf(nivel);
    const perto = niveis.slice(i + 1).find(item => dela.includes(item._id)) || niveis.slice(0, i).reverse().find(item => dela.includes(item._id));
    return perto ? perto._id : '';
  } : null;
  const regioes = daqueles.map(regiao => converterRegiao(regiao, { origemX, origemY, cenaId: cena._id, naCena, fora, levaDe })).filter(Boolean);
  contar(fora.formas, '1 forma de região ficou de fora (a emanação, a do token ou a da grade)', '# formas de região ficaram de fora (a emanação, a do token ou a da grade)');
  contar(fora.vazias, '1 região sem forma que a mesa tenha ficou de fora', '# regiões sem forma que a mesa tenha ficaram de fora');
  contar(fora.bloqueio, '1 região que barra o movimento não barra (a mesa usa as paredes)', '# regiões que barram o movimento não barram (a mesa usa as paredes)');
  contar(fora.teleporte, '1 teleporte para outra cena (ou outro nível) ficou de fora', '# teleportes para outra cena (ou outro nível) ficaram de fora');
  contar(fora.avisos, '1 texto de região ficou de fora (o da vez e o da rodada, ou o segundo da mesma região)', '# textos de região ficaram de fora (o da vez e o da rodada, ou o segundo da mesma região)');
  if (fora.comportamentos.size) avisos.push(`nas regiões, ficou de fora: ${[...fora.comportamentos].join(', ')}`);
  // Os sons com lugar (M27, onda 4), no mapa; e, à parte, os mesmos para a playlist de ambiente (playlistDosLugares), o
  // ligado de maior alcance primeiro.
  const sonsNoMapa = sonsDoMapa(e.sons.filter(daqui), { origemX, origemY, fator, usar });
  const sons = e.sons.filter(daqui).filter(som => imagemPropria(som.path)).sort((a, b) => Number(Boolean(a.hidden)) - Number(Boolean(b.hidden)) || numero(b.radius) - numero(a.radius))
    .map(som => ({ nome: som.name || '', midia: caminhoDe(som.path), volume: nivelDoFoundry(som.volume ?? 0.5), desligado: Boolean(som.hidden) }));

  const mapa = nivel.background && nivel.background.src;
  const imagem = usar(mapa);
  if (mapa && !imagem) avisos.push('o mapa não está na pasta do Foundry (é do programa dele ou da internet): veio sem mapa');
  return {
    avisos, midias, sons,
    cena: {
      nome: varios ? `${cena.name || 'Cena'} · ${nivel.name || 'Nível'}` : cena.name || 'Cena', imagem, largura, altura,
      margem: { x: origemX + deslocX + Math.abs(deslocX), y: origemY + deslocY + Math.abs(deslocY) },
      grade: { tamanho, tipo: tipo === 0 ? 'nenhuma' : 'quadrada', metros, unidade: pes ? 'm' : grid.units || 'm', visivel: tipo !== 0, x: resto(deslocX, tamanho), y: resto(deslocY, tamanho) },
      // A visão liga como no Foundry, se ela muda alguma coisa (paredes ou escuro). explorado: a névoa do Foundry (o que o
      // token já viu continua na penumbra).
      nevoa: false, visao: Boolean(cena.tokenVision) && (paredes.length > 0 || !luz.global), explorado: numero(cena.fog && cena.fog.mode, 1) !== 0,
      luz, tokens, tiles, paredes, luzes, pontosNet, notas, regioes, sons: sonsNoMapa, origem: { mundo, id: varios && nivel !== inicial ? `${cena._id}.${nivel._id}` : cena._id },
      musica: cena.playlist ? { playlist: cena.playlist, faixa: cena.playlistSound || null } : null
    }
  };
}

// Quem vê um documento do diário: o nível padrão dele (a página com −1 vale a da entrada). 2 é observador: todos leem.
const todosVeem = (entrada, pagina) => {
  const daPagina = numero(pagina && pagina.ownership && pagina.ownership.default, -1);
  return (daPagina >= 0 ? daPagina : numero(entrada && entrada.ownership && entrada.ownership.default)) >= 2;
};
const paginasDaEntrada = (diario, id) => doBanco(diario, 'journal.pages', id).sort((a, b) => numero(a.sort) - numero(b.sort));
// A nota do mapa (o alfinete): o texto e a imagem da página do diário dela. O jogador só a recebe se podia abrir a página.
function notaDoMapa(nota, { origemX, origemY, diario, mundo, usar }) {
  const entrada = diario.get(`!journal!${nota.entryId}`) || null;
  const paginas = entrada ? paginasDaEntrada(diario, entrada._id) : [];
  const pagina = paginas.find(item => item._id === nota.pageId) || paginas[0] || null;
  const todos = Boolean(entrada) && todosVeem(entrada, pagina);
  const cor = (nota.texture && nota.texture.tint) || '';
  return {
    x: numero(nota.x) - origemX, y: numero(nota.y) - origemY, titulo: nota.text || (entrada && entrada.name) || 'Nota',
    texto: pagina && pagina.type === 'text' ? textoDe(htmlLimpo(conteudoDe(pagina), { segredos: !todos })).slice(0, 4000) : '', midia: pagina && pagina.type === 'image' ? usar(pagina.src) : '',
    mostrar: todos ? (nota.global ? 'sempre' : 'vista') : 'mestre', ...(/^#[0-9a-f]{6}$/i.test(cor) && !/^#ffffff$/i.test(cor) ? { cor } : {}),
    // De onde no diário (a entrada e a página do Foundry), para a mesa que liga a nota ao diário.
    diario: entrada ? { mundo, entrada: entrada._id, pagina: pagina ? pagina._id : '' } : undefined
  };
}
// O desenho com texto (um rótulo escrito no mapa) vira uma nota no meio dele; o escondido, só do mestre.
function notaDoDesenho(desenho, { origemX, origemY }) {
  const texto = String(desenho.text || '').trim();
  if (!texto) return null;
  const forma = desenho.shape || {};
  const primeira = texto.split('\n')[0].trim();
  return {
    x: numero(desenho.x) - origemX + numero(forma.width) / 2, y: numero(desenho.y) - origemY + numero(forma.height) / 2,
    titulo: primeira.slice(0, 80), texto: texto.length > primeira.length || primeira.length > 80 ? texto.slice(0, 4000) : '', midia: '', mostrar: desenho.hidden ? 'mestre' : 'sempre'
  };
}

// ---------------- Os sons do lugar ----------------
// No Foundry, o som de um ponto do mapa toca para quem chega perto. Na mesa também (desde o M27, onda 4: vêm no mapa da
// cena); os arquivos deles vêm também numa playlist de ambiente (cada arquivo uma vez), para o mestre tocar à mão. A cena
// não abre mais tocando o maior deles: ele já toca no mapa, para quem está perto.
function playlistDosLugares(convertidas, mundo) {
  const origem = { mundo, id: 'sons-do-lugar' };
  const faixas = new Map();
  for (const { sons = [] } of convertidas) {
    for (const som of sons) {
      if (faixas.has(som.midia)) continue;
      const nome = som.nome || som.midia.split('/').pop().replace(/\.\w+$/, '').replace(/[_-]+/g, ' ');
      faixas.set(som.midia, { nome: nome.slice(0, 80), midia: som.midia, volume: som.volume, repetir: true, origem: `lugar:${faixas.size}` });
    }
  }
  return faixas.size ? { nome: 'Ambiente das cenas', canal: 'ambiente', modo: 'sequencia', repetir: true, faixas: [...faixas.values()], origem } : null;
}

// ---------------- O diário ----------------
// O mesmo formato desde o Foundry 10: a entrada com as páginas (texto, imagem, vídeo, PDF).
const conteudoDe = pagina => {
  const texto = pagina.text || {};
  if (!texto.content && texto.markdown) return String(texto.markdown).split(/\n{2,}/).map(linha => `<p>${linha.replace(/&/g, '&amp;').replace(/</g, '&lt;').trim()}</p>`).join('');
  return String(texto.content || '');
};
const TAGS = new Set(['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 's', 'blockquote', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'sub', 'sup']);
const ABRE_SEGREDO = /<section\b[^>]*\bsecret\b[^>]*>/i;
// O texto sem os blocos secretos (no Foundry, só o mestre os lê). O bloco que não fechou, ou com outro dentro, leva o
// resto da página junto: nada vaza.
function semSegredos(html) {
  const texto = html.replace(/<section\b[^>]*\bsecret\b[^>]*>(?:(?!<section\b)[\s\S])*?<\/section>/gi, '');
  const sobra = texto.search(ABRE_SEGREDO);
  return sobra >= 0 ? texto.slice(0, sobra) : texto;
}
// O HTML do diário só com as marcas de texto, sem atributo nenhum (só o link da internet guarda o endereço). As ligações
// do Foundry (@UUID[…]{Rótulo}) viram o rótulo, e as rolagens ([[/r 2d6]]), a fórmula. segredos: deixa os blocos secretos.
function htmlLimpo(html, { segredos = true } = {}) {
  const bruto = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|svg)\b[\s\S]*?<\/\1\s*>/gi, '');
  return (segredos ? bruto : semSegredos(bruto))
    .replace(/@[A-Za-z]+\[[^\]]*\](?:\{([^}]*)\})?/g, (tudo, rotulo) => rotulo || '')
    .replace(/\[\[(?:\/\w+\s+)?([^\]]*?)(?:\s*#[^\]]*)?\]\](?:\{([^}]*)\})?/g, (tudo, formula, rotulo) => rotulo || formula)
    .replace(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi, (tudo, fecha, nome, atributos) => {
      const tag = nome.toLowerCase();
      if (!TAGS.has(tag)) return fecha && /^(div|section|article|figure|header|footer)$/.test(tag) ? '<br>' : '';
      if (fecha) return `</${tag}>`;
      const endereco = tag === 'a' && /\bhref\s*=\s*["'](https?:\/\/[^"'<>]+)["']/i.exec(atributos);
      return endereco ? `<a href="${endereco[1]}">` : `<${tag}>`;
    })
    // Um "<" solto (a marca que não fechou) não abre nada.
    .replace(/<(?!\/?[a-z][a-z0-9]*(?: href="[^"<>]*")?>)/gi, '&lt;')
    .replace(/(?:<br>\s*){3,}/g, '<br><br>').replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
}
const enderecoDe = src => (/^https?:/i.test(src || '') ? String(src).replace(/[<>"\s]/g, '').replace(/&/g, '&amp;') : '');
// As entradas para a operação diario.importar. mostrar: 'todos' se o Foundry deixava todos lerem; senão, 'mestre'. O que a
// entrada aberta esconde (a página fechada, o bloco secreto) vai para outra entrada, só do mestre. As imagens do meio do
// texto viram páginas de imagem, logo depois dele.
function converterDiario(diario, pastas, mundo) {
  const midias = new Set();
  const avisos = [];
  const entradas = [];
  const usar = src => { const caminho = imagemPropria(src); if (caminho) midias.add(caminho); return caminho; };
  const caminhoDaPasta = id => {
    const nomes = [];
    for (let pasta = pastas.get(`!folders!${id}`); pasta && nomes.length < 5; pasta = pastas.get(`!folders!${pasta.folder}`)) nomes.unshift(String(pasta.name || ''));
    return nomes.filter(Boolean).join(' / ');
  };
  const paginasDe = (pagina, segredos) => {
    const nome = String(pagina.name || 'Página').slice(0, 120);
    const daInternet = enderecoDe(pagina.src);
    const ligacao = daInternet ? [{ nome, tipo: 'texto', texto: `<p><a href="${daInternet}">${daInternet}</a></p>`, midia: '' }] : [];
    if (pagina.type === 'image') {
      const midia = usar(pagina.src);
      return midia ? [{ nome, tipo: 'imagem', texto: htmlLimpo((pagina.image && pagina.image.caption) || ''), midia }] : ligacao;
    }
    if (pagina.type !== 'text') {
      const tipo = pagina.type === 'video' ? 'de vídeo' : pagina.type === 'pdf' ? 'de PDF' : `do tipo ${pagina.type}`;
      avisos.push(`a página ${tipo} "${nome}" ${daInternet ? 'veio só com o endereço' : pagina.src ? 'não veio (o diário da mesa tem texto e imagem)' : 'está vazia'}`);
      return ligacao;
    }
    const bruto = segredos ? conteudoDe(pagina) : semSegredos(conteudoDe(pagina));
    const imagens = [...bruto.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)].map(achado => usar(achado[1])).filter(Boolean);
    const texto = htmlLimpo(bruto);
    return [...(texto ? [{ nome, tipo: 'texto', texto, midia: '' }] : []), ...imagens.map((midia, i) => ({ nome: `${nome} (imagem${imagens.length > 1 ? ` ${i + 1}` : ''})`, tipo: 'imagem', texto: '', midia }))];
  };
  const lista = [...diario.entries()].filter(([chave]) => chave.startsWith('!journal!')).map(([, valor]) => valor)
    .sort((a, b) => numero(a.sort) - numero(b.sort) || String(a.name).localeCompare(String(b.name), 'pt'));
  for (const entrada of lista) {
    const paginas = paginasDaEntrada(diario, entrada._id);
    const base = { origem: { mundo, id: entrada._id }, nome: String(entrada.name || 'Sem nome').slice(0, 120), pasta: caminhoDaPasta(entrada.folder) };
    const abertas = paginas.filter(pagina => todosVeem(entrada, pagina));
    // origem: a página do Foundry, para a nota do mapa achar a página certa.
    const comOrigem = segredos => pagina => paginasDe(pagina, segredos).map(feita => ({ ...feita, origem: pagina._id }));
    const visiveis = abertas.flatMap(comOrigem(false));
    const fechadas = paginas.filter(pagina => !abertas.includes(pagina) || (pagina.type === 'text' && ABRE_SEGREDO.test(conteudoDe(pagina))));
    const doMestre = fechadas.flatMap(comOrigem(true));
    const soAlguns = Object.entries(entrada.ownership || {}).filter(([quem, nivel]) => quem !== 'default' && nivel === 2).length;
    if (soAlguns && !visiveis.length) avisos.push(`"${base.nome}" era só de ${soAlguns} ${soAlguns === 1 ? 'jogador' : 'jogadores'}: ficou com o mestre`);
    if (visiveis.length) entradas.push({ ...base, paginas: visiveis, mostrar: 'todos' });
    if (doMestre.length) entradas.push({ ...base, ...(visiveis.length ? { origem: { mundo, id: `${entrada._id}.mestre` }, nome: `${base.nome.slice(0, 110)} (mestre)` } : {}), paginas: doMestre, mostrar: 'mestre' });
    if (!visiveis.length && !doMestre.length) avisos.push(`"${base.nome}" não tem nada para trazer`);
  }
  return { entradas, midias, avisos };
}

// ---------------- Os atores: as fichas de NPC do mestre ----------------
// Viram ficha do mestre: o capanga, o Black ICE, o demônio e o veículo. Ficam de fora o personagem (é a ficha da wiki) e o
// contêiner (entra como token livre, com a nota do que tem). pericias: do id da perícia do sistema para { en, atributo }
// (nomesDasPericias). O que volta é o mesmo formato do conversor do 12.
const NDM = /^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/i;
const TIPO_DO_VEICULO = { terrestre: 'terrestre', aereo: 'aéreo', maritimo: 'marítimo' };
const CLASSE_DO_ICE = { antipersonnel: 'antipessoal', antiprogram: 'antiprograma' };
// As classes das armas do sistema são as da mesa, menos a briga e as artes marciais.
const CLASSE_DA_ARMA = { unarmed: 'briga', martialArts: 'artesMarciais' };
// O bônus de perícia dos itens em uso (os efeitos que somam sozinhos: o situacional fica de fora, como no sistema).
function bonusDePericia(atores, ator, itens) {
  const total = {};
  const somar = efeito => {
    if (efeito.disabled || (efeito.system && efeito.system.situacional && efeito.system.situacional.sim)) return;
    for (const mudanca of (efeito.system && efeito.system.changes) || efeito.changes || []) {
      const achado = /^system\.bonus\.pericias\.([\w-]+)$/.exec(mudanca.key || '');
      if (achado && (mudanca.type === 'add' || mudanca.mode === 2)) total[achado[1]] = (total[achado[1]] || 0) + numero(mudanca.value);
    }
  };
  doBanco(atores, 'actors.effects', ator._id).forEach(somar);
  for (const item of itens) {
    const s = item.system || {};
    if ((item.type === 'cyberware' && !s.instalado) || (['arma', 'armadura'].includes(item.type) && !s.equipada) || item.type === 'programa') continue;
    doBanco(atores, 'actors.items.effects', `${ator._id}.${item._id}`).forEach(somar);
  }
  return total;
}
// A arma da ficha. O dano fora de NdM a mesa não rola: vai escrito na nota.
function armaDe(item, nomes) {
  const a = item.system || {};
  const junto = String(a.dano || '').replace(/\s+/g, '').toLowerCase();
  const dano = NDM.test(junto) ? junto : '';
  const sinal = valor => `${valor > 0 ? '+' : '−'}${Math.abs(valor)}`;
  const nota = [a.dano && !dano ? `dano ${a.dano}` : '', a.qualidade === 'excellent' ? 'excelente: +1 no ataque' : a.qualidade === 'poor' ? 'qualidade ruim' : '', numero(a.bonusAtaque) ? `${sinal(numero(a.bonusAtaque))} no ataque` : '',
    numero(a.autofogo) ? `autofogo ${a.autofogo}` : '', a.supressivo ? 'fogo supressivo' : '', numero(a.ignorarArmadura) ? `ignora ${a.ignorarArmadura}% da armadura` : '', a.instaladoEm ? 'de cyberware' : a.equipada === false ? 'guardada' : ''];
  const pericia = nomes.get(a.pericia);
  return { nome: item.name, dano, cdt: Math.max(1, numero(a.cdt, 1)), pericia: pericia ? pericia.en : '', distancia: a.aDistancia !== false, classe: CLASSE_DA_ARMA[a.tipo] || a.tipo || '', nota: nota.filter(Boolean).join('; ').slice(0, 120) };
}
function converterAtores14(atores, pastas, mundo, { pericias: nomes = new Map(), familias = {}, vinculos = new Map() } = {}) {
  const npcs = [];
  const retratos = [];
  const fora = [];
  const midias = new Set();
  const lista = [...atores.entries()].filter(([chave, ator]) => chave.startsWith('!actors!') && ator).map(([, ator]) => ator).sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt'));
  for (const ator of lista) {
    const s = ator.system || {};
    const itens = doBanco(atores, 'actors.items', ator._id);
    const doTipo = (...tipos) => itens.filter(item => tipos.includes(item.type));
    const listar = (rotulo, quais) => (quais.length ? `${rotulo}: ${quais.map(comQuantidade).join(', ')}.` : '');
    const midia = imagemPropria((ator.prototypeToken && ator.prototypeToken.texture && ator.prototypeToken.texture.src) || ator.img);
    const pasta = ator.folder && pastas.get(`!folders!${ator.folder}`);
    const ficha = { nome: String(ator.name || 'NPC').slice(0, 40), grupo: (pasta && String(pasta.name || '')) || 'Do Foundry', midia };
    // As da mão primeiro: a mesa guarda 12 armas por ficha.
    const armas = doTipo('arma').sort((a, b) => Number(b.system.equipada !== false) - Number(a.system.equipada !== false)).map(item => armaDe(item, nomes));
    let npc = null;
    if (ator.type === 'personagem') {
      const personagem = personagemDo(ator, vinculos);
      fora.push(`${ator.name}: personagem (${personagem ? 'entra pela ficha da wiki' : 'sem ficha na wiki: entra como token livre'})`);
      const retrato = ator.flags && ator.flags['cpr-fieldbook'] && ator.flags['cpr-fieldbook'].retrato;
      const imagens = Object.fromEntries(Object.entries((retrato && retrato.imagens) || {}).map(([estado, src]) => [estado, imagemPropria(src)]).filter(([, caminho]) => caminho));
      if (personagem && Object.keys(imagens).length) {
        for (const caminho of Object.values(imagens)) midias.add(caminho);
        retratos.push({ nome: String(ator.name || ''), personagem, retrato: { ...retrato, imagens } });
      }
    } else if (ator.type === 'capanga') {
      const stats = Object.fromEntries(Object.entries(ATRIBUTOS).map(([de, para]) => [para, atributo(s, de)]));
      const vestidas = doTipo('armadura').filter(item => item.system && item.system.equipada);
      // A armadura pesada tira de REF, DEX e MOVE (a maior penalidade, p. 97). A mesa não tem essa conta para o NPC: os
      // números já vão com ela.
      const penalidade = Math.max(0, ...vestidas.map(item => Math.abs(numero(item.system.penalidade))));
      for (const stat of ['REF', 'DEX', 'MOVE']) stats[stat] = Math.max(0, stats[stat] - penalidade);
      const maior = lugar => Math.max(0, ...vestidas.filter(item => !item.system.escudo).map(item => numero(item.system.sp && item.system.sp[lugar] && item.system.sp[lugar].max)));
      const bonus = bonusDePericia(atores, ator, itens);
      const pericias = Object.entries(s.pericias || {}).filter(([id, pericia]) => pericia && (numero(pericia.nivel) > 0 || bonus[id])).map(([id, pericia]) => {
        const conhecida = nomes.get(id);
        const familia = familias[pericia.familia];
        const nome = conhecida ? conhecida.en : familia ? `${familia.en}${pericia.nome ? ` (${pericia.nome})` : ''}` : pericia.nome || id;
        const stat = ATRIBUTOS[(conhecida || familia || pericia).atributo];
        return { nome: String(nome).slice(0, 60), base: numero(pericia.nivel) + (stats[stat] || 0) + (bonus[id] || 0) };
      });
      // O Rank do netrunner é a Interface dele na mesa.
      const roles = [s.role, s.roleSecundaria].filter(role => role && role.nome);
      const netrunner = roles.find(role => /netrunner/i.test(role.nome));
      if (netrunner && numero(netrunner.rank)) pericias.push({ nome: 'Interface', base: numero(netrunner.rank) });
      npc = { ...ficha, tipo: 'pessoa', hp: hpMaximo(stats.BODY, stats.WILL), stats, pericias, armas, sp: { cabeca: maior('cabeca'), corpo: maior('corpo') },
        notas: juntar([roles.map(role => `${role.nome}, Rank ${numero(role.rank)}`).join(' · '), textoDe(s.notas), penalidade ? `REF, DEX e MOVE já com a penalidade da armadura (−${penalidade}).` : '',
          listar('Escudo', vestidas.filter(item => item.system.escudo)), listar('Cyberware', doTipo('cyberware').filter(item => item.system && item.system.instalado)),
          listar('Programas', doTipo('programa')), listar('Equipamento', doTipo('equipamento', 'roupa', 'cyberdeck', 'droga', 'municao'))]) };
    } else if (ator.type === 'blackice') {
      const rez = numero(s.rez && s.rez.max);
      if (![s.per, s.spd, s.atk, s.def].some(valor => numero(valor))) fora.push(`${ator.name}: Black ICE sem números`);
      else {
        npc = { ...ficha, tipo: 'ice', hp: rez, stats: { REF: numero(s.spd) }, sp: { cabeca: 0, corpo: 0 }, armas: [],
          pericias: [{ nome: 'ATK', base: numero(s.atk) }, { nome: 'DEF', base: numero(s.def) }, { nome: 'PER', base: numero(s.per) }],
          notas: juntar([`Black ICE${CLASSE_DO_ICE[s.classe] ? ` (${CLASSE_DO_ICE[s.classe]})` : ''}: PER ${numero(s.per)} · SPD ${numero(s.spd)} · ATK ${numero(s.atk)} · DEF ${numero(s.def)} · REZ ${rez}.`, s.dano ? `Dano: ${s.dano}.` : '', textoDe(s.efeito), textoDe(s.notas)]) };
      }
    } else if (ator.type === 'demonio') {
      const rez = numero(s.rez && s.rez.max);
      npc = { ...ficha, tipo: 'ice', hp: rez, stats: {}, sp: { cabeca: 0, corpo: 0 }, armas: [], pericias: [{ nome: 'Interface', base: numero(s.interface) }],
        notas: juntar([`Demônio: REZ ${rez} · Interface ${numero(s.interface)} · ${numero(s.acoes)} Ações NET · Valor de combate ${numero(s.valorDeCombate)}.`, textoDe(s.notas)]) };
    } else if (ator.type === 'veiculo') {
      const sdp = numero(s.sdp && s.sdp.max);
      const sp = numero(s.sp);
      const { combate = 0, narrativa = '' } = s.velocidade || {};
      npc = { ...ficha, tipo: 'veiculo', hp: sdp, assentos: numero(s.assentos, 2) || 2, stats: { MOVE: numero(combate) }, pericias: [], armas, sp: { cabeca: sp, corpo: sp },
        notas: juntar([`Veículo${TIPO_DO_VEICULO[s.tipo] ? ` (${TIPO_DO_VEICULO[s.tipo]})` : ''}: SDP ${sdp} · SP ${sp} · ${numero(s.assentos)} assentos · MOVE ${numero(combate)}${narrativa ? ` (${narrativa})` : ''}.`, textoDe(s.notas), listar('Upgrades', doTipo('upgrade'))]) };
    } else if (ator.type === 'conteiner') fora.push(`${ator.name}: contêiner (entra como token livre, com a nota do que tem)`);
    else fora.push(`${ator.name}: tipo ${ator.type} (a mesa não tem)`);
    if (!npc) continue;
    if (armas.length > 12) fora.push(`${ator.name}: vieram 12 das ${armas.length} armas`);
    if (midia) midias.add(midia);
    npcs.push({ npc: { ...npc, notas: npc.notas.slice(0, 4000) }, origem: { mundo, id: ator._id } });
  }
  return { npcs, retratos, fora, midias };
}
// Os nomes das perícias do sistema do 14, do catálogo que ele gera (foundry-sistema/scripts/gerado.mjs): a ficha do ator
// guarda a perícia pelo id ("handgun"), e a mesa, pelo nome em inglês.
async function nomesDasPericias() {
  const { PERICIAS, FAMILIAS } = await import('../foundry-sistema/scripts/gerado.mjs');
  return { pericias: new Map(PERICIAS.map(pericia => [pericia.id, pericia])), familias: FAMILIAS };
}

module.exports = { converterCena14, converterAtores14, converterDiario, playlistDosLugares, nomesDasPericias, htmlLimpo, hpMaximo };
