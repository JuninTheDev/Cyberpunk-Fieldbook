// A barra de atalhos (M28, onda 5): o que cada lugar guarda, o que ele mostra e o que manda fazer. Sem DOM: a página
// (mesa-macros-tela.js) e os testes usam.
//   { tipo: 'arma' | 'recarregar', arma, nome } · { tipo: 'pericia', pericia } · { tipo: 'atributo', stat } ·
//   { tipo: 'facedown' } · { tipo: 'dados', expressao } · { tipo: 'frase', texto }
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.mesaMacros = fabrica();
})(typeof self === 'undefined' ? this : self, () => {
  const LUGARES = 9;
  const STATS = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'BODY', 'EMP'];
  const texto = (valor, max) => String(valor === undefined || valor === null ? '' : valor).trim().slice(0, max);

  // O que o servidor aceita em "rolar" (freeRoll): de 1 a 20 dados, de 2 a 100 faces, com um bônus. Sem nada antes do d, 1.
  function expressaoValida(valor) {
    const m = texto(valor, 20).toLowerCase().replace(/\s+/g, '').match(/^(\d{0,2})d(\d{1,3})(?:([+-])(\d{1,2}))?$/);
    if (!m) return null;
    const [quantos, faces, bonus] = [m[1] === '' ? 1 : Number(m[1]), Number(m[2]), Number(m[4] || 0)];
    if (quantos < 1 || quantos > 20 || faces < 2 || faces > 100) return null;
    return quantos + 'd' + faces + (bonus ? m[3] + bonus : '');
  }

  // O que veio do aparelho ou do editor: um atalho bom, ou null (o lugar fica vago).
  function conferir(macro) {
    if (!macro || typeof macro !== 'object') return null;
    const { tipo } = macro;
    if (tipo === 'arma' || tipo === 'recarregar') { const arma = texto(macro.arma, 80); return arma ? { tipo, arma, nome: texto(macro.nome, 80) || 'Arma' } : null; }
    if (tipo === 'pericia') { const pericia = texto(macro.pericia, 80); return pericia ? { tipo, pericia } : null; }
    if (tipo === 'atributo') return STATS.includes(macro.stat) ? { tipo, stat: macro.stat } : null;
    if (tipo === 'facedown') return { tipo };
    if (tipo === 'dados') { const expressao = expressaoValida(macro.expressao); return expressao ? { tipo, expressao } : null; }
    if (tipo === 'frase') { const frase = texto(macro.texto, 300); return frase ? { tipo, texto: frase } : null; }
    return null;
  }

  // De quem é a barra: a do personagem, a do NPC (todas as cópias dele) ou, sem ninguém no painel, a dos dados soltos.
  const chaveDe = d => (!d ? 'geral' : d.ficha ? d.ficha.id : d.token.npc || d.token.id);

  // Antes de alguém mexer: as armas à mão e as perícias favoritas. Sem ninguém no painel, os dados mais usados.
  function padrao(d, favoritas = []) {
    if (!d) return ['1d10', '1d6', '3d6'].map(expressao => ({ tipo: 'dados', expressao }));
    const armas = d.armas.slice(0, 4).map(arma => ({ tipo: 'arma', arma: arma.id, nome: arma.nome }));
    const pericias = d.pericias.filter(p => favoritas.includes(p.nome)).map(p => ({ tipo: 'pericia', pericia: p.nome }));
    return [...armas, ...pericias].slice(0, LUGARES);
  }
  function ler(guardado, d, favoritas) {
    let lista = null;
    try { lista = JSON.parse(guardado); } catch { /* estragado: o padrão */ }
    if (!Array.isArray(lista)) lista = padrao(d, favoritas);
    return Array.from({ length: LUGARES }, (_, i) => conferir(lista[i]));
  }
  const por = (lista, lugar, macro) => lista.map((antes, i) => (i === lugar ? conferir(macro) : antes));
  const trocar = (lista, de, para) => lista.map((antes, i) => (i === de ? lista[para] : i === para ? lista[de] : antes));
  // Quantos lugares aparecem: até o último usado e um vago para o próximo.
  const visiveis = lista => Math.min(LUGARES, lista.reduce((ultimo, macro, i) => (macro ? i + 1 : ultimo), 0) + 1);

  // A arma do atalho: a mesma, ou a de mesmo nome (a que saiu da ficha e voltou ganha outro id).
  const armaDe = (macro, d) => (d ? d.armas.find(arma => arma.id === macro.arma) || d.armas.find(arma => arma.nome === macro.nome) : null) || null;

  // O que o lugar mostra e o que ele faz: { nome, valor, dica, classe, parado, acao, dados }. parado: por que não dá agora.
  function mostrar(macro, d) {
    const feito = (classe, nome, valor, dica, acao, dados, parado = '') => ({ classe, nome, valor: valor === null || valor === undefined ? '' : String(valor), dica, acao, dados, parado });
    if (macro.tipo === 'dados') return feito('dados', macro.expressao, '', 'Rolar ' + macro.expressao, 'dados', { expressao: macro.expressao });
    if (macro.tipo === 'frase') return feito('frase', macro.texto, '', 'Dizer no chat: ' + macro.texto, 'frase', { texto: macro.texto });
    if (macro.tipo === 'arma' || macro.tipo === 'recarregar') {
      const arma = armaDe(macro, d);
      const pente = arma && arma.pente && arma.pente.max ? arma.pente : null;
      const recarrega = macro.tipo === 'recarregar';
      const nome = arma ? arma.nome : macro.nome;
      const parado = !arma ? 'Não está à mão' : !d.token ? 'O personagem não está na cena' : !d.mexeHp ? 'Esse token não é seu' : d.token.morto && !recarrega ? 'Morto não ataca' : recarrega && !pente ? 'Essa arma não recarrega' : '';
      return feito('arma', recarrega ? '↻ ' + nome : nome, pente ? pente.atual + '/' + pente.max : arma ? arma.dano : '', recarrega ? 'Recarregar ' + nome : 'Atacar com ' + nome, recarrega ? 'recarregar' : 'atacar', { arma: arma ? arma.id : '' }, parado);
    }
    const semDono = d ? '' : 'Escolha um token';
    if (macro.tipo === 'pericia') {
      const p = d && d.pericias.find(item => item.nome === macro.pericia);
      const nome = p ? p.pt || p.nome : macro.pericia;
      return feito('teste', nome, p && p.base !== undefined ? p.base : '', 'Rolar ' + nome, 'pericia', { pericia: macro.pericia }, semDono || (p ? '' : 'Sem essa perícia'));
    }
    const facedown = macro.tipo === 'facedown';
    const valor = d ? d.stats[facedown ? 'COOL' : macro.stat] : undefined;
    const parado = semDono || (valor === undefined || valor === null ? 'Sem esse atributo' : '');
    if (facedown) return feito('teste', 'Facedown', parado ? '' : Number(valor) + d.reputacao, 'Encarada: COOL + Reputação', 'facedown', {}, parado);
    return feito('teste', macro.stat, valor, 'Rolar ' + macro.stat, 'atributo', { stat: macro.stat }, parado);
  }

  // O que dá para escolher no editor, em grupos: [título, [[macro, nome]]].
  function opcoes(d) {
    const grupos = [];
    if (d) {
      const comPente = d.armas.filter(arma => arma.pente && arma.pente.max);
      grupos.push(['Atacar', d.armas.map(arma => [{ tipo: 'arma', arma: arma.id, nome: arma.nome }, arma.nome])]);
      grupos.push(['Recarregar', comPente.map(arma => [{ tipo: 'recarregar', arma: arma.id, nome: arma.nome }, arma.nome])]);
      grupos.push(['Perícias', d.pericias.map(p => [{ tipo: 'pericia', pericia: p.nome }, p.pt || p.nome]).sort((a, b) => a[1].localeCompare(b[1], 'pt'))]);
      const stats = STATS.filter(stat => d.stats[stat] !== undefined && d.stats[stat] !== null);
      grupos.push(['Atributos', [...stats.map(stat => [{ tipo: 'atributo', stat }, stat]), ...(stats.includes('COOL') ? [[{ tipo: 'facedown' }, 'Facedown']] : [])]]);
    }
    return grupos.filter(([, itens]) => itens.length);
  }

  return { LUGARES, expressaoValida, conferir, chaveDe, padrao, ler, por, trocar, visiveis, mostrar, opcoes };
});
