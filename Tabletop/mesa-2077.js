// As armas de 2077 na mesa da wiki: o perfil de cada arma (a classe Power, Smart ou Tech e as regras próprias do
// Cyberpunk Edgerunners Mission Kit, p. 31–35), lido do system-2077.js como o build do módulo do Foundry lê
// (foundry-2077/build/armas.mjs). E o que a ficha diz de cada arma (o Rebuild instalado, a munição carregada, a
// qualidade) e do cromo do personagem (a conexão Smart, o Ballistic Coprocessor, o braço que aguenta a Burya).
// As regras em si ficam em mesa-regras.js; aqui não há rede nem arquivo.
'use strict';

// As regras próprias que a wiki marca em cada arma (as mesmas flags do build do Foundry).
const CHAVES = ['balas', 'danoComMenos', 'minimoDeBalas', 'danoFixo', 'danoMirado', 'exigeBody', 'lesao', 'lesaoSemCromo', 'cargaSemMovimento',
  'cargaAteFimDoTurno', 'balasNaCarga', 'cdtNaCarga', 'cargaGrossa', 'ferrolho', 'soCartucho', 'soSmartMelhorada', 'doisAlvos', 'doisCanos'];
const plano = texto => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toLowerCase().trim();

// Uma linha crua do system-2077.js (raw) → o perfil. A classe vem do tipo ("Pistola pesada Power, exótica"); o autofogo
// e o fogo supressivo, dos recursos ("Autofogo (3); fogo supressivo"), como no build do Foundry.
function perfilDaLinha(raw) {
  const recursos = raw.features && raw.features !== '—' ? String(raw.features) : '';
  const perfil = {
    classe: /smart/i.test(raw.kind) ? 'smart' : /tech/i.test(raw.kind) ? 'tech' : 'power', rebuild: false,
    autofogo: Number((recursos.match(/autofogo \((\d)\)/i) || [])[1] || 0), supressivo: /supressivo/i.test(recursos), excelente: raw.quality === 'excelente'
  };
  for (const chave of CHAVES) if (raw.regras && raw.regras[chave] !== undefined) perfil[chave] = raw.regras[chave];
  if (/cartucho/.test(String(raw.magazine))) perfil.soCartucho = true;
  if (/coronha recolhida/i.test(`${raw.text} ${raw.tip || ''}`)) perfil.coronhaRetratil = true;
  // O autofogo com penalidade ("Autofogo (2) com −2", a Pozhar) e as balas dele ("gasta 6 no autofogo").
  const menos = recursos.match(/autofogo \(\d\) com [−-](\d)/i);
  if (menos) perfil.autofogoMod = -Number(menos[1]);
  const balas = String(raw.text || '').match(/gasta (\d+) no autofogo/i);
  if (balas) perfil.balasAutofogo = Number(balas[1]);
  return perfil;
}
// As armas de 2077 por nome. dados: window.system2077.data.weapons ({ pistols: [{ raw }], ... }).
function tabela(dados) {
  const mapa = new Map();
  for (const lista of Object.values(dados || {})) {
    for (const entrada of Array.isArray(lista) ? lista : []) if (entrada && entrada.raw && entrada.raw.name) mapa.set(plano(entrada.raw.name), perfilDaLinha(entrada.raw));
  }
  return mapa;
}
// O perfil de uma arma: o dela (pelo nome, em inglês ou como está na ficha) ou o do Rebuild instalado numa arma de longo
// alcance. Sem nenhum dos dois: null (a arma segue as regras do RED). O Rebuild não mexe no autofogo da arma.
function perfil(armas2077, nomes, rebuild = null, distancia = true) {
  for (const nome of nomes) {
    const achado = nome && armas2077 && armas2077.get(plano(nome));
    if (achado) return { ...achado };
  }
  return rebuild && distancia ? { classe: rebuild, rebuild: true } : null;
}

// ---------------- O que a ficha diz ----------------
const REBUILD = /^(power|smart|tech) rebuild$/i;
const rebuildEntre = nomes => {
  for (const nome of nomes) { const achado = String(nome || '').trim().match(REBUILD); if (achado) return achado[1].toLowerCase(); }
  return null;
};
// A munição carregada: é cartucho de espingarda (null quando não se sabe), é Smart melhorada, e o tipo especial do RED
// (o do catálogo, cat.municao.tipo; sem o catálogo, pelo nome: as munições do Foundry e as granadas dos NPCs). A Smart do
// RED (a Inteligente, com a Luneta de Mira) não é a melhorada do Kit: a melhorada não tem tipo aqui.
const TIPOS_PELO_NOME = [
  ['armorPiercing', /armor[- ]piercing|perfurante/i], ['rubber', /rubber|borracha/i], ['expansive', /expansiv/i], ['incendiary', /incendi/i],
  ['biotoxin', /biotox/i], ['poison', /poison|venenos/i], ['sleep', /\bsleep\b|sonífer|sonifer/i], ['flashbang', /flash ?bang/i],
  ['teargas', /tear ?gas|lacrimog/i], ['emp', /\bemp\b/i], ['smoke', /smoke|fumaça|fumaca/i], ['smart', /\bsmart\b|inteligente/i]
];
function municaoDe(cat, nome) {
  const texto = `${cat ? `${cat.id} ${cat.en || ''} ${cat.nome || ''}` : ''} ${nome || ''}`;
  const variedade = cat && cat.municao ? cat.municao.variedade : '';
  const cartucho = variedade ? variedade === 'shotgunShell' : /cartucho|shotgun shell|\bshells?\b/i.test(texto) ? true : /balote|\bslugs?\b/i.test(texto) ? false : null;
  const smartMelhorada = /smart-melhorada|smart melhorada|improved smart/i.test(texto);
  const doCatalogo = cat && cat.municao && cat.municao.tipo && cat.municao.tipo !== 'basic' ? cat.municao.tipo : '';
  const tipo = smartMelhorada ? '' : doCatalogo || (cat && cat.municao ? '' : (TIPOS_PELO_NOME.find(([, padrao]) => padrao.test(texto)) || [''])[0]);
  return { cartucho, smartMelhorada, ...(tipo ? { tipo } : {}) };
}
const excelenteDe = (cat, nome) => Boolean((cat && Array.isArray(cat.tags) && cat.tags.includes('excelente')) || /\((excelente|excellent)\)/i.test(nome || ''));

// O cromo que as regras de 2077 olham. pecas: [{ nome, tipo, base }] do cyberware instalado.
const CONEXAO = /^(neuroport|interface plugs?|personal link|subdermal grip|smart ?link)\b/i;
const COPROCESSADOR = /ballistic coprocessor/i;
const BRACO_FORTE = /muscle (and|&) bone lace|epimorphic skeleton|titanium bones|^cyberarm\b/i;
// A Luneta de Mira (a munição Inteligente do RED só dispara com ela) e quantos cyberolhos (o gás lacrimogêneo só pega
// olhos de carne: com os dois cyberolhos, não pega).
const LUNETA_DE_MIRA = /targeting scope|luneta de mira/i;
const TELEOPTICS = /teleoptics/i;
const CYBERPERNA = /^cyberlegs?\b|^cyberperna/i;
// A luneta de precisão montada na arma (o acessório Sniping Scope).
const LUNETA_DE_PRECISAO = /sniping scope|luneta de precis/i;
const CYBEROLHO = /^cybereyes?\b|^cyberolho/i;
// A opção dos cyberolhos que enxerga no escuro (o Low Light / IR / UV do RED: "Low Light/IR/UV" na ficha).
const VISAO_NO_ESCURO = /^low[- ]?light\b/i;
// O Neuroport (a NET de 2077: quem tem pode ser hackeado) e os Self-ICE (cada um põe um Passwall nele).
const NEUROPORT = /^neuroport\b/i;
const SELF_ICE = /^self[- ]?ice\b/i;
// As outras só aparecem quando há (o cromo sem elas é o de antes).
function cromoDe(pecas) {
  const cromo = {
    conexaoSmart: pecas.some(peca => CONEXAO.test(String(peca.nome || '').trim())),
    coprocessador: pecas.some(peca => COPROCESSADOR.test(peca.nome || '')),
    bracoForte: pecas.some(peca => BRACO_FORTE.test(String(peca.nome || '').trim()) || (peca.tipo === 'cyberArm' && peca.base))
  };
  if (pecas.some(peca => LUNETA_DE_MIRA.test(peca.nome || ''))) cromo.lunetaDeMira = true;
  if (pecas.some(peca => TELEOPTICS.test(peca.nome || ''))) cromo.teleoptics = true;
  const pernas = pecas.filter(peca => CYBERPERNA.test(String(peca.nome || '').trim()) || (peca.tipo === 'cyberLeg' && peca.base)).length;
  if (pernas) cromo.cyberpernas = pernas;
  const olhos = pecas.filter(peca => CYBEROLHO.test(String(peca.nome || '').trim()) || (peca.tipo === 'cyberEye' && peca.base)).length;
  if (olhos) cromo.cyberolhos = olhos;
  if (pecas.some(peca => NEUROPORT.test(String(peca.nome || '').trim()))) cromo.neuroport = true;
  const selfIce = pecas.filter(peca => SELF_ICE.test(String(peca.nome || '').trim())).length;
  if (selfIce) cromo.selfIce = selfIce;
  if (pecas.some(peca => VISAO_NO_ESCURO.test(String(peca.nome || '').trim()))) cromo.visaoNoEscuro = true;
  return cromo;
}

// O que a ficha diz das armas (pelo id que a mesa usa, o mesmo do personagem-jogo.js) e do cromo. Do Foundry (doc.mesa,
// se ele mandou os itens) ou da criação (doc.resultado). cromo é null quando a ficha não tem a lista de itens: aí a mesa
// não cobra a conexão Smart nem o braço da Burya. catalogo: { item(id), porNome(nome) } (loja-catalogo.js).
function daFicha(doc, catalogo = {}) {
  const item = id => (catalogo.item ? catalogo.item(id) : null);
  const porNome = nome => (nome && catalogo.porNome ? catalogo.porNome(nome) : null);
  const armas = {};
  const pecas = [];
  const mesa = doc && doc.mesa && Array.isArray(doc.mesa.itens) ? doc.mesa : null;
  if (mesa) {
    // A ficha viva (a mesa na wiki) guarda o código do catálogo de cada item; a do Foundry, só o nome.
    const daWiki = mesa.dona === 'wiki';
    const catDe = entrada => (daWiki && item(entrada.catalogo)) || porNome(entrada.nome);
    const nomeDe = entrada => (daWiki && (item(entrada.catalogo) || {}).en) || entrada.nomeCatalogo || entrada.nome;
    const dentroDe = entrada => (daWiki ? mesa.itens.filter(outra => outra && outra.instaladoEm === entrada.id).map(nomeDe) : entrada.dentro || []);
    const carregadaEm = entrada => daWiki && entrada.carregada && mesa.itens.find(outra => outra && outra.id === entrada.carregada);
    for (const entrada of mesa.itens) {
      if (!entrada) continue;
      if (entrada.tipo === 'cyberware' && entrada.instalado) pecas.push({ nome: nomeDe(entrada), tipo: entrada.cyber && entrada.cyber.tipo, base: Boolean(entrada.base) });
      if (entrada.tipo !== 'weapon') continue;
      const cat = catDe(entrada);
      const caixa = carregadaEm(entrada);
      armas[`foundry:${entrada.id}`] = { nomes: [entrada.nome, cat && cat.en, cat && cat.nome], rebuild: rebuildEntre(dentroDe(entrada)), ...(dentroDe(entrada).some(nome => LUNETA_DE_PRECISAO.test(nome || '')) ? { luneta: true } : {}), municao: caixa ? municaoDe(catDe(caixa), caixa.nome) : entrada.municao ? municaoDe(porNome(entrada.municao), entrada.municao) : null, excelente: excelenteDe(cat, entrada.nome) };
    }
    return { armas, cromo: cromoDe(pecas) };
  }
  const criadas = Array.isArray(doc && doc.resultado && doc.resultado.itens) ? doc.resultado.itens : null;
  if (!criadas) return { armas, cromo: null };
  // Mais o que a loja entregou na mesa da wiki (doc.jogo.compras). O cyberware comprado só conta depois de instalado.
  const linhas = [...criadas, ...(doc.jogo && Array.isArray(doc.jogo.compras) ? doc.jogo.compras : [])];
  for (const linha of linhas) {
    const cat = linha && item(linha.id);
    if (!cat) continue;
    if (cat.cyber && (!linha.pedido || linha.instalado)) pecas.push({ nome: cat.en || cat.nome, tipo: cat.cyber.tipo, base: false });
    if (!cat.arma) continue;
    const dentro = linhas.filter(outra => outra.em && outra.em === linha.uid).map(outra => { const peca = item(outra.id); return (peca && peca.en) || outra.nome; });
    const carregada = linha.municao ? linhas.find(outra => outra.uid === linha.municao) : null;
    armas[linha.uid || linha.id] = { nomes: [cat.en, cat.nome, linha.nome], rebuild: rebuildEntre(dentro), ...(dentro.some(nome => LUNETA_DE_PRECISAO.test(nome || '')) ? { luneta: true } : {}), municao: carregada ? municaoDe(item(carregada.id), carregada.nome) : null, excelente: excelenteDe(cat) };
  }
  return { armas, cromo: cromoDe(pecas) };
}

// A arma como a mesa guarda: o perfil de 2077 (kit), a qualidade excelente e a munição carregada (cartucho? Smart
// melhorada? o tipo especial do RED). fato: o que daFicha diz dela (nada para os NPCs: só o nome; a granada do NPC diz o
// tipo pelo nome, como "Granada de fumaça").
function comPerfil(arma, armas2077, fato = null) {
  const kit = perfil(armas2077, fato ? fato.nomes : [arma.nome], fato ? fato.rebuild : null, arma.distancia !== false);
  const tipoMunicao = fato && fato.municao ? fato.municao.tipo || '' : !fato && arma.classe === 'thrownWeapon' ? municaoDe(null, arma.nome).tipo : '';
  return {
    ...arma, kit, excelente: Boolean((fato && fato.excelente) || (kit && kit.excelente)),
    cartucho: fato && fato.municao ? fato.municao.cartucho : null, smartMelhorada: Boolean(fato && fato.municao && fato.municao.smartMelhorada),
    ...(tipoMunicao ? { tipoMunicao } : {}), ...(fato && fato.luneta ? { luneta: true } : {})
  };
}

module.exports = { CHAVES, perfilDaLinha, tabela, perfil, daFicha, comPerfil, municaoDe, cromoDe };
