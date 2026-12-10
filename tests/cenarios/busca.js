// Busca: palavras em qualquer ordem, sinônimos, plural, filtro, "mostrar mais" e setas.
const { buscar, tecla, ondeParou } = require('../lib/wiki');

module.exports = async ({ edge, servidores, r }) => {
  await edge.ir(`${servidores.local}/`);
  const titulos = resultados => resultados.map(res => res.titulo);

  await r.passo('"smg smart" acha a Yukimura entre os primeiros', async () => {
    const res = titulos(await buscar(edge, 'smg smart'));
    return [res.slice(0, 5).includes('Arasaka HJKE-11 Yukimura'), res.slice(0, 5).join(' | ')];
  });
  await r.passo('a ordem das palavras não importa ("smart smg")', async () => {
    const res = titulos(await buscar(edge, 'smart smg'));
    return [res.slice(0, 5).includes('Arasaka HJKE-11 Yukimura'), res.slice(0, 5).join(' | ')];
  });
  await r.passo('nome exato vem primeiro ("Kerenzikov")', async () => {
    const res = await buscar(edge, 'Kerenzikov');
    return [/Kerenzikov/.test(res[0]?.titulo || ''), res.slice(0, 3).map(x => x.titulo).join(' | ')];
  });
  await r.passo('sinônimo: "rof" acha textos com CDT', async () => {
    await buscar(edge, 'rof');
    const marcas = await edge.evaluate(`[...document.querySelectorAll('#content .result mark')].map(m => m.textContent.toUpperCase())`);
    return [marcas.includes('CDT'), `${marcas.length} marcas, ex.: ${[...new Set(marcas)].slice(0, 5).join(', ')}`];
  });
  await r.passo('sinônimo: "hp" acha PV', async () => {
    await buscar(edge, 'hp');
    const marcas = await edge.evaluate(`[...document.querySelectorAll('#content .result mark')].map(m => m.textContent.toUpperCase())`);
    return [marcas.includes('PV'), [...new Set(marcas)].slice(0, 5).join(', ')];
  });
  await r.passo('palavra curta não casa no meio de outra ("sp" não acha "espingarda")', async () => {
    await buscar(edge, 'sp');
    const marcas = await edge.evaluate(`[...document.querySelectorAll('#content .result mark')].map(m => m.parentElement.textContent.slice(Math.max(0, m.parentElement.textContent.indexOf(m.textContent) - 3), m.parentElement.textContent.indexOf(m.textContent) + 5))`);
    const ruins = marcas.filter(trecho => /[a-zà-ú]sp/i.test(trecho));
    return [marcas.length > 0 && !ruins.length, ruins.slice(0, 3).join(' | ') || `${marcas.length} marcas, todas no começo de palavra`];
  });
  await r.passo('plural: "lesoes criticas" acha "lesão crítica"', async () => {
    const res = await buscar(edge, 'lesoes criticas');
    return [res.length > 0, `${res.length} resultados`];
  });
  await r.passo('filtro Regras / Campanha', async () => {
    await buscar(edge, 'Sandevistan');
    const contagens = await edge.evaluate(`Object.fromEntries([...document.querySelectorAll('[data-search-filter]')].map(b => [b.dataset.searchFilter, Number(b.querySelector('span').textContent)]))`);
    await edge.evaluate(`document.querySelector('[data-search-filter="system"]').click()`);
    await edge.sleep(200);
    const paginas = await edge.evaluate(`[...document.querySelectorAll('#content .result')].map(b => b.dataset.page)`);
    const soRegras = paginas.every(id => !/^(home|campaign|people|session|doc|notes|campaignMap|playerView)/.test(id));
    await edge.evaluate(`document.querySelector('[data-search-filter="all"]').click()`);
    return [contagens.all === contagens.system + contagens.campaigns && contagens.system > 0 && contagens.campaigns > 0 && soRegras, `${JSON.stringify(contagens)} | só regras: ${soRegras}`];
  });
  await r.passo('"mostrar mais" passa de 60 resultados', async () => {
    await buscar(edge, 'arma');
    const antes = await edge.evaluate(`document.querySelectorAll('#content .result').length`);
    await edge.evaluate(`document.querySelector('[data-search-more]').click()`);
    await edge.sleep(200);
    const depois = await edge.evaluate(`document.querySelectorAll('#content .result').length`);
    return [antes === 60 && depois > 60, `${antes} → ${depois}`];
  });
  await r.passo('setas escolhem o resultado e Enter abre o escolhido', async () => {
    const res = await buscar(edge, 'hellhound');
    await tecla(edge, 'ArrowDown');
    await tecla(edge, 'ArrowDown');
    await tecla(edge, 'ArrowUp');
    const escolhido = await edge.evaluate(`[...document.querySelectorAll('#content .result')].findIndex(b => b.classList.contains('selected'))`);
    await tecla(edge, 'Enter');
    await edge.sleep(900);
    const parou = await ondeParou(edge);
    return [escolhido === 1 && parou.pagina === res[1].pagina, `escolhido ${escolhido} (${res[1].origem} › ${res[1].titulo}) → ${parou.pagina}`];
  });
  await r.passo('a página aberta destaca todas as palavras da busca', async () => {
    await buscar(edge, 'pistola smart');
    await tecla(edge, 'Enter');
    await edge.sleep(900);
    const marcas = await edge.evaluate(`[...document.querySelectorAll('#content .flash mark, #content .flash ~ * mark')].map(m => m.textContent.toLowerCase())`);
    return [marcas.some(m => m.startsWith('pistola')) && marcas.some(m => m === 'smart'), [...new Set(marcas)].join(', ')];
  });
  // Respostas dentro da busca (as ideias do relatório de UX): o resultado escolhido aparece já aberto numa caixa, com a
  // tabela e as palavras marcadas; as setas trocam a caixa, e "Abrir na página" leva à seção. Uma seção com texto próprio
  // mostra só o texto (os cartões são resultados à parte); a que é só o título dos cartões mostra os 3 primeiros e conta
  // o resto. Na tela larga, a caixa fica à direita da lista, acompanha a rolagem e a coluna da página de antes sai; na
  // estreita, ela fica em cima da lista, com rolagem própria.
  await r.passo('a resposta: o resultado escolhido já aberto ao lado da lista, as setas trocam, "Abrir na página" vai à seção', async () => {
    const largura = (width, height = 950) => edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const caixa = `(() => {
      const box = document.querySelector('[data-search-answer]');
      const corpo = box.querySelector('.search-answer-corpo');
      const escolhido = document.querySelector('#content .result.selected');
      const b = box.getBoundingClientRect(), l = document.querySelector('.search-results').getBoundingClientRect();
      return {
        aberta: !box.hidden && b.height > 0, onde: box.querySelector('.search-answer-onde').textContent,
        esperado: escolhido ? escolhido.querySelector('small').textContent + ' › ' + escolhido.querySelector('strong').textContent : '',
        texto: corpo.textContent.replace(/\\s+/g, ' ').trim(), marcas: corpo.querySelectorAll('mark').length,
        tabelas: corpo.querySelectorAll('table').length, linhas: corpo.querySelectorAll('tr').length, cartoes: corpo.querySelectorAll('.entry').length,
        recolhidos: [...corpo.querySelectorAll('details')].map(d => d.open), md: corpo.classList.contains('md-doc'), filhos: corpo.children.length,
        rolavel: box.scrollHeight > box.clientHeight + 10,
        mais: (corpo.querySelector('.search-answer-mais') || {}).textContent || '',
        caixa: { esq: Math.round(b.left), topo: Math.round(b.top), base: Math.round(b.bottom), alt: Math.round(b.height) },
        lista: { esq: Math.round(l.left), dir: Math.round(l.right), topo: Math.round(l.top) },
        lado: Math.round(document.querySelector('.nw-side').getBoundingClientRect().width)
      };
    })()`;
    let iniciativa, seta, rolada, abriu, ice, neuroport, cartoesNaPagina, municao, recolhido, documento, nada, estreita;
    try {
      await largura(1700);
      await edge.ir(`${servidores.local}/?resposta#cyberware2077`, 1200);
      await buscar(edge, 'iniciativa');
      iniciativa = await edge.evaluate(caixa);
      await tecla(edge, 'ArrowDown');
      seta = await edge.evaluate(caixa);
      await edge.evaluate('window.scrollTo(0, 3000)');
      await edge.sleep(200);
      rolada = await edge.evaluate(caixa);
      await edge.evaluate(`document.querySelector('[data-search-answer-abrir]').click()`);
      await edge.sleep(900);
      abriu = await ondeParou(edge);
      await buscar(edge, 'Black ICE anti-pessoal');
      ice = await edge.evaluate(caixa);
      await buscar(edge, 'Neuroport');
      neuroport = await edge.evaluate(caixa);
      await edge.evaluate(`wikiApp.openPage('cyberware2077')`);
      await edge.sleep(400);
      cartoesNaPagina = await edge.evaluate(`[...document.querySelectorAll('#content .section')].find(s => s.dataset.toc === 'Neuroport').querySelectorAll('.entry').length`);
      await buscar(edge, 'dano em area');
      municao = await edge.evaluate(caixa);
      await buscar(edge, 'neuralware entradas');
      recolhido = await edge.evaluate(caixa);
      await buscar(edge, 'maleta');
      documento = await edge.evaluate(caixa);
      await buscar(edge, 'zzqqxx');
      nada = await edge.evaluate(`document.querySelector('[data-search-answer]').hidden`);
      await largura(390, 800);
      await edge.sleep(300);
      await buscar(edge, 'dano em area');
      await edge.evaluate('window.scrollTo(0, 0)');
      estreita = await edge.evaluate(caixa);
    } finally {
      await edge.send('Emulation.clearDeviceMetricsOverride');
    }
    const ok = iniciativa.aberta && iniciativa.onde === iniciativa.esperado && /Iniciativa = REF \+ 1d10/.test(iniciativa.texto) && iniciativa.marcas > 0
      && iniciativa.caixa.esq > iniciativa.lista.dir && iniciativa.lado === 0
      && seta.onde === seta.esperado && seta.onde !== iniciativa.onde
      && rolada.caixa.topo > 0 && rolada.caixa.topo < 120
      && seta.onde.endsWith(' › ' + abriu.foco)
      && ice.aberta && /Caçam o netrunner/.test(ice.texto) && ice.cartoes === 0 && !ice.mais
      && neuroport.onde === 'Cyberware de 2077 › Neuroport' && neuroport.cartoes === 3
      && neuroport.mais === `Mais ${cartoesNaPagina - 3} ${cartoesNaPagina - 3 === 1 ? 'cartão' : 'cartões'} nesta seção: veja em "Abrir na página".`
      && municao.tabelas >= 1 && municao.marcas > 0
      && recolhido.onde.endsWith('Neuralware / 12 entradas') && recolhido.recolhidos.length === 1 && recolhido.recolhidos[0] && recolhido.linhas === 13
      && documento.onde.endsWith(' › A maleta') && documento.md && documento.filhos > 1
      && nada
      && estreita.aberta && estreita.caixa.base <= estreita.lista.topo && estreita.caixa.alt <= 0.45 * 800 + 1 && estreita.rolavel;
    return [ok, JSON.stringify({ iniciativa: [iniciativa.onde, iniciativa.marcas, iniciativa.caixa.esq, iniciativa.lista.dir, iniciativa.lado], seta: seta.onde, rolada: rolada.caixa.topo, abriu: [abriu.pagina, abriu.foco], ice: [ice.cartoes, ice.texto.slice(0, 40)], neuroport: [neuroport.cartoes, neuroport.mais, cartoesNaPagina], municao: [municao.tabelas, municao.marcas], recolhido: [recolhido.onde, recolhido.recolhidos, recolhido.linhas], documento: [documento.onde, documento.md, documento.filhos], nada, estreita: [estreita.caixa, estreita.lista.topo, estreita.rolavel] })];
  });
  await edge.shot('resultados');
};
